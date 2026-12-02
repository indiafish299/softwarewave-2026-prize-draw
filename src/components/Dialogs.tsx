import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Check, CircleHelp, HandHeart, Delete, LockKeyhole, X } from 'lucide-react'
import confetti from 'canvas-confetti'
import type { Participant, Prize } from '../model'
import { reducedMotion } from './DrawStage'
import { sounds } from '../utils/sound'

export const asset = (path: string) => import.meta.env.BASE_URL + path

export function Modal({ title, children, close, className = '', initialFocus }: { title: string; children: ReactNode; close: () => void; className?: string; initialFocus?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    if (initialFocus) dialog.querySelector<HTMLElement>(initialFocus)?.focus({ preventScroll: true })
    return () => { if (dialog.open) dialog.close() }
  }, [initialFocus])
  return <dialog ref={ref} className={'modal ' + className} aria-label={title} onCancel={(event) => { event.preventDefault(); close() }}>
    {children}
  </dialog>
}

export function PinDialog({ verify, close, initial }: { verify: (pin: string) => boolean; close: () => void; initial: boolean }) {
  const [pin, setPin] = useState('')
  const [fail, setFail] = useState(false)
  function enter(digit: string) {
    const next = pin + digit
    if (next.length < 4) { setPin(next); setFail(false); return }
    if (!verify(next)) { setPin(''); setFail(true) }
  }
  return <Modal title="관리자 인증" close={close} className="pin-modal">
    <section onKeyDown={(event) => {
      if (/^\d$/.test(event.key)) { event.preventDefault(); enter(event.key) }
      if (event.key === 'Backspace') { event.preventDefault(); setPin(pin.slice(0, -1)) }
    }}>
      <button type="button" className="icon-button modal-close" aria-label="닫기" onClick={close}><X size={20} /></button>
      <i className="dialog-emblem"><LockKeyhole size={24} /></i>
      <h2>관리자 인증</h2>
      <p>관리자 PIN 네 자리를 입력해 주세요.</p>
      <section className="pin-dots" aria-label={pin.length + '자리 입력됨'}>
        {[0, 1, 2, 3].map((index) => <i className={index < pin.length ? 'filled' : ''} key={index} />)}
      </section>
      {fail && <p className="form-error" role="alert">PIN이 맞지 않아요. 다시 입력해 주세요.</p>}
      <section className="pin-grid" aria-label="숫자 키패드">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => <button type="button" className="pin-digit" key={digit} onClick={() => enter(digit)}>{digit}</button>)}
        <button type="button" onClick={() => { setPin(''); setFail(false) }}>지우기</button>
        <button type="button" className="pin-digit" onClick={() => enter('0')}>0</button>
        <button type="button" aria-label="한 자리 지우기" onClick={() => setPin(pin.slice(0, -1))}><Delete size={20} /></button>
      </section>
      {initial && <p className="pin-hint"><CircleHelp size={15} /> 초기 PIN은 0000이에요.</p>}
    </section>
  </Modal>
}

export function ParticipantDialog({ close, submit }: { close: () => void; submit: (participant: Participant) => void }) {
  const [error, setError] = useState('')
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('name') ?? '').trim()
    const phone = String(fields.get('phone') ?? '').replace(/[\s-]/g, '')
    if (!name || !/^(\d{4}|\d{9,15})$/.test(phone)) {
      setError('이름과 전화번호 뒤 4자리 또는 전체 번호를 입력해 주세요.')
      return
    }
    submit({ name, phone })
  }
  return <Modal title="참여자 정보 입력" close={close} initialFocus="[name=name]">
    <button type="button" className="icon-button modal-close" aria-label="닫기" onClick={close}><X size={20} /></button>
    <h2>참여자 정보 입력</h2>
    <p>당첨 확인에 사용할 정보를 입력해 주세요.</p>
    <form className="dialog-form" onSubmit={onSubmit}>
      <label className="field">이름<input name="name" autoComplete="off" maxLength={40} required /></label>
      <label className="field">전화번호<input name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="뒤 4자리 또는 전체 번호" maxLength={20} required /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      <button type="submit" className="primary">추첨 시작 <ArrowRight size={18} /></button>
    </form>
  </Modal>
}

export function ResultDialog({ prize, sound, close }: { prize: Prize; sound: boolean; close: () => void }) {
  useEffect(() => {
    if (sound) (prize.isLoser ? sounds.next : sounds.win)()
  }, [prize.isLoser, sound])
  useEffect(() => {
    if (prize.isLoser || reducedMotion()) return
    const el = document.querySelector<HTMLCanvasElement>('.result-confetti')
    if (!el) return
    const burst = confetti.create(el, { resize: true, disableForReducedMotion: true })
    void burst({ particleCount: 112, spread: 94, startVelocity: 36, origin: { y: 0.55 }, colors: ['#ebf78c', '#f0d17a', '#bca9ff', '#82d8b8', '#f4a4ad'] })
    return () => burst.reset()
  }, [prize.isLoser])
  return <Modal title="추첨 결과" close={close} className={'result-modal ' + (prize.isLoser ? 'is-lose' : 'is-win')} initialFocus=".primary">
    {!prize.isLoser && <canvas className="result-confetti" aria-hidden="true" />}
    {!prize.isLoser
      ? <figure className={prize.imageUrl ? 'celebration celebration-product' : 'celebration'}>
        <img className="celebration-img" src={prize.imageUrl || asset('images/prize-celebration-cutout.png')} alt="" />
      </figure>
      : <i className="result-emblem" aria-hidden="true"><HandHeart size={34} /></i>}
    <p className="result-kicker">{prize.isLoser ? '참여해 주셔서 감사해요!' : '축하합니다!'}</p>
    <h2>{prize.name}</h2>
    {(prize.subtitle || prize.description) && <p className="result-detail">{prize.subtitle || prize.description}</p>}
    <button type="button" className="primary" onClick={close}><Check size={20} /> 확인하고 다음 참가자</button>
  </Modal>
}
