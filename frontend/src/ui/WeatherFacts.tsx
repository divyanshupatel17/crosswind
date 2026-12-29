import Box from '@mui/material/Box'
import type { Checkpoint } from '../lib/types'
import { RainIcon, SnowIcon, WindIcon } from './icons'

/** Wind always, rain and snow when there is any. The reading that set the risk is bold. */
export function WeatherFacts({ checkpoint }: { checkpoint: Checkpoint }) {
  const { weather, cause } = checkpoint
  if (!weather) return null
  const facts = [
    {
      name: 'wind' as const,
      Icon: WindIcon,
      text: `${Math.round(weather.wind_mph)} mph`,
      show: true,
    },
    {
      name: 'rain' as const,
      Icon: RainIcon,
      text: `${weather.rain_in_hr.toFixed(2)} in/hr`,
      show: weather.rain_in_hr >= 0.005,
    },
    {
      name: 'snow' as const,
      Icon: SnowIcon,
      text: `${weather.snow_in_hr.toFixed(2)} in/hr`,
      show: weather.snow_in_hr >= 0.005,
    },
  ]
  return (
    <Box component="span" sx={{ display: 'inline-flex', flexWrap: 'wrap', columnGap: 1.25 }}>
      {facts
        .filter((fact) => fact.show)
        .map(({ name, Icon, text }) => (
          <Box
            component="span"
            key={name}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              fontWeight: name === cause ? 700 : 400,
              color: name === cause ? 'text.primary' : 'inherit',
            }}
          >
            <Icon titleAccess={name} sx={{ fontSize: 15 }} />
            {text}
          </Box>
        ))}
    </Box>
  )
}
