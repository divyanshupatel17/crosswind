import Box from '@mui/material/Box'
import { riskOf } from '../lib/risk'
import type { Risk } from '../lib/types'

/** A flat dot and the name, so the level never depends on color alone. */
export function RiskChip({ risk }: { risk: Risk | null }) {
  const { name, color, ink } = riskOf(risk)
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        color: ink,
        fontSize: '0.8125rem',
        fontWeight: 650,
        whiteSpace: 'nowrap',
      }}
    >
      <Box component="span" sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: color }} />
      {name}
    </Box>
  )
}
