import { LABEL_H, LABEL_W, type LabelArt } from './compose'

/** Anchura aproximada de un texto, para encoger el que no quepa. */
export const shrink = (text: string, size: number, maxWidth: number, display = false) =>
  Math.min(size, maxWidth / ([...text].length * (display ? 0.72 : 0.6)))

/** La misma etiqueta sobre un canvas, para la textura de la caja 3D. */
export function drawLabel(canvas: HTMLCanvasElement, art: LabelArt, width: number) {
  const k = width / LABEL_W
  canvas.width = width
  canvas.height = Math.round(LABEL_H * k)
  const ctx = canvas.getContext('2d')!
  for (const stroke of art.strokes) {
    if (!stroke.d) continue
    const { x = 0, y = 0, scale = 1, rotate = 0 } = stroke
    ctx.setTransform(k, 0, 0, k, 0, 0)
    ctx.translate(x, y)
    ctx.rotate((rotate * Math.PI) / 180)
    ctx.scale(scale, scale)
    const path = new Path2D(stroke.d)
    if (stroke.fill) {
      ctx.fillStyle = stroke.fill
      ctx.fill(path)
    }
    if (stroke.stroke) {
      ctx.strokeStyle = stroke.stroke
      ctx.lineWidth = stroke.width ?? 1
      ctx.lineJoin = 'round'
      ctx.stroke(path)
    }
  }
  ctx.setTransform(k, 0, 0, k, 0, 0)
  for (const letter of art.letters) {
    const size = shrink(letter.text, letter.size, letter.maxWidth, letter.display)
    ctx.font = letter.display ? `400 ${size}px "Dela Gothic One"` : `700 ${size}px "Zen Maru Gothic"`
    ctx.fillStyle = letter.fill
    ctx.textAlign = letter.anchor === 'middle' ? 'center' : letter.anchor
    ctx.fillText(letter.text, letter.x, letter.y)
  }
}
