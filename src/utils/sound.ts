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
  shuffle: (reduced: boolean) => {
    for (const offset of reduced ? [0] : [0, .22, .39]) tone(680, .14, offset, .027, 170, 'triangle')
  },
  rattle: (reduced: boolean) => {
    for (const offset of reduced ? [0] : [0, .09, .18, .28, .39, .5]) tone(340, .048, offset, .036, 130, 'triangle')
  },
  cards: (reduced: boolean) => {
    tone(290, .18, 0, .055, 820, 'triangle')
    if (!reduced) for (let index = 0; index < 5; index++) tone(480 + index * 40, .065, .22 + index * .09, .023, 230, 'triangle')
  },
  capsule: (reduced: boolean) => {
    if (!reduced) {
      for (const offset of [.05, .16, .24, .31, .39, .48]) tone(630, .035, offset, .055, 170, 'triangle')
      for (const offset of [.57, .66, .78, .84, .99, 1.09]) tone(340, .048, offset, .032, 130, 'triangle')
      tone(165, .13, 1.42, .095, 60, 'triangle')
      tone(240, .085, 1.59, .045, 94, 'triangle')
    }
    tone(390, .19, reduced ? 0 : 2.07, .064, 980, 'triangle')
  },
  win: () => {
    const melody = [523.25, 659.25, 783.99, 1046.5]
    melody.forEach((note, index) => tone(note, 0.31, index * 0.12, 0.13, note, 'triangle'))
    melody.slice(0, 3).forEach((note) => tone(note, 0.65, 0.38, 0.075))
  },
  next: () => { tone(440, 0.2, 0, 0.075); tone(349.23, 0.33, 0.14, 0.08) },
}
