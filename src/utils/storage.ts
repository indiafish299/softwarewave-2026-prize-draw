import { attractTimeouts, defaultAttractIdleSeconds, defaultStore, localDate, modes, presetPrizes, themes, todayDrawCount, type DrawLog, type Participant, type Prize, type Settings, type Store } from '../model'
import { choosePrize, drawPool, getPacingSlot, randomUnit, stockedPrizes } from './drawEngine'

export const storageKey = 'expo-prize-draw:v2'
const prizeImageData = /^data:image\/(jpeg|webp);base64,[\w+/=]+$/
const maxPrizeImageLength = 250_000
const invalid = () => new Error('설정 파일의 형식을 확인해 주세요.')
type Data = Record<string, unknown>
const object = (value: unknown): Data => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid()
  return value as Data
}
const string = (value: unknown, max: number, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw invalid()
  return value
}
const number = (value: unknown, integer = false) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (integer && !Number.isSafeInteger(value))) throw invalid()
  return value
}
const bool = (value: unknown) => {
  if (typeof value !== 'boolean') throw invalid()
  return value
}
const date = (value: unknown) => {
  const result = string(value, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) throw invalid()
  return result
}
const mode = (value: unknown) => {
  if (value === 'paper') return 'cards'
  if (typeof value !== 'string' || !Object.hasOwn(modes, value)) throw invalid()
  return value as Settings['mode']
}

function parsePrizeImage(value: unknown, defaultUrl?: string) {
  // An empty string records intentional removal. Only legacy missing fields get a default.
  if (value === undefined) return defaultUrl
  const url = string(value, maxPrizeImageLength)
  if (!url || prizeImageData.test(url)) return url
  if (defaultUrl) {
    const relativePath = defaultUrl.slice(import.meta.env.BASE_URL.length)
    if (url === relativePath || url.endsWith('/' + relativePath)) return defaultUrl
  }
  throw invalid()
}

export function parseStore(input: unknown): Store {
  const record = object(input)
  if ((record.version !== 1 && record.version !== 2) || !Array.isArray(record.prizes) || !Array.isArray(record.history)) throw invalid()
  const config = object(record.settings)
  const pin = string(config.pin, 4)
  const logo = string(config.logo, 680_000)
  if (!/^\d{4}$/.test(pin) || (logo && !/^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(logo))) throw invalid()
  if (typeof config.theme !== 'string' || !Object.hasOwn(themes, config.theme)) throw invalid()
  const attractIdleSeconds = config.attractIdleSeconds === undefined ? defaultAttractIdleSeconds : number(config.attractIdleSeconds, true)
  if (!Object.hasOwn(attractTimeouts, attractIdleSeconds)) throw invalid()
  const settings: Settings = {
    title: string(config.title, 70, true), subtitle: string(config.subtitle, 120), logo,
    theme: config.theme as Settings['theme'], pin, mode: mode(config.mode),
    allowModeSwitch: bool(config.allowModeSwitch), equalSlices: bool(config.equalSlices),
    showStock: bool(config.showStock), participantInput: bool(config.participantInput), sound: bool(config.sound),
    attractEnabled: config.attractEnabled === undefined ? true : bool(config.attractEnabled), attractIdleSeconds,
  }
  const defaultImages = new Map(presetPrizes().map(({ id, imageUrl }) => [id, imageUrl]))
  const prizes: Prize[] = record.prizes.map((value: unknown) => {
    const prize = object(value)
    const color = string(prize.color, 7)
    const cap = prize.dailyCap === null ? null : number(prize.dailyCap, true)
    if (!/^#[a-f\d]{6}$/i.test(color)) throw invalid()
    const id = string(prize.id, 100, true)
    const rawName = string(prize.name, 70, true)
    return {
      id, name: id === 'octopus' && rawName === '문어괄서' ? '문어 괄사' : rawName,
      subtitle: prize.subtitle === undefined ? undefined : string(prize.subtitle, 100),
      description: prize.description === undefined ? undefined : string(prize.description, 100),
      imageUrl: parsePrizeImage(prize.imageUrl, defaultImages.get(id)),
      weight: number(prize.weight), dailyCap: record.version === 1 && cap === 0 ? null : cap,
      todayUsed: number(prize.todayUsed, true), color, isLoser: bool(prize.isLoser), enabled: bool(prize.enabled),
      timePacingEnabled: prize.timePacingEnabled === undefined ? false : bool(prize.timePacingEnabled),
      minDrawsRequired: prize.minDrawsRequired === undefined ? 0 : number(prize.minDrawsRequired, true),
    }
  })
  if (new Set(prizes.map((prize) => prize.id)).size !== prizes.length) throw invalid()
  const history: DrawLog[] = record.history.map((value: unknown) => {
    const log = object(value)
    const timestamp = string(log.timestamp, 40)
    if (!Number.isFinite(Date.parse(timestamp))) throw invalid()
    const participant = log.participant === undefined ? undefined : object(log.participant)
    return {
      id: string(log.id, 100, true), date: date(log.date), timestamp, prizeId: string(log.prizeId, 100, true),
      prizeName: string(log.prizeName, 70, true), isLoser: bool(log.isLoser), mode: mode(log.mode),
      participant: participant && { name: string(participant.name, 40), phone: string(participant.phone, 20) },
    }
  })
  return { version: 2, date: date(record.date), settings, prizes, history }
}

export function rollover(store: Store, date = localDate()): Store {
  if (store.date === date) return store
  return { ...store, date, prizes: store.prizes.map((prize) => ({ ...prize, todayUsed: 0 })) }
}

export function readStore() {
  const saved = localStorage.getItem(storageKey)
  return saved ? parseStore(JSON.parse(saved)) : defaultStore()
}

export function transact<T>(update: (current: Store, now: Date) => { next: Store; result: T }): Promise<{ store: Store; result: T }> {
  const write = () => {
    const saved = readStore()
    const now = new Date()
    const current = rollover(saved, localDate(now))
    const { next, result } = update(current, now)
    if (next !== saved) localStorage.setItem(storageKey, JSON.stringify(next))
    return { store: next, result }
  }
  return navigator.locks ? navigator.locks.request(storageKey, write) : Promise.resolve().then(write)
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + randomUnit().toString(36).slice(2)
}

export function allocateDraw(current: Store, participant?: Participant, now = new Date()) {
  const displayed = stockedPrizes(current.prizes)
  const { available } = drawPool(displayed, todayDrawCount(current), getPacingSlot(now))
  const prize = choosePrize(available)
  if (!prize) return { next: current, result: undefined }
  const log: DrawLog = {
    id: newId(), date: current.date, timestamp: now.toISOString(), prizeId: prize.id,
    prizeName: prize.name, isLoser: prize.isLoser, mode: current.settings.mode, participant,
  }
  const next = {
    ...current,
    prizes: current.prizes.map((item) => item.id === prize.id ? { ...item, todayUsed: item.todayUsed + 1 } : item),
    history: [...current.history, log],
  }
  return { next, result: { prize, displayed, available, settings: current.settings } }
}

export function exportCsv(history: DrawLog[]) {
  const cell = (text: string) => {
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const rows = history.map((log) => [
    log.date, new Date(log.timestamp).toLocaleTimeString('ko-KR'), log.prizeName,
    log.isLoser ? '꽝/참가상' : '당첨', modes[log.mode].name, log.participant?.name ?? '',
    log.participant?.phone ? "'" + log.participant.phone : '',
  ])
  return '\uFEFF' + [['날짜', '시간', '경품', '결과', '추첨 방식', '이름', '연락처'], ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

async function resizedImageCanvas(file: File, maxDimension: number) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 15_000_000) {
    throw new Error('15MB 이하의 PNG, JPG, WebP 또는 GIF 이미지를 선택해 주세요.')
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => { throw new Error('이미지를 불러오지 못했어요.') })
    const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * ratio))
    canvas.height = Math.max(1, Math.round(img.height * ratio))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('이미지를 처리할 수 없어요.')
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function resizeLogo(file: File): Promise<string> {
  const canvas = await resizedImageCanvas(file, 384)
  const png = canvas.toDataURL()
  if (png.length <= 680_000) return png
  const webp = canvas.toDataURL('image/webp', 0.82)
  return webp.length <= 680_000 ? webp : canvas.toDataURL('image/jpeg', 0.88)
}

export async function resizePrizeImage(file: File): Promise<string> {
  const canvas = await resizedImageCanvas(file, 400)
  const webp = canvas.toDataURL('image/webp', 0.82)
  if (webp.startsWith('data:image/webp;') && webp.length <= maxPrizeImageLength) return webp
  const jpeg = canvas.toDataURL('image/jpeg', 0.78)
  if (!prizeImageData.test(jpeg) || jpeg.length > maxPrizeImageLength) throw new Error('이미지를 저장할 수 없어요.')
  return jpeg
}
