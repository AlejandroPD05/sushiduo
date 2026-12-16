/** Iconos propios: trazo de 2,2 con remates redondos, sobre rejilla de 24. */
const PATHS = {
  duel: 'M5 21 16.5 4.5M10.5 21 20 8.5M15.2 6.4a1.9 1.9 0 1 0 2.6-3.6M18.7 10.2a1.9 1.9 0 1 0 2.6-3.4',
  album: 'M4 5.5h16v13H4zM4 14.2h16M12 8.2v2.8M8 8.2v2.8M16 8.2v2.8',
  stats: 'M5 20V9M12 20V4.5M19 20v-7M3 20h18',
  us: 'M3.5 12a4.2 4.2 0 1 0 8.4 0 4.2 4.2 0 1 0-8.4 0M12.1 12a4.2 4.2 0 1 0 8.4 0 4.2 4.2 0 1 0-8.4 0',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  undo: 'M8.5 5 4 9.5 8.5 14M4.5 9.5H15a5 5 0 0 1 0 10h-4',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M4.5 12.5 10 18 19.5 6.5',
  back: 'M14.5 5 7.5 12l7 7',
  share: 'M12 15V3.5M7.5 8 12 3.5 16.5 8M5 13v7h14v-7',
  copy: 'M9 9h11v11H9zM5.5 15H4V4h11v1.5',
  offline: 'M3 3l18 18M8.5 8.8A6 6 0 0 0 6.7 10 4.5 4.5 0 0 0 7.5 19H17M12 7a6 6 0 0 1 6 5 3.8 3.8 0 0 1 2.4 5.4',
  install: 'M12 3.5V15M7.5 10.5 12 15l4.5-4.5M5 20h14',
  pin: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM10 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  edit: 'M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5zM13.5 7l3.5 3.5',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
