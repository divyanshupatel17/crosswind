import 'maplibre-gl/dist/maplibre-gl.css'
import Box from '@mui/material/Box'
import { LngLatBounds, Map, Marker, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { duration, routeLetter } from '../lib/format'
import { buildTimeline } from '../lib/timeline'
import type { Place, Plan } from '../lib/types'
import { CheckpointCard } from '../panel/CheckpointCard'
import { HEATMAP_ID, HeatmapLayer, type Metric } from './heatmapLayer'
import {
  CHECKPOINT_LAYER,
  firstLabel,
  labelPosition,
  ROUTE_HIT,
  selectRoute,
  showRoutes,
} from './layers'
import { mapStyles } from './mapStyles'
import { TimeBar } from './TimeBar'

setWorkerUrl(workerUrl)

const STYLE = 'https://tiles.openfreemap.org/styles/positron'
const USA: [number, number, number, number] = [-124, 25, -67, 49]

interface Props {
  plan?: Plan
  ends?: [Place, Place]
  selected: number
  onSelect: (route: number) => void
  /** The checkpoint of the selected route shown in the popup. */
  focus: number | null
  onFocus: (checkpoint: number | null) => void
}

export default function MapView({ plan, ends, selected, onSelect, focus, onFocus }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<Map>()
  const hour = useRef(0)
  const [metric, setMetric] = useState<Metric>('risk')
  const heatmap = useRef<HeatmapLayer>(null)
  const [popup] = useState(() => document.createElement('div'))

  // Map events are bound once, so they read the latest callbacks from here.
  const latest = useRef({ onSelect, onFocus })
  useEffect(() => {
    latest.current = { onSelect, onFocus }
  })

  useEffect(() => {
    const created = new Map({
      container: container.current!,
      style: STYLE,
      bounds: USA,
      fitBoundsOptions: { padding: 20 },
      minZoom: 2,
      maxZoom: 14,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
    })
    created.touchZoomRotate.disableRotation()
    created.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    // Not `load`: that one waits for every background tile before the routes may show.
    created.once('style.load', () => setMap(created))

    created.on('click', (event) => {
      const [dot] = created.getLayer(CHECKPOINT_LAYER)
        ? created.queryRenderedFeatures(around(event.point), { layers: [CHECKPOINT_LAYER] })
        : []
      if (dot) return latest.current.onFocus(dot.properties.index)
      const [line] = created.getLayer(ROUTE_HIT)
        ? created.queryRenderedFeatures(event.point, { layers: [ROUTE_HIT] })
        : []
      if (line) latest.current.onSelect(line.properties.route)
      latest.current.onFocus(null)
    })
    created.on('mousemove', CHECKPOINT_LAYER, (event) => {
      latest.current.onFocus(event.features![0].properties.index)
    })
    for (const layer of [ROUTE_HIT, CHECKPOINT_LAYER]) {
      created.on('mouseenter', layer, () => (created.getCanvas().style.cursor = 'pointer'))
      created.on('mouseleave', layer, () => (created.getCanvas().style.cursor = ''))
    }
    return () => created.remove()
  }, [])

  // Start and end pins, and the camera, follow the trip at once, before the routes arrive.
  useEffect(() => {
    if (!map || !ends) return
    const pins = ends.map((place, i) =>
      new Marker({ element: element('pin', i ? 'B' : 'A', place.label), anchor: 'center' })
        .setLngLat([place.lon, place.lat])
        .addTo(map),
    )
    return () => pins.forEach((pin) => pin.remove())
  }, [map, ends])

  useEffect(() => {
    if (!map || !ends) return
    const bounds = new LngLatBounds()
    ends.forEach((place) => bounds.extend([place.lon, place.lat]))
    plan?.routes.forEach((route) =>
      route.checkpoints.forEach((point) => bounds.extend([point.lon, point.lat])),
    )
    const small = map.getContainer().clientWidth < 600
    map.fitBounds(bounds, {
      padding: small
        ? { top: 48, right: 56, bottom: 250, left: 56 }
        : { top: 64, right: 72, bottom: 200, left: 64 },
      duration: 900,
    })
  }, [map, ends, plan])

  useEffect(() => {
    if (!map) return
    showRoutes(map, plan, plan?.recommendation.route ?? 0)
    if (!plan) return
    const layer = new HeatmapLayer(plan)
    heatmap.current = layer
    map.addLayer(layer, map.getLayer('other-casing') ? 'other-casing' : firstLabel(map))
    return () => {
      heatmap.current = null
      if (map.getLayer(HEATMAP_ID)) map.removeLayer(HEATMAP_ID)
    }
  }, [map, plan])

  useEffect(() => heatmap.current?.show(hour.current, metric), [map, plan, metric])

  useEffect(() => {
    if (map) selectRoute(map, selected)
  }, [map, plan, selected])

  useEffect(() => {
    if (!map || !plan) return
    const labels = plan.routes.map((route, i) => {
      const best = i === plan.recommendation.route
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'route-label'
      button.dataset.selected = String(i === selected)
      button.textContent = `${routeLetter(i)}  ${duration(route.drive_minutes + route.rest_minutes)}`
      button.ariaLabel = `Show route ${routeLetter(i)}${best ? ', recommended' : ''}`
      button.addEventListener('click', (event) => {
        event.stopPropagation()
        latest.current.onSelect(i)
      })
      return new Marker({ element: button, anchor: 'bottom', offset: [0, -10] })
        .setLngLat(labelPosition(plan.routes, i))
        .addTo(map)
    })
    return () => labels.forEach((label) => label.remove())
  }, [map, plan, selected])

  const route = plan?.routes[selected]
  const timeline = useMemo(() => route && buildTimeline(route), [route])
  const truck = useRef<Marker>(null)
  useEffect(() => {
    if (!map || !timeline) return
    const marker = new Marker({ element: element('truck', '', 'Truck position') })
      .setLngLat(timeline.positionAt(hour.current))
      .addTo(map)
    truck.current = marker
    return () => {
      truck.current = null
      marker.remove()
    }
  }, [map, timeline])

  // Called on every frame while playing, so it goes straight to the map without a React render.
  const showHour = useCallback(
    (next: number) => {
      hour.current = next
      heatmap.current?.show(next, metric)
      if (timeline) truck.current?.setLngLat(timeline.positionAt(next))
    },
    [timeline, metric],
  )

  const checkpoint = focus === null ? undefined : route?.checkpoints[focus]
  useEffect(() => {
    if (!map || !checkpoint) return
    const card = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 14,
      maxWidth: '300px',
    })
      .setLngLat([checkpoint.lon, checkpoint.lat])
      .setDOMContent(popup)
      .addTo(map)
    return () => {
      card.remove()
    }
  }, [map, checkpoint, popup])

  return (
    <Box sx={mapStyles}>
      <div ref={container} className="map" role="region" aria-label="Map of routes and weather" />
      {checkpoint && createPortal(<CheckpointCard checkpoint={checkpoint} />, popup)}
      {plan && timeline && (
        <TimeBar
          key={plan.depart.iso}
          plan={plan}
          timeline={timeline}
          onHour={showHour}
          metric={metric}
          onMetric={setMetric}
        />
      )}
    </Box>
  )
}

/** A finger-sized box around a tap. */
const around = ({ x, y }: { x: number; y: number }): [[number, number], [number, number]] => [
  [x - 8, y - 8],
  [x + 8, y + 8],
]

const TRUCK =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 6h12v10H2zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="17" r="2" fill="currentColor"/><circle cx="17" cy="17" r="2" fill="currentColor"/></svg>'

function element(kind: 'pin' | 'truck', text: string, label: string) {
  const node = document.createElement('div')
  node.className = `marker ${kind}`
  if (kind === 'truck') node.innerHTML = TRUCK
  else node.textContent = text
  node.role = 'img'
  node.ariaLabel = label
  return node
}
