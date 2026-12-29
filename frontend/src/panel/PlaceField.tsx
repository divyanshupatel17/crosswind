import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useDeferredValue, useEffect, useState } from 'react'
import { searchPlaces } from '../lib/api'
import type { Place } from '../lib/types'

interface Props {
  label: string
  value: Place | null
  onChange: (place: Place | null) => void
  error?: string
}

export function PlaceField({ label, value, onChange, error }: Props) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const typed = useDebounced(useDeferredValue(text.trim()), 150)
  const enabled = open && typed.length > 1 && typed !== value?.label
  const { data, isFetching } = useQuery({
    queryKey: ['places', typed.toLowerCase()],
    queryFn: ({ signal }) => searchPlaces(typed, signal),
    placeholderData: keepPreviousData,
    enabled,
  })

  return (
    <Autocomplete
      size="small"
      fullWidth
      autoHighlight
      forcePopupIcon={false}
      open={open && typed.length > 1}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      options={enabled ? (data ?? []) : []}
      loading={isFetching}
      noOptionsText="No place found. Try a city and state."
      value={value}
      onChange={(_, place) => onChange(place)}
      onInputChange={(_, input) => setText(input)}
      // The server already matched the text, also by address.
      filterOptions={(places) => places}
      getOptionLabel={(place) => place.label}
      getOptionKey={(place) => `${place.label}${place.lat}${place.lon}`}
      isOptionEqualToValue={(a, b) => a.lat === b.lat && a.lon === b.lon}
      renderOption={({ key, ...props }, place) => (
        <Box component="li" key={key} {...props}>
          <Box>
            {place.label}
            {place.detail && (
              <Box
                component="span"
                sx={{ display: 'block', fontSize: 13, color: 'text.secondary' }}
              >
                {place.detail}
              </Box>
            )}
          </Box>
        </Box>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder="City or address"
          error={Boolean(error)}
          helperText={error}
        />
      )}
    />
  )
}

function useDebounced<T>(value: T, delay: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}
