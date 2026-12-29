import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Slider from '@mui/material/Slider'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { memo, useEffect, useRef, useState } from 'react'
import { miles, timeAfter } from '../lib/format'
import { legendBands, RISKS, UNITS } from '../lib/risk'
import type { Timeline } from '../lib/timeline'
import type { Plan } from '../lib/types'
import { PauseIcon, PlayIcon } from '../ui/icons'
import { type Metric, METRICS } from './heatmapLayer'

const LAST_HOUR = 48
const HOURS_PER_SECOND = 3
const MARKS = [0, 12, 24, 36, 48].map((value) => ({
  value,
  label: value ? `+${value} h` : 'Start',
}))

const NAMES: Record<Metric, string> = { risk: 'Risk', wind: 'Wind', rain: 'Rain', snow: 'Snow' }

interface Props {
  plan: Plan
  timeline: Timeline
  /** Moves the map. Called on every frame while playing. */
  onHour: (hour: number) => void
  metric: Metric
  onMetric: (metric: Metric) => void
}

export function TimeBar({ plan, timeline, onHour, metric, onMetric }: Props) {
  const [hour, setHour] = useState(0)
  const [playing, setPlaying] = useState(false)
  const current = useRef(0)
  const move = useRef(onHour)
  useEffect(() => {
    move.current = onHour
  })

  const goTo = (next: number) => {
    current.current = next
    setHour(next)
    onHour(next)
  }

  // A new departure starts the forecast from its first hour.
  useEffect(() => move.current(0), [])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    let before = performance.now()
    let shown = before
    const step = (now: number) => {
      const next = Math.min(LAST_HOUR, current.current + ((now - before) / 1000) * HOURS_PER_SECOND)
      before = now
      current.current = next
      move.current(next)
      // The map moves on every frame. The text and slider follow about 12 times a second.
      if (now - shown > 80 || next >= LAST_HOUR) {
        shown = now
        setHour(next)
      }
      if (next >= LAST_HOUR) setPlaying(false)
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const play = () => {
    if (!playing && current.current >= LAST_HOUR) goTo(0)
    setPlaying(!playing)
  }

  const arrived = hour >= timeline.hours

  return (
    <Paper
      elevation={3}
      component="section"
      aria-label="Weather forecast over time"
      sx={{
        position: 'absolute',
        left: { xs: 8, md: 24 },
        right: { xs: 8, md: 24 },
        bottom: { xs: 30, md: 36 },
        maxWidth: 820,
        mx: 'auto',
        px: { xs: 1.5, md: 2.5 },
        pt: 1.5,
        pb: 1.25,
        borderRadius: '14px',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, minWidth: 190 }}>
          <Typography variant="h3" component="p">
            {timeAfter(plan.depart, hour)}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            {arrived
              ? 'Truck has arrived'
              : `Truck at mile ${miles(timeline.mileAt(hour)).replace(' mi', '')}`}
          </Typography>
        </Box>
        <MetricPicker metric={metric} onMetric={onMetric} />
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2.5, mt: 1 }}>
        <IconButton
          onClick={play}
          aria-label={playing ? 'Pause the forecast' : 'Play the forecast'}
          sx={{
            color: 'primary.contrastText',
            bgcolor: 'primary.main',
            '&:hover': { bgcolor: 'primary.light' },
          }}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </IconButton>
        <Slider
          value={hour}
          min={0}
          max={LAST_HOUR}
          step={0.25}
          marks={MARKS}
          onChange={(_, value) => {
            setPlaying(false)
            goTo(value as number)
          }}
          aria-label="Hours after departure"
          getAriaValueText={(value) => timeAfter(plan.depart, value)}
          sx={{
            mt: 0.75,
            mr: 2.5,
            mb: 3.25,
            // Eased only while playing. Otherwise the thumb must stay under the finger.
            '& .MuiSlider-thumb, & .MuiSlider-track': {
              transition: playing ? 'left 90ms linear, width 90ms linear' : 'none',
            },
            '& .MuiSlider-markLabel': { fontSize: '0.75rem', color: 'text.secondary' },
          }}
        />
      </Box>

      <Legend plan={plan} metric={metric} />
    </Paper>
  )
}

// These two do not change while the forecast plays, so they skip those renders.
const MetricPicker = memo(function MetricPicker({
  metric,
  onMetric,
}: Pick<Props, 'metric' | 'onMetric'>) {
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={metric}
      onChange={(_, value: Metric | null) => value && onMetric(value)}
      aria-label="What the heatmap shows"
    >
      {METRICS.map((name) => (
        <ToggleButton key={name} value={name}>
          {NAMES[name]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
})

const Legend = memo(function Legend({ plan, metric }: Pick<Props, 'plan' | 'metric'>) {
  const bands =
    metric === 'risk'
      ? RISKS.map((risk, i) => ({ label: risk.name, risk: i }))
      : legendBands(plan.heatmap, metric)

  return (
    <Box component="ul" aria-label="Legend" sx={{ display: 'flex', gap: '2px', m: 0, p: 0 }}>
      {bands.map(({ label, risk }) => (
        <Box component="li" key={label} sx={{ flex: 1, listStyle: 'none', textAlign: 'center' }}>
          <Box sx={{ height: 6, borderRadius: '3px', bgcolor: RISKS[risk].color }} />
          <Typography variant="caption" color="textSecondary" sx={{ fontSize: '0.75rem' }}>
            {label}
          </Typography>
        </Box>
      ))}
      {metric !== 'risk' && (
        <Typography
          component="li"
          variant="caption"
          color="textSecondary"
          sx={{ listStyle: 'none', fontSize: '0.75rem', pl: 0.75, alignSelf: 'flex-end' }}
        >
          {UNITS[metric]}
        </Typography>
      )}
    </Box>
  )
})
