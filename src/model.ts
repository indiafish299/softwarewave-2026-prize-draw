export const modes = {
  wheel: { name: '원형 룰렛', instruction: '룰렛을 돌려 오늘의 경품을 만나 보세요.', action: '룰렛 돌리기' },
  paper: { name: '제비뽑기', instruction: '마음에 드는 제비를 하나 골라 보세요.', action: '랜덤 뽑기' },
  cards: { name: '행운의 카드', instruction: '마음에 드는 카드를 뒤집어 보세요.', action: '랜덤 뒤집기' },
  capsule: { name: '캡슐 뽑기', instruction: '손잡이를 돌려 캡슐 속 경품을 확인하세요.', action: '캡슐 뽑기' },
} as const

export const themes = { indigo: '인디고', emerald: '에메랄드', coral: '코랄', gold: '골드', dark: '다크' } as const
export type Mode = keyof typeof modes
export type Theme = keyof typeof themes
export const attractTimeouts = { 30: '30초', 45: '45초', 60: '60초', 120: '2분' } as const
export const defaultAttractIdleSeconds = 45

export interface Prize {
  id: string
  name: string
  subtitle?: string
  description?: string
  imageUrl?: string
  weight: number
  dailyCap: number | null
  todayUsed: number
  color: string
  isLoser: boolean
  enabled: boolean
  timePacingEnabled?: boolean
  minDrawsRequired?: number
}

export interface Participant { name: string; phone: string }
export interface DrawLog {
  id: string
  date: string
  timestamp: string
  prizeId: string
  prizeName: string
  isLoser: boolean
  mode: Mode
  participant?: Participant
}

export interface Settings {
  title: string
  subtitle: string
  logo: string
  theme: Theme
  pin: string
  mode: Mode
  allowModeSwitch: boolean
  equalSlices: boolean
  showStock: boolean
  participantInput: boolean
  sound: boolean
  attractEnabled?: boolean
  attractIdleSeconds?: number
}

export interface Store {
  version: 2
  date: string
  settings: Settings
  prizes: Prize[]
  history: DrawLog[]
}

export function localDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

export function todayDrawCount({ history, date }: Store) {
  return history.reduce((count, log) => count + Number(log.date === date), 0)
}

export function presetPrizes(): Prize[] {
  return [
    { id: 'keyboard', name: '독거미 키보드', subtitle: '1등 경품', imageUrl: 'images/prizes/keyboard.jpg', weight: 5, dailyCap: 8, color: '#f0d17a', timePacingEnabled: true },
    { id: 'mouse', name: '로지텍 마우스', subtitle: '2등 경품', imageUrl: 'images/prizes/mouse.jpg', weight: 15, dailyCap: 15, color: '#bca9ff', timePacingEnabled: true },
    { id: 'octopus', name: '문어 괄사', subtitle: '3등 경품', imageUrl: 'images/prizes/octopus.jpg', weight: 30, dailyCap: 40, color: '#82d8b8', timePacingEnabled: true },
    { id: 'school-pen', name: '학교 볼펜', subtitle: '4등 경품', imageUrl: 'images/prizes/pen.jpg', weight: 50, dailyCap: 150, color: '#91b5f6', timePacingEnabled: false },
  ].map((prize) => ({ ...prize, imageUrl: import.meta.env.BASE_URL + prize.imageUrl, todayUsed: 0, enabled: true, isLoser: false, minDrawsRequired: 0 }))
}

export function defaultStore(): Store {
  return {
    version: 2,
    date: localDate(),
    settings: {
      title: '2026 소프트웨어웨이브', subtitle: '현장 경품 추첨', logo: '', theme: 'indigo', pin: '0000',
      mode: 'wheel', allowModeSwitch: false, equalSlices: false, showStock: true, participantInput: false, sound: true,
      attractEnabled: true, attractIdleSeconds: defaultAttractIdleSeconds,
    },
    prizes: presetPrizes(),
    history: [],
  }
}
