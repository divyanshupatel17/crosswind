import Box from '@mui/material/Box'
import { riskOf } from '../lib/risk'
import type { Route } from '../lib/types'

/** The whole trip from start to end, colored by risk. */
export function RiskStrip({ route }: { route: Route }) {
  const { checkpoints, distance_miles } = route
  const edges = checkpoints.map((point, i) => (i ? (checkpoints[i - 1].mile + point.mile) / 2 : 0))
  const stops = checkpoints.flatMap(({ risk }, i) => {
    const percent = (mile: number) => `${((mile / distance_miles) * 100).toFixed(2)}%`
    const { color } = riskOf(risk)
    return [`${color} ${percent(edges[i])}`, `${color} ${percent(edges[i + 1] ?? distance_miles)}`]
  })
  return (
    <Box
      aria-hidden
      sx={{
        height: 8,
        borderRadius: '4px',
        backgroundImage: `linear-gradient(to right, ${stops.join(', ')})`,
      }}
    />
  )
}
