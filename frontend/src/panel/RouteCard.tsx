import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { duration, miles, routeLetter, shortTime } from '../lib/format'
import { RISKS } from '../lib/risk'
import type { Route } from '../lib/types'
import { RiskStrip } from './RiskStrip'

interface Props {
  route: Route
  index: number
  recommended: boolean
  selected: boolean
  onSelect: () => void
}

export function RouteCard({ route, index, recommended, selected, onSelect }: Props) {
  const total = route.drive_minutes + route.rest_minutes
  const [, , high, severe, closed] = route.miles_by_risk
  return (
    <ButtonBase
      aria-pressed={selected}
      onClick={onSelect}
      sx={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        p: 1.75,
        borderRadius: '12px',
        bgcolor: 'background.paper',
        boxShadow: (theme) =>
          `inset 0 0 0 ${selected ? 2 : 1}px ${selected ? theme.palette.primary.main : theme.palette.divider}`,
        transition: 'box-shadow 160ms ease, background-color 160ms ease',
        '&:hover': { bgcolor: selected ? undefined : '#f7fafa' },
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'primary.light' },
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5 }}>
        <Typography variant="h3" component="span">
          Route {routeLetter(index)}
          {recommended && (
            <Box
              component="span"
              sx={{
                ml: 1,
                px: 0.9,
                py: 0.3,
                borderRadius: '6px',
                fontSize: '0.75rem',
                color: 'primary.contrastText',
                bgcolor: 'primary.main',
              }}
            >
              Recommended
            </Box>
          )}
        </Typography>
        <Typography variant="h3" component="span" sx={{ whiteSpace: 'nowrap' }}>
          {duration(total)}
        </Typography>
      </Box>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 1.5,
          mt: 0.25,
          mb: 1.25,
          color: 'text.secondary',
        }}
      >
        <Typography variant="caption" noWrap>
          {[route.via && `via ${route.via}`, miles(route.distance_miles)]
            .filter(Boolean)
            .join(', ')}
        </Typography>
        <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>
          Arrives {shortTime(route.arrive)}
        </Typography>
      </Box>

      <RiskStrip route={route} />

      <Box
        component="dl"
        sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, auto)', gap: 1, m: 0, mt: 1.25 }}
      >
        <Fact
          label="No Travel"
          value={miles(closed)}
          ink={closed >= 0.5 ? RISKS[4].ink : undefined}
        />
        <Fact label="Severe" value={miles(severe)} ink={severe >= 0.5 ? RISKS[3].ink : undefined} />
        <Fact label="High" value={miles(high)} ink={high >= 0.5 ? RISKS[2].ink : undefined} />
        <Fact label="Average risk" value={`${route.average_risk.toFixed(1)} of 4`} />
      </Box>
      {route.rest_minutes > 0 && (
        <Typography variant="caption" component="p" color="textSecondary" sx={{ mt: 1 }}>
          {duration(route.drive_minutes)} driving, {duration(route.rest_minutes)} rest
        </Typography>
      )}
      {route.unknown_miles >= 0.5 && (
        <Typography variant="caption" component="p" color="error" sx={{ mt: 1 }}>
          No forecast for {miles(route.unknown_miles)}
        </Typography>
      )}
    </ButtonBase>
  )
}

function Fact({ label, value, ink }: { label: string; value: string; ink?: string }) {
  return (
    <div>
      <Typography component="dt" variant="caption" color="textSecondary">
        {label}
      </Typography>
      <Typography
        component="dd"
        variant="body2"
        sx={{ m: 0, fontWeight: ink ? 700 : 500, color: ink }}
      >
        {value}
      </Typography>
    </div>
  )
}
