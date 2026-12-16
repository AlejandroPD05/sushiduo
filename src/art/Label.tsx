import { memo } from 'react'
import { LABEL_H, LABEL_W, type LabelArt, type Stroke } from './compose'
import { shrink } from './drawLabel'

const transform = ({ x = 0, y = 0, scale = 1, rotate = 0 }: Stroke) =>
  `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rotate.toFixed(1)}) scale(${scale.toFixed(3)})`

export function Strokes({ strokes }: { strokes: Stroke[] }) {
  return strokes.map((stroke, i) =>
    stroke.d ? (
      <path
        key={i}
        d={stroke.d}
        transform={transform(stroke)}
        fill={stroke.fill ?? 'none'}
        stroke={stroke.stroke}
        strokeWidth={stroke.width}
        strokeLinejoin="round"
      />
    ) : null,
  )
}

export const LabelSvg = memo(function LabelSvg({ art, title, className }: { art: LabelArt; title?: string; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${LABEL_W} ${LABEL_H}`}
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <Strokes strokes={art.strokes} />
      {art.letters.map((letter, i) => (
        <text
          key={i}
          x={letter.x}
          y={letter.y}
          fill={letter.fill}
          textAnchor={letter.anchor}
          fontFamily={letter.display ? 'var(--display)' : 'var(--body)'}
          fontWeight={letter.display ? 400 : 700}
          fontSize={shrink(letter.text, letter.size, letter.maxWidth, letter.display)}
        >
          {letter.text}
        </text>
      ))}
    </svg>
  )
})
