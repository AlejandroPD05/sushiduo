import { memo, type ReactNode } from 'react'
import type { AvatarId } from '../../shared/types'

const INK = '#32113b'
const PAPER = '#fff6ee'
const SALMON = '#ff5c36'
const TAMAGO = '#ffc22e'
const NORI = '#0f5a48'
const GARI = '#ffc6c1'

export const AVATAR_NAMES: Record<AvatarId, string> = {
  nigiri: 'Nigiri de salmón',
  maki: 'Maki',
  ebi: 'Gamba',
  tamago: 'Tamago',
  onigiri: 'Onigiri',
  ikura: 'Ikura',
  temaki: 'Temaki',
  tako: 'Pulpo',
}

const Face = ({ x = 32, y = 40, gap = 7, ink = INK }: { x?: number; y?: number; gap?: number; ink?: string }) => (
  <g fill={ink}>
    <circle cx={x - gap} cy={y} r="2" />
    <circle cx={x + gap} cy={y} r="2" />
    <path d={`M${x - 3} ${y + 2.6}a3 3 0 0 0 6 0`} fill="none" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
  </g>
)

const key = { stroke: INK, strokeWidth: 2.2, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

const DRAWINGS: Record<AvatarId, { ground: string; art: ReactNode }> = {
  nigiri: {
    ground: TAMAGO,
    art: (
      <>
        <path d="M14 36h36v8a7 7 0 0 1-7 7H21a7 7 0 0 1-7-7z" fill={PAPER} {...key} />
        <path d="M9 34C11 20 22 15 33 15s20 5 22 18c.6 4-4 5-7 3-9-5-22-5-32 1-3 1.8-7.6.6-7-3z" fill={SALMON} {...key} />
        <path d="M20 21c2 3 2 6 0 10M30 17.500c2 4 2 8 0 12M41 18.500c2 3.5 2 7 .5 11" fill="none" stroke={PAPER} strokeWidth="2.4" strokeLinecap="round" />
        <Face y={42} />
      </>
    ),
  },
  maki: {
    ground: GARI,
    art: (
      <>
        <circle cx="32" cy="32" r="21" fill={NORI} {...key} />
        <circle cx="32" cy="32" r="15.5" fill={PAPER} />
        <path d="M32 18.500l5 4-2 5.500h-6l-2-5.500z" fill={SALMON} {...key} strokeWidth="1.8" />
        <Face y={35} gap={6} />
      </>
    ),
  },
  ebi: {
    ground: NORI,
    art: (
      <>
        <path d="M44 12c5-2 9 0 10 4-4 0-6 2-7 5M47 17c5 0 8 3 7 8-3-2-6-2-9 0" fill={SALMON} {...key} />
        <path d="M46 20C36 10 18 13 13 27c-4 12 3 25 17 25 6 0 9-5 6-9-3-3-8-1-11-4-4-4-1-10 5-11 7-1 11 2 14 0 4-2 4-5 2-8z" fill={PAPER} {...key} />
        <path d="M25 17.500l3 9M17 24l8 6M14 35l9-1M18 46l6-7" stroke={SALMON} strokeWidth="3" strokeLinecap="round" />
        <circle cx="29" cy="46" r="1.9" fill={INK} />
      </>
    ),
  },
  tamago: {
    ground: SALMON,
    art: (
      <>
        <path d="M15 38h34v7a6 6 0 0 1-6 6H21a6 6 0 0 1-6-6z" fill={PAPER} {...key} />
        <rect x="11" y="18" width="42" height="21" rx="7" fill={TAMAGO} {...key} />
        <path d="M27 17.500h10V51H27z" fill={INK} />
        <g fill={INK}>
          <circle cx="20" cy="29" r="2" />
          <circle cx="44" cy="29" r="2" />
        </g>
        <path d="M29.5 31a2.6 2.6 0 0 0 5 0" fill="none" stroke={PAPER} strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
  },
  onigiri: {
    ground: SALMON,
    art: (
      <>
        <path d="M32 11c5 0 8 3 11 8l10 18c4 7 0 14-8 14H19c-8 0-12-7-8-14l10-18c3-5 6-8 11-8z" fill={PAPER} {...key} />
        <path d="M22 40h20v11H22z" fill={NORI} {...key} />
        <Face y={30} gap={6.5} />
      </>
    ),
  },
  ikura: {
    ground: GARI,
    art: (
      <>
        {[[21, 22], [32, 18], [43, 22], [26, 27], [38, 27]].map(([cx, cy]) => (
          <g key={`${cx}`}>
            <circle cx={cx} cy={cy} r="7" fill={SALMON} {...key} />
            <circle cx={cx! - 2} cy={cy! - 2} r="1.7" fill={PAPER} />
          </g>
        ))}
        <path d="M12 29h40v15a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z" fill={INK} {...key} />
        <Face y={39} ink={PAPER} />
      </>
    ),
  },
  temaki: {
    ground: TAMAGO,
    art: (
      <>
        <path d="M22 25l-3-13M30 22l1-12" stroke={NORI} strokeWidth="5" strokeLinecap="round" />
        <path d="M37 12l9-1 3 12-10 5z" fill={SALMON} {...key} />
        <ellipse cx="32" cy="26" rx="17" ry="7" fill={PAPER} {...key} />
        <path d="M14 26c6 5 30 5 36 0L34 55c-1 1.8-3 1.8-4 0z" fill={NORI} {...key} />
        <Face y={36} gap={5.5} ink={PAPER} />
      </>
    ),
  },
  tako: {
    ground: NORI,
    art: (
      <>
        <path d="M14 30c0-12 8-19 18-19s18 7 18 19c0 6-1 8 2 12 2 3 0 6-3 6-4 0-5-4-7-4s-2 8-6 8-3-7-4-7-1 7-5 7-3-8-5-8-4 4-7 4-5-3-3-6c3-4 2-6 2-12z" fill={SALMON} {...key} />
        <path d="M22 18c2-2 4-3 7-3" stroke={PAPER} strokeWidth="2.6" strokeLinecap="round" fill="none" />
        <Face y={31} gap={8} />
      </>
    ),
  },
}

export const Avatar = memo(function Avatar({ id, size = 44, title }: { id: AvatarId; size?: number; title?: string }) {
  const { ground, art } = DRAWINGS[id]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ flex: 'none' }}
    >
      <rect x="1.5" y="1.5" width="61" height="61" rx="13" fill={ground} stroke={INK} strokeWidth="2.6" />
      {art}
    </svg>
  )
})
