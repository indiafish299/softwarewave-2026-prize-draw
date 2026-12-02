import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { VStack } from '@astryxdesign/core/VStack'
import { useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, BarChart3, Check, Download, Gift, ImagePlus, KeyRound, LayoutGrid, Minus, Package, Pencil, Plus, RotateCcw, SlidersHorizontal, Trash2, Upload, WandSparkles, X } from 'lucide-react'
import { attractTimeouts, defaultAttractIdleSeconds, localDate, modes, presetPrizes, themes, todayDrawCount, type Mode, type Prize, type Settings, type Store, type Theme } from '../model'
import { drawPool, effectiveProbabilities, getPacingSlot, normalizeWeights, pacingAllowance, probabilityLabel, remaining, stockedPrizes, untilStockRunsOut } from '../utils/drawEngine'
import { download, exportCsv, newId, parseStore, resizeLogo, resizePrizeImage, rollover } from '../utils/storage'
import { modeIcons } from './DrawStage'
import { asset, Modal } from './Dialogs'
import { StockValue } from './StockValue'

export type ChangeStore = (update: (store: Store) => Store) => Promise<boolean>
const tabs = [
  { name: '경품 설정', short: '경품', icon: Gift },
  { name: '추첨 방식 및 화면 설정', short: '추첨 화면', icon: LayoutGrid },
  { name: '행사 브랜딩 및 보안', short: '브랜딩·보안', icon: KeyRound },
  { name: '당첨 통계 및 기록', short: '통계·기록', icon: BarChart3 },
]

const pacingHelp = '아침에 1등이 다 나가지 않게 오전·오후·마감으로 나눠요.'
const unknownStockPacingHelp = '재고 소진 시까지 상품은 시간대 배분 미적용'
const prizeSlots = [
  { label: '오전', hours: '~12:00' },
  { label: '오후', hours: '12:00~15:30' },
  { label: '마감', hours: '15:30~' },
]

function Toggle({ label, detail, checked, disabled, accessibleLabel, onChange }: {
  label: string; detail?: string; checked: boolean; disabled?: boolean; accessibleLabel?: string; onChange: (checked: boolean) => void
}) {
  const detailId = useId()
  return <label className="toggle-row">
    <section><b>{label}</b>{detail && <small id={detailId}>{detail}</small>}</section>
    <input type="checkbox" role="switch" aria-label={accessibleLabel ?? label} aria-describedby={detail ? detailId : undefined} checked={checked} disabled={disabled}
      onChange={(event) => onChange(event.target.checked)} />
    <i aria-hidden="true" />
  </label>
}

function Stepper({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  return <section className="field">
    <label htmlFor={'step-' + label}>{label}</label>
    <section className="stepper">
      <button type="button" aria-label={label + ' 줄이기'} disabled={value <= 0} onClick={() => onChange(value - 1)}><Minus size={18} /></button>
      <input id={'step-' + label} type="number" inputMode="numeric" min={0} max={Number.MAX_SAFE_INTEGER} step={1} value={value}
        onChange={(event) => { if (/^\d*$/.test(event.target.value)) onChange(Math.min(Number.MAX_SAFE_INTEGER, Number(event.target.value))) }} />
      <button type="button" aria-label={label + ' 늘리기'} disabled={value >= Number.MAX_SAFE_INTEGER} onClick={() => onChange(value + 1)}><Plus size={18} /></button>
    </section>
  </section>
}

function RemainingStockInput({ name, stock, onCommit }: { name: string; stock: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? String(stock)
  return <input type="text" className={value.length > 8 ? 'stock-input stock-input-wide' : 'stock-input'} inputMode="numeric" size={Math.max(4, value.length)}
    aria-label={name + ' 남은 개수 직접 입력'} value={value} onFocus={(event) => event.currentTarget.select()}
    onChange={(event) => { if (/^\d{0,16}$/.test(event.target.value)) setDraft(event.target.value) }}
    onBlur={() => {
      if (draft && Number(draft) !== stock) onCommit(Number(draft))
      setDraft(null)
    }}
    onKeyDown={(event) => {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Enter') event.currentTarget.blur()
      if (event.key === 'Escape') setDraft(null)
    }} />
}

function prizeSlotBreakdown(prize: Prize) {
  let previousCap = 0
  return prizeSlots.map(({ label }, index) => {
    const cap = pacingAllowance(prize, index + 1)?.cap ?? 0
    const quantity = cap - previousCap
    previousCap = cap
    return label + ' ' + quantity.toLocaleString('ko-KR')
  }).join(' · ')
}

function PrizeEditor({ prize, close, save, remove, saveError }: { prize: Prize; close: () => void; save: (prize: Prize) => Promise<boolean>; remove?: () => void; saveError: string }) {
  const [draft, setDraft] = useState(prize)
  const [weight, setWeight] = useState(String(prize.weight))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [imageError, setImageError] = useState('')
  const defaultImage = presetPrizes().find(({ id }) => id === prize.id)?.imageUrl
  const set = <K extends keyof Prize>(key: K, value: Prize[K]) => setDraft((current) => ({ ...current, [key]: value }))
  async function uploadImage(file: File) {
    setUploading(true)
    setImageError('')
    try { set('imageUrl', await resizePrizeImage(file)) }
    catch (issue) { setImageError(issue instanceof Error ? issue.message : '이미지를 불러오지 못했어요.') }
    finally { setUploading(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (uploading || saving || !draft.name.trim() || !Number.isFinite(Number(weight))) return
    setSaving(true)
    const saved = await save({ ...draft, name: draft.name.trim(), weight: Number(weight) })
    if (saved) close()
    else setSaving(false)
  }
  return <Modal title={remove ? '경품 수정' : '경품 추가'} close={close} className="prize-editor">
    <button type="button" className="icon-button modal-close" aria-label="닫기" onClick={close}><X size={20} /></button>
    <h2>{remove ? '경품 수정' : '경품 추가'}</h2>
    <form className="dialog-form" onSubmit={(event) => void submit(event)}>
      <fieldset className="prize-basic">
        <legend>기본 설정</legend>
        <label className="field">물품 이름<textarea rows={2} value={draft.name} required maxLength={70} onChange={(event) => set('name', event.target.value)} /></label>
        <label className="field">짧은 설명<textarea rows={2} value={draft.subtitle ?? draft.description ?? ''} placeholder="예: 1등 경품" maxLength={100}
          onChange={(event) => setDraft((current) => ({ ...current, subtitle: event.target.value, description: undefined }))} /></label>
        <section className="field" aria-label="경품 사진">
          <b>사진</b>
          <HStack as="section" gap={2} vAlign="center" wrap="wrap">
            {draft.imageUrl && <img className="prize-thumbnail" src={draft.imageUrl} alt="경품 이미지 미리보기" />}
            <label className="secondary file-button"><ImagePlus size={18} /> {draft.imageUrl ? '사진 바꾸기' : '사진 올리기'}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={uploading || saving}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file) void uploadImage(file)
                }} />
            </label>
            {draft.imageUrl && <Button label="사진 지우기" size="lg" isDisabled={uploading || saving}
              onClick={() => { set('imageUrl', ''); setImageError('') }} />}
            {defaultImage && draft.imageUrl !== defaultImage && <Button label="기본 사진 복원" size="lg" isDisabled={uploading || saving}
              onClick={() => { set('imageUrl', defaultImage); setImageError('') }} />}
          </HStack>
          {uploading && <small role="status">이미지 처리 중…</small>}
          {imageError && <p className="form-error" role="alert">{imageError}</p>}
        </section>
        <section className="form-grid prize-quantity">
          {draft.dailyCap === null
            ? <section className="field"><b>오늘 총 수량</b><p className="unlimited-quantity">{untilStockRunsOut}</p></section>
            : <Stepper label="오늘 총 수량" value={draft.dailyCap} onChange={(value) => set('dailyCap', value)} />}
          <label className="field">당첨 비율
            <input type="number" min="0" step="any" inputMode="decimal" value={weight} required aria-label="당첨 비율"
              aria-describedby="prize-weight-help" onChange={(event) => setWeight(event.target.value)} />
            <small id="prize-weight-help">숫자가 클수록 잘 나와요</small>
          </label>
        </section>
        <Toggle label="개수를 모를 때 (재고 소진 시까지)" checked={draft.dailyCap === null}
          detail="정확한 개수를 모를 때 켜세요. 다 떨어지면 목록에서 '품절'을 누르면 멈춰요."
          onChange={(unknown) => setDraft((current) => ({
            ...current,
            dailyCap: unknown ? null : Math.min(Number.MAX_SAFE_INTEGER, Math.max(10, current.todayUsed + 5)),
            timePacingEnabled: false,
          }))} />
        <Toggle label="시간대별 나눠 뽑기" checked={draft.dailyCap !== null && !!draft.timePacingEnabled}
          disabled={draft.dailyCap === null}
          detail={draft.dailyCap === null ? unknownStockPacingHelp : pacingHelp}
          onChange={(value) => set('timePacingEnabled', value)} />
      </fieldset>
      <details className="admin-details">
        <summary>세부 설정 (필요할 때만)</summary>
        <section className="details-content">
          <Stepper label="최소 참여 후 오픈 (회)" value={draft.minDrawsRequired ?? 0} onChange={(value) => set('minDrawsRequired', value)} />
          <Stepper label="오늘 이미 나간 수량 직접 수정" value={draft.todayUsed} onChange={(value) => set('todayUsed', value)} />
          <label className="field prize-color-field">룰렛 칸 색상<input type="color" value={draft.color} onChange={(event) => set('color', event.target.value)} /></label>
          <Toggle label="꽝/참가상으로 표시" checked={draft.isLoser} onChange={(value) => set('isLoser', value)} />
          <Toggle label="추첨에 포함" checked={draft.enabled} onChange={(value) => set('enabled', value)} />
        </section>
      </details>
      {saveError && <p className="form-error" role="alert">{saveError}</p>}
      <section className="form-actions">
        {remove && <button type="button" className="secondary danger" onClick={remove}><Trash2 size={17} /> 삭제</button>}
        <button type="submit" className="primary" disabled={saving || uploading}><Check size={18} /> 저장하기</button>
      </section>
    </form>
  </Modal>
}

function Branding({ settings, update }: { settings: Settings; update: (patch: Partial<Settings>) => Promise<boolean> }) {
  const [title, setTitle] = useState(settings.title)
  const [pin, setPin] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  async function upload(file: File) {
    setUploading(true)
    setError('')
    try { await update({ logo: await resizeLogo(file) }) }
    catch (issue) { setError(issue instanceof Error ? issue.message : '로고를 불러오지 못했어요.') }
    finally { setUploading(false) }
  }
  return <section className="admin-grid">
    <form className="admin-panel" onSubmit={(event) => {
      event.preventDefault()
      if (!title.trim()) { setError('행사 제목을 입력해 주세요.'); return }
      setError('')
      void update({ title: title.trim() }).then((ok) => { if (ok) setNote('행사 정보가 저장됐어요.') })
    }}>
      <h3>행사 정보</h3>
      <label className="field">행사 제목<input value={title} maxLength={70} required onChange={(event) => setTitle(event.target.value)} /></label>
      <button type="submit" className="primary"><Check size={17} /> 행사 정보 저장</button>
    </form>
    <section className="admin-panel">
      <h3>로고</h3>
      <section className="logo-management">
        <img src={settings.logo || asset('icons/icon-192.png')} alt="현재 로고" width={72} height={72} />
        <label className="secondary file-button"><ImagePlus size={18} /> {uploading ? '처리 중…' : '로고 올리기'}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={uploading}
            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }} />
        </label>
      </section>
      {settings.logo && <button type="button" className="secondary" onClick={() => void update({ logo: '' })}>기본 로고 사용</button>}
    </section>
    <section className="admin-panel">
      <h3>테마 색상</h3>
      <section className="theme-options">
        {(Object.keys(themes) as Theme[]).map((theme) => <button type="button" key={theme} className="secondary" aria-pressed={settings.theme === theme} onClick={() => void update({ theme })}>
          <i className={'theme-swatch ' + theme} />{themes[theme]}{settings.theme === theme && <Check size={15} />}
        </button>)}
      </section>
    </section>
    <form className="admin-panel" onSubmit={(event) => {
      event.preventDefault()
      if (!/^\d{4}$/.test(pin)) { setError('PIN은 숫자 네 자리로 입력해 주세요.'); return }
      setError('')
      void update({ pin }).then((ok) => { if (ok) { setPin(''); setNote('새 관리자 PIN을 저장했어요.') } })
    }}>
      <h3>관리자 PIN</h3>
      <label className="field">새 PIN<input type="password" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" value={pin} placeholder="숫자 네 자리" autoComplete="new-password"
        onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))} required /></label>
      <button type="submit" className="primary"><KeyRound size={17} /> PIN 변경</button>
    </form>
    {error && <p role="alert" className="form-error">{error}</p>}
    {note && <p role="status" className="notice">{note}</p>}
  </section>
}

const recordColumns = ['추첨 시간', '경품', '결과', '추첨 방식', '이름', '전화번호']

function Records({ store, restore }: { store: Store; restore: (store: Store) => void }) {
  const [date, setDate] = useState('')
  const [query, setQuery] = useState('')
  const [outcome, setOutcome] = useState('all')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const upload = useRef<HTMLInputElement>(null)
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase()
    return store.history.filter((log) => (!date || date === log.date) &&
      (outcome === 'all' || (outcome === 'loss' ? log.isLoser : !log.isLoser)) &&
      (!term || [log.prizeName, log.participant?.name, log.participant?.phone].some((value) => value?.toLowerCase().includes(term)))).reverse()
  }, [store.history, query, date, outcome])
  const wins = store.history.filter((log) => log.date === store.date && !log.isLoser).length
  const inventory = store.prizes.filter((prize) => prize.enabled && !prize.isLoser && prize.weight > 0)
  const pages = Math.max(1, Math.ceil(rows.length / 25))
  const currentPage = Math.min(page, pages)

  return <>
    <section className="stat-grid">
      <article><small>총 추첨 수</small><strong>{store.history.length.toLocaleString('ko-KR')}회</strong></article>
      <article><small>오늘 당첨</small><strong>{wins.toLocaleString('ko-KR')}건</strong></article>
      <article><small>남은 총 재고</small><strong><StockValue counts={inventory.map(remaining)} /></strong></article>
    </section>
    <section className="admin-panel records">
      <header className="panel-heading"><h3>추첨 기록 <small>{rows.length.toLocaleString('ko-KR')}건</small></h3>
        <button type="button" className="secondary" onClick={() => download('당첨-내역-' + localDate() + '.csv', exportCsv([...rows].reverse()), 'text/csv;charset=utf-8')}><Download size={17} /> 표시된 기록 CSV 다운로드</button>
      </header>
      <section className="filters">
        <label className="field">날짜<input type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1) }} /></label>
        <label className="field">결과<select value={outcome} onChange={(event) => { setOutcome(event.target.value); setPage(1) }}>
          <option value="all">전체</option><option value="win">당첨</option><option value="loss">꽝/참가상</option>
        </select></label>
        <label className="field search-field">검색<input type="search" placeholder="경품, 이름 또는 전화번호" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} /></label>
      </section>
      {rows.length ? <>
        <table className="records-table" role="table" aria-label="추첨 기록 표">
          <thead role="rowgroup"><tr role="row">{recordColumns.map((label) => <th scope="col" role="columnheader" key={label}>{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{rows.slice((currentPage - 1) * 25, currentPage * 25).map((row) => {
            const values = [
              row.date + ' ' + new Date(row.timestamp).toLocaleTimeString('ko-KR'),
              row.prizeName, row.isLoser ? '꽝/참가상' : '당첨', modes[row.mode].name,
              row.participant?.name || '—', row.participant?.phone || '—',
            ]
            return <tr role="row" key={row.id}>{recordColumns.map((label, index) => <td role="cell" key={label}>
              <small aria-hidden="true">{label}</small>{values[index]}
            </td>)}</tr>
          })}</tbody>
        </table>
        {pages > 1 && <section className="pagination"><button className="secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>이전</button>
          <p>{currentPage} / {pages}</p><button className="secondary" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>다음</button></section>}
      </> : <p className="empty-admin">{store.history.length ? '조건에 맞는 기록이 없어요.' : '아직 추첨 기록이 없어요.'}</p>}
    </section>
    <section className="admin-panel">
      <h3>설정 백업 및 복원</h3>
      <p className="muted">경품, 화면 설정, PIN과 추첨 기록을 JSON 파일에 저장해요.</p>
      <section className="action-group">
        <button type="button" className="secondary" onClick={() => download('경품-추첨-백업-' + localDate() + '.json', JSON.stringify(store, null, 2), 'application/json;charset=utf-8')}><Download size={17} /> 설정 내보내기</button>
        <button type="button" className="secondary" onClick={() => upload.current?.click()}><Upload size={17} /> 설정 불러오기</button>
        <input ref={upload} type="file" accept=".json,application/json" hidden onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          setError('')
          void file.text().then((content) => restore(parseStore(JSON.parse(content)))).catch(() => setError('올바른 경품 추첨 백업 파일을 선택해 주세요.'))
        }} />
      </section>
      {error && <p role="alert" className="form-error">{error}</p>}
    </section>
  </>
}

interface Confirmation { title: string; detail: string; action: () => Promise<boolean>; done?: () => void }

export function Admin({ store, change, close, error }: { store: Store; change: ChangeStore; close: () => void; error: string }) {
  const [tab, setTab] = useState(0)
  const [editing, setEditing] = useState<{ prize: Prize; existing: boolean } | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [confirming, setConfirming] = useState(false)
  const { prizes, settings } = store
  const stocked = stockedPrizes(prizes)
  const count = todayDrawCount(store)
  const slot = getPacingSlot()
  const { available, usingFallback } = drawPool(stocked, count, slot)
  const probabilities = effectiveProbabilities(available)
  const percentage = new Map(probabilities.map(({ prize, effectivePct }) => [prize.id, effectivePct]))
  const openPacedStock = available.reduce((total, prize) => {
    const allowance = pacingAllowance(prize, slot)
    return total + (allowance ? (usingFallback ? remaining(prize) ?? 0 : allowance.remaining) : 0)
  }, 0)
  const currentSlot = prizeSlots[slot - 1]
  const hasWeight = prizes.some((prize) => prize.enabled && prize.weight > 0)
  const update = (patch: Partial<Settings>) => change((current) => ({ ...current, settings: { ...current.settings, ...patch } }))
  const updatePrizes = (apply: (items: Prize[]) => Prize[]) => change((current) => ({ ...current, prizes: apply(current.prizes) }))

  function adjustStock(id: string, delta: -1 | 1) {
    void updatePrizes((items) => items.map((item) => {
      if (item.id !== id) return item
      const stock = remaining(item)
      if (stock === null) return item
      const nextStock = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER - item.todayUsed, stock + delta))
      return nextStock === stock ? item : { ...item, dailyCap: item.todayUsed + nextStock }
    }))
  }

  function setStock(id: string, nextValue: number) {
    if (!Number.isFinite(nextValue)) return
    void updatePrizes((items) => items.map((item) => {
      if (item.id !== id || item.dailyCap === null) return item
      const nextStock = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER - item.todayUsed, Math.floor(nextValue)))
      return { ...item, dailyCap: item.todayUsed + nextStock }
    }))
  }

  function confirm(title: string, detail: string, action: Confirmation['action'], done?: () => void) {
    setConfirmation({ title, detail, action, done })
  }
  const panels: ReactNode[] = [
    <>
      <header className="prize-toolbar">
        <h2>현재 시간대: {currentSlot.label} ({currentSlot.hours})</h2>
        <ul className="pacing-slots" aria-label="오늘 추첨 시간대">
          {prizeSlots.map(({ label }, index) => {
            const active = slot === index + 1
            return <li key={label} aria-current={active ? 'time' : undefined}>
              <b>{label}</b>{active && <small>지금 {openPacedStock.toLocaleString('ko-KR')}개 가능</small>}
            </li>
          })}
        </ul>
        <HStack as="section" className="prize-toolbar-actions" gap={3} vAlign="center">
          <p>오늘 추첨 {count.toLocaleString('ko-KR')}회</p>
          <Button label="경품 추가" size="lg" className="primary" icon={<Plus size={18} />}
            onClick={() => setEditing({ existing: false, prize: { id: newId(), name: '', weight: 10, dailyCap: 0, todayUsed: 0, isLoser: false, color: '#bca9ff', enabled: true, timePacingEnabled: false, minDrawsRequired: 0 } })}>경품 추가</Button>
        </HStack>
        {usingFallback && <p className="prize-fallback muted">남은 경품 전체에서 추첨 중</p>}
      </header>
      <section className="admin-panel manage-panel" aria-labelledby="manage-prizes-title">
        <h3 id="manage-prizes-title">경품 목록</h3>
        <ul className="manage-prizes">{prizes.map((prize) => {
          const stock = remaining(prize)
          const stockAction = prize.enabled ? '품절' : '다시 열기'
          const paced = stock !== null && !!prize.timePacingEnabled
          const subtitle = prize.subtitle || prize.description
          return <li key={prize.id}>
            <section className="manage-item">
              {prize.imageUrl ? <img className="prize-thumbnail" src={prize.imageUrl} alt="" />
                : <i className="prize-thumbnail manage-placeholder" aria-hidden="true"><Package size={22} /></i>}
              <section className="manage-name"><b>{prize.name}</b>
                {subtitle && <small>{subtitle}</small>}
                {prize.isLoser && <small>꽝/참가상</small>}
                {!prize.enabled && <small className="sold-out">품절</small>}
              </section>
            </section>
            <section className="manage-stock">
              <small>남은 개수 (바로 조절)</small>
              <HStack as="section" gap={2} vAlign="center" wrap="wrap">
                {stock === null ? <section className="manage-unlimited"><b>{untilStockRunsOut}</b>
                  <small>오늘 {prize.todayUsed.toLocaleString('ko-KR')}개 나감</small></section>
                  : <HStack as="section" className="stock-stepper" gap={1} vAlign="center">
                    <button type="button" className="icon-button" aria-label={prize.name + ' 남은 개수 1개 줄이기'}
                      disabled={stock === 0} onClick={() => adjustStock(prize.id, -1)}><Minus size={18} /></button>
                    <RemainingStockInput name={prize.name} stock={stock} onCommit={(value) => setStock(prize.id, value)} />
                    <button type="button" className="icon-button" aria-label={prize.name + ' 남은 개수 1개 늘리기'}
                      disabled={prize.dailyCap === Number.MAX_SAFE_INTEGER || prize.todayUsed === Number.MAX_SAFE_INTEGER}
                      onClick={() => adjustStock(prize.id, 1)}><Plus size={18} /></button>
                  </HStack>}
                <Button label={prize.name + ' ' + stockAction} size="lg" className="secondary"
                  clickAction={async () => {
                    await updatePrizes((items) => items.map((item) => item.id === prize.id
                      ? { ...item, enabled: !prize.enabled } : item))
                  }}>{stockAction}</Button>
              </HStack>
            </section>
            <section className="manage-odds"><small>실제 확률</small><b>{probabilityLabel(percentage.get(prize.id) ?? 0)}</b></section>
            <section className="manage-pacing">
              <Toggle label="시간대 나눠 뽑기" accessibleLabel={prize.name + ' 시간대 나눠 뽑기'}
                checked={paced} disabled={stock === null}
                detail={stock === null ? '수량을 정한 경품만 가능' : paced ? prizeSlotBreakdown(prize) : undefined}
                onChange={(enabled) => void updatePrizes((items) => items.map((item) => item.id === prize.id && item.dailyCap !== null
                  ? { ...item, timePacingEnabled: enabled } : item))} />
              <Button label={prize.name + ' 수정'} size="lg" className="secondary manage-edit" icon={<Pencil size={16} />}
                onClick={() => setEditing({ prize, existing: true })}>수정</Button>
            </section>
          </li>
        })}</ul>
        {!prizes.length && <p className="empty-admin"><Package size={18} /> 경품을 추가하거나 목록 관리에서 기본 경품을 불러와 주세요.</p>}
        <details className="admin-details">
          <summary>목록 관리</summary>
          <section className="details-content action-group">
            <button type="button" className="secondary" disabled={!hasWeight} onClick={() => void updatePrizes(normalizeWeights)}>
              <WandSparkles size={17} /> 당첨 비율 합계를 100으로 맞추기
            </button>
            <button type="button" className="secondary" onClick={() => confirm('오늘 나간 수량 초기화', '모든 경품의 오늘 나간 수량을 0으로 돌려요. 추첨 기록은 보관돼요.',
              () => updatePrizes((items) => items.map((item) => ({ ...item, todayUsed: 0 }))))}><RotateCcw size={17} /> 오늘 나간 수량 초기화</button>
            <button type="button" className="secondary" onClick={() => confirm('기본 경품 불러오기', '현재 경품과 수량을 2026 소프트웨어웨이브 기본 경품으로 바꿔요. 기존 추첨 기록은 보관돼요.',
              () => updatePrizes(() => presetPrizes()))}><Package size={17} /> 기본 경품 불러오기</button>
          </section>
        </details>
      </section>
    </>,
    <>
      <section className="admin-panel"><h3>기본 추첨 방식</h3><section className="mode-options">
        {(Object.keys(modes) as Mode[]).map((mode) => {
          const Icon = modeIcons[mode]
          return <button className="mode-option" type="button" key={mode} aria-pressed={settings.mode === mode} onClick={() => void update({ mode })}>
            <i><Icon size={32} /></i><b>{modes[mode].name}</b><small>{modes[mode].instruction}</small>{settings.mode === mode && <Check className="mode-check" size={18} />}
          </button>
        })}
      </section></section>
      <section className="admin-panel"><h3>화면 및 소리</h3>
        <Toggle label="추첨 화면에서 방식 바꾸기 허용" checked={settings.allowModeSwitch} onChange={(value) => void update({ allowModeSwitch: value })} />
        <Toggle label="룰렛 칸 크기 동일하게" detail="경품별 당첨 확률은 설정한 당첨 비율을 따라요." checked={settings.equalSlices} onChange={(value) => void update({ equalSlices: value })} />
        <Toggle label="참여자 정보 입력" detail="추첨 전에 이름과 전화번호를 받아요." checked={settings.participantInput} onChange={(value) => void update({ participantInput: value })} />
        <Toggle label="남은 경품 현황 표시" checked={settings.showStock} onChange={(value) => void update({ showStock: value })} />
        <Toggle label="효과음 사용" checked={settings.sound} onChange={(value) => void update({ sound: value })} />
        <Toggle label="대기 안내 화면" detail="아무도 안 누르면 ‘터치해 보세요’ 안내를 띄워요." checked={settings.attractEnabled ?? true}
          onChange={(value) => void update({ attractEnabled: value })} />
        <label className="field">대기 화면 시작 시간
          <select value={settings.attractIdleSeconds ?? defaultAttractIdleSeconds} disabled={settings.attractEnabled === false}
            onChange={(event) => void update({ attractIdleSeconds: Number(event.target.value) })}>
            {Object.entries(attractTimeouts).map(([seconds, label]) => <option key={seconds} value={seconds}>{label}</option>)}
          </select>
        </label>
      </section>
    </>,
    <Branding settings={settings} update={update} />,
    <Records store={store} restore={(backup) => confirm('백업에서 복원', '이 기기의 설정과 추첨 기록을 백업 파일의 내용으로 바꿔요.', () => change(() => rollover(backup)))} />,
  ]

  return <main className="admin-shell">
    <header className="admin-header"><section><i className="status-emblem"><SlidersHorizontal size={22} /></i><h1>추첨 관리자</h1></section>
      <button type="button" className="primary" onClick={close}><ArrowLeft size={18} /> 추첨 화면으로</button></header>
    <nav className="admin-nav" aria-label="관리자 메뉴">{tabs.map(({ short, name, icon: Icon }, index) => <button type="button" aria-label={name} key={name}
      aria-current={tab === index ? 'page' : undefined} onClick={() => setTab(index)}><Icon size={18} /> {short}</button>)}</nav>
    <VStack as="section" gap={4} className="admin-content">{tab !== 0 && <h2>{tabs[tab].name}</h2>}{error && <p role="alert" className="form-error">{error}</p>}{panels[tab]}</VStack>
    {editing && !confirmation && <PrizeEditor prize={editing.prize} close={() => setEditing(null)} saveError={error}
      save={(prize) => updatePrizes((items) => {
        if (!editing.existing) return [...items, prize]
        return items.map((item) => {
          if (item.id !== prize.id) return item
          const dailyCap = prize.dailyCap === editing.prize.dailyCap ? item.dailyCap : prize.dailyCap
          const timePacingEnabled = prize.timePacingEnabled === editing.prize.timePacingEnabled ? item.timePacingEnabled : prize.timePacingEnabled
          return {
            ...prize,
            dailyCap,
            enabled: prize.enabled === editing.prize.enabled ? item.enabled : prize.enabled,
            todayUsed: prize.todayUsed === editing.prize.todayUsed ? item.todayUsed : prize.todayUsed,
            timePacingEnabled: dailyCap !== null && timePacingEnabled,
            imageUrl: prize.imageUrl === editing.prize.imageUrl ? item.imageUrl : prize.imageUrl,
          }
        })
      })}
      remove={editing.existing ? () => confirm('경품 삭제', '이 경품을 앞으로 추첨하지 않아요. 기존 추첨 기록은 보관돼요.',
        () => updatePrizes((items) => items.filter((item) => item.id !== editing.prize.id)), () => setEditing(null)) : undefined} />}
    {confirmation && <Modal title={confirmation.title} close={() => { if (!confirming) setConfirmation(null) }}>
      <h2>{confirmation.title}</h2><p>{confirmation.detail}</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      <section className="form-actions">
        <button type="button" className="secondary" disabled={confirming} onClick={() => setConfirmation(null)}>취소</button>
        <button type="button" className="primary" disabled={confirming} onClick={() => {
          setConfirming(true)
          void confirmation.action().then((ok) => {
            setConfirming(false)
            if (ok) { confirmation.done?.(); setConfirmation(null) }
          })
        }}>확인</button>
      </section>
    </Modal>}
  </main>
}
