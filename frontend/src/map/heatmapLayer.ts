import type { CustomLayerInterface, CustomRenderMethodInput, Map } from 'maplibre-gl'
import { RISKS } from '../lib/risk'
import type { Plan } from '../lib/types'
import { buildField, drawCorridor, HOURS, type Bounds } from './field'

export const HEATMAP_ID = 'weather-heatmap'

export const METRICS = ['risk', 'wind', 'rain', 'snow'] as const
export type Metric = (typeof METRICS)[number]

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
in vec2 a_corner;
out vec2 v_uv;
void main() {
  v_uv = a_corner;
  gl_Position = u_matrix * vec4(a_corner, 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D u_field;
uniform sampler2D u_corridor;
uniform float u_time;
uniform int u_metric;
uniform vec4 u_wind;
uniform vec4 u_rain;
uniform vec4 u_snow;
uniform float u_wind_levels[5];
uniform vec3 u_colors[5];
in vec2 v_uv;
out vec4 color;

// 1.5 is halfway through the second band of the risk table.
float bandOf(float value, vec4 limit) {
  if (value < limit.x) return value / limit.x;
  if (value < limit.y) return 1.0 + (value - limit.x) / (limit.y - limit.x);
  if (value < limit.z) return 2.0 + (value - limit.y) / (limit.z - limit.y);
  if (value < limit.w) return 3.0 + (value - limit.z) / (limit.w - limit.z);
  return 4.0 + min((value - limit.w) / limit.w, 0.99);
}

// The color of a value, its strength, and how it compares with other values.
struct Shade { vec3 tint; float alpha; float rank; };

Shade shade(float value, vec4 limit, float levels[5]) {
  float at = bandOf(value, limit);
  int band = int(at);
  float depth = at - float(band);
  float level = levels[band];
  vec3 tint = u_colors[int(level)];
  if (band > 0) {
    // Blend one pixel where two bands meet, so the edge is not jagged.
    float edge = smoothstep(0.0, clamp(fwidth(at) * 1.5, 0.0001, 0.5), depth);
    tint = mix(u_colors[int(levels[band - 1])], tint, edge);
  }
  return Shade(tint, level > 0.0 ? 0.5 : mix(0.08, 0.4, depth), level + depth);
}

void main() {
  float corridor = texture(u_corridor, v_uv).r;
  if (corridor < 0.01) discard;

  const float TABLE[5] = float[5](0.0, 1.0, 2.0, 3.0, 4.0);
  vec3 weather = texture(u_field, vec3(v_uv, u_time)).rgb;
  Shade wind = shade(weather.r, u_wind, u_wind_levels);
  Shade rain = shade(weather.g, u_rain, TABLE);
  Shade snow = shade(weather.b, u_snow, TABLE);
  Shade shown = wind;
  if (u_metric == 2 || (u_metric == 0 && rain.rank > shown.rank)) shown = rain;
  if (u_metric == 3 || (u_metric == 0 && snow.rank > shown.rank)) shown = snow;

  float alpha = shown.alpha * smoothstep(0.0, 1.0, corridor);
  color = vec4(shown.tint * alpha, alpha);
}`

/**
 * Draws the forecast on the graphics card. All 49 hours sit in one 3D texture, so the time
 * slider changes a single number and the card blends smoothly between two hours.
 */
export class HeatmapLayer implements CustomLayerInterface {
  readonly id = HEATMAP_ID
  readonly type = 'custom' as const
  readonly renderingMode = '2d' as const

  private hour = 0
  private metric: Metric = 'risk'
  private map?: Map
  private program?: WebGLProgram
  private corners?: WebGLBuffer
  private field?: WebGLTexture
  private corridor?: WebGLTexture
  private vertices?: WebGLVertexArrayObject
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private bounds: Bounds = { x0: 0, x1: 1, y0: 0, y1: 1 }
  private readonly plan: Plan

  constructor(plan: Plan) {
    this.plan = plan
  }

  show(hour: number, metric: Metric) {
    this.hour = hour
    this.metric = metric
    this.map?.triggerRepaint()
  }

  onAdd(map: Map, gl: WebGL2RenderingContext) {
    this.map = map
    const program = link(gl)
    this.program = program
    for (const name of ['matrix', 'field', 'corridor', 'time', 'metric']) {
      this.uniforms[name] = gl.getUniformLocation(program, `u_${name}`)
    }

    this.vertices = gl.createVertexArray()
    gl.bindVertexArray(this.vertices)
    this.corners = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    const corner = gl.getAttribLocation(program, 'a_corner')
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)

    const { heatmap, routes } = this.plan
    const field = buildField(heatmap)
    this.bounds = field.bounds
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    this.field = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_3D, this.field)
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGBA16F,
      field.width,
      field.height,
      HOURS,
      0,
      gl.RGBA,
      gl.FLOAT,
      field.data,
    )
    smooth(gl, gl.TEXTURE_3D)
    this.corridor = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.corridor)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      drawCorridor(routes, field.bounds),
    )
    smooth(gl, gl.TEXTURE_2D)

    gl.useProgram(program)
    const at = (name: string) => gl.getUniformLocation(program, `u_${name}`)
    gl.uniform4fv(at('wind'), heatmap.limits.wind)
    gl.uniform4fv(at('rain'), heatmap.limits.rain)
    gl.uniform4fv(at('snow'), heatmap.limits.snow)
    gl.uniform1fv(at('wind_levels'), heatmap.wind_levels)
    gl.uniform3fv(
      at('colors'),
      RISKS.flatMap((risk) => toRgb(risk.color)),
    )
  }

  render(gl: WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    if (!this.program || !this.field || !this.corridor || !this.vertices) return
    const { x0, x1, y0, y1 } = this.bounds
    gl.useProgram(this.program)
    gl.uniformMatrix4fv(
      this.uniforms.matrix,
      false,
      place(defaultProjectionData.mainMatrix as ArrayLike<number>, x0, y0, x1 - x0, y1 - y0),
    )
    gl.uniform1f(this.uniforms.time, (this.hour + 0.5) / HOURS)
    gl.uniform1i(this.uniforms.metric, METRICS.indexOf(this.metric))
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_3D, this.field)
    gl.uniform1i(this.uniforms.field, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.corridor)
    gl.uniform1i(this.uniforms.corridor, 1)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.STENCIL_TEST)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.bindVertexArray(this.vertices)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.bindVertexArray(null)
  }

  onRemove(_: Map, gl: WebGL2RenderingContext) {
    gl.deleteTexture(this.field ?? null)
    gl.deleteTexture(this.corridor ?? null)
    gl.deleteBuffer(this.corners ?? null)
    gl.deleteVertexArray(this.vertices ?? null)
    gl.deleteProgram(this.program ?? null)
    this.map = undefined
  }
}

function link(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'A heatmap shader did not compile')
    }
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'The heatmap shaders did not link')
  }
  return program
}

function smooth(gl: WebGL2RenderingContext, target: number) {
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  if (target === gl.TEXTURE_3D) {
    gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
  }
}

/** Moves the unit square to the heatmap area. Done in 64-bit so it stays sharp when zoomed in. */
function place(m: ArrayLike<number>, x: number, y: number, width: number, height: number) {
  const out = new Float32Array(16)
  for (let i = 0; i < 4; i++) {
    out[i] = m[i] * width
    out[4 + i] = m[4 + i] * height
    out[8 + i] = m[8 + i]
    out[12 + i] = m[i] * x + m[4 + i] * y + m[12 + i]
  }
  return out
}

const toRgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
