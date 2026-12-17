/** Convierte los fotogramas de Cycles en los WebP que sirve la app. */
import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

// La sombra se desvanece antes del borde: si no, el fotograma se recortaría como un rectángulo.
const [W, H] = [1200, 750]
const fade = (id, vector, from, to) =>
  `<linearGradient id="${id}" ${vector}><stop offset="0" stop-opacity="${from ? 0 : 1}"/><stop offset="${from}"/><stop offset="${to}"/><stop offset="1" stop-opacity="0"/></linearGradient>`
const layer = (id) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${fade('x', '', 0.05, 0.93)}${fade('y', 'x2="0" y2="1"', 0.06, 0.8)}</defs><rect width="${W}" height="${H}" fill="url(#${id})"/></svg>`)).png().toBuffer()
const [across, down] = await Promise.all([layer('x'), layer('y')])

await mkdir('public/stills', { recursive: true })
const asked = process.argv.slice(2)
for (const shot of asked.length ? asked : ['open', 'closed', 'peek', 'entry']) {
  const { size } = await sharp(`art/out/${shot}.png`)
    .composite([across, down].map((input) => ({ input, blend: 'dest-in' })))
    .webp({ quality: 82, alphaQuality: 90 }).toFile(`public/stills/${shot}.webp`)
  console.log(`${shot}.webp ${(size / 1024).toFixed(0)} kB`)
}
