import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { memo } from 'react'
import { duration, shortTime } from '../lib/format'
import { riskOf } from '../lib/risk'
import type { Checkpoint, Rest, Route } from '../lib/types'
import { RestIcon } from '../ui/icons'
import { RiskChip } from '../ui/RiskChip'
import { WeatherFacts } from '../ui/WeatherFacts'

interface Props {
  route: Route
  onFocus: (checkpoint: number) => void
}

export const CheckpointList = memo(function CheckpointList({ route, onFocus }: Props) {
  return (
    <Box component="ol" sx={{ m: 0, p: 0, listStyle: 'none' }}>
      {route.checkpoints.map((checkpoint, i) => {
        const previous = route.checkpoints[i - 1]?.mile ?? 0
        const before = route.rests.filter(({ mile }) => mile >= previous && mile < checkpoint.mile)
        return [
          ...before.map((stop) => <RestRow key={`rest-${stop.hours}`} rest={stop} />),
          <CheckpointRow
            key={checkpoint.mile}
            checkpoint={checkpoint}
            last={i === route.checkpoints.length - 1}
            onClick={() => onFocus(i)}
          />,
        ]
      })}
    </Box>
  )
})

const rail = (color: string, last = false) => ({
  position: 'relative',
  // Rows far off screen are not laid out, which keeps 10 mile lists light.
  contentVisibility: 'auto',
  containIntrinsicSize: 'auto 58px',
  pl: 3.25,
  '&::before': {
    content: '""',
    position: 'absolute',
    left: 8,
    top: 0,
    bottom: last ? 'calc(100% - 18px)' : 0,
    width: 4,
    bgcolor: color,
  },
})

interface RowProps {
  checkpoint: Checkpoint
  last: boolean
  onClick: () => void
}

function CheckpointRow({ checkpoint, last, onClick }: RowProps) {
  const { mile, near, eta, risk } = checkpoint
  return (
    <Box component="li" sx={rail(riskOf(risk).color, last)}>
      <Box
        sx={{
          position: 'absolute',
          left: 4,
          top: 14,
          width: 12,
          height: 12,
          borderRadius: '50%',
          bgcolor: 'background.paper',
          border: '2.5px solid',
          borderColor: 'primary.main',
        }}
      />
      <ButtonBase
        onClick={onClick}
        sx={{
          display: 'grid',
          gridTemplateColumns: '1fr auto',
          columnGap: 1.5,
          width: '100%',
          textAlign: 'left',
          px: 1,
          py: 1,
          borderRadius: '8px',
          '&:hover, &.Mui-focusVisible': { bgcolor: '#eef4f5' },
        }}
      >
        <Typography variant="body2" noWrap>
          <Box component="span" sx={{ fontWeight: 650 }}>
            Mile {Math.round(mile)}
          </Box>
          {near && (
            <Box component="span" sx={{ color: 'text.secondary' }}>
              {' '}
              near {near}
            </Box>
          )}
        </Typography>
        <Box sx={{ justifySelf: 'end' }}>
          <RiskChip risk={risk} />
        </Box>
        <Typography variant="caption" color="textSecondary">
          <WeatherFacts checkpoint={checkpoint} />
        </Typography>
        <Typography variant="caption" color="textSecondary" sx={{ justifySelf: 'end' }}>
          {shortTime(eta)}
        </Typography>
      </ButtonBase>
    </Box>
  )
}

function RestRow({ rest }: { rest: Rest }) {
  return (
    <Box component="li" sx={rail('#c3d0d4')}>
      <Typography
        variant="caption"
        component="p"
        sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.9 }}
      >
        <RestIcon sx={{ fontSize: 18 }} />
        Rest {duration(rest.minutes)}
        {rest.near && ` near ${rest.near}`}
      </Typography>
    </Box>
  )
}
