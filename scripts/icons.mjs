/** Genera iconos, pantallas de inicio y la etiqueta de la caja a partir del mismo dibujo que usa la app. */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'

const { outputFiles } = await build({ entryPoints: ['src/art/compose.ts'], bundle: true, format: 'esm', write: false })
const { BRAND, LABEL_H, LABEL_W, logoStrokes } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`
)

const font = (await readFile('node_modules/@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2')).toString('base64')
const FACE = `<style>@font-face{font-family:Dela;src:url(data:font/woff2;base64,${font})}html,body{margin:0;background:none}svg{display:block}</style>`

const paths = (strokes) =>
  strokes
    .map(({ d, fill = 'none', stroke, width, x = 0, y = 0, scale = 1, rotate = 0 }) =>
      `<path d="${d}" transform="translate(${x} ${y}) rotate(${rotate}) scale(${scale})" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"` : ''}/>`)
    .join('')
const letters = (items) =>
  items.map((l) => `<text x="${l.x}" y="${l.y}" font-family="Dela" font-size="${l.size}" text-anchor="${l.anchor}" fill="${l.fill}">${l.text}</text>`).join('')

const GARI = '#ffc6c1'
const INK = '#32113b'
/** `inset` deja aire para el recorte circular de los iconos adaptables. */
const icon = ({ inset = 0.86, frame = true, round = 0 } = {}) => `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">
    <rect x="-50" y="-50" width="100" height="100" rx="${round}" fill="${GARI}"/>
    ${frame ? `<rect x="-44" y="-44" width="88" height="88" rx="${Math.max(6, round - 5)}" fill="none" stroke="${INK}" stroke-width="2.6"/>` : ''}
    <g transform="translate(1 2) scale(${inset * 0.86})">${paths(logoStrokes())}</g>
  </svg>`
const brand = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LABEL_W} ${LABEL_H}">${paths(BRAND.strokes)}${letters(BRAND.letters)}</svg>`

const browser = await chromium.launch()
const page = await browser.newPage()
async function shoot(svg, width, height, path, background = 'transparent') {
  await page.setViewportSize({ width, height })
  await page.setContent(`${FACE}<div style="width:${width}px;height:${height}px;background:${background};display:grid;place-items:center">${svg}</div>`)
  await page.evaluate(() => document.fonts.load('20px Dela').then(() => document.fonts.ready))
  await page.screenshot({ path, omitBackground: true })
}
const sized = (svg, w) => svg.replace('<svg ', `<svg width="${w}" `)

for (const dir of ['public/icons', 'public/splash']) await mkdir(dir, { recursive: true })
await writeFile('public/favicon.svg', icon({ round: 18 }).trim() + '\n')
await shoot(sized(icon({ round: 18 }), 192), 192, 192, 'public/icons/icon-192.png')
await shoot(sized(icon({ round: 18 }), 512), 512, 512, 'public/icons/icon-512.png')
await shoot(sized(icon({ inset: 0.68, frame: false }), 512), 512, 512, 'public/icons/maskable-512.png')
await shoot(sized(icon(), 180), 180, 180, 'public/icons/apple-touch-icon.png')
await shoot(sized(brand, 1200), 1200, Math.round((1200 * LABEL_H) / LABEL_W), 'art/brand-label.png')

// [ancho, alto, densidad] de los iPhone y iPad que admiten apple-touch-startup-image.
const SCREENS = [
  [375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3],
  [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1194, 2], [1024, 1366, 2],
]
const links = []
for (const [w, h, dpr] of SCREENS) {
  const file = `splash/${w}x${h}@${dpr}.png`
  const label = Math.min(w * 0.62, 340) * dpr
  await shoot(sized(brand, label), w * dpr, h * dpr, `public/${file}`, GARI)
  links.push(`    <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="/${file}" />`)
}
await writeFile('art/splash-links.html', links.join('\n') + '\n')
await browser.close()
console.log(`${SCREENS.length} pantallas de inicio, 4 iconos, favicon y etiqueta`)
