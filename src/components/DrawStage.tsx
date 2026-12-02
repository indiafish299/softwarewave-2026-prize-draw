import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { Aperture, CircleDot, Gift, Hand, RotateCw, Sparkles, Ticket } from 'lucide-react'
import { modes, type Mode, type Prize } from '../model'
import { randomUnit, wheelSlices } from '../utils/drawEngine'
import { sounds } from '../utils/sound'

export const modeIcons = { wheel: Aperture, paper: Ticket, cards: Sparkles, capsule: CircleDot }
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export interface Round { prize: Prize; displayed: Prize[]; mode: Mode; equal: boolean; sound: boolean; target: number }
const colors = ['#f0d17a', '#bca9ff', '#82d8b8', '#91b5f6', '#f4a4ad', '#c0c7df']
const degree = Math.PI / 180
const mod = (number: number) => ((number % 360) + 360) % 360

function inkFor(hex: string) {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 > 0.18 ? '#101521' : '#ffffff'
}

function fitLabel(ctx: CanvasRenderingContext2D, label: string, max: number) {
  if (ctx.measureText(label).width <= max) return label
  const characters = Array.from(label)
  while (characters.length && ctx.measureText(characters.join('') + '…').width > max) characters.pop()
  return characters.length ? characters.join('') + '…' : ''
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
      ctx.scale(size / 440, size / 440)
      ctx.translate(220, 220)
      const radius = 220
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
      for (const { prize, start, end } of slices) {
        const middle = (start + end) / 2
        const angle = (middle - 90) * degree
        const sweep = end - start
        if (sweep < 6) continue
        ctx.save()
        ctx.rotate(angle)
        const flipped = Math.cos(angle) < 0
        if (flipped) ctx.rotate(Math.PI)
        const x = flipped ? -138 : 138
        const width = 152
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = inkFor(prize.color)
        // Narrow slices get one line so the name has the full wedge to itself.
        const labelHeight = 2 * 68 * Math.tan(Math.min(sweep / 2, 45) * degree)
        const maxSize = Math.min(32, labelHeight)
        const unitsPerPixel = 440 / element.clientWidth
        const minSize = Math.min(maxSize, 15 * unitsPerPixel)
        const font = (size: number) => `850 ${size}px ${family}`
        ctx.font = font(maxSize)
        const fittedSize = Math.max(minSize, Math.min(maxSize, maxSize * width / ctx.measureText(prize.name).width))
        ctx.font = font(fittedSize)
        const subtitle = prize.subtitle || prize.description
        const subtitleSize = 16 * unitsPerPixel
        const showSubtitle = !!subtitle && labelHeight >= fittedSize + subtitleSize + 6
        ctx.fillText(fitLabel(ctx, prize.name, width), x, showSubtitle ? -(subtitleSize + 6) / 2 : 0)
        if (showSubtitle) {
          ctx.font = `700 ${subtitleSize}px ${family}`
          ctx.fillText(fitLabel(ctx, subtitle, width), x, (fittedSize + 6) / 2)
        }
        ctx.restore()
      }
      // Pegs at every slice edge: the pointer visibly catches on these while the wheel turns.
      if (slices.length > 1) for (const { start } of slices) {
        const edge = (start - 90) * degree
        const px = Math.cos(edge) * (radius - 13)
        const py = Math.sin(edge) * (radius - 13)
        const peg = ctx.createRadialGradient(px - 1.6, py - 1.6, 0.5, px, py, 5.5)
        peg.addColorStop(0, '#ffffff')
        peg.addColorStop(0.55, '#dcd6e8')
        peg.addColorStop(1, '#6f6a86')
        ctx.beginPath(); ctx.arc(px, py, 5.2, 0, Math.PI * 2); ctx.fillStyle = peg; ctx.fill()
      }
    }
    render()
    const observer = new ResizeObserver(render)
    observer.observe(element)
    return () => observer.disconnect()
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
    <i className="wheel-hub" aria-hidden="true"><Sparkles size={27} /></i>
  </figure>
}

function Paper({ round, disabled, draw }: { round: Round | null; disabled: boolean; draw: (target: number) => void }) {
  return <figure className={'paper-stage' + (round ? ' is-drawing' : '')} aria-label="제비 상자">
    <section className="ticket-fan">
      {colors.map((color, index) => <button key={color} type="button" aria-label={index + 1 + '번 제비 뽑기'}
        disabled={disabled} onClick={() => draw(index)}
        className={'paper-ticket' + (round?.target === index ? ' is-selected' : '')}
        style={{ '--piece': color, '--offset': index - 2.5, '--distance': Math.abs(index - 2.5) } as CSSProperties}>
        <i className="paper-front"><b>{String(index + 1).padStart(2, '0')}</b><Ticket size={22} aria-hidden="true" /></i>
        {round?.target === index && <i className="paper-open" aria-hidden="true"><Gift size={22} /><b>{round.prize.name}</b></i>}
      </button>)}
    </section>
    <section className="paper-box" aria-hidden="true"><b>행운의 제비</b></section>
  </figure>
}

function Cards({ round, disabled, draw }: { round: Round | null; disabled: boolean; draw: (target: number) => void }) {
  return <section className={'cards-stage' + (round ? ' is-drawing' : '')} aria-label="행운의 카드">
    {colors.map((color, index) => <button type="button" key={color} className={'flip-card' + (round?.target === index ? ' is-selected' : '')}
      aria-label={index + 1 + '번 카드 뒤집기'} disabled={disabled} onClick={() => draw(index)} style={{ '--piece': color } as CSSProperties}>
      <i className="card-body">
        <i className="card-face card-front" aria-hidden="true"><i className="card-medallion"><Sparkles /></i><b>{String(index + 1).padStart(2, '0')}</b></i>
        <i className="card-face card-back" aria-hidden="true"><Gift /><b>{round?.target === index ? round.prize.name : ''}</b></i>
      </i>
    </button>)}
  </section>
}

function Capsule({ round, disabled, draw }: { round: Round | null; disabled: boolean; draw: (target: number) => void }) {
  return <figure className={'capsule-stage' + (round ? ' is-drawing' : '')} aria-label="캡슐 뽑기 기계">
    <section className="capsule-dome" aria-hidden="true">
      {colors.map((color, index) => <i key={color} className={'machine-ball ball-' + index} style={{ '--piece': color, '--index': index } as CSSProperties} />)}
    </section>
    <section className="capsule-base">
      <button type="button" className="capsule-dial" aria-label="손잡이 돌리기" disabled={disabled} onClick={() => draw(0)}><RotateCw size={29} /></button>
      <i className="capsule-chute" aria-hidden="true" />
    </section>
    {round && <i className="dropped-ball" style={{ '--piece': round.prize.color } as CSSProperties} aria-hidden="true"><i className="ball-half top" /><Gift size={25} /><i className="ball-half bottom" /></i>}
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

interface StageProps { mode: Mode; displayed: Prize[]; equal: boolean; round: Round | null; attracting: boolean; pending: boolean; blocked: boolean; draw: (target: number) => void; finish: () => void }
export function DrawStage({ mode, displayed, equal, round, attracting, pending, blocked, draw, finish }: StageProps) {
  const drawing = !!round || pending
  const disabled = blocked || drawing
  const Icon = modeIcons[mode]
  useEffect(() => {
    if (!round || mode === 'wheel') return
    if (round.sound) sounds[mode]()
    const duration = reducedMotion() ? 120 : { paper: 1220, cards: 1030, capsule: 1510 }[mode]
    const timer = window.setTimeout(finish, duration)
    return () => clearTimeout(timer)
  }, [round, mode, finish])
  return <section className={'draw-stage stage-' + mode + (attracting ? ' is-attracting' : '')} aria-label={modes[mode].name} aria-busy={drawing}>
    <section className="stage-object">
      {mode === 'wheel' && <Wheel prizes={displayed} equal={equal} round={round} finish={finish} />}
      {mode === 'paper' && <Paper disabled={disabled} round={round} draw={draw} />}
      {mode === 'cards' && <Cards disabled={disabled} round={round} draw={draw} />}
      {mode === 'capsule' && <Capsule disabled={disabled} round={round} draw={draw} />}
    </section>
    <button type="button" className="draw-button" disabled={disabled} onClick={() => draw(mode === 'wheel' || mode === 'capsule' ? 0 : Math.floor(randomUnit() * 6))}>
      <Icon size={21} aria-hidden="true" />
      {drawing ? '추첨 중…' : blocked ? '추첨 마감' : modes[mode].action}
    </button>
  </section>
}
