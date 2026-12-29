import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { duration, miles, routeLetter, shortTime } from '../lib/format'
import { REASONS } from '../lib/risk'
import type { LaterDeparture, Plan } from '../lib/types'

interface Props {
  plan: Plan
  onDepartLater: (iso: string) => void
}

export function Recommendation({ plan, onDepartLater }: Props) {
  const { route: index, decided_by, safe, minutes_over_fastest, later } = plan.recommendation
  const [, , high, severe] = plan.routes[index].miles_by_risk
  const letter = routeLetter(index)
  const cost = minutes_over_fastest
    ? `${duration(minutes_over_fastest)} longer than the fastest route.`
    : 'It is also the fastest.'
  const danger = [
    severe >= 0.5 && `${miles(severe)} Severe`,
    high >= 0.5 && `${miles(high)} High`,
  ].filter(Boolean)

  return (
    <Box aria-live="polite">
      <Typography variant="h2" sx={safe ? undefined : { color: 'error.main' }}>
        {safe ? `Take route ${letter}` : 'Do not leave at this time'}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mt: 0.75 }}>
        {safe ? (
          <>
            {REASONS[decided_by]}
            {decided_by === 'travel_time' && !danger.length
              ? ', with no High or Severe weather on the way.'
              : `. ${cost}`}
            {danger.length > 0 && ` It still has ${danger.join(' and ')}.`}
          </>
        ) : (
          `Every route crosses No Travel weather. Route ${letter} has the least of it.`
        )}
      </Typography>
      {later && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            mt: 1.75,
            pl: 1.75,
            pr: 1,
            py: 1,
            borderRadius: '12px',
            bgcolor: '#e6f0f2',
          }}
        >
          <Typography variant="body2" sx={{ flex: 1 }}>
            Leave {later.delay_hours} h later, {shortTime(later.depart)}: {remaining(later)}
          </Typography>
          <Button
            size="small"
            onClick={() => onDepartLater(later.depart.iso.slice(0, 16))}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Use this time
          </Button>
        </Box>
      )}
    </Box>
  )
}

function remaining({ no_travel_miles, severe_miles, high_miles }: LaterDeparture) {
  const left = [
    no_travel_miles && `${miles(no_travel_miles)} No Travel`,
    severe_miles && `${miles(severe_miles)} Severe`,
    high_miles && `${miles(high_miles)} High`,
  ].filter(Boolean)
  return left.length ? `down to ${left.join(', ')}.` : 'no High or Severe weather.'
}
