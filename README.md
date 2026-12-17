# sushiDuo

Contador de piezas de sushi para una pareja: cada uno suma en su teléfono, el marcador se ve igual en los dos y de cada comida queda una etiqueta con lo que comisteis.

**https://sushiduo-d13cd.web.app**

Es una PWA privada para exactamente dos personas. React 19, TypeScript, Vite, three.js y Firebase (Auth, Firestore, Hosting). Funciona entera en el plan gratuito Spark, sin tarjeta.

## Probarla sin Firebase

Necesitas Node 22.12 o superior y Java 21 (lo usan los emuladores).

```powershell
npm install
```

```powershell
npm run dev:emu
```

Abre http://localhost:5180 en dos ventanas, una de ellas de incógnito, y regístrate con dos correos inventados. Todo ocurre en los emuladores: al pararlos se borra.

## Conectarla a Firebase de verdad

Hasta que no haya un proyecto configurado, la app muestra qué variables faltan y no arranca. No finge sincronizar.

### 1. Crear el proyecto

En la [consola de Firebase](https://console.firebase.google.com):

1. **Crear proyecto**. Google Analytics no hace falta.
2. **Authentication → Método de acceso → Correo electrónico/contraseña**: activar. En **Configuración → Política de contraseñas**, exige 8 caracteres.
3. **Firestore Database → Crear base de datos**, en modo producción y ubicación **`europe-west1`**. La ubicación no se puede cambiar después.
4. **Configuración del proyecto → Tus apps → Web**: registra la app y copia los valores.

### 2. Variables

```powershell
Copy-Item .env.example .env
```

| Variable | De dónde sale |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_APP_ID` | `appId` |
| `VITE_RECAPTCHA_SITE_KEY` | Opcional, ver App Check |

No son secretos: viajan en el código de cualquier web con Firebase. Lo que protege los datos son las reglas de Firestore.

### 3. Publicar

```powershell
npx firebase login
```

```powershell
npx firebase use --add
```

```powershell
npm run deploy
```

Sube la web, las reglas y los índices. Los índices tardan unos minutos: si Recuerdos da error nada más publicar, espera a que aparezcan como habilitados en la consola.

### 4. App Check (opcional)

Rechaza llamadas que no vengan de vuestra web. La app funciona sin él. Google puede pedir una cuenta de facturación para crear la clave; si es así, sáltatelo.

1. En Google Cloud, crea una clave de **reCAPTCHA Enterprise** de tipo web para vuestro dominio.
2. En la consola de Firebase, **App Check**: registra la app web con esa clave.
3. Ponla en `VITE_RECAPTCHA_SITE_KEY` y publica.
4. Cuando App Check muestre peticiones verificadas, pulsa **Aplicar** en Cloud Firestore. Si lo activas antes, la app dejará de funcionar.

### 5. Instalarla

- **Android**: Nosotros → Instalar sushiDuo.
- **iPhone**: en Safari, Compartir → Añadir a pantalla de inicio. Ábrela desde el icono y **entra otra vez**: iOS guarda los datos de la app instalada aparte de los de Safari.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev:emu` | Web y emuladores |
| `npm run dev` | Web contra el proyecto de `.env` |
| `npm run build` | Comprueba tipos y compila en `dist/` |
| `npm test` | Pruebas unitarias |
| `npm run test:backend` | Escrituras y reglas contra los emuladores, incluidos intentos de trampa |
| `npm run test:e2e` | Dos teléfonos simulados en Chromium: sincronización, sin conexión, accesibilidad, tamaños y PWA |
| `npm run test:real` | Juega un duelo en la **app publicada** con tres cuentas desechables y lo borra todo al acabar |
| `npm run check` | Todo lo anterior, más el linter |
| `npm run icons` | Regenera iconos y pantallas de inicio |

La primera vez, las pruebas de navegador necesitan `npx playwright install chromium`.

`test:real` crea las cuentas con correos `@example.com` y contraseñas al azar que no se guardan. Solo borra lo que ha creado, con la sesión de `npx firebase login`. Si lo cortas a medias, puede dejar alguna cuenta `prueba-…@example.com` en la consola de Firebase.

## Cómo funciona

```
teléfono ── toca +1 ──▶ cola local (localStorage) ──▶ transacción de Firestore
   ▲                         │                              │ la validan las reglas
   │   marcador = último dato confirmado + lo pendiente      ▼
   └────────────────────── onSnapshot ◀──────────────── Firestore
```

- **No hay servidor propio.** La app escribe con transacciones (`src/firebase/writes.ts`) y `firestore.rules`, que evalúa Google, acepta o rechaza cada una. Comprueban sesión, pertenencia y que el marcador cuadre con sus operaciones: ni siquiera un miembro puede ponerse piezas sin dejar constancia, borrar el historial o cambiar un resultado.
- **Cada toque es una operación con identificador propio**, creado en el teléfono. Reintentar no la duplica: el servidor guarda las ya aplicadas.
- **La resta nunca baja de cero** y los toques simultáneos se suman, no se pisan: la transacción aplica operaciones, no totales.
- **Deshacer** anula tu última operación concreta, aunque la otra persona haya seguido contando.
- **Terminar** exige que el marcador que ves sea el del servidor. Si cambió mientras confirmabas, vuelve a preguntar. Un duelo a cero se descarta.
- **Reabrir** el último duelo conserva su fecha si han pasado más de tres horas, para que una corrección del lunes no mueva la cena del sábado.
- **Las invitaciones** duran 48 horas y sirven una vez. Saberse el código es la llave: hay 30⁸ posibles (unos 656.000 millones) y no se pueden listar.
- **Las estadísticas** se calculan con los duelos terminados. No se guarda ningún total aparte.

```
shared/      Reglas del juego, estadísticas y validación. `firestore.rules` repite algunos topes.
src/firebase/ Conexión, sesión y todas las escrituras.
src/data/    Sesión, cola, marcador optimista, historial.
src/three/   Escena de la caja.
src/art/     Etiquetas, avatares y logotipo, dibujados con código.
src/views/   Pantallas.
art/         Origen de la caja 3D: script de Blender.
tests/       unit, backend, e2e.
```

`DESIGN.md` recoge el sistema visual.

### La caja 3D

Está modelada con `art/build_sushi.py` (Blender 5.2), sin modelos descargados. Primero se ve un fotograma ligero; la escena se descarga después y lo sustituye. Si el dispositivo no puede, o si se apaga en Nosotros, se queda el fotograma.

La portada es siempre de noche y, la primera vez de cada sesión, abre con una entrada de unos 2,8 s (`src/views/useEntry.ts`): la caja sale de la penumbra hacia la luz de una lámpara, la funda se desliza, las piezas saltan con física sencilla (`src/three/motion.ts`) y el titular se destapa palabra a palabra. Todo va en una sola línea de tiempo de GSAP. Mientras la escena se prepara, la pantalla está quieta; si tarda más de 1,1 s, la entrada sigue con el fotograma. Tocar, teclear o pulsar «Saltar» la termina. Con movimiento reducido no hay entrada. `public/boot.js` decide antes del primer fotograma si la visita empieza de noche (la política de contenido no permite scripts en línea).

Para renderizar solo algunos planos: `-- --only entry,peek`. `node scripts/stills.mjs entry` convierte solo esos.

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python art/build_sushi.py -- --samples 200
```

```powershell
node scripts/stills.mjs
```

```powershell
npx gltf-transform optimize art/out/sushi.glb public/models/sushi.glb --compress meshopt --texture-compress webp --texture-size 768 --simplify false --palette false --join false --flatten false --instance false
```

## Límites que conviene conocer

- **Sin conexión se cuenta, pero no se comparte.** Las piezas se guardan en el teléfono y se envían al volver la red. Mientras tanto el otro no las ve, y la app lo indica.
- Si alguien termina el duelo mientras el otro está sin conexión, lo que no se había enviado no cuenta. La app avisa y el último duelo se puede reabrir.
- «Al día» significa que el servidor ha confirmado lo que ves. Si solo hay copia local pone «Conectando», y si queda algo por enviar, cuántas piezas.
- Deshacer solo alcanza a lo tocado en ese teléfono.
- Sin red no se puede empezar, terminar ni unirse.
- El plan gratuito incluye 20.000 escrituras al día en todo el proyecto. Cada pieza gasta dos, así que dan para unas 10.000 piezas diarias. Si se agotan, la app deja de sincronizar y guarda lo pendiente en el teléfono hasta que se renueven.
- Sin servidor no se puede limitar cuántas veces prueba alguien un código de invitación. Lo protege que haya tantos posibles y que caduquen.
- No hay una opción para borrar la cuenta o el espacio desde la app; se hace en la consola de Firebase.

## Capacitor

La app no depende de ninguna API exclusiva del navegador para contar ni sincronizar, así que `dist/` se puede envolver con Capacitor. Quedarían por decidir los enlaces de invitación como enlaces universales y sustituir App Check web por App Attest y Play Integrity.

## Licencias de terceros

- Dela Gothic One y Zen Maru Gothic: SIL Open Font License, a través de Fontsource.
- `src/ui/reactbits/`: Counter y ClickSpark de [React Bits](https://reactbits.dev), MIT con Commons Clause.
- GSAP: licencia estándar gratuita.
- Los gráficos, iconos y modelos 3D se generan en este repositorio.
