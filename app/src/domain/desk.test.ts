import { describe, expect, it } from 'vitest'
import { dayMap, monthGrid, mondayOf, quickDraft, sideCounts, todaySections, undatedItems } from './desk'
import { uuidv7 } from './id'
import type { Task } from './types'

const TODAY = '2026-12-02' // среда
const NOW = new Date(2026, 11, 2, 10, 20)

function task(p: Partial<Task>): Task {
  return {
    id: uuidv7(), title: 'Задача', note: '', status: 'active', date: null, time: null, startDate: null, durationMin: null,
    deadline: null, categoryId: null, priority: 'normal', reminders: [], subtasks: [], links: [], repeat: null,
    timeZone: 'Europe/Moscow', createdAt: 1, updatedAt: 1, completedAt: null, deletedAt: null, version: 1, ...p,
  }
}

describe('быстрый ввод на ПК', () => {
  it('распознанное применяется сразу, без кнопки «Применить»', () => {
    const r = quickDraft('завтра в 10 созвон с куратором', TODAY, {}, TODAY, null)
    expect(r).toMatchObject({ kind: 'ready', draft: { title: 'Созвон с куратором', date: '2026-12-03', time: '10:00' } })
  })
  it('фраза без даты встаёт на дату раздела', () => {
    expect(quickDraft('купить хлеб', TODAY, {}, TODAY, null)).toMatchObject({ kind: 'ready', draft: { title: 'Купить хлеб', date: TODAY } })
  })
  it('в «Без срока» фраза без даты остаётся без даты', () => {
    expect(quickDraft('идея для проекта', TODAY, {}, null, null)).toMatchObject({ kind: 'ready', draft: { date: null, time: null } })
  })
  it('время без даты — на сегодня', () => {
    expect(quickDraft('в 19:30 тренировка', TODAY, {}, null, null)).toMatchObject({ kind: 'ready', draft: { date: TODAY, time: '19:30' } })
  })
  it('повтор переносится в черновик', () => {
    const r = quickDraft('каждый понедельник в 9 планёрка', TODAY, {}, TODAY, null)
    expect(r.kind).toBe('ready')
    if (r.kind === 'ready') expect(r.draft.repeat?.freq).toBe('week')
  })
  it('неоднозначное время спрашивает, после выбора готово', () => {
    const a = quickDraft('завтра в 3 встреча', TODAY, {}, TODAY, null)
    expect(a.kind).toBe('choose')
    const b = quickDraft('завтра в 3 встреча', TODAY, { 0: '15:00' }, TODAY, null)
    expect(b).toMatchObject({ kind: 'ready', draft: { time: '15:00', date: '2026-12-03' } })
  })
  it('категория раздела ставится задаче', () => {
    expect(quickDraft('отчёт', TODAY, {}, TODAY, 'c1')).toMatchObject({ draft: { categoryId: 'c1' } })
  })
  it('пустая строка ничего не создаёт', () => {
    expect(quickDraft('   ', TODAY, {}, TODAY, null).kind).toBe('empty')
  })
})

describe('разделы', () => {
  const tasks = [
    task({ title: 'Сегодня', date: TODAY, time: '15:00' }),
    task({ title: 'Просрочено', date: '2026-12-01' }),
    task({ title: 'Завтра', date: '2026-12-03', categoryId: 'work' }),
    task({ title: 'Идея' }),
    task({ title: 'Удалено', date: TODAY, deletedAt: 5 }),
    task({ title: 'Отменено', date: '2026-12-03', status: 'cancelled' }),
  ]
  it('«Сегодня»: просроченные отдельной группой выше', () => {
    const s = todaySections(tasks, [], TODAY, NOW)
    expect(s.map((x) => x.key)).toEqual(['overdue', 'today'])
    expect(s[0].items.map((x) => x.title)).toEqual(['Просрочено'])
    expect(s[1].items.map((x) => x.title)).toEqual(['Сегодня'])
  })
  it('«Планы»: по дням, без удалённых и отменённых', () => {
    const m = dayMap(tasks, [], '2026-12-03', '2026-12-09')
    expect([...m.keys()]).toEqual(['2026-12-03'])
    expect(m.get('2026-12-03')!.map((x) => x.title)).toEqual(['Завтра'])
  })
  it('повтор раскладывается на каждый день недели', () => {
    const daily = task({ title: 'Зарядка', date: TODAY, repeat: { freq: 'day', interval: 1, weekdays: [], end: { type: 'never' } } })
    expect(dayMap([daily], [], TODAY, '2026-12-08').size).toBe(7)
  })
  it('фильтр по категории', () => {
    expect([...dayMap(tasks, [], '2026-12-03', '2026-12-09', 'work').keys()]).toEqual(['2026-12-03'])
    expect(dayMap(tasks, [], '2026-12-03', '2026-12-09', 'home').size).toBe(0)
  })
  it('«Без срока»', () => {
    expect(undatedItems(tasks).map((x) => x.title)).toEqual(['Идея'])
  })
  it('счётчики боковой панели', () => {
    const c = sideCounts(tasks, [], TODAY, NOW)
    expect(c).toMatchObject({ today: 2, late: 1, plans: 1, undated: 1 })
    expect(c.byCat.get('work')).toBe(1)
  })
})

describe('календарные сетки', () => {
  it('понедельник недели', () => {
    expect(mondayOf('2026-12-02')).toBe('2026-11-30')
    expect(mondayOf('2026-12-06')).toBe('2026-11-30')
    expect(mondayOf('2026-12-07')).toBe('2026-12-07')
  })
  it('месяц — 42 дня с понедельника, 1-е число внутри', () => {
    const g = monthGrid('2026-12-15')
    expect(g).toHaveLength(42)
    expect(g[0]).toBe('2026-11-30')
    expect(g).toContain('2026-12-31')
  })
})
