/**
 * Разделы версии для ПК: «Сегодня», «Планы», «Без срока», категории.
 * Только расчёты, без интерфейса, — покрыто тестами в desk.test.ts.
 */
import { addDays, nowTime, parseLocalDate, toLocalDate } from './dates'
import { expandRange, homeItems, type Item } from './expand'
import { parsePhrase } from './parse'
import { compareTasks, groupTasks, isOverdue, type TaskDraft } from './tasks'
import type { LocalDate, Occurrence, Task } from './types'

export interface Section {
  key: string
  title: string
  items: Item[]
}

/** «Сегодня»: просроченные сверху, затем задачи на сегодня (и выполненные сегодня). */
export function todaySections(tasks: Task[], occs: Occurrence[], today: LocalDate, now: Date, catId: string | null = null): Section[] {
  const items = homeItems(tasks, occs, today).filter((t) => catId === null || t.categoryId === catId)
  return (groupTasks(items, today, now) as { key: string; title: string; tasks: Item[] }[])
    .filter((g) => g.key === 'overdue' || g.key === 'today')
    .map((g) => ({ key: g.key, title: g.title, items: g.tasks }))
}

/** Дни с задачами в диапазоне [from, to]: каждая дата — отдельный список. Отменённые не показываются. */
export function dayMap(tasks: Task[], occs: Occurrence[], from: LocalDate, to: LocalDate, catId: string | null = null): Map<LocalDate, Item[]> {
  const m = new Map<LocalDate, Item[]>()
  for (const it of expandRange(tasks, occs, from, to)) {
    if (it.status === 'cancelled' || (catId !== null && it.categoryId !== catId)) continue
    const list = m.get(it.date!) ?? []
    list.push(it)
    m.set(it.date!, list)
  }
  for (const list of m.values()) list.sort(compareTasks)
  return m
}

/** «Без срока»: активные задачи без даты. */
export function undatedItems(tasks: Task[], catId: string | null = null): Item[] {
  return tasks
    .filter((t) => t.deletedAt === null && t.status === 'active' && !t.date && (catId === null || t.categoryId === catId))
    .sort(compareTasks)
    .map((t) => ({ ...t, key: t.id, occ: null }))
}

/** Понедельник недели, в которую входит дата. */
export function mondayOf(d: LocalDate): LocalDate {
  return addDays(d, -((parseLocalDate(d).getDay() + 6) % 7))
}

/** 42 дня сетки месяца (6 недель с понедельника). */
export function monthGrid(anyDay: LocalDate): LocalDate[] {
  const t = parseLocalDate(anyDay)
  const first = toLocalDate(new Date(t.getFullYear(), t.getMonth(), 1))
  const start = mondayOf(first)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

/** Счётчики для боковой панели. */
export function sideCounts(tasks: Task[], occs: Occurrence[], today: LocalDate, now: Date) {
  const t = nowTime(now)
  const todayN = todaySections(tasks, occs, today, now).reduce((n, s) => n + s.items.filter((x) => x.status === 'active').length, 0)
  const late = homeItems(tasks, occs, today).filter((x) => x.status === 'active' && isOverdue(x, today, t)).length
  const plans = expandRange(tasks, occs, addDays(today, 1), addDays(today, 30)).filter((x) => x.status === 'active').length
  const undated = undatedItems(tasks).length
  const byCat = new Map<string, number>()
  for (const x of tasks) {
    if (x.deletedAt !== null || x.status !== 'active' || !x.categoryId) continue
    byCat.set(x.categoryId, (byCat.get(x.categoryId) ?? 0) + 1)
  }
  return { today: todayN, late, plans, undated, byCat }
}

export type QuickResult =
  | { kind: 'empty' }
  | { kind: 'choose'; question: string; options: { label: string; value: string }[]; index: number }
  | { kind: 'ready'; draft: Partial<TaskDraft>; summary: string[] }

/**
 * Строка быстрого ввода: фраза → черновик задачи. Распознанное применяется сразу.
 * Неоднозначность («в 7» — утра или вечера) надо выбрать: picks[i] — выбранное значение i-го вопроса.
 * fallbackDate — дата раздела, где пишут (в «Без срока» — null).
 */
export function quickDraft(text: string, today: LocalDate, picks: Record<number, string>, fallbackDate: LocalDate | null, categoryId: string | null): QuickResult {
  const raw = text.trim()
  if (!raw) return { kind: 'empty' }
  const p = parsePhrase(raw, today)
  let date = p.date
  let time = p.time
  for (let i = 0; i < p.choices.length; i++) {
    const c = p.choices[i]
    const v = picks[i]
    if (v === undefined) return { kind: 'choose', question: c.question, options: c.options, index: i }
    if (c.kind === 'time') time = v
    else date = v
  }
  const title = (p.title || raw).trim()
  const found = date !== null || time !== null || p.repeat !== null
  if (!found) date = fallbackDate
  else if (!date && (time || p.repeat)) date = today
  const summary: string[] = []
  if (date) summary.push(date)
  if (time && date) summary.push(time)
  return {
    kind: 'ready',
    draft: { title, date, time: date ? time : null, categoryId, ...(p.repeat ? { repeat: p.repeat } : {}) },
    summary,
  }
}
