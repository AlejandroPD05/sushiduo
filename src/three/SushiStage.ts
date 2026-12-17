import gsap from 'gsap'
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Euler,
  Quaternion,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  Spherical,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  CustomBlending,
  OneFactor,
  ZeroFactor,
  AddEquation,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { LabelArt } from '../art/compose'
import { drawLabel } from '../art/drawLabel'
import { DOLLY, SLEEVE, SWING } from '../lib/eases'
import { FRAME_RATIO, LAYOUT, SHOTS, type ShotName } from './layout'
import { Lens } from './Lens'
import { hopAt, hopDuration, waveDelay, type HopSpec } from './motion'
import { modelBytes } from './preload'


/** Con menos piezas que esto, la bandeja se vuelve a llenar. */
const REFILL_BELOW = 5
/** Más allá, la funda está fuera de plano; se oculta para que no asome en pantallas anchas. */
const SLEEVE_GONE = -9
/** Media anchura exterior de la funda, para saber qué piezas deja al descubierto. */
const SLEEVE_HALF = 3.45
/** Luz final del plató: la misma que la de los fotogramas de Cycles. */
const SUN = { color: '#fff1dd', intensity: 2.1, position: new Vector3(-5.5, 9.5, -6) }
const ENV_INTENSITY = 0.78
const FORWARD = new Vector3(0, 0, 1)
const TILT = new Quaternion()

/** Blender (Z arriba) → three (Y arriba). */
const toThree = ([x, y, z]: readonly [number, number, number]) => new Vector3(x, z, -y)

/** Rectángulo en píxeles CSS dentro del lienzo: ahí se encuadra el plano de referencia. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface Slot {
  holder: Group
  eaten: boolean
  edible: boolean
  home: Vector3
  kind: string
  yaw: number
}

export interface StageOptions {
  shot: ShotName
  reducedMotion: boolean
  onLost(): void
  /** Portada: suelo oscuro, charco de luz de lámpara y lente con enfoque. */
  night?: boolean
}

export type Quality = 'high' | 'mid'

/** Escena de la caja. Solo dibuja cuando algo se mueve: en reposo no gasta batería. */
export class SushiStage {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, FRAME_RATIO, 1, 80)
  private rig = new Group()
  private drawer = new Object3D()
  private sleeve = new Object3D()
  private slots: Slot[] = []
  private eye = new Vector3()
  private target = new Vector3()
  private frame: Rect | null = null
  private label: MeshStandardMaterial | null = null
  private ikura: MeshPhysicalMaterial[] = []
  private sun!: DirectionalLight
  private pool: Mesh<PlaneGeometry, ShaderMaterial> | null = null
  private lens: Lens | null = null
  private activeUntil = 0
  private running = new Set<gsap.core.Animation>()
  private frame_ = 0
  private lastDraw = 0
  private visible = true
  private disposed = false
  private context = gsap.context(() => {})
  private shot: ShotName
  private observer: IntersectionObserver
  private canvas: HTMLCanvasElement
  private options: StageOptions
  private quality: Quality = 'high'
  /** Mientras dura la entrada, el puntero no toca nada: lo mueve la coreografía. */
  private directed = false
  private ambientUntil = 0
  private parallax = { x: 0, y: 0, tx: 0, ty: 0 }
  private hovered: Slot | null = null
  private raycaster = new Raycaster()
  private pointer = new Vector2()

  constructor(canvas: HTMLCanvasElement, options: StageOptions) {
    this.canvas = canvas
    this.options = options
    this.shot = options.shot
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: !options.night, powerPreference: options.night ? 'high-performance' : 'low-power' })
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.toneMappingExposure = 1
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.setClearColor(0, 0)
    this.scene.add(this.rig)
    this.buildLights()
    if (options.night) this.lens = new Lens(this.renderer)
    this.applyShot(SHOTS[this.shot])
    canvas.addEventListener('webglcontextlost', this.onContextLost)
    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true
      if (this.visible) this.wake()
    })
    this.observer.observe(canvas)
    document.addEventListener('visibilitychange', this.onVisible)
  }

  /** Al volver a la pestaña, el bucle se había parado: si la entrada sigue, tiene que seguir dibujando. */
  private onVisible = () => {
    if (!document.hidden) this.wake()
  }

  async load(art: LabelArt) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const { scene: model } = await loader.parseAsync(await modelBytes(), '')
    if (this.disposed) return
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return
      node.castShadow = node.receiveShadow = true
      this.tuneMaterial(node.material as MeshPhysicalMaterial)
    })
    this.drawer = model.getObjectByName('Drawer')!
    this.sleeve = model.getObjectByName('Sleeve')!
    this.rig.add(this.drawer, this.sleeve)
    this.buildLabel()
    // Antes de compilar: pasar de «sin textura» a «con textura» crea otro programa.
    this.setLabel(art)

    for (const [index, [kind, x, y, degrees]] of LAYOUT.entries()) {
      const source = model.getObjectByName(kind)!
      const holder = new Group()
      // La posición del nodo se respeta: al cuantizar la malla, guarda ahí su desplazamiento.
      holder.add(source.clone())
      holder.position.set(x, 0.03, -y)
      const yaw = (degrees * Math.PI) / 180
      holder.rotation.y = yaw
      holder.name = `slot${index}`
      this.drawer.add(holder)
      this.slots.push({ holder, eaten: false, edible: kind !== 'Wasabi', home: holder.position.clone(), kind, yaw })
    }
    this.applyShot(SHOTS[this.shot])
    // Sin pintar todavía: el primer render compilaría todo de golpe, bloqueando la página.
    this.resize(false)
    await this.warmUp()
  }

  /**
   * Compila todo y pinta un fotograma con cada pieza y la funda visibles, para que
   * el primer fotograma animado no se atasque compilando sombras o subiendo texturas.
   */
  private async warmUp() {
    this.lens?.bind(this.renderer, true)
    const compiling = this.renderer.compileAsync(this.scene, this.camera)
    this.lens?.bind(this.renderer, false)
    await compiling
    if (this.disposed) return
    const hidden = this.sleeve.visible
    this.sleeve.visible = true
    this.renderNow()
    this.sleeve.visible = hidden
    this.renderNow()
  }

  /**
   * Mide lo que tarda en pintar este dispositivo para decidir cuánto gasta la entrada.
   * Se hace con la escena ya compilada; leer un píxel obliga a esperar a la GPU.
   */
  measure(): Quality {
    const gl = this.renderer.getContext()
    const pixel = new Uint8Array(4)
    this.renderNow()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    const start = performance.now()
    for (let i = 0; i < 3; i++) this.renderNow()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
    const each = (performance.now() - start) / 3
    const cores = navigator.hardwareConcurrency ?? 4
    this.quality = each > 9 || cores <= 4 ? 'mid' : 'high'
    if (this.quality === 'mid') this.resize()
    return this.quality
  }

  private tuneMaterial(material: MeshPhysicalMaterial) {
    material.envMapIntensity = 1
    if (material.name === 'Ikura') {
      // La luz que atraviesa la hueva, sin pagar una pasada de transmisión.
      material.emissive = new Color('#ff3d08')
      material.emissiveIntensity = 0.22
      this.ikura.push(material)
    }
    if (material.name === 'Rice') {
      material.emissive = new Color('#ffe9d6')
      material.emissiveIntensity = 0.06
    }
  }

  private buildLabel() {
    const mesh = this.sleeve.getObjectByName('Label') as Mesh | undefined
    if (!mesh) return
    mesh.geometry.computeBoundingBox()
    const { min, max } = mesh.geometry.boundingBox!
    const plane = new Mesh(
      new PlaneGeometry(max.x - min.x, max.z - min.z),
      (this.label = new MeshStandardMaterial({ roughness: 0.62 })),
    )
    plane.rotation.x = -Math.PI / 2
    plane.receiveShadow = true
    mesh.geometry.boundingBox!.getCenter(plane.position)
    plane.position.multiply(mesh.scale).add(mesh.position)
    plane.scale.set(mesh.scale.x, mesh.scale.z, 1)
    this.sleeve.remove(mesh)
    this.sleeve.add(plane)
  }

  setLabel(art: LabelArt) {
    if (!this.label) return
    const canvas = document.createElement('canvas')
    drawLabel(canvas, art, 1024)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    const first = !this.label.map
    this.label.map?.dispose()
    this.label.map = texture
    if (first) this.label.needsUpdate = true
    this.wake()
  }

  /** Tres ventanas de luz, como en el plató de Blender, horneadas en un mapa de entorno. */
  private buildLights() {
    const room = new Scene()
    // Relleno cálido y neutro, del papel de arroz: tiñe los reflejos de toda la caja.
    room.background = new Color(0.62, 0.58, 0.5)
    const panel = (position: Vector3, width: number, height: number, color: string, power: number) => {
      const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) })
      const mesh = new Mesh(new BoxGeometry(width, height, 0.1), material)
      mesh.position.copy(position)
      mesh.lookAt(0, 0, 0)
      room.add(mesh)
    }
    panel(new Vector3(-5.5, 8.5, -6.5), 6, 3.4, '#fff2e0', 15)
    panel(new Vector3(7, 6, 2), 3, 5, '#ffd9c7', 6)
    panel(new Vector3(-7, 4, 5), 3, 3, '#dcebff', 4)
    // Una tira estrecha: al girar el entorno durante la entrada, su reflejo barre la etiqueta y el barniz.
    if (this.options.night) panel(new Vector3(0, 7, -8), 9, 0.6, '#fff4e6', 22)
    const generator = new PMREMGenerator(this.renderer)
    this.scene.environment = generator.fromScene(room, 0.03).texture
    this.scene.environmentIntensity = ENV_INTENSITY
    generator.dispose()
    room.traverse((node) => {
      if (node instanceof Mesh) {
        node.geometry.dispose()
        ;(node.material as MeshBasicMaterial).dispose()
      }
    })

    const sun = (this.sun = new DirectionalLight(SUN.color, SUN.intensity))
    sun.position.copy(SUN.position)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    // De noche, penumbra más ancha: se parece más a la sombra de Cycles del fotograma.
    sun.shadow.radius = this.options.night ? 9 : 5
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.03
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 })
    this.scene.add(sun)

    // De noche la sombra es casi negra: la de color pino se veía más clara que el fondo.
    const night = this.options.night
    const floor = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ color: night ? '#040a08' : '#10201c', opacity: night ? 0.42 : 0.3 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.25
    floor.receiveShadow = true
    this.scene.add(floor)

    if (night) {
      // El charco de luz de la lámpara sobre la barra. Suma luz sin tapar la página.
      const pool = (this.pool = new Mesh(
        new PlaneGeometry(26, 26),
        new ShaderMaterial({
          uniforms: { strength: { value: 1 }, tint: { value: new Color('#ffad5c') } },
          vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `
            uniform float strength; uniform vec3 tint; varying vec2 vUv;
            void main() {
              float d = length((vUv - 0.5) * vec2(1.0, 1.35)) * 2.0;
              float light = pow(1.0 - smoothstep(0.0, 1.0, d), 2.0) * 0.14 * strength;
              gl_FragColor = vec4(tint * light, 0.0);
            }`,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          blending: CustomBlending,
          blendEquation: AddEquation,
          blendSrc: OneFactor,
          blendDst: OneFactor,
          blendSrcAlpha: ZeroFactor,
          blendDstAlpha: OneFactor,
        }),
      ))
      pool.rotation.x = -Math.PI / 2
      pool.position.set(-0.4, -0.26, 0.6)
      pool.renderOrder = -1
      this.scene.add(pool)
    }
  }

  // ------------------------------------------------------------- cámara

  private applyShot({ position, target, fov, drawer, sleeve }: (typeof SHOTS)[ShotName]) {
    this.eye.copy(toThree(position))
    this.target.copy(toThree(target))
    this.camera.userData.fov = fov
    this.drawer.position.x = drawer
    this.sleeve.position.x = sleeve
    this.sleeve.visible = sleeve > SLEEVE_GONE
    this.frameCamera()
  }

  /**
   * Encaja el plano de referencia (proporción 1,6) en el rectángulo `frame` como
   * `object-fit: contain`. El lienzo puede ser mayor que ese rectángulo: la proyección
   * se descentra para que lo que queda fuera siga siendo la misma escena.
   */
  private frameCamera() {
    const { clientWidth: width, clientHeight: height } = this.canvas
    const frame = this.frame ?? { x: 0, y: 0, w: width || 1, h: height || 1 }
    const aspect = frame.w / Math.max(frame.h, 1)
    const half = Math.tan(((this.camera.userData.fov as number) * Math.PI) / 360)
    const fit = Math.max(1, FRAME_RATIO / aspect)
    this.camera.aspect = aspect
    this.camera.fov = (Math.atan(half * fit) * 360) / Math.PI
    // Paralaje de puntero: la cámara orbita unos grados alrededor de lo que mira.
    const offset = this.eye.clone().sub(this.target)
    if (this.parallax.x || this.parallax.y) {
      const spherical = new Spherical().setFromVector3(offset)
      spherical.theta += this.parallax.x * 0.045
      spherical.phi = Math.min(Math.max(spherical.phi + this.parallax.y * 0.03, 0.2), 1.45)
      offset.setFromSpherical(spherical)
    }
    this.camera.position.copy(this.target).add(offset)
    this.camera.lookAt(this.target)
    if (this.frame && width && height) this.camera.setViewOffset(frame.w, frame.h, -frame.x, -frame.y, width, height)
    else this.camera.clearViewOffset()
    this.camera.updateProjectionMatrix()
  }

  setFrame(rect: Rect | null) {
    this.frame = rect
    this.frameCamera()
    this.renderNow()
  }

  resize(draw = true) {
    const { clientWidth: width, clientHeight: height } = this.canvas
    if (!width || !height) return
    // De noche el lienzo cubre la pantalla: se limita el número de píxeles, no solo la densidad.
    const cap = this.options.night ? (this.quality === 'high' ? 2 : 1.5) : 2
    const budget = this.options.night ? (this.quality === 'high' ? 2.4e6 : 1.2e6) : Infinity
    const ratio = Math.min(window.devicePixelRatio, cap, Math.sqrt(budget / (width * height)))
    const size = this.renderer.getSize(new Vector2())
    // Volver a dar el mismo tamaño borra el lienzo y reserva memoria otra vez.
    if (size.x === width && size.y === height && this.renderer.getPixelRatio() === ratio) {
      this.frameCamera()
      if (draw) this.renderNow()
      return
    }
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    if (this.lens) {
      const size = this.renderer.getDrawingBufferSize(new Vector2())
      this.lens.setSize(size.x, size.y)
    }
    this.frameCamera()
    if (draw) this.renderNow()
  }

  goTo(shot: ShotName, duration = 1.1) {
    if (shot === this.shot) return
    this.shot = shot
    const to = SHOTS[shot]
    if (this.options.reducedMotion || !this.slots.length) {
      this.applyShot(to)
      this.renderNow()
      return
    }
    this.sleeve.visible = true
    const eye = toThree(to.position)
    const target = toThree(to.target)
    this.context.add(() => {
      const move = gsap
        .timeline({ defaults: { duration, ease: 'power3.inOut', overwrite: 'auto' }, onUpdate: () => this.frameCamera(), onComplete: () => void (this.sleeve.visible = to.sleeve > SLEEVE_GONE) })
        .to(this.sleeve.position, { x: to.sleeve }, 0)
        .to(this.drawer.position, { x: to.drawer }, 0)
        .to(this.eye, { x: eye.x, y: eye.y, z: eye.z }, 0)
        .to(this.target, { x: target.x, y: target.y, z: target.z }, 0)
        .to(this.camera.userData, { fov: to.fov }, 0)
      this.track(move)
    })
  }

  /** Inclinación mínima hacia el puntero: da volumen sin marear. */
  lean(x: number, y: number) {
    if (this.options.reducedMotion || this.directed) return
    if (this.options.night) {
      // De noche no gira la caja: se mueve la cámara, como quien se asoma.
      this.parallax.tx = x
      this.parallax.ty = y
      this.keepAmbient()
      return
    }
    this.context.add(() => {
      this.track(gsap.to(this.rig.rotation, { y: x * 0.09, x: y * 0.05, duration: 0.9, ease: 'power2.out', overwrite: 'auto' }))
    })
  }

  // ------------------------------------------------------------- entrada

  /** Pose del primer instante: la caja lejos y casi a oscuras, la lente desenfocada. */
  prepareIntro(hero: Rect) {
    const final = SHOTS.entry
    this.shot = 'entry'
    this.directed = true
    this.applyShot(final)
    this.drawer.position.x = 0
    this.sleeve.position.x = 0
    this.sleeve.visible = true
    this.frame = hero
    const pose = this.introPose()
    pose.apply(0)
    this.sun.intensity = 0
    this.sun.color.set('#ff8a3d')
    this.sun.position.set(2, SUN.position.y, SUN.position.z)
    this.sun.shadow.intensity = 0
    this.scene.environmentIntensity = 0.05
    this.scene.environmentRotation.y = 1.2
    this.renderer.toneMappingExposure = 0.4
    for (const material of this.ikura) material.emissiveIntensity = 0
    if (this.pool) this.pool.material.uniforms.strength!.value = 0
    if (this.lens) {
      this.lens.uniforms.pull.value = 3.2
      this.lens.uniforms.tilt.value = 1.4
      this.lens.uniforms.glow.value = 0
    }
    this.renderNow()
  }

  /**
   * Cámara en coordenadas esféricas alrededor de lo que mira: el arco, la subida y el
   * acercamiento terminan en momentos distintos, así que el recorrido se curva en vez
   * de ir en línea recta. `apply(t)` coloca la cámara para un avance de 0 a 1 de cada pista.
   */
  private introPose() {
    const final = SHOTS.entry
    const endEye = toThree(final.position)
    const endTarget = toThree(final.target)
    const end = new Spherical().setFromVector3(endEye.clone().sub(endTarget))
    const state = {
      radius: end.radius * 1.6,
      phi: end.phi + 0.5,
      theta: end.theta - 0.45,
      fov: final.fov - 3,
      tx: endTarget.x - 0.7,
      tz: endTarget.z + 0.4,
      boxZ: -9,
      boxYaw: -0.5,
    }
    const start = { ...state }
    const goal = { radius: end.radius, phi: end.phi, theta: end.theta, fov: final.fov, tx: endTarget.x, tz: endTarget.z, boxZ: 0, boxYaw: 0 }
    const apply = (progress?: number) => {
      if (progress !== undefined) Object.assign(state, progress >= 1 ? goal : start)
      this.target.set(state.tx, endTarget.y, state.tz + state.boxZ)
      this.eye.setFromSpherical(new Spherical(state.radius, state.phi, state.theta)).add(this.target)
      this.camera.userData.fov = state.fov
      this.rig.position.z = state.boxZ
      this.rig.rotation.y = state.boxYaw
      this.frameCamera()
    }
    return { state, goal, apply }
  }

  /**
   * Añade la parte 3D de la entrada a la línea de tiempo de la portada, empezando en `at`.
   * Todo va en esa misma línea: si el móvil se atasca, caja y letras se frenan juntas.
   */
  buildIntro(timeline: gsap.core.Timeline, at: number, slot: Rect) {
    const lens = this.lens
    const pose = this.introPose()
    const { state, goal } = pose
    const final = SHOTS.entry
    const frame = { ...(this.frame ?? slot) }
    const center = new Vector3()
    const followFocus = () => {
      if (!lens) return
      center.set(this.drawer.position.x * 0.5, 0.4, 0).applyMatrix4(this.rig.matrixWorld).project(this.camera)
      lens.uniforms.focusY.value = center.y * 0.5 + 0.5
    }
    const update = () => {
      this.frame = frame
      pose.apply()
      followFocus()
    }
    const t = (seconds: number) => at + seconds
    const warm = new Color(SUN.color)
    timeline
      // Un solo sitio recoloca la cámara en cada fotograma de la entrada.
      .to({}, { duration: 2.5, onUpdate: update }, t(0))
      // Cámara: el arco lateral acaba antes, luego la subida, y el acercamiento se posa el último.
      .to(state, { theta: goal.theta, duration: 1.75, ease: 'power2.inOut' }, t(0))
      .to(state, { phi: goal.phi, duration: 1.85, ease: 'power2.inOut' }, t(0))
      .to(state, { radius: goal.radius, fov: goal.fov, duration: 2, ease: DOLLY }, t(0))
      // La mirada se adelanta al movimiento.
      .to(state, { tx: goal.tx, tz: goal.tz, duration: 1.7, ease: 'power2.inOut' }, t(0))
      // La caja se desliza por la barra hacia la luz y gira hasta quedar de frente.
      .to(state, { boxZ: goal.boxZ, duration: 1.5, ease: 'power3.out' }, t(0))
      .to(state, { boxYaw: goal.boxYaw, duration: 1.55, ease: SWING }, t(0))
      // Del centro de la pantalla a su sitio en la portada, mientras llegan las letras.
      .to(frame, { ...slot, duration: 0.9, ease: 'power3.inOut' }, t(1.35))
      // La lámpara: tungsteno que se calienta, con un titubeo del filamento.
      .to(this.sun.color, { r: warm.r, g: warm.g, b: warm.b, duration: 0.8, ease: 'power1.out' }, t(0.2))
      .to(this.sun, { intensity: 1.1, duration: 0.08, ease: 'power3.out' }, t(0.2))
      .to(this.sun, { intensity: 0.6, duration: 0.08, ease: 'power1.in' }, t(0.28))
      .to(this.sun, { intensity: SUN.intensity, duration: 0.54, ease: 'power2.out' }, t(0.36))
      .to(this.sun.position, { x: SUN.position.x, duration: 1.55, ease: SWING }, t(0.2))
      .to(this.sun.shadow, { intensity: 1, duration: 0.7, ease: 'power1.out' }, t(0.35))
      // Primero el contraluz, después el relleno, y un barrido de reflejo por el barniz.
      .to(this.scene, { environmentIntensity: ENV_INTENSITY, duration: 1.05, ease: 'sine.inOut' }, t(0.45))
      .to(this.scene.environmentRotation, { y: 0, duration: 1.65, ease: 'power2.inOut' }, t(0.2))
      .to(this.renderer, { toneMappingExposure: 1, duration: 1.1, ease: 'power2.out' }, t(0))
      // La caja se abre: un empujón hacia dentro y luego la funda y el cajón se separan.
      .to(this.sleeve.position, { x: 0.06, duration: 0.12, ease: 'power1.inOut' }, t(0.85))
      .to(this.sleeve.position, { x: final.sleeve, duration: 0.6, ease: SLEEVE }, t(0.97))
      .to(this.drawer.position, { x: -0.04, duration: 0.12, ease: 'power1.inOut' }, t(0.89))
      .to(this.drawer.position, { x: final.drawer, duration: 0.6, ease: SLEEVE }, t(1.01))
      .to(this.ikura, { emissiveIntensity: 0.22, duration: 0.5, ease: 'power1.out' }, t(1.35))

    if (this.pool) timeline.to(this.pool.material.uniforms.strength!, { value: 1, duration: 0.9, ease: 'power2.out' }, t(0.25))
    if (lens) {
      timeline
        .to(lens.uniforms.pull, { value: 0, duration: 0.95, ease: 'power2.out' }, t(0))
        .to(lens.uniforms.tilt, { value: 0, duration: 1.7, ease: 'power2.inOut' }, t(0))
      // El destello de los brillos solo donde sobra GPU: lee dos mips más por píxel.
      if (this.quality === 'high') {
        timeline
          .to(lens.uniforms.glow, { value: 0.5, duration: 0.45, ease: 'power2.in' }, t(0.55))
          .to(lens.uniforms.glow, { value: 0, duration: 0.7, ease: 'power2.out' }, t(1))
      }
    }

    // El cajón frena en seco: las piezas que ya ve la cámara siguen un poco por inercia.
    const edge = final.sleeve + SLEEVE_HALF
    for (const [index, slot] of this.slots.entries()) {
      if (final.drawer + slot.home.x - 0.5 < edge) continue
      const spec = this.hopFor(slot, index)
      const proxy = { t: 0 }
      timeline.to(proxy, { t: hopDuration(spec), duration: hopDuration(spec), ease: 'none', onUpdate: () => this.poseHop(slot, proxy.t, spec) }, t(1.5 + waveDelay(slot.home.x, 2.8, 0.05)))
    }
    timeline.call(() => this.endIntro(), undefined, t(2.5))
    this.track(timeline)
  }

  /** Cada pieza salta según lo que pesa: el nigiri apenas, el maki un poco más. Nada al azar. */
  private hopFor(slot: Slot, index: number): HopSpec {
    const base = { Salmon: 0.2, Tuna: 0.2, Ebi: 0.22, Tamago: 0.18, Ikura: 0.3, MakiSalmon: 0.36, MakiKappa: 0.4, MakiTuna: 0.34, Wasabi: 0.08 }[slot.kind] ?? 0.25
    return { height: base * (index % 2 ? 0.85 : 1), tilt: slot.kind === 'Wasabi' ? 0.06 : 0.16, heading: 0 }
  }

  private poseHop(slot: Slot, time: number, spec: HopSpec) {
    const pose = hopAt(time, spec)
    const { holder, home, yaw } = slot
    holder.position.y = home.y + pose.y
    // Cabecea hacia la derecha, hacia donde iba el cajón. El giro se aplica en ejes de la bandeja.
    holder.quaternion.setFromEuler(new Euler(0, yaw, 0)).premultiply(TILT.setFromAxisAngle(FORWARD, -pose.tilt))
    const side = 1 / Math.sqrt(pose.squash)
    holder.scale.set(side, pose.squash, side)
  }

  /** Estado final sin animación: para quien ya la vio, para el salto y para el movimiento reducido. */
  finishIntro(slot: Rect) {
    this.context.add(() => gsap.killTweensOf([this.sun, this.sun.position, this.sun.color, this.sun.shadow, this.scene, this.scene.environmentRotation, this.renderer]))
    this.shot = 'entry'
    this.frame = slot
    this.rig.position.set(0, 0, 0)
    this.rig.rotation.set(0, 0, 0)
    this.applyShot(SHOTS.entry)
    this.sun.color.set(SUN.color)
    this.sun.intensity = SUN.intensity
    this.sun.position.copy(SUN.position)
    this.sun.shadow.intensity = 1
    this.scene.environmentIntensity = ENV_INTENSITY
    this.scene.environmentRotation.set(0, 0, 0)
    this.renderer.toneMappingExposure = 1
    for (const material of this.ikura) material.emissiveIntensity = 0.22
    if (this.pool) this.pool.material.uniforms.strength!.value = 1
    if (this.lens) {
      this.lens.uniforms.pull.value = 0
      this.lens.uniforms.tilt.value = 0
      this.lens.uniforms.glow.value = 0
    }
    for (const slot of this.slots) {
      slot.holder.position.copy(slot.home)
      slot.holder.rotation.set(0, slot.yaw, 0)
      slot.holder.scale.setScalar(1)
    }
    this.endIntro()
  }

  private endIntro() {
    this.directed = false
    this.frameCamera()
    // Con ratón, la escena sigue respirando un rato; en el móvil, solo tras tocarla.
    if (this.quality === 'high' && window.matchMedia('(pointer: fine)').matches) this.keepAmbient()
    this.renderNow()
  }

  // ------------------------------------------------------------- después de la entrada

  /** Sigue viva unos segundos tras cada gesto; después se queda quieta y no gasta batería. */
  keepAmbient(seconds = 20) {
    if (this.options.reducedMotion || !this.options.night) return
    this.ambientUntil = performance.now() + seconds * 1000
    this.wake()
  }

  /** Puntero sobre la caja, en píxeles CSS del lienzo: la pieza de debajo se levanta un poco. */
  hover(x: number | null, y = 0): boolean {
    if (this.directed || this.options.reducedMotion) return false
    const slot = x === null ? null : this.pick(x, y)
    if (slot === this.hovered) return slot !== null
    const previous = this.hovered
    this.hovered = slot
    this.context.add(() => {
      if (previous && !previous.eaten) this.track(gsap.to(previous.holder.position, { y: previous.home.y, duration: 0.45, ease: 'power3.out', overwrite: 'auto' }))
      if (slot) this.track(gsap.to(slot.holder.position, { y: slot.home.y + 0.14, duration: 0.35, ease: 'power3.out', overwrite: 'auto' }))
    })
    return slot !== null
  }

  /** Un toque sobre una pieza que se ve la hace saltar. Devuelve si había pieza. */
  tap(x: number, y: number): boolean {
    if (this.directed || this.options.reducedMotion) return false
    const slot = this.pick(x, y)
    if (!slot) return false
    // El salto parte de la bandeja: la pieza deja de contar como «levantada».
    if (this.hovered === slot) this.hovered = null
    const index = this.slots.indexOf(slot)
    const spec = { ...this.hopFor(slot, index), height: this.hopFor(slot, index).height * 1.6 }
    const proxy = { t: 0 }
    this.context.add(() => {
      gsap.killTweensOf(slot.holder.position)
      this.track(gsap.to(proxy, { t: hopDuration(spec), duration: hopDuration(spec), ease: 'none', onUpdate: () => this.poseHop(slot, proxy.t, spec) }))
    })
    this.keepAmbient(6)
    return true
  }

  private pick(x: number, y: number): Slot | null {
    const { clientWidth: width, clientHeight: height } = this.canvas
    if (!width || !height) return null
    this.pointer.set((x / width) * 2 - 1, -(y / height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const holders = this.slots.filter((slot) => !slot.eaten && slot.holder.visible).map((slot) => slot.holder)
    const hit = this.raycaster.intersectObjects(holders, true)[0]
    if (!hit) return null
    // Lo que tapa la funda no se puede tocar.
    let node: Object3D | null = hit.object
    while (node && !node.name.startsWith('slot')) node = node.parent
    const slot = this.slots.find((item) => item.holder === node) ?? null
    if (slot && this.drawer.position.x + slot.home.x - 0.4 < this.sleeve.position.x + SLEEVE_HALF) return null
    return slot
  }

  /** La lámpara respira: la sombra y los brillos se mueven casi nada, como una luz colgada. */
  private ambient(now: number) {
    const t = now / 1000
    this.sun.position.x = SUN.position.x + Math.sin(t * 0.7) * 0.35
    this.sun.position.z = SUN.position.z + Math.cos(t * 0.53) * 0.25
    this.scene.environmentRotation.y = Math.sin(t * 0.41) * 0.035
    // El paralaje sigue al puntero con un retardo exponencial (τ ≈ 0,25 s).
    const k = 1 - Math.exp(-(now - this.lastDraw) / 250)
    this.parallax.x += (this.parallax.tx - this.parallax.x) * Math.min(Math.max(k, 0), 1)
    this.parallax.y += (this.parallax.ty - this.parallax.y) * Math.min(Math.max(k, 0), 1)
    this.frameCamera()
  }

  // ------------------------------------------------------------- piezas

  /** Alguien se come una pieza. `towards` es el lado de la pantalla hacia el que sale. */
  eat(towards: 'up' | 'down' | 'left' | 'right') {
    const left = this.slots.filter((slot) => slot.edible && !slot.eaten)
    if (!left.length) return
    const slot = left[Math.floor(Math.random() * left.length)]!
    slot.eaten = true
    const { holder, home } = slot
    if (this.options.reducedMotion) {
      holder.visible = false
      this.renderNow()
    } else {
      const exit = { up: [0, -3.4], down: [0, 3.8], left: [-4.5, 0.4], right: [4.5, 0.4] }[towards] as [number, number]
      const spin = (Math.random() - 0.5) * 1.6
      this.context.add(() => {
        gsap.killTweensOf([holder.position, holder.scale, holder.rotation])
        const leave = gsap
          .timeline({ onComplete: () => void (holder.visible = false) })
          .to(holder.position, { y: 2.5, duration: 0.26, ease: 'power2.out' }, 0)
          .to(holder.position, { x: home.x * 0.6 + exit[0], z: home.z * 0.6 + exit[1], duration: 0.46, ease: 'power1.in' }, 0.04)
          .to(holder.rotation, { z: spin, duration: 0.5, ease: 'none' }, 0)
          .to(holder.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.24, ease: 'power2.in' }, 0.26)
        this.track(leave)
      })
    }
    if (left.length <= REFILL_BELOW) this.refill(0.35)
  }

  /** Vuelve una pieza a la bandeja: alguien ha restado o deshecho. */
  putBack() {
    const slot = this.slots.filter((item) => item.eaten).at(-1)
    if (slot) this.drop([slot], 0)
  }

  refill(delay = 0) {
    this.drop(this.slots.filter((slot) => slot.eaten), delay)
  }

  private drop(slots: Slot[], delay: number) {
    slots.forEach((slot, index) => {
      slot.eaten = false
      const { holder, home, yaw } = slot
      const settle = () => {
        holder.visible = true
        holder.rotation.set(0, yaw, 0)
      }
      if (this.options.reducedMotion) {
        holder.position.copy(home)
        holder.scale.setScalar(1)
        settle()
        return
      }
      const at = delay + index * 0.045
      this.context.add(() => {
        gsap.killTweensOf([holder.position, holder.scale, holder.rotation])
        const land = gsap
          .timeline({ delay: at })
          .call(settle)
          .fromTo(holder.position, { x: home.x, y: 1.7, z: home.z }, { y: home.y, duration: 0.42, ease: 'bounce.out' }, 0)
          .fromTo(holder.scale, { x: 0.5, y: 0.5, z: 0.5 }, { x: 1, y: 1, z: 1, duration: 0.24, ease: 'back.out(2)' }, 0)
        this.track(land)
      })
    })
    if (this.options.reducedMotion) this.renderNow()
  }

  /** Toda la bandeja salta en ola: hito o victoria. */
  cheer() {
    if (this.options.reducedMotion || this.directed) return
    const ready = this.slots.filter((slot) => !slot.eaten)
    this.context.add(() => {
      for (const { holder, home } of ready) {
        const hop = gsap
          .timeline({ delay: (home.x + 3) * 0.06 })
          .to(holder.position, { y: home.y + 0.75, duration: 0.2, ease: 'power2.out' })
          .to(holder.position, { y: home.y, duration: 0.42, ease: 'bounce.out' })
        this.track(hop)
      }
    })
  }

  // ------------------------------------------------------------- bucle

  /** Pinta un fotograma aunque nada se mueva (por ejemplo, tras congelar la entrada en un instante). */
  redraw() {
    this.wake()
  }

  private renderNow() {
    if (this.disposed) return
    if (this.lens) this.lens.render(this.renderer, this.scene, this.camera)
    else this.renderer.render(this.scene, this.camera)
  }

  /** Dibuja mientras dure la animación. Su reloj manda: en un móvil lento puede ir por detrás del real. */
  private track(animation: gsap.core.Animation) {
    this.running.add(animation)
    this.wake()
  }

  /** GSAP saca del árbol lo que termina o se cancela. */
  private get animating() {
    for (const animation of this.running) if (!animation.parent || animation.paused()) this.running.delete(animation)
    return this.running.size > 0
  }

  private wake(seconds = 0.1) {
    this.activeUntil = Math.max(this.activeUntil, performance.now() + seconds * 1000)
    if (!this.frame_ && !this.disposed) this.frame_ = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    this.frame_ = 0
    if (this.disposed || !this.visible || document.hidden) return
    const animating = this.animating
    const ambient = !this.directed && now < this.ambientUntil
    // En reposo basta con 30 fotogramas por segundo: el movimiento ambiental es lentísimo.
    const due = animating || now < this.activeUntil || now - this.lastDraw > 32
    if (due) {
      if (ambient) this.ambient(now)
      this.renderNow()
      this.lastDraw = now
    }
    if (animating || ambient || now < this.activeUntil) this.frame_ = requestAnimationFrame(this.tick)
  }

  private onContextLost = (event: Event) => {
    event.preventDefault()
    this.options.onLost()
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frame_)
    this.observer.disconnect()
    this.context.revert()
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
    document.removeEventListener('visibilitychange', this.onVisible)
    this.scene.traverse((node) => {
      if (!(node instanceof Mesh)) return
      node.geometry.dispose()
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        for (const value of Object.values(material as object)) {
          if (value && typeof value === 'object' && 'isTexture' in value) (value as CanvasTexture).dispose()
        }
        ;(material as MeshStandardMaterial).dispose()
      }
    })
    this.lens?.dispose()
    this.scene.environment?.dispose()
    this.renderer.dispose()
  }
}
