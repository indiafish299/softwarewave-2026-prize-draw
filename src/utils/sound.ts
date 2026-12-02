let context: AudioContext | undefined

export function prepareSound() {
  try {
    const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Audio) return
    context ??= new Audio()
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch { /* Audio is optional on kiosk devices. */ }
}

function tone(frequency: number, duration: number, offset = 0, volume = 0.1, end = frequency, type: OscillatorType = 'sine') {
  if (context?.state !== 'running') return
  const time = context.currentTime + offset
  const oscillator = context.createOscillator()
  const envelope = context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, time)
  oscillator.frequency.exponentialRampToValueAtTime(end, time + duration)
  envelope.gain.setValueAtTime(0.001, time)
  envelope.gain.exponentialRampToValueAtTime(volume, time + 0.009)
  envelope.gain.exponentialRampToValueAtTime(0.001, time + duration)
  oscillator.connect(envelope).connect(context.destination)
  oscillator.start(time)
  oscillator.stop(time + duration)
}

export const sounds = {
  tick: () => tone(920, 0.034, 0, 0.045, 430, 'triangle'),
  paper: () => tone(540, 0.2, 0.13, 0.07, 220, 'triangle'),
  cards: () => tone(250, 0.24, 0, 0.07, 920, 'triangle'),
  capsule: () => {
    for (let step = 0; step < 8; step++) tone(170 + step % 3 * 100, 0.075, step * 0.09, 0.065, 140, 'triangle')
    tone(170, 0.24, 0.83, 0.12, 80)
  },
  win: () => {
    const melody = [523.25, 659.25, 783.99, 1046.5]
    melody.forEach((note, index) => tone(note, 0.31, index * 0.12, 0.13, note, 'triangle'))
    melody.slice(0, 3).forEach((note) => tone(note, 0.65, 0.38, 0.075))
  },
  next: () => { tone(440, 0.2, 0, 0.075); tone(349.23, 0.33, 0.14, 0.08) },
}
