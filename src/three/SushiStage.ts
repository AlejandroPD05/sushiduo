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
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { LabelArt } from '../art/compose'
import { drawLabel } from '../art/drawLabel'
import { FRAME_RATIO, LAYOUT, SHOTS, type ShotName } from './layout'

const MODEL = '/models/sushi.glb'
/** Con menos piezas que esto, la bandeja se vuelve a llenar. */
const REFILL_BELOW = 5
/** Más allá, la funda está fuera de plano; se oculta para que no asome en pantallas anchas. */
const SLEEVE_GONE = -9

/** Blender (Z arriba) → three (Y arriba). */
const toThree = ([x, y, z]: readonly [number, number, number]) => new Vector3(x, z, -y)

interface Slot {
  holder: Group
  eaten: boolean
  edible: boolean
  home: Vector3
}

export interface StageOptions {
  shot: ShotName
  reducedMotion: boolean
  onLost(): void
}

/** Escena de la caja. Solo dibuja cuando algo se mueve: en reposo no gasta batería. */
export class SushiStage {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, FRAME_RATIO, 1, 60)
  private rig = new Group()
  private drawer = new Object3D()
  private sleeve = new Object3D()
  private slots: Slot[] = []
  private target = new Vector3()
  private label: MeshStandardMaterial | null = null
  private activeUntil = 0
  private running = new Set<gsap.core.Animation>()
  private frame = 0
  private visible = true
  private disposed = false
  private context = gsap.context(() => {})
  private shot: ShotName
  private observer: IntersectionObserver
  private canvas: HTMLCanvasElement
  private options: StageOptions

  constructor(canvas: HTMLCanvasElement, options: StageOptions) {
    this.canvas = canvas
    this.options = options
    this.shot = options.shot
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.toneMappingExposure = 1
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.setClearColor(0, 0)
    this.scene.add(this.rig)
    this.buildLights()
    this.applyShot(SHOTS[this.shot])
    canvas.addEventListener('webglcontextlost', this.onContextLost)
    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true
      if (this.visible) this.wake()
    })
    this.observer.observe(canvas)
  }

  async load() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const { scene: model } = await loader.loadAsync(MODEL)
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

    for (const [kind, x, y, degrees] of LAYOUT) {
      const source = model.getObjectByName(kind)!
      const holder = new Group()
      const piece = source.clone()
      // La posición del nodo se respeta: al cuantizar la malla, guarda ahí su desplazamiento.
      holder.add(piece)
      holder.position.set(x, 0.03, -y)
      holder.rotation.y = (degrees * Math.PI) / 180
      this.drawer.add(holder)
      this.slots.push({ holder, eaten: false, edible: kind !== 'Wasabi', home: holder.position.clone() })
    }
    this.applyShot(SHOTS[this.shot])
    this.resize()
    await this.renderer.compileAsync(this.scene, this.camera)
    this.renderNow()
  }

  private tuneMaterial(material: MeshPhysicalMaterial) {
    material.envMapIntensity = 1
    if (material.name === 'Ikura') {
      // La luz que atraviesa la hueva, sin pagar una pasada de transmisión.
      material.emissive = new Color('#ff3d08')
      material.emissiveIntensity = 0.22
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
    this.label.map?.dispose()
    this.label.map = texture
    this.label.needsUpdate = true
    this.wake()
  }

  /** Tres ventanas de luz, como en el plató de Blender, horneadas en un mapa de entorno. */
  private buildLights() {
    const room = new Scene()
    room.background = new Color(0.62, 0.53, 0.51)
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
    const generator = new PMREMGenerator(this.renderer)
    this.scene.environment = generator.fromScene(room, 0.03).texture
    this.scene.environmentIntensity = 0.78
    generator.dispose()
    room.traverse((node) => {
      if (node instanceof Mesh) {
        node.geometry.dispose()
        ;(node.material as MeshBasicMaterial).dispose()
      }
    })

    const sun = new DirectionalLight('#fff1dd', 2.1)
    sun.position.set(-5.5, 9.5, -6)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.radius = 5
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.03
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 26 })
    this.scene.add(sun)

    const floor = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ color: '#32113b', opacity: 0.3 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.25
    floor.receiveShadow = true
    this.scene.add(floor)
  }

  // ------------------------------------------------------------- cámara

  private applyShot({ position, target, fov, drawer, sleeve }: (typeof SHOTS)[ShotName]) {
    this.camera.position.copy(toThree(position))
    this.target.copy(toThree(target))
    this.camera.userData.fov = fov
    this.drawer.position.x = drawer
    this.sleeve.position.x = sleeve
    this.sleeve.visible = sleeve > SLEEVE_GONE
    this.frameCamera()
  }

  /** Equivale a `object-fit: contain` sobre el encuadre de referencia. */
  private frameCamera() {
    const half = Math.tan(((this.camera.userData.fov as number) * Math.PI) / 360)
    const fit = Math.max(1, FRAME_RATIO / this.camera.aspect)
    this.camera.fov = (Math.atan(half * fit) * 360) / Math.PI
    this.camera.lookAt(this.target)
    this.camera.updateProjectionMatrix()
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas
    if (!width || !height) return
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.frameCamera()
    this.renderNow()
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
    const camera = toThree(to.position)
    const target = toThree(to.target)
    this.context.add(() => {
      const move = gsap
        .timeline({ defaults: { duration, ease: 'power3.inOut', overwrite: 'auto' }, onUpdate: () => this.frameCamera(), onComplete: () => void (this.sleeve.visible = to.sleeve > SLEEVE_GONE) })
        .to(this.sleeve.position, { x: to.sleeve }, 0)
        .to(this.drawer.position, { x: to.drawer }, 0)
        .to(this.camera.position, { x: camera.x, y: camera.y, z: camera.z }, 0)
        .to(this.target, { x: target.x, y: target.y, z: target.z }, 0)
        .to(this.camera.userData, { fov: to.fov }, 0)
      this.track(move)
    })
  }

  /** Inclinación mínima hacia el puntero: da volumen sin marear. */
  lean(x: number, y: number) {
    if (this.options.reducedMotion) return
    this.context.add(() => {
      this.track(gsap.to(this.rig.rotation, { y: x * 0.09, x: y * 0.05, duration: 0.9, ease: 'power2.out', overwrite: 'auto' }))
    })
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
      const { holder, home } = slot
      const [, , , degrees] = LAYOUT[this.slots.indexOf(slot)]!
      const settle = () => {
        holder.visible = true
        holder.rotation.set(0, (degrees * Math.PI) / 180, 0)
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
    if (this.options.reducedMotion) return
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

  private renderNow() {
    if (!this.disposed) this.renderer.render(this.scene, this.camera)
  }

  /** Dibuja mientras dure la animación. Su reloj manda: en un móvil lento puede ir por detrás del real. */
  private track(animation: gsap.core.Animation) {
    this.running.add(animation)
    this.wake()
  }

  /** GSAP saca del árbol lo que termina o se cancela. */
  private get animating() {
    for (const animation of this.running) if (!animation.parent) this.running.delete(animation)
    return this.running.size > 0
  }

  private wake(seconds = 0.1) {
    this.activeUntil = Math.max(this.activeUntil, performance.now() + seconds * 1000)
    if (!this.frame && !this.disposed) this.frame = requestAnimationFrame(this.tick)
  }

  private tick = () => {
    this.frame = 0
    if (this.disposed || !this.visible) return
    this.renderNow()
    if (this.animating || performance.now() < this.activeUntil) this.frame = requestAnimationFrame(this.tick)
  }

  private onContextLost = (event: Event) => {
    event.preventDefault()
    this.options.onLost()
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
    this.context.revert()
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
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
    this.scene.environment?.dispose()
    this.renderer.dispose()
  }
}
