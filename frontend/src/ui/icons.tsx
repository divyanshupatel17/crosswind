import SvgIcon, { type SvgIconProps } from '@mui/material/SvgIcon'

const icon = (path: string) =>
  function Icon(props: SvgIconProps) {
    return (
      <SvgIcon {...props}>
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </SvgIcon>
    )
  }

export const SwapIcon = icon('M8 4v15m0 0-4-4m4 4 4-4M16 20V5m0 0-4 4m4-4 4 4')
export const EditIcon = icon('M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4')
export const PlayIcon = icon('M8 5.5v13l10.5-6.5L8 5.5Z')
export const PauseIcon = icon('M8 5.5v13M16 5.5v13')
export const WindIcon = icon('M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7')
export const RainIcon = icon(
  'M7 14a4 4 0 0 1 .5-8 5 5 0 0 1 9.6 1.3A3.5 3.5 0 0 1 17 14M8 18l-1 2m5-4-1.5 4M16 18l-1 2',
)
export const SnowIcon = icon(
  'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5',
)
export const RestIcon = icon(
  'M3 18V7m0 8h18v3M21 15v-2a3 3 0 0 0-3-3h-7v5M7 12.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z',
)
export const ClockIcon = icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3.5 2')

/** Two gusts of wind passing: the Crosswind mark. */
export const BrandIcon = icon('M3 8.5h11.5a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17.5h7')
