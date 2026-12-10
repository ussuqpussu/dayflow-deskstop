import { useMemo, useState } from 'react'
import { addDays, parseLocalDate, toLocalDate } from '../../domain/dates'
import { dayMap, mondayOf, monthGrid } from '../../domain/desk'
import type { Item } from '../../domain/expand'
import type { Category, Occurrence, Task } from '../../domain/types'
import { catColor } from '../../domain/colors'
import { Icon } from '../Icon'

export type PlanMode = 'list' | 'week' | 'month'

interface Props {
  mode: Exclude<PlanMode, 'list'>
  anchor: string
  setAnchor: (d: string) => void
  tasks: Task[]
  occs: Occurrence[]
  cats: Category[]
  today: string
  now: Date
  sel: string | null
  openedKey: string | null
  onSelect: (key: string) => void
  onOpen: (it: Item) => void
  onToggle: (it: Item) => void
  onMenu: (it: Item, x: number, y: number) => void
  onMove: (it: Item, date: string) => void
  onCreate: (date: string) => void
}

const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const MON_G = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** «Планы» в виде недели (колонки по дням, задачи перетаскиваются) или месяца (сетка с названиями задач). */
export function Plans(p: Props) {
  const { mode, anchor, today, cats } = p
  const catMap = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const days = useMemo(() => (mode === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(anchor), i)) : monthGrid(anchor)), [mode, anchor])
  const map = useMemo(() => dayMap(p.tasks, p.occs, days[0], days[days.length - 1]), [p.tasks, p.occs, days])
  const [over, setOver] = useState<string | null>(null)
  const [drag, setDrag] = useState<Item | null>(null)
  const a = parseLocalDate(anchor)

  const shift = (dir: number) => {
    if (mode === 'week') p.setAnchor(addDays(anchor, dir * 7))
    else p.setAnchor(toLocalDate(new Date(a.getFullYear(), a.getMonth() + dir, 1)))
  }
  const first = parseLocalDate(days[0])
  const last = parseLocalDate(days[6])
  const label = mode === 'week'
    ? `${first.getDate()} ${MON_G[first.getMonth()]} – ${last.getDate()} ${MON_G[last.getMonth()]}`
    : `${MONTHS[a.getMonth()]} ${a.getFullYear()}`

  const drop = (d: string) => {
    setOver(null)
    if (drag && drag.date !== d) p.onMove(drag, d)
    setDrag(null)
  }
  const dropProps = (d: string) => ({
    onDragOver: (e: React.DragEvent) => { if (drag) { e.preventDefault(); setOver(d) } },
    onDragLeave: () => setOver((o) => (o === d ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); drop(d) },
  })
  const chip = (it: Item, compact: boolean) => {
    const c = it.categoryId ? catMap.get(it.categoryId) : undefined
    const done = it.status === 'done'
    return (
      <div key={it.key} data-key={it.key} draggable={!done} role="button" tabIndex={0}
        className={`pl-task ${done ? 'done' : ''} ${p.sel === it.key ? 'sel' : ''} ${p.openedKey === it.key ? 'open' : ''}`}
        title={`${it.title}${it.time ? ', ' + it.time : ''} — перетащите на другой день`}
        onDragStart={(e) => { setDrag(it); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.key) }}
        onDragEnd={() => { setDrag(null); setOver(null) }}
        onClick={() => { p.onSelect(it.key); p.onOpen(it) }}
        onKeyDown={(e) => { if (e.key === 'Enter') p.onOpen(it) }}
        onContextMenu={(e) => { e.preventDefault(); p.onMenu(it, e.clientX, e.clientY) }}>
        {!compact && (
          <button className={`pl-chk ${done ? 'on' : ''}`} aria-label={done ? `Вернуть: ${it.title}` : `Выполнить: ${it.title}`}
            onClick={(e) => { e.stopPropagation(); p.onToggle(it) }}>{done && <Icon name="check" />}</button>
        )}
        {c && <i className="dot" style={{ background: catColor(c.color) }} />}
        <span className="tx">{it.time && <span className="tm">{it.time}</span>}<span className="tt">{it.title}</span></span>
        {it.repeat && !compact && <Icon name="repeat" />}
      </div>
    )
  }

  return (
    <div className={`plans ${mode}`}>
      <div className="pl-bar">
        <button className="pl-nav" onClick={() => shift(-1)} aria-label={mode === 'week' ? 'Предыдущая неделя' : 'Предыдущий месяц'} title="Назад"><Icon name="left" /></button>
        <button className="pl-nav" onClick={() => shift(1)} aria-label={mode === 'week' ? 'Следующая неделя' : 'Следующий месяц'} title="Вперёд"><Icon name="right" /></button>
        <b>{label}</b>
        <button className="pl-today" onClick={() => p.setAnchor(today)}>Сегодня</button>
      </div>
      {mode === 'week' ? (
        <div className="pl-week">
          {days.map((d, i) => {
            const items = map.get(d) ?? []
            return (
              <section key={d} className={`pl-col ${d === today ? 'today' : ''} ${d < today ? 'past' : ''} ${over === d ? 'over' : ''}`} {...dropProps(d)}>
                <header><span>{WD[i]}</span><b>{parseLocalDate(d).getDate()}</b>{items.length > 0 && <em>{items.length}</em>}</header>
                <div className="pl-items">{items.map((it) => chip(it, false))}</div>
                <button className="pl-add" onClick={() => p.onCreate(d)}><Icon name="plus" />Задача</button>
              </section>
            )
          })}
        </div>
      ) : (
        <div className="pl-month">
          {WD.map((w) => <div key={w} className="pl-wd">{w}</div>)}
          {days.map((d) => {
            const items = map.get(d) ?? []
            const out = parseLocalDate(d).getMonth() !== a.getMonth()
            return (
              <div key={d} className={`pl-cell ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${over === d ? 'over' : ''}`} {...dropProps(d)}
                onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('.pl-task')) p.onCreate(d) }} title="Двойной клик — новая задача на этот день">
                <span className="num">{parseLocalDate(d).getDate()}</span>
                {items.slice(0, 3).map((it) => chip(it, true))}
                {items.length > 3 && <button className="pl-more" onClick={() => { p.setAnchor(d); p.onSelect(items[3].key); p.onOpen(items[3]) }}>ещё {items.length - 3}</button>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
