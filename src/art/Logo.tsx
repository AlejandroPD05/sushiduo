import { Strokes } from './Label'
import { logoStrokes } from './compose'
import { ARROZ, PINO } from './palette'

const STROKES = logoStrokes()

export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" aria-hidden style={{ flex: 'none' }}>
      <rect x="-48" y="-48" width="96" height="96" rx="20" fill={ARROZ} stroke={PINO} strokeWidth="4" />
      <g transform="translate(1 2) scale(.82)">
        <Strokes strokes={STROKES} />
      </g>
    </svg>
  )
}
