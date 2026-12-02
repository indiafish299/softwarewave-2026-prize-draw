import { Button } from '@astryxdesign/core/Button'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Aperture, CircleDot, Gift, Hand, RotateCw, Shuffle, Sparkles } from 'lucide-react'
import { modes, type Mode, type Prize } from '../model'
import { randomUnit, shuffled, wheelSlices } from '../utils/drawEngine'
import { prepareSound, sounds } from '../utils/sound'

export const modeIcons = { wheel: Aperture, cards: Sparkles, capsule: CircleDot }
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export interface Round { prize: Prize; displayed: Prize[]; cardAlternatives: Prize[]; mode: Mode; equal: boolean; sound: boolean; target: number }
const cardSlots = [0, 1, 2, 3, 4, 5]
const mascots = [
  'images/characters/meister-school.png',
  'images/characters/meister-sw.png',
  'images/characters/meister-game.png',
].map((path) => import.meta.env.BASE_URL + path)
const degree = Math.PI / 180
const wheelRadius = 220
const pinInset = 13
const pinRadius = 5.2
const mod = (number: number) => ((number % 360) + 360) % 360

function inkFor(hex: string) {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.18 ? '#101521' : '#ffffff'
}

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : undefined
const splitLabel = (text: string) => graphemes
  ? Array.from(graphemes.segment(text), ({ segment }) => segment)
  : Array.from(text)

function drawSliceLabel(
  ctx: CanvasRenderingContext2D,
  { prize, start, end }: ReturnType<typeof wheelSlices>[number],
  { hubRadius, rimRadius, unitsPerPixel, family }: {
    hubRadius: number; rimRadius: number; unitsPerPixel: number; family: string
  },
) {
  const angle = ((start + end) / 2 - 90) * degree
  const halfSweep = Math.min(90, (end - start) / 2) * degree
  if (halfSweep <= 0) return
  const flipped = Math.cos(angle) < 0
  const direction = flipped ? -1 : 1
  const gap = 3
  const title = prize.name.replace(/\s+/g, ' ').trim()
  const subtitle = (prize.subtitle || prize.description || '').replace(/\s+/g, ' ').trim()
  const subtitlePrefix = splitLabel(subtitle).slice(0, 3).join('')
  const words = title.split(' ')
  const titlePairs = words.slice(1).map((_, index) => [
    words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' '),
  ])

  ctx.save()
  ctx.rotate(angle + (flipped ? Math.PI : 0))
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = inkFor(prize.color)

  function measure(text: string, size: number, weight: number) {
    const font = `${weight} ${size}px ${family}`
    ctx.font = font
    const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right,
      actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = ctx.measureText(text)
    return { text, font, left, width: left + right, ascent, descent }
  }
  type Line = ReturnType<typeof measure>

  function place(lines: Line[]) {
    const height = lines.reduce((total, line) => total + line.ascent + line.descent, gap * (lines.length - 1))
    let top = -height / 2
    return lines.map((line) => {
      const y = top + line.ascent
      top = y + line.descent + gap
      const across = Math.max(Math.abs(y - line.ascent), Math.abs(y + line.descent))
      // Every ink corner must clear the hub, both slice edges and the pin ring.
      const inner = Math.max(hubRadius, (gap + across * Math.cos(halfSweep)) / Math.sin(halfSweep))
      const outer = Math.sqrt(Math.max(0, rimRadius ** 2 - across ** 2))
      const x = direction * (inner + outer) / 2 - line.width / 2 + line.left
      return { ...line, x, y, fits: line.width <= outer - inner }
    })
  }

  function fit(lines: Line[]) {
    const positioned = place(lines)
    return positioned.every((line) => line.fits) ? positioned : undefined
  }

  function shorten(text: string, tryLabel: (label: string) => ReturnType<typeof fit>) {
    const characters = splitLabel(text)
    while (characters.length > 1) {
      characters.pop()
      const candidate = tryLabel(characters.join('').trimEnd() + '…')
      if (candidate) return candidate
    }
  }

  function fitSubtitle(lines: Line[], titleSize: number) {
    if (!subtitle) return
    const largest = Math.min(21, titleSize * .78)
    const smallest = Math.min(largest, 9 * unitsPerPixel)
    const withSubtitle = (text: string, size: number) => fit([...lines, measure(text, size, 700)])
    for (const size of [largest, (largest + smallest) / 2, smallest]) {
      const candidate = withSubtitle(subtitle, size)
      if (candidate) return candidate
    }
    if (withSubtitle(subtitlePrefix + '…', smallest)) return shorten(subtitle, (text) => withSubtitle(text, smallest))
  }

  const minSize = Math.min(30, 11 * unitsPerPixel)
  const maxSize = Math.min(32, Math.max(minSize, 28 * unitsPerPixel))
  let layout: ReturnType<typeof fit>
  for (let size = maxSize; size >= minSize; size = size === minSize ? -1 : Math.max(minSize, size - 1)) {
    const single = [measure(title, size, 850)]
    const pairs = titlePairs.map((pair) => pair.map((line) => measure(line, size, 850)))
      .sort((a, b) => Math.abs(a[0].width - a[1].width) - Math.abs(b[0].width - b[1].width))
    for (const lines of [single, ...pairs]) {
      const candidate = fit(lines)
      if (!candidate) continue
      layout = fitSubtitle(lines, size) ?? candidate
      break
    }
    if (layout) break
  }

  // Labels beyond the readable capacity of the slice keep their full text in the stock list and result.
  if (!layout) {
    for (const size of [minSize, minSize * .8, minSize * .6]) {
      const tryLabel = (label: string) => fit([measure(label, size, 850)])
      layout = tryLabel(title) ?? shorten(title, tryLabel)
      if (layout) {
        layout = fitSubtitle([measure(layout[0].text, size, 850)], size) ?? layout
        break
      }
    }
  }
  for (const line of layout ?? []) {
    ctx.font = line.font
    ctx.fillText(line.text, line.x, line.y)
  }
  ctx.restore()
}

function Wheel({ prizes, equal, round, finish }: { prizes: Prize[]; equal: boolean; round: Round | null; finish: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const figure = useRef<HTMLElement>(null)
  const disc = useRef<HTMLElement>(null)
  const pointer = useRef<HTMLElement>(null)
  const rotation = useRef(0)
  const slices = useMemo(() => wheelSlices(prizes, equal), [prizes, equal])
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const render = () => {
      // The canvas can be rotating when a resize is delivered.
      const size = Math.round(element.clientWidth * Math.min(3, devicePixelRatio || 1))
      if (!size) return
      element.width = size
      element.height = size
      const ctx = element.getContext('2d')
      if (!ctx) return
      const radius = wheelRadius
      const diameter = radius * 2
      ctx.scale(size / diameter, size / diameter)
      ctx.translate(radius, radius)
      const family = getComputedStyle(element).fontFamily || 'system-ui, sans-serif'
      ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fillStyle = '#272b42'; ctx.fill()
      for (const { prize, start, end } of slices) {
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, radius, (start - 90) * degree, (end - 90) * degree)
        ctx.closePath()
        ctx.fillStyle = prize.color
        ctx.fill()
      }
      // Lacquer shading: a soft lift toward the hub and a darker outer edge under the rim.
      const shade = ctx.createRadialGradient(0, 0, 24, 0, 0, radius)
      shade.addColorStop(0, 'rgba(255,255,255,0.2)')
      shade.addColorStop(0.46, 'rgba(255,255,255,0)')
      shade.addColorStop(0.84, 'rgba(0,0,0,0.03)')
      shade.addColorStop(1, 'rgba(0,0,0,0.26)')
      ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fillStyle = shade; ctx.fill()
      if (slices.length > 1) {
        ctx.lineWidth = 2.5
        ctx.strokeStyle = 'rgba(255,255,255,0.72)'
        for (const { start } of slices) {
          const edge = (start - 90) * degree
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(edge) * radius, Math.sin(edge) * radius); ctx.stroke()
        }
      }
      const unitsPerPixel = diameter / element.clientWidth
      const hubRadius = (figure.current?.querySelector('.wheel-hub')?.clientWidth ?? 0) / 2 * unitsPerPixel + 7
      const rimRadius = radius - pinInset - pinRadius - 5
      for (const slice of slices) drawSliceLabel(ctx, slice, { hubRadius, rimRadius, unitsPerPixel, family })
      // Pegs at every slice edge: the pointer visibly catches on these while the wheel turns.
      if (slices.length > 1) for (const { start } of slices) {
        const edge = (start - 90) * degree
        const px = Math.cos(edge) * (radius - pinInset)
        const py = Math.sin(edge) * (radius - pinInset)
        const peg = ctx.createRadialGradient(px - 1.6, py - 1.6, 0.5, px, py, 5.5)
        peg.addColorStop(0, '#ffffff')
        peg.addColorStop(0.55, '#dcd6e8')
        peg.addColorStop(1, '#6f6a86')
        ctx.beginPath(); ctx.arc(px, py, pinRadius, 0, Math.PI * 2); ctx.fillStyle = peg; ctx.fill()
      }
    }
    render()
    const observer = new ResizeObserver(render)
    observer.observe(element)
    document.fonts.addEventListener('loadingdone', render)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', render)
    }
  }, [slices])

  useEffect(() => {
    if (!round) return
    const winning = slices.find((slice) => slice.prize.id === round.prize.id)
    if (!winning) { finish(); return }
    const start = rotation.current
    const landing = winning.start + (winning.end - winning.start) * (0.26 + randomUnit() * 0.48)
    const destination = start + 360 * 6 + mod(-landing - start)
    const duration = reducedMotion() ? 0 : 3850
    let started: number | undefined
    let frame: number
    let previousIndex = -1
    let lastTick = -100
    if (duration) figure.current?.classList.add('is-spinning')
    const animate = (time: number) => {
      started ??= time
      const elapsed = time - started
      const progress = duration ? Math.min(1, elapsed / duration) : 1
      rotation.current = start + (destination - start) * (1 - (1 - progress) ** 4)
      disc.current?.style.setProperty('--rotation', mod(rotation.current) + 'deg')
      const underPointer = mod(-rotation.current)
      const index = slices.findIndex((slice) => underPointer >= slice.start && underPointer < slice.end)
      if (duration && previousIndex !== -1 && index !== previousIndex && elapsed - lastTick >= 38) {
        // Faster passes flick the pin harder; slow passes let it spring back with a small overshoot.
        const interval = elapsed - lastTick
        const swing = 13 + 11 * Math.min(1, 90 / interval)
        lastTick = elapsed
        const flick = pointer.current
        flick?.getAnimations?.().forEach((animation) => animation.cancel())
        flick?.animate?.([
          { rotate: '0deg' },
          { rotate: -swing + 'deg', offset: 0.2 },
          { rotate: swing * 0.3 + 'deg', offset: 0.56 },
          { rotate: -swing * 0.08 + 'deg', offset: 0.82 },
          { rotate: '0deg' },
        ], { duration: Math.min(280, Math.max(130, interval * 1.15)), easing: 'cubic-bezier(.25,.8,.35,1)' })
        if (round.sound) sounds.tick()
      }
      previousIndex = index
      if (progress < 1) frame = requestAnimationFrame(animate)
      else { figure.current?.classList.remove('is-spinning'); finish() }
    }
    frame = requestAnimationFrame(animate)
    return () => { cancelAnimationFrame(frame); figure.current?.classList.remove('is-spinning') }
  }, [round, slices, finish])

  return <figure ref={figure} className="wheel" aria-label={['경품 룰렛', ...prizes.map(({ name }) => name)].join(', ')}>
    <section ref={disc} className="wheel-disc">
      <canvas ref={canvas} aria-hidden="true" />
    </section>
    <i className="wheel-rim" aria-hidden="true">
      {Array.from({ length: 24 }, (_, index) => <i className="wheel-bulb" key={index} style={{ '--angle': index * 15 + 'deg', '--index': index } as CSSProperties} />)}
    </i>
    <i className="wheel-gloss" aria-hidden="true" />
    <i ref={pointer} className="wheel-pointer" aria-hidden="true" />
    <i className="wheel-hub" aria-hidden="true"><img className="hub-mascot" src={mascots[0]} alt="" /></i>
  </figure>
}

function PrizePreview({ prize }: { prize: Prize }) {
  return <>
    {prize.imageUrl ? <img src={prize.imageUrl} alt="" /> : <Gift />}
    <b>{prize.name}</b>
  </>
}

interface DrawObjectProps { round: Round | null; disabled: boolean; draw: (target: number) => void }

function Cards({ round, disabled, draw, accents, shuffling }: DrawObjectProps & { accents: number[]; shuffling: boolean }) {
  return <section className={'cards-stage' + (round ? ' is-drawing' : '') + (shuffling ? ' is-shuffling' : '')} aria-label="행운의 카드">
    {cardSlots.map((index) => {
      const cardNo = accents[index]
      const selected = round?.target === index
      const cascade = round && !selected ? index - Number(index > round.target) : undefined
      const alternatives = round?.cardAlternatives ?? []
      const prize = round && (cascade === undefined || !alternatives.length
        ? round.prize : alternatives[cascade % alternatives.length])
      return <button type="button" key={index} data-accent={cardNo} data-cascade={cascade}
        className={'flip-card' + (selected ? ' is-selected' : '')}
        aria-label={cardNo + 1 + '번 카드 뒤집기'} disabled={disabled} onClick={() => draw(index)}>
        <i className="card-body" aria-hidden="true">
          <i className="card-face card-front"><i className="card-medallion"><img className="card-mascot" src={mascots[cardNo % mascots.length]} alt="" /></i><b>{String(cardNo + 1).padStart(2, '0')}</b></i>
          <i className="card-face card-back">{prize && <PrizePreview prize={prize} />}</i>
        </i>
      </button>
    })}
  </section>
}

function Capsule({ round, disabled, draw, shaking, shake }: DrawObjectProps & { shaking: boolean; shake: () => void }) {
  return <figure className={'capsule-stage' + (round ? ' is-drawing' : '') + (shaking ? ' is-shaking' : '')} aria-label="캡슐 뽑기 기계">
    <button type="button" className="capsule-dome" aria-label="캡슐통 흔들기" disabled={disabled} onClick={shake}>
      <img className="dome-mascot" src={mascots[1]} alt="" aria-hidden="true" />
      {cardSlots.map((index) => <i key={index} className={'machine-ball ball-' + index} data-accent={index} aria-hidden="true">
        <img className="ball-mascot" src={mascots[index % mascots.length]} alt="" />
      </i>)}
    </button>
    <section className="capsule-base">
      <button type="button" className="capsule-dial" aria-label="기계 손잡이 돌리기" disabled={disabled} onClick={() => draw(0)}><RotateCw size={29} /></button>
      <i className="capsule-chute" aria-hidden="true" />
    </section>
    {round && <i className="dropped-ball" aria-hidden="true"
      ref={(element) => { element?.style.setProperty('--piece', round.prize.color) }}>
      <i className="capsule-shell">
        <i className="ball-half top"><img className="ball-mascot dropped-mascot" src={mascots[0]} alt="" /></i>
        <i className="ball-half bottom" />
      </i>
      <i className="capsule-preview"><PrizePreview prize={round.prize} /></i>
    </i>}
  </figure>
}

export function AttractOverlay({ title, wake }: { title: string; wake: () => void }) {
  return <button type="button" className="attract-overlay" autoFocus onClick={wake}>
    <strong className="attract-card">
      <i className="attract-touch" aria-hidden="true"><Hand /></i>
      <small className="attract-title">{title}</small>
      <b>터치해서 행운을 뽑아 보세요!</b>
      <small className="attract-hint">화면 아무 곳이나 누르면 시작해요</small>
    </strong>
  </button>
}

interface StageProps { mode: Mode; displayed: Prize[]; equal: boolean; round: Round | null; sound: boolean; attracting: boolean; pending: boolean; blocked: boolean; blockedLabel: string; draw: (target: number) => void; finish: () => void }
export function DrawStage({ mode, displayed, equal, round, sound, attracting, pending, blocked, blockedLabel, draw, finish }: StageProps) {
  const [accents, setAccents] = useState(cardSlots)
  const [shuffling, setShuffling] = useState(false)
  const [shaking, setShaking] = useState(false)
  const shuffleTimers = useRef<number[]>([])
  const shakeTimer = useRef<number | undefined>(undefined)
  const stageObject = useRef<HTMLElement>(null)
  const drawing = !!round || pending
  const shuffleDisabled = drawing || shuffling || shaking
  const disabled = blocked || shuffleDisabled
  const Icon = modeIcons[mode]

  useEffect(() => () => {
    shuffleTimers.current.forEach(clearTimeout)
    clearTimeout(shakeTimer.current)
  }, [])
  function shuffleCards() {
    if (shuffleDisabled) return
    const reduced = reducedMotion()
    if (sound) { prepareSound(); sounds.shuffle(reduced) }
    const next = shuffled(accents)
    if (next.every((accent, index) => accent === accents[index])) next.push(next.shift()!)
    setShuffling(true)
    shuffleTimers.current = [
      window.setTimeout(() => setAccents(next), reduced ? 75 : 260),
      window.setTimeout(() => setShuffling(false), reduced ? 180 : 710),
    ]
  }
  function shakeCapsule() {
    if (shuffleDisabled) return
    const reduced = reducedMotion()
    if (sound) { prepareSound(); sounds.rattle(reduced) }
    setShaking(true)
    clearTimeout(shakeTimer.current)
    shakeTimer.current = window.setTimeout(() => setShaking(false), reduced ? 200 : 660)
  }

  useEffect(() => {
    if (!round || mode === 'wheel') return
    const reduced = reducedMotion()
    if (round.sound) sounds[mode](reduced)
    const animations = stageObject.current?.getAnimations({ subtree: true }) ?? []
    let active = true
    let timer: number | undefined
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (active) timer = window.setTimeout(finish, 80)
    })
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [round, mode, finish])

  const drawButton = <button type="button" className="draw-button" disabled={disabled} onClick={() => draw(mode === 'cards' ? Math.floor(randomUnit() * cardSlots.length) : 0)}>
    <Icon size={21} aria-hidden="true" />
    {drawing ? '추첨 중…' : blocked ? blockedLabel : modes[mode].action}
  </button>

  return <section className={'draw-stage stage-' + mode + (attracting ? ' is-attracting' : '')} aria-label={modes[mode].name} aria-busy={drawing || shuffling || shaking}>
    <section className="stage-object" ref={stageObject}>
      {mode === 'wheel' && <Wheel prizes={displayed} equal={equal} round={round} finish={finish} />}
      {mode === 'cards' && <Cards disabled={disabled} round={round} draw={draw} accents={accents} shuffling={shuffling} />}
      {mode === 'capsule' && <Capsule disabled={disabled} round={round} draw={draw} shaking={shaking} shake={shakeCapsule} />}
    </section>
    {mode === 'cards'
      ? <section className="card-actions">
        {drawButton}
        <Button className="shuffle-button" label="카드 섞기" size="lg" icon={<Shuffle size={19} aria-hidden="true" />} isDisabled={shuffleDisabled} onClick={shuffleCards} />
      </section>
      : mode === 'capsule'
        ? <section className="card-actions">
          {drawButton}
          <Button className="shuffle-button" label="캡슐통 흔들기" size="lg" icon={<RotateCw size={19} aria-hidden="true" />} isDisabled={shuffleDisabled} onClick={shakeCapsule} />
        </section>
        : drawButton}
  </section>
}
