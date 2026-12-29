import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import Link from '@mui/material/Link'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { type FormEvent, useState } from 'react'
import { ApiError } from '../lib/api'
import { defaultDeparture } from '../lib/format'
import type { Interval, Place, Trip } from '../lib/types'
import { SwapIcon } from '../ui/icons'
import { EXAMPLES } from './examples'
import { IntervalPicker } from './IntervalPicker'
import { PlaceField } from './PlaceField'

const MAX_LOAD = 80_000

interface Props {
  trip: Trip | null
  loading: boolean
  error: ApiError | null
  onSubmit: (trip: Trip) => void
}

export function TripForm({ trip, loading, error, onSubmit }: Props) {
  const [origin, setOrigin] = useState<Place | null>(trip?.origin ?? null)
  const [destination, setDestination] = useState<Place | null>(trip?.destination ?? null)
  const [depart, setDepart] = useState(trip?.depart ?? defaultDeparture())
  const [load, setLoad] = useState(String(trip?.load ?? 42_000))
  const [interval, setInterval] = useState<Interval>(trip?.interval ?? 25)
  const [rest, setRest] = useState(trip?.rest ?? true)
  const [checked, setChecked] = useState(false)

  const pounds = Number(load)
  const problems = {
    origin: origin ? undefined : 'Pick a starting place from the list.',
    destination: destination ? undefined : 'Pick a destination from the list.',
    depart: depart ? undefined : 'Enter a date and time.',
    load:
      load.trim() && Number.isInteger(pounds) && pounds >= 0 && pounds <= MAX_LOAD
        ? undefined
        : `Enter 0 to ${MAX_LOAD.toLocaleString('en-US')} lb.`,
  }
  const problem = (field: keyof typeof problems) =>
    (checked ? problems[field] : undefined) ?? (error?.field === field ? error.message : undefined)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setChecked(true)
    if (Object.values(problems).some(Boolean)) return
    onSubmit({
      origin: origin!,
      destination: destination!,
      depart,
      load: pounds,
      interval,
      rest,
    })
  }

  return (
    <Box
      component="form"
      noValidate
      onSubmit={submit}
      sx={{
        display: 'grid',
        gap: 2,
        gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)',
        '& .MuiFormHelperText-root': { mx: 0.5 },
      }}
    >
      <Box sx={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box sx={{ flex: 1, display: 'grid', gap: 1.5 }}>
          <PlaceField
            label="Origin"
            value={origin}
            onChange={setOrigin}
            error={problem('origin')}
          />
          <PlaceField
            label="Destination"
            value={destination}
            onChange={setDestination}
            error={problem('destination')}
          />
        </Box>
        <Tooltip title="Swap origin and destination">
          <IconButton
            aria-label="Swap origin and destination"
            onClick={() => {
              setOrigin(destination)
              setDestination(origin)
            }}
          >
            <SwapIcon />
          </IconButton>
        </Tooltip>
      </Box>

      <TextField
        sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}
        size="small"
        type="datetime-local"
        label="Departure"
        value={depart}
        onChange={(event) => setDepart(event.target.value)}
        error={Boolean(problem('depart'))}
        helperText={problem('depart') ?? 'Local time at the origin'}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <TextField
        sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}
        size="small"
        label="Load weight"
        value={load}
        onChange={(event) => setLoad(event.target.value.replace(/[^\d]/g, ''))}
        error={Boolean(problem('load'))}
        helperText={problem('load') ?? loadNote(pounds)}
        slotProps={{
          htmlInput: { inputMode: 'numeric' },
          input: { endAdornment: <InputAdornment position="end">lb</InputAdornment> },
        }}
      />

      <Box
        sx={{
          gridColumn: '1 / -1',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Typography variant="body2">Check the weather every</Typography>
        <IntervalPicker value={interval} onChange={setInterval} />
      </Box>
      <FormControlLabel
        sx={{ gridColumn: '1 / -1', mx: 0, justifyContent: 'space-between' }}
        labelPlacement="start"
        control={<Switch checked={rest} onChange={(_, on) => setRest(on)} />}
        label={
          <Typography variant="body2">
            Add legal rest stops
            <Typography
              component="span"
              variant="caption"
              color="textSecondary"
              sx={{ display: 'block' }}
            >
              30 min after 8 h of driving, 10 h after 11 h
            </Typography>
          </Typography>
        }
      />
      <Button
        type="submit"
        variant="contained"
        size="large"
        loading={loading}
        sx={{ gridColumn: '1 / -1' }}
      >
        Find the safest route
      </Button>

      {!trip && (
        <Box sx={{ gridColumn: '1 / -1', mt: 1 }}>
          <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
            Or open an example
          </Typography>
          <Box sx={{ display: 'grid', gap: 1 }}>
            {EXAMPLES.map(({ name, note, trip: build }) => (
              <Button
                key={name}
                variant="outlined"
                onClick={() => onSubmit(build())}
                sx={{
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  columnGap: 1,
                  px: 1.5,
                  borderColor: 'divider',
                  textAlign: 'left',
                }}
              >
                {name}
                <Typography variant="caption" color="textSecondary">
                  {note}
                </Typography>
              </Button>
            ))}
          </Box>
          <Typography variant="caption" color="textSecondary" component="p" sx={{ mt: 2 }}>
            Built by <Link href="https://divyanshupatel.com">Divyanshu Patel</Link>.{' '}
            <Link href="https://github.com/divyanshupatel17/crosswind">Source on GitHub</Link>
          </Typography>
        </Box>
      )}
    </Box>
  )
}

/** Tells the driver which load rule is in force before they search. */
function loadNote(pounds: number) {
  if (pounds > 40_000) return '35+ mph wind is Severe'
  if (pounds > 30_000) return '45+ mph wind is No Travel'
  return '55+ mph wind is No Travel'
}
