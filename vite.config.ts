import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Las cabeceras de producción también en `vite preview`, para que las pruebas
 * detecten lo que la política de contenido bloquearía. Se añaden los emuladores.
 */
const hosting = JSON.parse(readFileSync('firebase.json', 'utf8')) as {
  hosting: { headers: { source?: string; headers: { key: string; value: string }[] }[] }
}
const previewHeaders = Object.fromEntries(
  hosting.hosting.headers
    .find(({ source }) => source === '**')!
    .headers.filter(({ key }) => key !== 'Strict-Transport-Security')
    .map(({ key, value }) => [key, value.replace("connect-src 'self'", "connect-src 'self' http://localhost:9099 http://localhost:8080")]),
)

export default defineConfig({
  plugins: [
    react(),
    {
      // Las pantallas de inicio de iOS necesitan una etiqueta por tamaño; las escribe `npm run icons`.
      name: 'splash-links',
      transformIndexHtml: async (html) => html.replace('<!--splash-->', (await readFile('art/splash-links.html', 'utf8')).trim()),
    },
    VitePWA({
      // La versión nueva espera a que la persona la acepte: nada se recarga a mitad de un duelo.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'sushiDuo',
        short_name: 'sushiDuo',
        description: 'El duelo de sushi de los dos, en directo y con una etiqueta de cada comida.',
        lang: 'es',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#ffc6c1',
        background_color: '#ffc6c1',
        categories: ['food', 'lifestyle'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Recuerdos', url: '/recuerdos' },
          { name: 'Marcador', url: '/marcador' },
        ],
      },
      workbox: {
        // El armazón y los fotogramas, siempre; el modelo 3D, la primera vez que se usa.
        globPatterns: ['**/*.{js,css,html,woff2,svg}', 'stills/*.webp'],
        maximumFileSizeToCacheInBytes: 1_200_000,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/__\//],
        cleanupOutdatedCaches: true,
        // La primera sesión, que es la de la mesa, ya se sirve de la caché.
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/models/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'modelos', expiration: { maxEntries: 4 } },
          },
        ],
      },
    }),
  ],
  build: {
    target: ['es2022', 'safari16.4', 'chrome111'],
    // three.js va en su propio fragmento diferido y pasa de 500 kB por sí solo.
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        // Lo que casi nunca cambia, aparte: una versión nueva no obliga a bajarlo otra vez.
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase|idb)[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|wouter|regexparam)[\\/]/ },
          ],
        },
      },
    },
  },
  server: { port: 5180 },
  preview: { port: 5181, headers: previewHeaders },
})
