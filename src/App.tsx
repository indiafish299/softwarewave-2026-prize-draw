import { Button } from '@astryxdesign/core/Button'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react'
import { ChevronRight, CircleCheck, Gift, LockKeyhole, PackageOpen, Volume2, VolumeX, X } from 'lucide-react'
import { defaultAttractIdleSeconds, defaultStore, localDate, modes, todayDrawCount, type Mode, type Participant, type Store } from './model'
import { allocateDraw, readStore, rollover, storageKey, transact } from './utils/storage'
import { drawPool, nextPacingBoundary, pacingBreakdownLabel, remaining, shuffled, stockedPrizes, untilStockRunsOut } from './utils/drawEngine'
import { prepareSound } from './utils/sound'
import { StockValue } from './components/StockValue'
import { Admin, type ChangeStore } from './components/Admin'
import { AttractOverlay, DrawStage, modeIcons, type Round } from './components/DrawStage'
import { asset, ParticipantDialog, PinDialog, ResultDialog } from './components/Dialogs'

const saveError = '이 기기에 저장할 수 없어요. 브라우저의 저장 공간이나 설정을 확인해 주세요.'

function HiddenEntry({ open, disabled }: { open: () => void; disabled: boolean }) {
  const timer = useRef<number | undefined>(undefined)
  const taps = useRef<number[]>([])
  const activated = useRef(false)
  const [holding, setHolding] = useState(false)
  const stop = useCallback(() => {
    window.clearTimeout(timer.current)
    setHolding(false)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => { if (disabled) stop() }, [disabled, stop])
  function hold(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return
    activated.current = false
    setHolding(true)
    timer.current = window.setTimeout(() => {
      stop()
      activated.current = true
      taps.current = []
      open()
    }, 2500)
  }
  function tap(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) { open(); return }
    if (activated.current) { activated.current = false; return }
    const now = performance.now()
    taps.current = [...taps.current.filter((time) => now - time < 2000), now]
    if (taps.current.length >= 5) { taps.current = []; open() }
  }
  return <button type="button" className={'hidden-entry icon-button' + (holding ? ' is-holding' : '')} aria-label="관리자 인증"
    disabled={disabled} onPointerDown={hold} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
    onContextMenu={(event) => event.preventDefault()} onClick={tap}>
    <i aria-hidden="true" /><LockKeyhole size={15} aria-hidden="true" />
  </button>
}

function Stock({ store, busy, change }: { store: Store; busy: boolean; change: ChangeStore }) {
  const [editing, setEditing] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const panel = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const listId = useId()
  const editMode = editing && !busy
  const prizes = store.prizes.filter((item) => !item.isLoser && item.weight > 0)
  const stock = prizes.filter((item) => item.enabled)
  const rows = editMode ? prizes : stock

  const closeEditor = useCallback(() => {
    if (panel.current?.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true })
    setEditing(false)
  }, [])

  const resetTimeout = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(closeEditor, 30_000)
  }, [closeEditor])
  useEffect(() => {
    if (busy) setEditing(false)
    if (!editMode) return
    resetTimeout()
    return () => window.clearTimeout(timer.current)
  }, [busy, editMode, resetTimeout])

  function adjustStock(id: string, delta: -1 | 1) {
    void change((current) => ({
      ...current,
      prizes: current.prizes.map((item) => {
        if (item.id !== id || item.isLoser || item.weight <= 0) return item
        const count = remaining(item)
        if (count === null) return item
        const nextStock = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER - item.todayUsed, count + delta))
        return nextStock === count ? item : { ...item, dailyCap: item.todayUsed + nextStock }
      }),
    }))
  }

  function setPrizeEnabled(id: string, enabled: boolean) {
    void change((current) => ({
      ...current,
      prizes: current.prizes.map((item) => item.id === id && !item.isLoser && item.weight > 0
        ? { ...item, enabled }
        : item),
    }))
  }

  function setPrizePacing(id: string, enabled: boolean) {
    void change((current) => ({
      ...current,
      prizes: current.prizes.map((item) => item.id === id && !item.isLoser && item.weight > 0 && item.dailyCap !== null
        ? { ...item, timePacingEnabled: enabled }
        : item),
    }))
  }

  function toggleUnlimited(id: string) {
    void change((current) => ({
      ...current,
      prizes: current.prizes.map((item) => {
        if (item.id !== id || item.isLoser || item.weight <= 0) return item
        if (item.dailyCap === null) return { ...item, dailyCap: Math.max(10, item.todayUsed + 5) }
        return { ...item, dailyCap: null, timePacingEnabled: false }
      }),
    }))
  }

  const onActivity = editMode ? resetTimeout : undefined
  return <aside className="stock-panel" aria-label="남은 경품 현황" ref={panel}
    onClickCapture={onActivity} onPointerDownCapture={onActivity} onKeyDownCapture={onActivity} onScrollCapture={onActivity}
    onKeyDown={editMode ? (event) => { if (event.key === 'Escape') closeEditor() } : undefined}>
    <header className="stock-header">
      <h2><button type="button" className="stock-trigger" ref={trigger} disabled={busy} aria-label="남은 경품"
        aria-expanded={editMode} aria-controls={listId} aria-describedby={`${listId}-hint`}
        onClick={() => editMode ? closeEditor() : setEditing(true)}>
        <i className="stock-emblem"><Gift size={22} aria-hidden="true" /></i>
        <strong>남은 경품</strong><small id={`${listId}-hint`}>{editMode || busy ? '오늘 받을 수 있는 경품이에요.' : '눌러서 조절'}</small>
      </button></h2>
      {editMode && <Button label="완료" size="sm" variant="ghost" className="stock-edit-done" onClick={closeEditor} />}
    </header>
    <ul id={listId} className={editMode ? 'stock-list stock-list-editing' : 'stock-list'}>
      {rows.map((item) => {
        const count = remaining(item)
        const wideCount = !editMode && (count === null || count >= 100_000)
        const stockAction = item.enabled ? '품절' : '다시 열기'
        const pacing = editMode && count !== null ? pacingBreakdownLabel(item) : ''
        return <li key={item.id} className={wideCount ? 'stock-wide' : !editMode && count === 0 ? 'out-of-stock' : undefined}>
          {item.imageUrl ? <img className="prize-thumbnail" src={item.imageUrl} alt="" />
            : <i className="prize-dot" style={{ '--prize-color': item.color } as CSSProperties} />}
          <section><b>{item.name}</b>{(item.subtitle || item.description) && <small>{item.subtitle || item.description}</small>}
            {!item.enabled && <small className="stock-sold-out">품절</small>}
          </section>
          {editMode ? <section className="stock-edit-actions">
            {count === null ? <strong className="stock-unlimited">{untilStockRunsOut}</strong>
              : <section className="stock-quantity" role="group" aria-label={item.name + ' 수량 조정'}>
                <Button label={item.name + ' 남은 수량 1개 줄이기'} size="sm" isDisabled={count === 0}
                  onClick={() => adjustStock(item.id, -1)}>−</Button>
                <output aria-label={item.name + ' 남은 수량'}>{count.toLocaleString('ko-KR')}</output>
                <Button label={item.name + ' 남은 수량 1개 늘리기'} size="sm"
                  isDisabled={item.dailyCap === Number.MAX_SAFE_INTEGER || item.todayUsed === Number.MAX_SAFE_INTEGER}
                  onClick={() => adjustStock(item.id, 1)}>+</Button>
              </section>}
            <Button label={item.name + ' ' + stockAction} size="sm"
              onClick={() => setPrizeEnabled(item.id, !item.enabled)}>{stockAction}</Button>
            <ToggleButton label={item.name + ' ' + untilStockRunsOut} size="sm" isPressed={count === null}
              onPressedChange={() => toggleUnlimited(item.id)}>
              {untilStockRunsOut}
            </ToggleButton>
            {count !== null && <section className="stock-pacing">
              <ToggleButton label={item.name + ' 오전/오후 배분'} size="sm" isPressed={!!item.timePacingEnabled}
                aria-description={pacing || undefined} onPressedChange={(enabled) => setPrizePacing(item.id, enabled)}>
                오전/오후 배분
              </ToggleButton>
              {pacing && <small>{pacing}</small>}
            </section>}
          </section> : <strong className="stock-count">{count === null ? untilStockRunsOut : count === 0 ? '소진' : <>{count.toLocaleString('ko-KR')}<small>개</small></>}</strong>}
        </li>
      })}
      {!rows.length && <li className="stock-empty">표시할 경품이 없어요.</li>}
    </ul>
    <p className="stock-total"><small><PackageOpen size={16} /> 남은 수량</small><strong><StockValue counts={stock.map(remaining)} /></strong></p>
  </aside>
}

function getInitial() {
  try { return { store: rollover(readStore()), error: '' } }
  catch { return { store: defaultStore(), error: saveError } }
}

const idleActivity = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const

export default function App() {
  const [initial] = useState(getInitial)
  const [store, setStore] = useState(initial.store)
  const [error, setError] = useState(initial.error)
  const [admin, setAdmin] = useState(false)
  const [pin, setPin] = useState(false)
  const [target, setTarget] = useState<number | null>(null)
  const [round, setRound] = useState<Round | null>(null)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState(false)
  const [frozenPrizes, setFrozenPrizes] = useState<Store['prizes'] | null>(null)
  const [readyOffline, setReadyOffline] = useState(false)
  const [idle, setIdle] = useState(false)
  const busy = useRef(false)
  const kiosk = useRef<HTMLElement>(null)
  const { settings } = store
  const displayed = stockedPrizes(store.prizes)
  const mode = round?.mode ?? settings.mode
  const ModeIcon = modeIcons[mode]
  const blocked = !round && !drawPool(displayed, todayDrawCount(store)).available.length
  const exhausted = store.prizes.some((prize) => prize.enabled && prize.weight > 0)
  const previousAction = useRef<HTMLElement | null>(null)
  const canIdle = settings.attractEnabled !== false && !admin && !pin && target === null && !pending && !round && !result
  const attracting = canIdle && idle
  const idleDelay = (settings.attractIdleSeconds ?? defaultAttractIdleSeconds) * 1000

  const wake = useCallback(() => {
    setIdle(false)
    requestAnimationFrame(() => kiosk.current?.focus({ preventScroll: true }))
  }, [])

  useEffect(() => {
    if (!canIdle) { setIdle(false); return }
    if (attracting) {
      const onWakeKey = (event: KeyboardEvent) => {
        event.preventDefault()
        if (event.repeat) return
        wake()
      }
      window.addEventListener('keydown', onWakeKey, true)
      return () => window.removeEventListener('keydown', onWakeKey, true)
    }
    let lastActivity = performance.now()
    let timer: number
    const activity = () => { lastActivity = performance.now() }
    const check = () => {
      const timeLeft = idleDelay - (performance.now() - lastActivity)
      if (timeLeft > 0) timer = window.setTimeout(check, timeLeft)
      else setIdle(true)
    }
    timer = window.setTimeout(check, idleDelay)
    for (const event of idleActivity) window.addEventListener(event, activity, { capture: true, passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const event of idleActivity) window.removeEventListener(event, activity, true)
    }
  }, [attracting, canIdle, idleDelay, wake])

  const change = useCallback<ChangeStore>(async (update) => {
    try {
      const { store: next } = await transact((current) => ({ next: update(current), result: null }))
      setStore(next)
      setError('')
      return true
    } catch { setError(saveError); return false }
  }, [])

  useEffect(() => {
    const sync = () => void change((current) => current)
    const onStorage = (event: StorageEvent) => { if (event.key === storageKey || event.key === null) sync() }
    const onVisibility = () => { if (!document.hidden) sync() }
    let timer: number
    const schedule = () => {
      const now = new Date()
      const boundary = nextPacingBoundary(now)
      timer = window.setTimeout(() => { sync(); schedule() }, Math.min(60_000, boundary.getTime() - now.getTime()))
    }
    schedule()
    sync()
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [change])
  useEffect(() => {
    if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.ready.then(() => setReadyOffline(true))
  }, [])
  useEffect(() => { document.title = settings.title }, [settings.title])

  async function start(index: number, participant?: Participant) {
    if (busy.current) return
    busy.current = true
    if (settings.sound) prepareSound()
    setPending(true)
    setTarget(null)
    try {
      let beforePrizes: Store['prizes'] | null = null
      const { store: next, result: draw } = await transact((current, now) => {
        if (current.settings.participantInput && !participant) return { next: current, result: undefined }
        beforePrizes = current.prizes
        return allocateDraw(current, participant, now)
      })
      if (draw && beforePrizes) setFrozenPrizes(beforePrizes)
      setStore(next)
      if (!draw) {
        setFrozenPrizes(null)
        busy.current = false
        if (next.settings.participantInput && !participant) setTarget(index)
        return
      }
      setError('')
      const cardAlternatives = draw.settings.mode === 'cards'
        ? shuffled(draw.available.filter(({ id }) => id !== draw.prize.id)).slice(0, 5)
        : []
      setRound({ target: index, prize: draw.prize, displayed: draw.displayed, cardAlternatives, mode: draw.settings.mode, equal: draw.settings.equalSlices, sound: draw.settings.sound })
    } catch { setFrozenPrizes(null); busy.current = false; setError(saveError) }
    finally { setPending(false) }
  }

  function request(index: number) {
    if (busy.current || target !== null || blocked) return
    previousAction.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (settings.participantInput) setTarget(index)
    else void start(index)
  }

  const finish = useCallback(() => { setFrozenPrizes(null); setResult(true) }, [])
  function nextVisitor() {
    setFrozenPrizes(null)
    setResult(false)
    setRound(null)
    busy.current = false
    requestAnimationFrame(() => {
      const previous = previousAction.current
      if (previous?.isConnected && !previous.matches(':disabled')) previous.focus({ preventScroll: true })
      else document.querySelector<HTMLButtonElement>('.draw-button:not(:disabled)')?.focus({ preventScroll: true })
    })
  }
  function verify(value: string) {
    try {
      const saved = rollover(readStore())
      if (saved.settings.pin !== value) return false
      setStore(saved)
    } catch {
      if (settings.pin !== value) return false
    }
    setPin(false)
    setAdmin(true)
    window.scrollTo(0, 0)
    return true
  }
  const dateLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' }).format(new Date((store.date || localDate()) + 'T12:00:00'))
  return <section className="app-theme" data-theme={settings.theme}>
    {admin ? <Admin store={store} change={change} close={() => { setAdmin(false); window.scrollTo(0, 0) }} error={error} /> :
      <main className="kiosk" ref={kiosk} tabIndex={-1}>
        <header className="kiosk-header" inert={attracting}>
          <section className="brand"><img src={settings.logo || asset('icons/icon-192.png')} alt="" width={36} height={36} />
            <h1>{settings.title}</h1>
          </section>
          <section className="header-actions">
            <p className="sound-state" title={settings.sound ? '효과음 켜짐' : '효과음 꺼짐'}>
              {settings.sound ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />} <strong>{settings.sound ? '효과음 켜짐' : '효과음 꺼짐'}</strong>
            </p>
            <HiddenEntry open={() => setPin(true)} disabled={pending || !!round || target !== null} />
          </section>
        </header>
        <section className={'kiosk-layout' + (settings.showStock ? ' has-stock' : '')} inert={attracting}>
          <section className="play-column">
            <header className="play-heading">
              <h2><ModeIcon size={27} aria-hidden="true" /> {modes[mode].name}</h2>
              <p className="play-instruction">{modes[mode].instruction}</p>
            </header>
            {settings.allowModeSwitch && <nav className="mode-switcher" aria-label="추첨 방식">
              {(Object.keys(modes) as Mode[]).map((key) => {
                const Icon = modeIcons[key]
                return <button type="button" aria-pressed={settings.mode === key} disabled={pending || !!round || target !== null}
                  onClick={() => void change((current) => current.settings.allowModeSwitch
                    ? ({ ...current, settings: { ...current.settings, mode: key } }) : current)} key={key}><Icon size={22} aria-hidden="true" /> {modes[key].name}</button>
              })}
            </nav>}
            {blocked && <p className="draw-notice" role="status">
              {exhausted && !displayed.length ? '오늘 준비된 경품이 모두 소진되었습니다.' : '지금은 추첨할 수 있는 경품이 없어요.'}
            </p>}
            <DrawStage key={mode} mode={mode} displayed={round?.displayed ?? displayed} equal={round?.equal ?? settings.equalSlices} round={round} sound={settings.sound}
              attracting={attracting} pending={pending} blocked={blocked} blockedLabel={displayed.length ? '추첨 불가' : '추첨 마감'}
              draw={request} finish={finish} />
          </section>
          {settings.showStock && <Stock store={frozenPrizes ? { ...store, prizes: frozenPrizes } : store} change={change} busy={attracting || pending || !!round || target !== null} />}
        </section>
        <footer className="kiosk-footer" inert={attracting}>
          <p><CircleCheck size={15} /> {readyOffline ? '오프라인 사용 가능' : '이 기기에 추첨 기록 저장'}</p>
          <p>{dateLabel}<ChevronRight size={13} aria-hidden="true" />{blocked && !displayed.length ? '추첨 마감' : '오늘의 경품 추첨'}</p>
        </footer>
        {error && <p className="kiosk-error" role="alert" inert={attracting}>{error}<button className="icon-button" aria-label="메시지 닫기" onClick={() => setError('')}><X size={18} /></button></p>}
        {attracting && <AttractOverlay title={settings.title} wake={wake} />}
        {pin && <PinDialog verify={verify} close={() => setPin(false)} initial={settings.pin === '0000'} />}
        {target !== null && <ParticipantDialog close={() => setTarget(null)} submit={(participant) => void start(target, participant)} />}
        {round && result && <ResultDialog prize={round.prize} sound={round.sound} close={nextVisitor} />}
      </main>}
  </section>
}
