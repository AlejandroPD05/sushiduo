import { prefs } from '../data/prefs'

let audio: AudioContext | null = null

/** Dos golpes de madera cortos, como palillos. Sin archivos que descargar. */
function knock(pitch: number) {
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
  const at = audio.currentTime
  for (const [offset, ratio] of [[0, 1], [0.028, 1.34]] as const) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(pitch * ratio, at + offset)
    osc.frequency.exponentialRampToValueAtTime(pitch * ratio * 0.6, at + offset + 0.05)
    gain.gain.setValueAtTime(0.22, at + offset)
    gain.gain.exponentialRampToValueAtTime(0.001, at + offset + 0.07)
    osc.connect(gain).connect(audio.destination)
    osc.start(at + offset)
    osc.stop(at + offset + 0.08)
  }
}

export function feedback(kind: 'add' | 'remove' | 'milestone' | 'win') {
  const { sound, haptics } = prefs.get()
  if (haptics) navigator.vibrate?.({ add: 12, remove: [8, 30, 8], milestone: [14, 40, 22], win: [30, 60, 30, 60, 80] }[kind])
  if (!sound) return
  if (kind === 'add') knock(920)
  else if (kind === 'remove') knock(520)
  else [760, 960, 1240].forEach((pitch, i) => window.setTimeout(() => knock(pitch), i * 90))
}
