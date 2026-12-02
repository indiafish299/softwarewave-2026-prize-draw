import type { Prize } from '../model'

export function remaining(prize: Prize): number | null {
  return prize.dailyCap === null ? null : Math.max(0, prize.dailyCap - prize.todayUsed)
}

export const untilStockRunsOut = '재고 소진 시까지'

export function stockSummary(counts: readonly (number | null)[]) {
  const fixed = counts.filter((count) => count !== null)
  const hasUnlimited = fixed.length < counts.length
  const quantity = fixed.length || !hasUnlimited
    ? fixed.reduce((sum, count) => sum + count, 0).toLocaleString('ko-KR') + '개'
    : undefined
  return { quantity, hasUnlimited }
}

export function stockedPrizes(prizes: Prize[]) {
  return prizes.filter((prize) => prize.enabled && (remaining(prize) ?? 1) > 0 && Number.isFinite(prize.weight) && prize.weight > 0)
}

export const pacingSlots = [
  { hour: 0, name: '오전', hours: '09:00~12:00', pause: '오전 배분 완료 (12:00 오픈)' },
  { hour: 12, name: '오후(마감)', hours: '12:00~17:00', pause: '' },
]

export function getPacingSlot(now = new Date()) {
  const next = pacingSlots.findIndex(({ hour }) => now.getHours() < hour)
  return next === -1 ? pacingSlots.length : next
}

export function nextPacingBoundary(now: Date) {
  const next = pacingSlots[getPacingSlot(now)]
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(!next), next?.hour ?? 0)
}

export function pacingAllowance(prize: Prize, slot: number) {
  if (!prize.timePacingEnabled || prize.dailyCap === null) return null
  const cap = slot === 1 ? Math.ceil(prize.dailyCap / 2) : prize.dailyCap
  return { cap, remaining: Math.max(0, cap - prize.todayUsed) }
}

export function pacingRestrictions(prize: Prize, drawCount: number, slot: number) {
  const minimum = prize.minDrawsRequired ?? 0
  const timePaused = slot < pacingSlots.length && pacingAllowance(prize, slot)?.remaining === 0
  return { timePaused, minimumRequired: drawCount < minimum ? minimum : 0 }
}

export function pacingPauseLabel(prize: Prize, drawCount: number, slot: number) {
  const { timePaused, minimumRequired } = pacingRestrictions(prize, drawCount, slot)
  return [
    timePaused ? pacingSlots[slot - 1].pause : '',
    minimumRequired ? minimumRequired.toLocaleString('ko-KR') + '회 이후 오픈' : '',
  ].filter(Boolean).join(' · ')
}

export function pacingBreakdownLabel(prize: Prize) {
  const morning = pacingAllowance(prize, 1)?.cap
  if (morning === undefined || prize.dailyCap === null) return ''
  const afternoon = prize.dailyCap - morning
  return `${pacingSlots[0].name} ${morning.toLocaleString('ko-KR')} · ${pacingSlots[1].name} ${afternoon.toLocaleString('ko-KR')}`
}

export function pacingScheduleLabel(prize: Prize, drawCount: number, slot: number) {
  const breakdown = pacingBreakdownLabel(prize)
  if (!breakdown) return ''
  const pause = pacingPauseLabel(prize, drawCount, slot)
  if (pause) return `${breakdown} (${pause})`
  const openNow = pacingAllowance(prize, slot)?.remaining ?? 0
  return `${breakdown} (지금 ${openNow.toLocaleString('ko-KR')}개 가능)`
}

export function drawPool(stocked: Prize[], drawCount: number, slot = getPacingSlot()) {
  const restricted = stocked.map((prize) => ({ prize, ...pacingRestrictions(prize, drawCount, slot) }))
  const withinQuota = restricted.filter(({ timePaused }) => !timePaused)
  const eligible = withinQuota.filter(({ minimumRequired }) => !minimumRequired)
  const usingFallback = !eligible.length && withinQuota.length > 0
  return { available: (usingFallback ? withinQuota : eligible).map(({ prize }) => prize), usingFallback }
}

function relativeWeights(prizes: Prize[]) {
  const max = prizes.reduce((largest, prize) => Math.max(largest, prize.weight), 0)
  const weights = prizes.map((prize) => max ? prize.weight / max : 0)
  return { weights, total: weights.reduce((sum, weight) => sum + weight, 0) }
}

export function effectiveProbabilities(prizes: Prize[]) {
  const { weights, total } = relativeWeights(prizes)
  return prizes.map((prize, index) => ({ prize, effectivePct: weights[index] / total * 100 }))
}

export function randomUnit(): number {
  if (!globalThis.crypto?.getRandomValues) return Math.random()
  const values = crypto.getRandomValues(new Uint32Array(2))
  return ((values[0] >>> 5) * 67108864 + (values[1] >>> 6)) / 9007199254740992
}

export function shuffled<T>(items: readonly T[]) {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(randomUnit() * (index + 1))
    const item = result[index]
    result[index] = result[other]
    result[other] = item
  }
  return result
}

export function choosePrize(available: Prize[], random = randomUnit()) {
  const { weights, total } = relativeWeights(available)
  let threshold = random * total
  for (const [index, weight] of weights.entries()) {
    threshold -= weight
    if (threshold < 0) return available[index]
  }
  return available.at(-1)
}

export function normalizeWeights(prizes: Prize[]) {
  const { weights, total } = relativeWeights(prizes.filter((prize) => prize.enabled))
  if (!total) return prizes
  let index = 0
  return prizes.map((prize) => prize.enabled ? { ...prize, weight: weights[index++] / total * 100 } : prize)
}

export function probabilityLabel(value: number) {
  if (value > 0 && value < 0.01) return '<0.01%'
  return value.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '%'
}

export interface WheelSlice { prize: Prize; start: number; end: number }

export function wheelSlices(prizes: Prize[], equal: boolean): WheelSlice[] {
  const probabilities = effectiveProbabilities(prizes)
  if (!probabilities.length) return []
  const minAngle = Math.min(18, 360 / probabilities.length)
  let freeAngle = 360
  let freeWeight = 100
  const fixed = new Set<string>()
  for (const { prize, effectivePct } of [...probabilities].sort((a, b) => a.effectivePct - b.effectivePct)) {
    if (effectivePct / freeWeight * freeAngle >= minAngle) break
    fixed.add(prize.id)
    freeAngle -= minAngle
    freeWeight -= effectivePct
  }
  let start = 0
  return probabilities.map(({ prize, effectivePct }, index) => {
    const angle = equal ? 360 / probabilities.length : fixed.has(prize.id) ? minAngle : effectivePct / freeWeight * freeAngle
    const end = index === probabilities.length - 1 ? 360 : start + angle
    const slice = { prize, start, end }
    start = end
    return slice
  })
}
