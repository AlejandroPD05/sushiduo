/** Disposición de la bandeja. Es la misma que `LAYOUT` en art/build_sushi.py (ejes de Blender, Z arriba). */
export const LAYOUT: readonly (readonly [kind: string, x: number, y: number, degrees: number])[] = [
  ['Salmon', -2.6, 1.2, 4],
  ['Tuna', -1.3, 1.18, -3],
  ['Ebi', 0, 1.12, 2],
  ['Tamago', 1.3, 1.2, -2],
  ['Salmon', 2.6, 1.2, 5],
  ['MakiSalmon', -2.62, -0.8, 20],
  ['MakiKappa', -2.6, -1.9, 70],
  ['MakiTuna', -1.46, -0.79, 130],
  ['MakiSalmon', -1.45, -1.9, 200],
  ['Ikura', -0.41, -1.36, 3],
  ['Ikura', 0.62, -1.37, -3],
  ['MakiKappa', 1.66, -0.8, 15],
  ['MakiTuna', 1.66, -1.9, 260],
  ['MakiSalmon', 2.71, -0.8, 100],
  ['Wasabi', 2.68, -1.88, 0],
]

export interface Shot {
  position: readonly [number, number, number]
  target: readonly [number, number, number]
  /** Campo de visión vertical con la proporción de referencia. */
  fov: number
  drawer: number
  sleeve: number
}

/** Planos compartidos con los fotogramas de Cycles (ejes de Blender). */
export const SHOTS = {
  open: { position: [0, -8.6, 10.2], target: [0, -0.4, 0.1], fov: 25, drawer: 0, sleeve: -10 },
  closed: { position: [0, -7.4, 11.4], target: [0, -0.05, 0.6], fov: 31, drawer: 0, sleeve: 0 },
  peek: { position: [0, -8.2, 12.4], target: [0, -0.05, 0.4], fov: 34, drawer: 1.5, sleeve: -1.9 },
  /** Portada: la caja abierta lo justo para ver casi todas las piezas sin perder la etiqueta. */
  entry: { position: [-0.35, -8.6, 12.6], target: [-0.35, -0.1, 0.4], fov: 37, drawer: 2, sleeve: -2.9 },
} as const satisfies Record<string, Shot>

export type ShotName = keyof typeof SHOTS
export const FRAME_RATIO = 1.6
