import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { pounds, shortTime } from '../lib/format'
import type { Checkpoint } from '../lib/types'
import { RiskChip } from '../ui/RiskChip'
import { WeatherFacts } from '../ui/WeatherFacts'

/** What the map popup says about one checkpoint. */
export function CheckpointCard({ checkpoint }: { checkpoint: Checkpoint }) {
  const { mile, near, eta, risk, weather, load_rule } = checkpoint
  return (
    <Box sx={{ minWidth: 190 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
        <Typography variant="body2" sx={{ fontWeight: 650 }}>
          Mile {Math.round(mile)}
        </Typography>
        <RiskChip risk={risk} />
      </Box>
      {near && (
        <Typography variant="caption" component="p" color="textSecondary">
          near {near}
        </Typography>
      )}
      <Typography variant="body2" sx={{ mt: 0.75 }}>
        Arrives {shortTime(eta)}
      </Typography>
      <Typography variant="caption" component="div" color="textSecondary" sx={{ mt: 0.25 }}>
        <WeatherFacts checkpoint={checkpoint} />
        {weather?.gust_mph != null && <div>Gusts to {Math.round(weather.gust_mph)} mph</div>}
        {load_rule && <div>Raised by the load: over {pounds(risk === 4 ? 30_000 : 40_000)}</div>}
      </Typography>
    </Box>
  )
}
