import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { type ApiError, fetchPlan } from './lib/api'
import { tripFromUrl, tripToUrl } from './lib/tripUrl'
import type { Plan, Trip } from './lib/types'
import { Results, ResultsLoading } from './panel/Results'
import { TripForm } from './panel/TripForm'
import { TripSummary } from './panel/TripSummary'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { BrandIcon } from './ui/icons'

const MapView = lazy(() => import('./map/MapView'))

export function App() {
  const [trip, setTrip] = useTripInUrl()
  const [editing, setEditing] = useState(!trip)
  const [picked, setPicked] = useState<{ plan: Plan; route: number }>()
  const [focus, setFocus] = useState<number | null>(null)

  const { data, error, failureReason, isFetching, isPlaceholderData, refetch } = useQuery<
    Plan,
    ApiError
  >({
    queryKey: ['plan', trip],
    queryFn: ({ signal }) => fetchPlan(trip!, signal),
    enabled: Boolean(trip),
    // Only errors that name a wait are worth repeating: a stuck connection, or the free
    // weather service reaching its limit per minute.
    retry: (failures, { retryAfter }) => failures < 2 && retryAfter !== undefined,
    retryDelay: (_, { retryAfter = 0 }) => retryAfter * 1000,
    // Changing the load or interval keeps the old answer visible until the new one is in.
    placeholderData: (previous, query) =>
      samePlaces(query?.queryKey[1] as Trip | undefined, trip) ? previous : undefined,
  })
  const plan = error ? undefined : data

  // A picked route belongs to one plan. A new plan starts on its recommendation.
  const selected = plan ? (picked?.plan === plan ? picked.route : plan.recommendation.route) : 0
  const select = useCallback(
    (route: number) => {
      if (plan) setPicked({ plan, route })
      setFocus(null)
    },
    [plan],
  )

  const search = (next: Trip) => {
    setTrip(next)
    setEditing(false)
    setFocus(null)
  }
  const showForm = editing || !trip || Boolean(error?.field)
  const ends = useMemo(
    () => trip && ([trip.origin, trip.destination] as [Trip['origin'], Trip['destination']]),
    [trip],
  )

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '432px minmax(0, 1fr)' },
        gridTemplateRows: { xs: 'auto', md: 'auto minmax(0, 1fr)' },
        gridTemplateAreas: { xs: '"trip" "map" "results"', md: '"trip map" "results map"' },
        height: { md: '100dvh' },
        bgcolor: 'background.paper',
      }}
    >
      <Box
        component="header"
        sx={{
          gridArea: 'trip',
          px: 2.5,
          pt: 2,
          pb: 2,
          borderBottom: trip ? '1px solid' : 0,
          borderColor: 'divider',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <BrandIcon sx={{ color: 'primary.main', fontSize: 28 }} />
          <Typography variant="h1">Crosswind</Typography>
          <Typography variant="caption" color="textSecondary" sx={{ ml: 'auto' }}>
            Weather-aware truck routing
          </Typography>
        </Box>
        {showForm ? (
          <TripForm
            key={trip ? tripToUrl(trip) : 'new'}
            trip={trip}
            loading={isFetching}
            error={error}
            onSubmit={search}
          />
        ) : (
          <TripSummary
            trip={trip}
            plan={isPlaceholderData ? undefined : plan}
            onEdit={() => setEditing(true)}
          />
        )}
      </Box>

      <Box
        component="main"
        sx={{
          gridArea: 'map',
          position: 'relative',
          height: { xs: trip ? '76dvh' : '46dvh', md: 'auto' },
          bgcolor: 'background.default',
        }}
      >
        <ErrorBoundary
          fallback={
            <Alert severity="warning" sx={{ m: 2 }}>
              The map could not start. It needs a browser with WebGL 2. The route results still
              work.
            </Alert>
          }
        >
          <Suspense>
            <MapView
              plan={plan}
              ends={ends ?? undefined}
              selected={selected}
              onSelect={select}
              focus={focus}
              onFocus={setFocus}
            />
          </Suspense>
        </ErrorBoundary>
      </Box>

      <Box
        sx={{
          gridArea: 'results',
          overflowY: 'auto',
          px: 2.5,
          py: trip ? 2.5 : 0,
          scrollbarGutter: 'stable',
        }}
      >
        {trip && error && !error.field && (
          <Alert
            severity="error"
            action={
              <Button
                color="inherit"
                size="small"
                sx={{ whiteSpace: 'nowrap' }}
                onClick={() => refetch()}
              >
                Try again
              </Button>
            }
          >
            {error.message}
          </Alert>
        )}
        {trip && !plan && isFetching && (
          <ResultsLoading waiting={Boolean(failureReason?.retryAfter)} />
        )}
        {trip && plan && (
          <Results
            plan={plan}
            stale={isPlaceholderData}
            selected={selected}
            onSelect={select}
            onFocus={setFocus}
            interval={trip.interval}
            onInterval={(interval) => search({ ...trip, interval })}
            onDepartLater={(depart) => search({ ...trip, depart })}
          />
        )}
      </Box>
    </Box>
  )
}

const samePlaces = (a: Trip | null | undefined, b: Trip | null) =>
  a?.origin.lat === b?.origin.lat &&
  a?.origin.lon === b?.origin.lon &&
  a?.destination.lat === b?.destination.lat &&
  a?.destination.lon === b?.destination.lon

/** The current trip, kept in the address bar so Back, reload and sharing work. */
function useTripInUrl() {
  const [trip, setTrip] = useState(() => tripFromUrl(window.location.search))
  useEffect(() => {
    const onBack = () => setTrip(tripFromUrl(window.location.search))
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [])
  const update = useCallback((next: Trip) => {
    window.history.pushState(null, '', tripToUrl(next))
    setTrip(next)
  }, [])
  return [trip, update] as const
}
