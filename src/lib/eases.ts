import gsap from 'gsap'
import { CustomEase } from 'gsap/CustomEase'

gsap.registerPlugin(CustomEase)

/** Funda de una caja de cerillas: arranque con resistencia, recorrido y un tope de apenas un 1 %. */
export const SLEEVE = CustomEase.create('sushiSleeve', 'M0,0 C0.4,0 0.2,1.03 0.55,1.012 C0.7,1.003 0.85,1 1,1')
/** Acercamiento de cámara: sale despacio (la caja aún está a oscuras) y se posa largo, sin rebote. */
export const DOLLY = CustomEase.create('sushiDolly', 'M0,0 C0.3,0 0.12,1 1,1')
/** La lámpara oscila una vez y se queda quieta. */
export const SWING = CustomEase.create('sushiSwing', 'M0,0 C0.45,0 0.3,1.04 0.62,1.01 C0.75,1.002 0.88,1 1,1')
