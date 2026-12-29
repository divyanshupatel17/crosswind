import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { dateOnly, longTime, pounds } from '../lib/format'
import type { Plan, Trip } from '../lib/types'
import { EditIcon } from '../ui/icons'

interface Props {
  trip: Trip
  plan?: Plan
  onEdit: () => void
}

/** The search in two lines, so the results get the room. */
export function TripSummary({ trip, plan, onEdit }: Props) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="h3" component="p" noWrap>
          {trip.origin.label} to {trip.destination.label}
        </Typography>
        <Typography variant="caption" color="textSecondary">
          {longTime(plan?.depart ?? { iso: trip.depart, zone: '' }).trim()}, {pounds(trip.load)}{' '}
          load
        </Typography>
        {plan?.past_weather && (
          <Typography variant="caption" component="p" color="textSecondary">
            Weather records from {dateOnly(plan.depart.iso)}
          </Typography>
        )}
      </Box>
      <Button size="small" startIcon={<EditIcon />} onClick={onEdit}>
        Edit
      </Button>
    </Box>
  )
}
