import type { Counts, Seat, Winner } from '../../shared/types'
import { ARROZ_UP, CORAL, FAROL, MENTA, PAPEL, PINO } from './palette'

/**
 * Etiqueta de caja de cerillas de un encuentro. El dibujo sale del dato: hay
 * exactamente tantas piezas impresas como se comieron, en la tinta de quien se
 * las comió. Devuelve trazos y textos; los pintan igual el SVG y el canvas 3D.
 */

export const LABEL_W = 300
export const LABEL_H = 237

const INK = PINO
const PAPER = PAPEL
export const SEAT_INK: Record<Seat, string> = { a: CORAL, b: MENTA }
export { ARROZ, PINO } from './palette'

export interface Stroke {
  d: string
  fill?: string
  stroke?: string
  width?: number
  x?: number
  y?: number
  scale?: number
  /** Grados. */
  rotate?: number
}

export interface Lettering {
  text: string
  x: number
  y: number
  size: number
  fill: string
  anchor: 'start' | 'middle' | 'end'
  display?: boolean
  maxWidth: number
}

export interface LabelArt {
  strokes: Stroke[]
  letters: Lettering[]
}

export interface LabelInput {
  id: string
  counts: Counts
  winner: Winner
  restaurant: string | null
  date: string
  names: Record<Seat, string>
}

function seeded(text: string) {
  let h = 2166136261
  for (const char of text) h = Math.imul(h ^ char.codePointAt(0)!, 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

const rect = (x: number, y: number, w: number, h: number, r = 0) =>
  r
    ? `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`
    : `M${x} ${y}h${w}v${h}h${-w}z`
const circle = (r: number) => `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`

/** Motivos en una caja de 20×20 centrada en el origen. */
const MOTIFS = {
  maki: { fill: circle(9), key: circle(9), detail: circle(5.6), core: 'M-2.4 -2.4h4.8v4.8h-4.8z' },
  nigiri: {
    fill: 'M-9 1C-8 -7 8 -7 9 1C9 3 7 3 6 2C2 -0.5 -2 -0.5 -6 2C-7 3 -9 3 -9 1z',
    key: 'M-9 1C-8 -7 8 -7 9 1C9 3 7 3 6 2C2 -0.5 -2 -0.5 -6 2C-7 3 -9 3 -9 1z',
    detail: 'M-6.6 3.4C-2.4 0.9 2.4 0.9 6.6 3.4V5.6A2 2 0 0 1 4.6 7.6H-4.6A2 2 0 0 1 -6.6 5.6z',
    core: '',
  },
  plate: {
    fill: 'M-10 -2.4H10C9 1.6 6 2.8 4 2.8H-4C-6 2.8 -9 1.6 -10 -2.4z',
    key: 'M-10 -2.4H10C9 1.6 6 2.8 4 2.8H-4C-6 2.8 -9 1.6 -10 -2.4z',
    detail: '',
    core: '',
  },
  match: { fill: 'M-2.6 -10a2.6 3.6 0 0 1 5.2 0v2.6a2.6 2.6 0 0 1 -5.2 0z', key: 'M-2.6 -10a2.6 3.6 0 0 1 5.2 0v2.6a2.6 2.6 0 0 1 -5.2 0z', detail: 'M-1.3 -5.4h2.6V12h-2.6z', core: '' },
} as const

type MotifName = keyof typeof MOTIFS

/** Una pieza impresa en dos pasadas: la tinta cae un poco desplazada del contorno. */
function printPiece(out: Stroke[], name: MotifName, seat: Seat, x: number, y: number, scale: number, rotate: number) {
  const motif = MOTIFS[name]
  const place = { x, y, scale, rotate }
  if (motif.detail) out.push({ d: motif.detail, fill: PAPER, stroke: INK, width: 1, ...place })
  const ink = { d: motif.fill, fill: SEAT_INK[seat], ...place, x: x + 0.9, y: y + 0.7 }
  if (name === 'maki') {
    out.push(ink, { d: motif.key, stroke: INK, width: 1.1, ...place })
    out.push({ d: motif.detail, fill: PAPER, ...place }, { d: motif.core, fill: seat === 'a' ? SEAT_INK.a : '#8cc24a', ...place })
    return
  }
  out.push(ink, { d: motif.key, stroke: INK, width: 1.1, ...place })
}

interface Area {
  x: number
  y: number
  w: number
  h: number
}

/** Rejilla con celdas lo más grandes posible para `n` piezas. */
function bestGrid(n: number, { w, h }: Area, ratio: number) {
  let best = { columns: 1, rows: n, cell: 0 }
  for (let columns = 1; columns <= n; columns++) {
    const rows = Math.ceil(n / columns)
    const cell = Math.min(w / columns, h / rows / ratio)
    if (cell > best.cell) best = { columns, rows, cell }
  }
  return best
}

type Composer = (out: Stroke[], counts: Counts, area: Area, random: () => number) => void

const seats = ({ a, b }: Counts): Seat[] => [...Array<Seat>(a).fill('a'), ...Array<Seat>(b).fill('b')]

/** Espiral de semillas: cada pieza ocupa su sitio alrededor de la anterior. */
const spiral: Composer = (out, counts, area, random) => {
  // Dentro, quien comió menos; alrededor, quien ganó.
  const inner: Seat = counts.a <= counts.b ? 'a' : 'b'
  const order = seats(counts).sort((x, y) => Number(y === inner) - Number(x === inner))
  const n = order.length
  const stretch = 1.5
  const limit = Math.min(area.h / 2, area.w / 2 / stretch)
  const step = n > 1 ? limit / (Math.sqrt(n - 0.5) + 0.62) : limit * 0.6
  const turn = random() * 360
  order.forEach((seat, i) => {
    const angle = ((i * 137.508 + turn) * Math.PI) / 180
    const r = step * Math.sqrt(i + (n > 1 ? 0.5 : 0))
    printPiece(out, 'maki', seat, area.x + area.w / 2 + r * stretch * Math.cos(angle), area.y + area.h / 2 + r * Math.sin(angle), Math.min(1.9, step / 10.6), random() * 90)
  })
}

const tiles: Composer = (out, counts, area, random) => {
  const order = seats(counts)
  const { columns, rows, cell } = bestGrid(order.length, area, 0.86)
  const tilt = random() < 0.5 ? -14 : 14
  order.forEach((seat, i) => {
    const row = Math.floor(i / columns)
    const inRow = row === rows - 1 ? order.length - row * columns : columns
    const x = area.x + area.w / 2 + ((i % columns) - (inRow - 1) / 2) * cell
    const y = area.y + area.h / 2 + (row - (rows - 1) / 2) * cell * 0.86
    printPiece(out, 'nigiri', seat, x, y, Math.min(2.1, cell / 21.5), tilt)
  })
}

/** Dos pilas de platos, como en la barra: se ve la diferencia sin leer el número. */
const towers: Composer = (out, counts, area) => {
  const top = Math.max(counts.a, counts.b)
  const perStack = top > 24 ? Math.ceil(top / Math.ceil(top / 16)) : top
  const stacks = { a: Math.max(1, Math.ceil(counts.a / perStack)), b: Math.max(1, Math.ceil(counts.b / perStack)) }
  const slot = Math.min(58, area.w / 2 / (Math.max(stacks.a, stacks.b) + 0.5))
  const scale = slot / 22
  const step = Math.min((area.h - 8) / (perStack + 0.4), 5.4 * scale)
  const base = area.y + area.h - 4 * Math.min(scale, 1.4)
  const middle = area.x + area.w / 2
  for (const seat of ['a', 'b'] as const) {
    for (let i = 0; i < counts[seat]; i++) {
      const stack = Math.floor(i / perStack)
      const side = seat === 'a' ? -1 : 1
      const wobble = ((i * 7) % 5) - 2
      const size = Math.min(scale, step / 4.2)
      printPiece(out, 'plate', seat, middle + side * (slot * 0.75 + stack * slot) + wobble * 0.35, base - (i % perStack) * step, size, 0)
    }
  }
}

const matches: Composer = (out, counts, area, random) => {
  const order = seats(counts)
  const { columns, rows, cell } = bestGrid(order.length, area, 2.5)
  const scale = Math.min(2.6, (cell * 2.5) / 28)
  order.forEach((seat, i) => {
    const row = Math.floor(i / columns)
    const inRow = row === rows - 1 ? order.length - row * columns : columns
    const x = area.x + area.w / 2 + ((i % columns) - (inRow - 1) / 2) * Math.min(cell, 26)
    const y = area.y + area.h / 2 + (row - (rows - 1) / 2) * cell * 2.5
    printPiece(out, 'match', seat, x, y, scale, (random() - 0.5) * 9)
  })
}

const COMPOSERS: Composer[] = [spiral, tiles, towers, matches]

export function composeLabel(input: LabelInput): LabelArt {
  const { counts, winner, restaurant, names, date } = input
  const random = seeded(input.id)
  const ground = winner === 'tie' ? FAROL : SEAT_INK[winner]
  const onGround = winner === 'b' ? PAPER : INK
  const art: Area = { x: 24, y: 55, w: 252, h: 92 }

  const strokes: Stroke[] = [
    { d: rect(0, 0, LABEL_W, LABEL_H), fill: ground },
    { d: rect(8, 8, LABEL_W - 16, LABEL_H - 16, 7), stroke: onGround, width: 2.4 },
    { d: rect(14, 45, LABEL_W - 28, 112), fill: random() < 0.6 ? PAPER : ARROZ_UP },
    { d: rect(14, 45, LABEL_W - 28, 112), stroke: INK, width: 1.6 },
  ]
  COMPOSERS[Math.floor(random() * COMPOSERS.length)]!(strokes, counts, art, random)

  const letters: Lettering[] = [
    { text: restaurant ?? 'sushiDuo', x: 150, y: 34, size: 19, fill: onGround, anchor: 'middle', display: true, maxWidth: 258 },
    { text: String(counts.a), x: 22, y: 206, size: 50, fill: onGround, anchor: 'start', display: true, maxWidth: 92 },
    { text: String(counts.b), x: 278, y: 206, size: 50, fill: onGround, anchor: 'end', display: true, maxWidth: 92 },
    { text: names.a, x: 24, y: 222, size: 13.5, fill: onGround, anchor: 'start', maxWidth: 100 },
    { text: names.b, x: 276, y: 222, size: 13.5, fill: onGround, anchor: 'end', maxWidth: 100 },
    { text: winner === 'tie' ? 'Empate' : `Gana ${names[winner]}`, x: 150, y: 188, size: 15.5, fill: onGround, anchor: 'middle', maxWidth: 104 },
    { text: date, x: 150, y: 207, size: 14, fill: onGround, anchor: 'middle', maxWidth: 104 },
  ]
  return { strokes, letters }
}

/** Etiqueta de la casa: la que lleva la caja cuando aún no hay resultado. */
export function brandLabel(): LabelArt {
  const strokes: Stroke[] = [
    { d: rect(0, 0, LABEL_W, LABEL_H), fill: ARROZ_UP },
    { d: rect(8, 8, LABEL_W - 16, LABEL_H - 16, 7), stroke: INK, width: 2.6 },
    { d: rect(14, 14, LABEL_W - 28, LABEL_H - 28, 4), stroke: INK, width: 1 },
    ...logoStrokes().map((stroke) => ({ ...stroke, x: 150 + (stroke.x ?? 0) * 1.5, y: 98 + (stroke.y ?? 0) * 1.5, scale: (stroke.scale ?? 1) * 1.5 })),
  ]
  return { strokes, letters: [{ text: 'sushiDuo', x: 150, y: 206, size: 41, fill: INK, anchor: 'middle', display: true, maxWidth: 246 }] }
}

/**
 * Isotipo: dos palos, a la vez palillos y cerillas, con las cabezas juntas y un
 * maki sujeto entre los dos. Dibujado en una caja de 100×100 centrada.
 */
export function logoStrokes(): Stroke[] {
  const head = 'M-6 -4a6 8 0 0 1 12 0v5a6 6 0 0 1 -12 0z'
  return [
    { d: circle(22), fill: SEAT_INK.b, x: -12.4, y: 15.4 },
    { d: circle(22), stroke: INK, width: 3.6, x: -14, y: 14 },
    { d: circle(14.5), fill: PAPER, stroke: INK, width: 2.4, x: -14, y: 14 },
    { d: circle(6.4), fill: SEAT_INK.a, x: -14, y: 14 },
    { d: 'M27 -38.500L-39 0.7', stroke: INK, width: 5.4 },
    { d: 'M38.5 -27L-0.7 39', stroke: INK, width: 5.4 },
    { d: head, fill: SEAT_INK.a, stroke: INK, width: 3, x: 26, y: -38, rotate: 59.3 },
    { d: head, fill: SEAT_INK.b, stroke: INK, width: 3, x: 38, y: -26, rotate: 30.7 },
  ]
}

export const BRAND = brandLabel()
