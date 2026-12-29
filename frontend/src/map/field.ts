import type { Heatmap, Route } from '../lib/types'

export const HOURS = 49
const DETAIL = 6 // texture points per grid square
const MAX_SIZE = 256
const HALF_WIDTH_MILES = 45

/** The heatmap area in Web Mercator, where the whole world is 0 to 1. */
export interface Bounds {
  x0: number
  x1: number
  y0: number
  y1: number
}

export interface Field {
  bounds: Bounds
  width: number
  height: number
  /** Wind, rain, snow and one spare value for each point, hour after hour. */
  data: Float32Array
}

export const mercatorX = (lon: number) => (lon + 180) / 360
export const mercatorY = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)
const latitudeOf = (y: number) =>
  (360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90

/**
 * Turns the coarse forecast grid into a fine, evenly spaced one the graphics card can blend.
 * It runs once per plan. After that, moving through time costs one texture read per pixel.
 */
export function buildField(heatmap: Heatmap): Field {
  const { rows, columns, step, south, west, cells } = heatmap
  // One extra square on each side keeps the corridor filled up to its soft edge.
  const bounds = {
    x0: mercatorX(west - step),
    x1: mercatorX(west + columns * step),
    y0: mercatorY(south + rows * step),
    y1: mercatorY(south - step),
  }
  const width = Math.min(MAX_SIZE, (columns + 1) * DETAIL)
  const height = Math.min(MAX_SIZE, (rows + 1) * DETAIL)

  const across = weights(width, columns, (i) => {
    const lon = (bounds.x0 + ((i + 0.5) / width) * (bounds.x1 - bounds.x0)) * 360 - 180
    return (lon - west) / step
  })
  const down = weights(height, rows, (j) => {
    const y = bounds.y0 + ((j + 0.5) / height) * (bounds.y1 - bounds.y0)
    return (latitudeOf(y) - south) / step
  })

  const data = new Float32Array(width * height * HOURS * 4)
  const order = fillOrder(cells, rows, columns)
  const grid = new Float32Array(rows * columns)
  const half = new Float32Array(rows * width)

  ;[heatmap.wind, heatmap.rain, heatmap.snow].forEach((series, channel) => {
    for (let hour = 0; hour < HOURS; hour++) {
      cells.forEach((cell, i) => (grid[cell] = series[i][hour] ?? 0))
      for (const { cell, from } of order) {
        let sum = 0
        for (const near of from) sum += grid[near]
        grid[cell] = sum / from.length
      }
      for (let row = 0; row < rows; row++) {
        for (let i = 0; i < width; i++) {
          let value = 0
          for (let k = 0; k < 4; k++) {
            value += across.weight[i * 4 + k] * grid[row * columns + across.index[i * 4 + k]]
          }
          half[row * width + i] = value
        }
      }
      let target = hour * width * height * 4 + channel
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++, target += 4) {
          let value = 0
          for (let k = 0; k < 4; k++) {
            value += down.weight[j * 4 + k] * half[down.index[j * 4 + k] * width + i]
          }
          data[target] = Math.max(0, value)
        }
      }
    }
  })
  return { bounds, width, height, data }
}

/** Catmull-Rom weights: a smooth curve that still passes through every forecast value. */
function weights(size: number, count: number, position: (i: number) => number) {
  const index = new Uint16Array(size * 4)
  const weight = new Float32Array(size * 4)
  for (let i = 0; i < size; i++) {
    const at = Math.min(Math.max(position(i), 0), count - 1)
    const base = Math.floor(at)
    const t = at - base
    const curve = [
      ((2 - t) * t - 1) * t,
      (3 * t - 5) * t * t + 2,
      ((4 - 3 * t) * t + 1) * t,
      (t - 1) * t * t,
    ]
    for (let k = 0; k < 4; k++) {
      index[i * 4 + k] = Math.min(Math.max(base + k - 1, 0), count - 1)
      weight[i * 4 + k] = curve[k] / 2
    }
  }
  return { index, weight }
}

/** Squares off the corridor have no forecast. Each takes the average of its known neighbours. */
function fillOrder(cells: number[], rows: number, columns: number) {
  const known = new Set(cells)
  const order: { cell: number; from: number[] }[] = []
  while (known.size < rows * columns) {
    const ring: typeof order = []
    for (let cell = 0; cell < rows * columns; cell++) {
      if (known.has(cell)) continue
      const from = neighbours(cell, rows, columns).filter((near) => known.has(near))
      if (from.length) ring.push({ cell, from })
    }
    ring.forEach(({ cell }) => known.add(cell))
    order.push(...ring)
  }
  return order
}

function neighbours(cell: number, rows: number, columns: number) {
  const row = Math.floor(cell / columns)
  const column = cell % columns
  const found: number[] = []
  for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
    for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c++) {
      if (r !== row || c !== column) found.push(r * columns + c)
    }
  }
  return found
}

/** A soft-edged band about 45 miles to each side of every route. */
export function drawCorridor(routes: Route[], { x0, x1, y0, y1 }: Bounds) {
  const canvas = document.createElement('canvas')
  const scale = 512 / Math.max(x1 - x0, y1 - y0)
  canvas.width = Math.max(1, Math.round((x1 - x0) * scale))
  canvas.height = Math.max(1, Math.round((y1 - y0) * scale))
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.fillStyle = '#000'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.lineCap = pen.lineJoin = 'round'

  const latitude = latitudeOf((y0 + y1) / 2)
  const earthMiles = 24_901 * Math.cos((latitude * Math.PI) / 180)
  const fullWidth = ((2 * HALF_WIDTH_MILES) / earthMiles) * scale
  const paths = routes.map((route) => {
    const path = new Path2D()
    route.segments
      .flatMap((segment) => segment.line)
      .forEach(([lon, lat]) =>
        path.lineTo((mercatorX(lon) - x0) * scale, (mercatorY(lat) - y0) * scale),
      )
    return path
  })
  const steps = 16
  for (let i = 1; i <= steps; i++) {
    const level = Math.round((255 * i) / steps)
    pen.strokeStyle = `rgb(${level} ${level} ${level})`
    pen.lineWidth = fullWidth * (1 - 0.4 * (i / steps))
    paths.forEach((path) => pen.stroke(path))
  }
  return canvas
}
