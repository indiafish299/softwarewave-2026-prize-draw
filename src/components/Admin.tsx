import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { VStack } from '@astryxdesign/core/VStack'
import { useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, BarChart3, Check, Download, Gift, ImagePlus, KeyRound, LayoutGrid, Minus, Package, Pencil, Plus, RotateCcw, SlidersHorizontal, Trash2, Upload, WandSparkles, X } from 'lucide-react'
import { attractTimeouts, defaultAttractIdleSeconds, localDate, modes, presetPrizes, themes, todayDrawCount, type Mode, type Prize, type Settings, type Store, type Theme } from '../model'
import { drawPool, effectiveProbabilities, getPacingSlot, normalizeWeights, pacingAllowance, pacingPauseLabel, pacingSlots, probabilityLabel, remaining, stockedPrizes } from '../utils/drawEngine'
import { download, exportCsv, newId, parseStore, resizeLogo, resizePrizeImage, rollover } from '../utils/storage'
import { modeIcons } from './DrawStage'
import { asset, Modal } from './Dialogs'

export type ChangeStore = (update: (store: Store) => Store) => Promise<boolean>
const tabs = [
  { name: '경품 및 확률 관리', short: '경품·확률', icon: Gift },
  { name: '추첨 방식 및 화면 설정', short: '추첨 화면', icon: LayoutGrid },
  { name: '행사 브랜딩 및 보안', short: '브랜딩·보안', icon: KeyRound },
  { name: '당첨 통계 및 기록', short: '통계·기록', icon: BarChart3 },
]

function Toggle({ label, detail, checked, disabled, accessibleLabel, onChange }: {
  label: string; detail?: string; checked: boolean; disabled?: boolean; accessibleLabel?: string; onChange: (checked: boolean) => void
}) {
  return <label className="toggle-row">
    <section><b>{label}</b>{detail && <small>{detail}</small>}</section>
    <input type="checkbox" role="switch" aria-label={accessibleLabel} checked={checked} disabled={disabled}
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
      <label className="field">경품 이름<input value={draft.name} required maxLength={70} onChange={(event) => set('name', event.target.value)} /></label>
      <label className="field">짧은 설명<input value={draft.subtitle ?? draft.description ?? ''} placeholder="예: 1등 경품" maxLength={100}
        onChange={(event) => setDraft((current) => ({ ...current, subtitle: event.target.value, description: undefined }))} /></label>
      <section className="field" aria-label="경품 이미지">
        <b>경품 이미지</b>
        <HStack as="section" gap={2} vAlign="center" wrap="wrap">
          {draft.imageUrl && <img className="prize-thumbnail" src={draft.imageUrl} alt="경품 이미지 미리보기" />}
          <label className="secondary file-button"><ImagePlus size={18} /> {draft.imageUrl ? '이미지 교체' : '이미지 올리기'}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={uploading || saving}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void uploadImage(file)
              }} />
          </label>
          {draft.imageUrl && <Button label="이미지 제거" size="sm" isDisabled={uploading || saving}
            onClick={() => { set('imageUrl', ''); setImageError('') }} />}
          {defaultImage && draft.imageUrl !== defaultImage && <Button label="기본 이미지 복원" size="sm" isDisabled={uploading || saving}
            onClick={() => { set('imageUrl', defaultImage); setImageError('') }} />}
        </HStack>
        {uploading && <small role="status">이미지 처리 중…</small>}
        {imageError && <p className="form-error" role="alert">{imageError}</p>}
      </section>
      <section className="form-grid">
        <label className="field">입력 가중치<input type="number" min="0" step="any" inputMode="decimal" value={weight} required onChange={(event) => setWeight(event.target.value)} /></label>
        <label className="field">경품 색상<input type="color" value={draft.color} onChange={(event) => set('color', event.target.value)} /></label>
        {draft.dailyCap !== null && <Stepper label="하루 한도" value={draft.dailyCap} onChange={(value) => set('dailyCap', value)} />}
        <Stepper label="오늘 사용 수량" value={draft.todayUsed} onChange={(value) => set('todayUsed', value)} />
      </section>
      <Toggle label="하루 수량 제한 없음" checked={draft.dailyCap === null} detail="한도를 0개로 설정하면 이 경품의 추첨을 멈춰요."
        onChange={(unlimited) => set('dailyCap', unlimited ? null : draft.todayUsed)} />
      <Toggle label="시간대 균등 배분 (오전/오후/마감)" checked={draft.timePacingEnabled ?? false}
        detail="하루 한도가 있는 경품에 적용돼요. 남은 수량은 다음 시간대로 넘어가요."
        onChange={(value) => set('timePacingEnabled', value)} />
      <Stepper label="최소 참여 후 오픈 (회)" value={draft.minDrawsRequired ?? 0} onChange={(value) => set('minDrawsRequired', value)} />
      <Toggle label="추첨에 포함" checked={draft.enabled} onChange={(value) => set('enabled', value)} />
      <Toggle label="꽝/참가상으로 표시" checked={draft.isLoser} onChange={(value) => set('isLoser', value)} />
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
  const [subtitle, setSubtitle] = useState(settings.subtitle)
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
      void update({ title: title.trim(), subtitle: subtitle.trim() }).then((ok) => { if (ok) setNote('행사 정보가 저장됐어요.') })
    }}>
      <h3>행사 정보</h3>
      <label className="field">행사 제목<input value={title} maxLength={70} required onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="field">행사 부제<input value={subtitle} maxLength={120} placeholder="추첨 화면에 함께 표시할 문구" onChange={(event) => setSubtitle(event.target.value)} /></label>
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
  const stock = inventory.some((prize) => remaining(prize) === null) ? '무제한' : inventory.reduce((sum, prize) => sum + (remaining(prize) ?? 0), 0).toLocaleString('ko-KR') + '개'
  const pages = Math.max(1, Math.ceil(rows.length / 25))
  const currentPage = Math.min(page, pages)

  return <>
    <section className="stat-grid">
      <article><small>총 추첨 수</small><strong>{store.history.length.toLocaleString('ko-KR')}회</strong></article>
      <article><small>오늘 당첨</small><strong>{wins.toLocaleString('ko-KR')}건</strong></article>
      <article><small>남은 총 재고</small><strong>{stock}</strong></article>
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
        <section className="table-wrap" tabIndex={0} aria-label="추첨 기록 표">
          <table><thead><tr><th>추첨 시간</th><th>경품</th><th>결과</th><th>추첨 방식</th><th>이름</th><th>전화번호</th></tr></thead>
            <tbody>{rows.slice((currentPage - 1) * 25, currentPage * 25).map((row) => <tr key={row.id}>
              <td>{row.date} {new Date(row.timestamp).toLocaleTimeString('ko-KR')}</td><td>{row.prizeName}</td><td>{row.isLoser ? '꽝/참가상' : '당첨'}</td>
              <td>{modes[row.mode].name}</td><td>{row.participant?.name || '—'}</td><td>{row.participant?.phone || '—'}</td>
            </tr>)}</tbody></table>
        </section>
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
  const pauses = new Map(stocked.map((prize) => [prize.id, pacingPauseLabel(prize, count, slot)]))
  const weightTotal = prizes.reduce((sum, prize) => sum + (prize.enabled ? prize.weight : 0), 0)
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

  function confirm(title: string, detail: string, action: Confirmation['action'], done?: () => void) {
    setConfirmation({ title, detail, action, done })
  }
  const panels: ReactNode[] = [
    <>
      <section className="admin-panel probability-panel">
        <header className="panel-heading"><h3>실제 적용 확률</h3><button type="button" className="secondary" disabled={!weightTotal}
          onClick={() => void updatePrizes(normalizeWeights)}><WandSparkles size={17} /> 100% 합계 맞추기</button></header>
        <p className="muted">사용 중인 경품의 입력 가중치 합계 {weightTotal.toLocaleString('ko-KR', { maximumFractionDigits: 4 })} · 오늘 참여 {count.toLocaleString('ko-KR')}회</p>
        {usingFallback && <p className="muted">모든 경품이 배분 조건을 기다리고 있어 재고가 남은 경품에서 추첨해요.</p>}
        <section className="probability-bar" aria-label="경품별 실제 적용 확률">
          {probabilities.map(({ prize, effectivePct }) => <i key={prize.id} title={prize.name + ' ' + probabilityLabel(effectivePct)}
            style={{ '--prize-color': prize.color, '--share': effectivePct + '%' } as CSSProperties} />)}
        </section>
        <ul className="probability-legend">{probabilities.map(({ prize, effectivePct }) => <li key={prize.id}>
          <i className="prize-dot" style={{ '--prize-color': prize.color } as CSSProperties} />{prize.name} <b>{probabilityLabel(effectivePct)}</b>
        </li>)}</ul>
        {!probabilities.length && <p className="muted">추첨 가능한 경품이 없어요.</p>}
      </section>
      <section className="admin-panel">
        <header className="panel-heading"><h3>경품 목록</h3><section className="action-group">
          <button type="button" className="secondary" onClick={() => confirm('오늘 수량 초기화', '모든 경품의 오늘 사용 수량을 0으로 돌려요. 추첨 기록은 보관돼요.',
            () => updatePrizes((items) => items.map((item) => ({ ...item, todayUsed: 0 }))))}><RotateCcw size={17} /> 오늘 수량 초기화</button>
          <button type="button" className="primary" onClick={() => setEditing({ existing: false, prize: { id: newId(), name: '', weight: 10, dailyCap: null, todayUsed: 0, isLoser: false, color: '#bca9ff', enabled: true, timePacingEnabled: false, minDrawsRequired: 0 } })}>
            <Plus size={18} /> 경품 추가
          </button>
        </section></header>
        {prizes.length > 0 && <p className="muted">시간대별 배분 현황 · {pacingSlots.map(({ name }) => name).join(' · ')}</p>}
        <ul className="manage-prizes">{prizes.map((prize) => {
          const stock = remaining(prize)
          const allowance = pacingAllowance(prize, slot)
          const pacingDetail = allowance
            ? `${pacingSlots[slot - 1].name} · 현재 구간 ${allowance.cap.toLocaleString('ko-KR')}개 중 ${allowance.remaining.toLocaleString('ko-KR')}개 가능`
            : stock === null ? '하루 한도 필요' : undefined
          const edit = () => setEditing({ prize, existing: true })
          return <li key={prize.id}>
            {prize.imageUrl ? <img className="prize-thumbnail" src={prize.imageUrl} alt="" />
              : <i className="prize-dot" style={{ '--prize-color': prize.color } as CSSProperties} />}
            <section className="manage-name"><b>{prize.name}</b><small>{[prize.subtitle || prize.description, !prize.enabled ? '사용 안 함' : '', prize.isLoser ? '꽝/참가상' : ''].filter(Boolean).join(' · ')}</small></section>
            <section className="manage-number"><small>입력 가중치</small><b>{prize.weight.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}</b></section>
            <section className="manage-number is-probability"><small>실제 확률</small><b>{probabilityLabel(percentage.get(prize.id) ?? 0)}</b>
              {pauses.get(prize.id) && <small className="pacing-status">{pauses.get(prize.id)}</small>}
            </section>
            <section className="manage-number"><small>오늘 사용 / 한도</small><b>{prize.todayUsed} / {prize.dailyCap ?? '무제한'}</b></section>
            <button type="button" className="icon-button manage-edit" aria-label={prize.name + ' 수정'} onClick={edit}><Pencil size={17} /></button>
            <HStack as="section" className="manage-prize-controls" gap={4} vAlign="center" wrap="wrap">
              <HStack as="section" gap={2} vAlign="center" wrap="wrap">
                <b>남은 재고</b>
                {stock !== null && <button type="button" className="icon-button" aria-label={prize.name + ' 남은 재고 1개 줄이기'}
                  disabled={stock === 0} onClick={() => adjustStock(prize.id, -1)}><Minus size={18} /></button>}
                <output aria-label={prize.name + ' 남은 재고'}>{stock === null ? '무제한' : stock.toLocaleString('ko-KR') + '개'}</output>
                {stock === null ? <button type="button" className="secondary" onClick={edit}>한도 설정</button>
                  : <button type="button" className="icon-button" aria-label={prize.name + ' 남은 재고 1개 늘리기'}
                    disabled={prize.dailyCap === Number.MAX_SAFE_INTEGER || prize.todayUsed === Number.MAX_SAFE_INTEGER}
                    onClick={() => adjustStock(prize.id, 1)}><Plus size={18} /></button>}
              </HStack>
              <Toggle label={allowance ? '시간대 배분 ON' : '시간대 배분 OFF'} detail={pacingDetail}
                accessibleLabel={prize.name + ' 시간대 배분'} checked={allowance !== null} disabled={stock === null}
                onChange={(enabled) => void updatePrizes((items) => items.map((item) => item.id === prize.id && item.dailyCap !== null
                  ? { ...item, timePacingEnabled: enabled } : item))} />
            </HStack>
          </li>
        })}</ul>
        {!prizes.length && <p className="empty-admin"><Package size={18} /> 경품을 추가하거나 기본 프리셋을 불러와 주세요.</p>}
        <button type="button" className="secondary preset" onClick={() => confirm('기본 프리셋 불러오기', '현재 경품과 사용 수량을 2026 소프트웨어웨이브 기본 프리셋으로 바꿔요. 기존 추첨 기록은 보관돼요.',
          () => updatePrizes(() => presetPrizes()))}><Package size={17} /> 기본 프리셋 불러오기</button>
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
        <Toggle label="룰렛 칸 크기 동일하게" detail="경품별 당첨 확률은 입력한 가중치를 따라요." checked={settings.equalSlices} onChange={(value) => void update({ equalSlices: value })} />
        <Toggle label="참여자 정보 입력" detail="추첨 전에 이름과 전화번호를 받아요." checked={settings.participantInput} onChange={(value) => void update({ participantInput: value })} />
        <Toggle label="남은 경품 현황 표시" checked={settings.showStock} onChange={(value) => void update({ showStock: value })} />
        <Toggle label="효과음 사용" checked={settings.sound} onChange={(value) => void update({ sound: value })} />
        <Toggle label="유휴 대기 화면 (어트랙트 모드)" checked={settings.attractEnabled ?? true}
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
      <button type="button" className="secondary" onClick={close}><ArrowLeft size={18} /> 추첨 화면으로</button></header>
    <nav className="admin-nav" aria-label="관리자 메뉴">{tabs.map(({ short, name, icon: Icon }, index) => <button type="button" aria-label={name} key={name}
      aria-current={tab === index ? 'page' : undefined} onClick={() => setTab(index)}><Icon size={18} /> {short}</button>)}</nav>
    <VStack as="section" gap={4} className="admin-content"><h2>{tabs[tab].name}</h2>{error && <p role="alert" className="form-error">{error}</p>}{panels[tab]}</VStack>
    {editing && !confirmation && <PrizeEditor prize={editing.prize} close={() => setEditing(null)} saveError={error}
      save={(prize) => updatePrizes((items) => editing.existing ? items.map((item) => item.id === prize.id
        ? {
          ...prize,
          dailyCap: prize.dailyCap === editing.prize.dailyCap ? item.dailyCap : prize.dailyCap,
          todayUsed: prize.todayUsed === editing.prize.todayUsed ? item.todayUsed : prize.todayUsed,
          timePacingEnabled: prize.timePacingEnabled === editing.prize.timePacingEnabled ? item.timePacingEnabled : prize.timePacingEnabled,
          imageUrl: prize.imageUrl === editing.prize.imageUrl ? item.imageUrl : prize.imageUrl,
        }
        : item) : [...items, prize])}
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
