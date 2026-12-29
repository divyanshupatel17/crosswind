import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import { type Interval, INTERVALS } from '../lib/types'

interface Props {
  value: Interval
  onChange: (interval: Interval) => void
}

export function IntervalPicker({ value, onChange }: Props) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      onChange={(_, next: Interval | null) => next && onChange(next)}
      aria-label="Miles between weather checks"
    >
      {INTERVALS.map((miles) => (
        <ToggleButton key={miles} value={miles}>
          {miles} mi
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}
