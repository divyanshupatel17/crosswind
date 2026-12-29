import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Fade from '@mui/material/Fade'
import Skeleton from '@mui/material/Skeleton'
import Typography from '@mui/material/Typography'
import { routeLetter } from '../lib/format'
import type { Interval, Plan } from '../lib/types'
import { CheckpointList } from './CheckpointList'
import { IntervalPicker } from './IntervalPicker'
import { Recommendation } from './Recommendation'
import { RouteCard } from './RouteCard'

interface Props {
  plan: Plan
  /** True while a changed search loads and the old answer is still on screen. */
  stale: boolean
  selected: number
  onSelect: (route: number) => void
  onFocus: (checkpoint: number) => void
  interval: Interval
  onInterval: (interval: Interval) => void
  onDepartLater: (iso: string) => void
}

export function Results(props: Props) {
  const { plan, stale, selected, onSelect, onFocus, interval, onInterval, onDepartLater } = props
  return (
    <Fade in timeout={250}>
      <Box sx={{ opacity: stale ? 0.55 : 1, transition: 'opacity 160ms ease' }}>
        <Recommendation plan={plan} onDepartLater={onDepartLater} />
        {plan.routes.length < 3 && (
          <Typography variant="caption" component="p" color="textSecondary" sx={{ mt: 1 }}>
            Only {plan.routes.length} different{' '}
            {plan.routes.length > 1 ? 'roads connect' : 'road connects'} these places.
          </Typography>
        )}
        <Typography variant="caption" component="p" color="textSecondary" sx={{ mt: 2 }}>
          Route colors show the risk at the time the truck gets there.
        </Typography>
        <Box role="group" aria-label="Routes" sx={{ display: 'grid', gap: 1.25, mt: 1 }}>
          {plan.routes.map((route, i) => (
            <RouteCard
              key={i}
              route={route}
              index={i}
              recommended={i === plan.recommendation.route}
              selected={i === selected}
              onSelect={() => onSelect(i)}
            />
          ))}
        </Box>
        {!plan.truck_routes && (
          <Alert severity="warning" sx={{ mt: 1.5 }}>
            These are car routes, because truck routing is not available for this trip right now.
            Check bridge heights and weight limits.
          </Alert>
        )}

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            mt: 3,
            mb: 1,
          }}
        >
          <Typography variant="h3" component="h2">
            Checkpoints on route {routeLetter(selected)}
          </Typography>
          <IntervalPicker value={interval} onChange={onInterval} />
        </Box>
        <CheckpointList route={plan.routes[selected]} onFocus={onFocus} />
      </Box>
    </Fade>
  )
}

export function ResultsLoading({ waiting }: { waiting: boolean }) {
  return (
    <Box role="status">
      <Typography variant="h2">Checking three routes</Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mt: 0.75, mb: 2 }}>
        {waiting
          ? 'The free weather service is at its limit for this minute. This search goes on by itself as soon as it is free again.'
          : 'Reading the forecast for each checkpoint at the hour the truck gets there.'}
      </Typography>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} variant="rounded" height={146} sx={{ mb: 1.25, borderRadius: '12px' }} />
      ))}
    </Box>
  )
}
