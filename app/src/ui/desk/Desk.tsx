/**
 * Версия для ПК (окно шире 1100 px): боковая панель, рабочий список со строкой ввода и правая панель.
 * Телефонная версия (App → Home/Calendar/Stats/More) не меняется.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addDays, formatLong, formatRelative, parseLocalDate, plural } from '../../domain/dates'
import { dayMap, sideCounts, todaySections, undatedItems, type Section } from '../../domain/desk'
import type { Item } from '../../domain/expand'
import type { TaskDraft } from '../../domain/tasks'
import type { Category, Occurrence, Task } from '../../domain/types'
import { catColor } from '../../domain/colors'
import { move, remove } from '../actions'
import { Icon } from '../Icon'
import { TaskRow } from '../TaskRow'
import { AppearanceSheet } from '../AppearanceSheet'
import { SettingsSection, type MoreSub } from '../More'
import { nativeKind } from '../native'
import { QuickAdd } from './QuickAdd'
import { Plans, type PlanMode } from './Plans'
import { WeekPanel } from './WeekPanel'
import { Palette, type Command } from './Palette'
import { ContextMenu, type MenuState } from './ContextMenu'

export type DeskView =
  | { kind: 'today' }
  | { kind: 'plans' }
  | { kind: 'undated' }
  | { kind: 'cat'; id: string }
  | { kind: 'settings'; sub: Exclude<MoreSub, null | 'all'> }

interface Props {
  tasks: Task[]
  occs: Occurrence[]
  cats: Category[]
  today: string
  now: Date
  opened: Item | null
  detail: ReactNode
  onOpen: (it: Item) => void
  onCloseDetail: () => void
  onToggle: (it: Item) => void
  onEdit: (it: Item) => void
  onNewFull: (preset: Partial<TaskDraft>) => void
  notify: (text: string, undo?: () => void) => void
  backupDue: boolean
  sheetOpen: boolean
}

const PLAN_KEY = 'dayflow.desk.plans'
const readMode = (): PlanMode => {
  try {
    const v = localStorage.getItem(PLAN_KEY)
    return v === 'week' || v === 'month' ? v : 'list'
  } catch {
    return 'list'
  }
}

const SETTINGS: { sub: Exclude<MoreSub, null | 'all'>; icon: string; title: string }[] = [
  { sub: 'notify', icon: 'bell', title: 'Уведомления' },
  { sub: 'sync', icon: 'cloud', title: 'Синхронизация' },
  { sub: 'cats', icon: 'folder', title: 'Категории' },
  { sub: 'backup', icon: 'down', title: 'Резервные копии' },
  { sub: 'archive', icon: 'archive', title: 'Архив' },
  { sub: 'trash', icon: 'trash', title: 'Корзина' },
  { sub: 'about', icon: 'info', title: 'О программе' },
]

export function Desk(p: Props) {
  const { tasks, occs, cats, today, now, opened, onOpen, onToggle, notify } = p
  const [view, setView] = useState<DeskView>({ kind: 'today' })
  const [mode, setModeState] = useState<PlanMode>(readMode)
  const [anchor, setAnchor] = useState(today)
  const [sel, setSel] = useState<string | null>(null)
  const [palette, setPalette] = useState(false)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [look, setLook] = useState(false)
  const quickRef = useRef<HTMLInputElement>(null)
  const catMap = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const counts = useMemo(() => sideCounts(tasks, occs, today, now), [tasks, occs, today, now])

  const setMode = (m: PlanMode) => {
    setModeState(m)
    try { localStorage.setItem(PLAN_KEY, m) } catch { /* без хранилища — просто не запоминаем */ }
  }
  const go = (v: DeskView) => {
    setView(v)
    setSel(null)
    p.onCloseDetail()
    if (v.kind === 'plans') setAnchor(today)
  }

  // Что показывает центральная колонка — для «Сегодня», «Без срока» и категорий это группы строк.
  const catId = view.kind === 'cat' ? view.id : null
  const sections: Section[] = useMemo(() => {
    if (view.kind === 'today') return todaySections(tasks, occs, today, now)
    if (view.kind === 'undated') return [{ key: 'u', title: '', items: undatedItems(tasks) }]
    if (view.kind === 'cat') {
      const s = todaySections(tasks, occs, today, now, view.id)
      const ahead = dayMap(tasks, occs, addDays(today, 1), addDays(today, 60), view.id)
      const later = [...ahead.values()].flat().filter((x) => x.status === 'active')
      const und = undatedItems(tasks, view.id)
      return [...s, ...(later.length ? [{ key: 'later', title: 'Впереди', items: later }] : []), ...(und.length ? [{ key: 'nodate', title: 'Без срока', items: und }] : [])]
    }
    if (view.kind === 'plans' && mode === 'list') {
      const m = dayMap(tasks, occs, addDays(today, 1), addDays(today, 60))
      return [...m.entries()].map(([d, items]) => ({ key: d, title: `${formatRelative(d, today)} · ${formatLong(d).split(',')[0]}`, items }))
    }
    return []
  }, [view, mode, tasks, occs, today, now])
  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections])

  // Выбранная строка следует за открытой задачей.
  useEffect(() => { if (opened) setSel(opened.key) }, [opened])

  const doDelete = async (it: Item) => {
    const undo = await remove(it, 'this')
    if (opened?.key === it.key) p.onCloseDetail()
    notify(`Удалено: ${it.title}`, undo ? () => void undo() : undefined)
  }
  const doMove = async (it: Item, date: string, label: string) => {
    const undo = await move(it, date, it.time)
    notify(`${it.title} → ${label}`, () => void undo())
  }

  // Клавиатура: ↑/↓ — по задачам, Enter — открыть, пробел — выполнить, Delete — удалить,
  // Ctrl+K — поиск и команды, Ctrl+N — строка ввода, Ctrl+1/2/3 — разделы, Esc — закрыть.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (p.sheetOpen || palette || look) return
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"]')
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey
      const k = e.key.toLowerCase()
      if (ctrl && (k === 'k' || k === 'л')) { e.preventDefault(); setMenu(null); setPalette(true); return }
      if (ctrl && (k === 'n' || k === 'т')) { e.preventDefault(); if (view.kind === 'settings') go({ kind: 'today' }); requestAnimationFrame(() => quickRef.current?.focus()); return }
      if (ctrl && ['1', '2', '3'].includes(k)) {
        e.preventDefault()
        go([{ kind: 'today' }, { kind: 'plans' }, { kind: 'undated' }][Number(k) - 1] as DeskView)
        return
      }
      if (ctrl && (k === ',' || k === 'б')) { e.preventDefault(); go({ kind: 'settings', sub: 'notify' }); return }
      if (e.key === 'Escape') {
        if (menu) setMenu(null)
        else if (typing) (e.target as HTMLElement).blur()
        else if (opened) p.onCloseDetail()
        return
      }
      // Из пустой строки ввода стрелка вниз переводит в список.
      if (typing && e.key === 'ArrowDown' && e.target === quickRef.current && !quickRef.current.value && flat.length) {
        e.preventDefault()
        quickRef.current.blur()
        setSel(flat[0].key)
        return
      }
      if (typing || ctrl || e.altKey) return
      const i = flat.findIndex((x) => x.key === sel)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!flat.length) return
        e.preventDefault()
        const n = e.key === 'ArrowDown' ? Math.min(flat.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1)
        setSel(flat[n].key)
        document.querySelector(`.desk-main [data-key="${CSS.escape(flat[n].key)}"]`)?.scrollIntoView({ block: 'nearest' })
        if (opened) onOpen(flat[n])
        return
      }
      const it = flat[i]
      if (!it) return
      if (e.key === 'Enter') { e.preventDefault(); onOpen(it) }
      else if (e.key === ' ') { e.preventDefault(); onToggle(it) }
      else if (e.key === 'Delete') { e.preventDefault(); void doDelete(it) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const openMenu = (it: Item, x: number, y: number) => { setSel(it.key); setMenu({ item: it, x, y }) }
  const row = (it: Item) => (
    <div key={it.key} className={`desk-row ${sel === it.key ? 'sel' : ''} ${opened?.key === it.key ? 'open' : ''}`}
      onContextMenu={(e) => { e.preventDefault(); openMenu(it, e.clientX, e.clientY) }}
      onMouseDown={() => setSel(it.key)}>
      <TaskRow task={it} cat={it.categoryId ? catMap.get(it.categoryId) : undefined} today={today} now={now} onToggle={onToggle} onOpen={onOpen} />
    </div>
  )

  // Заголовок и подзаголовок раздела
  let title = ''
  let sub = ''
  let quickDate: string | null = today
  if (view.kind === 'today') {
    title = 'Сегодня'
    const s = sections.find((x) => x.key === 'today')?.items ?? []
    const done = s.filter((x) => x.status === 'done').length
    const late = sections.find((x) => x.key === 'overdue')?.items.length ?? 0
    sub = `${formatLong(today)} · ${s.length ? `сделано ${done} из ${s.length}` : 'на сегодня пусто'}${late ? ` · просрочено ${late}` : ''}`
  } else if (view.kind === 'plans') {
    title = 'Планы'
    sub = 'Всё, что впереди. Задачу можно перетащить на другой день.'
    quickDate = mode === 'list' ? addDays(today, 1) : anchor > today ? anchor : today
  } else if (view.kind === 'undated') {
    title = 'Без срока'
    sub = 'Идеи и дела без даты. Дату можно задать правой кнопкой мыши.'
    quickDate = null
  } else if (view.kind === 'cat') {
    const c = catMap.get(view.id)
    title = c?.name ?? 'Категория'
    sub = `${counts.byCat.get(view.id) ?? 0} ${plural(counts.byCat.get(view.id) ?? 0, ['активная задача', 'активные задачи', 'активных задач'])}`
  }

  let center: ReactNode
  if (view.kind === 'settings') {
    const s = view.sub
    center = (
      <div className="desk-settings">
        <nav className="desk-set-nav" aria-label="Настройки">
          <h1>Настройки</h1>
          {SETTINGS.map((x) => (
            <button key={x.sub} className={s === x.sub ? 'on' : ''} onClick={() => setView({ kind: 'settings', sub: x.sub })}><Icon name={x.icon} />{x.title}</button>
          ))}
          <button onClick={() => setLook(true)}><Icon name="theme" />Оформление</button>
          {nativeKind() !== 'desktop' && <button className={s === 'widgets' ? 'on' : ''} onClick={() => setView({ kind: 'settings', sub: 'widgets' })}><Icon name="widget" />Виджеты iPhone</button>}
        </nav>
        <div className="desk-set-body">
          <SettingsSection key={s} sub={s} tasks={tasks} cats={cats} today={today} now={now} onToggle={onToggle} onOpen={onOpen} notify={notify} onBack={() => go({ kind: 'today' })} />
        </div>
      </div>
    )
  } else {
    center = (
      <>
        <header className="desk-head">
          <div>
            <h1>{title}</h1>
            <p>{sub}</p>
          </div>
          {view.kind === 'plans' && (
            <div className="desk-tools">
              <div className="seg" role="tablist" aria-label="Вид">
                {([['list', 'Список'], ['week', 'Неделя'], ['month', 'Месяц']] as [PlanMode, string][]).map(([m, t]) => (
                  <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{t}</button>
                ))}
              </div>
            </div>
          )}
        </header>
        <QuickAdd inputRef={quickRef} today={today} date={quickDate} categoryId={catId}
          onCreated={(t) => notify(`Создано: ${t.title}${t.date ? `, ${formatRelative(t.date, today)}${t.time ? ' ' + t.time : ''}` : ''}`)}
          onMore={(d) => p.onNewFull(d)} notify={notify} />
        {view.kind === 'today' && p.backupDue && (
          <button className="desk-note" onClick={() => go({ kind: 'settings', sub: 'backup' })}>
            <Icon name="down" />Давно не было резервной копии. Задачи хранятся только на этом компьютере — сохраните копию.
          </button>
        )}
        {view.kind === 'plans' && mode !== 'list' ? (
          <Plans mode={mode} anchor={anchor} setAnchor={setAnchor} tasks={tasks} occs={occs} cats={cats} today={today} now={now}
            sel={sel} openedKey={opened?.key ?? null} onSelect={setSel} onOpen={onOpen} onToggle={onToggle} onMenu={openMenu}
            onMove={(it, d) => void doMove(it, d, formatRelative(d, today))}
            onCreate={(d) => p.onNewFull({ date: d })} />
        ) : (
          <div className="desk-list">
            {sections.map((s) => (
              <section key={s.key}>
                {s.title && <h2 className={s.key === 'overdue' ? 'late' : ''}>{s.title}<span>{s.items.length}</span></h2>}
                <div className="list">{s.items.map(row)}</div>
              </section>
            ))}
            {!flat.length && (
              <div className="empty">
                <b>{view.kind === 'today' ? 'На сегодня задач нет' : view.kind === 'undated' ? 'Здесь пусто' : 'Задач нет'}</b>
                Напишите задачу в строке выше и нажмите Enter
              </div>
            )}
          </div>
        )}
      </>
    )
  }

  const nav = (v: DeskView, icon: string, label: string, n: number, keyHint: string, late = 0) => {
    const on = view.kind === v.kind && (v.kind !== 'cat' || (view.kind === 'cat' && view.id === v.id))
    return (
      <button className={`desk-nav ${on ? 'on' : ''}`} onClick={() => go(v)} aria-current={on ? 'page' : undefined} title={keyHint}>
        <Icon name={icon} /><span className="l">{label}</span>
        {late > 0 && <span className="n late" title="Просрочено">{late}</span>}
        {n > 0 && <span className="n">{n}</span>}
      </button>
    )
  }

  const commands: Command[] = [
    { id: 'go-today', title: 'Перейти: Сегодня', hint: 'Ctrl+1', run: () => go({ kind: 'today' }) },
    { id: 'go-plans', title: 'Перейти: Планы', hint: 'Ctrl+2', run: () => go({ kind: 'plans' }) },
    { id: 'go-undated', title: 'Перейти: Без срока', hint: 'Ctrl+3', run: () => go({ kind: 'undated' }) },
    { id: 'plans-week', title: 'Планы: вид «Неделя»', run: () => { setMode('week'); go({ kind: 'plans' }) } },
    { id: 'plans-month', title: 'Планы: вид «Месяц»', run: () => { setMode('month'); go({ kind: 'plans' }) } },
    { id: 'new', title: 'Новая задача', hint: 'Ctrl+N', run: () => { if (view.kind === 'settings') go({ kind: 'today' }); requestAnimationFrame(() => quickRef.current?.focus()) } },
    { id: 'new-full', title: 'Новая задача с подробностями…', run: () => p.onNewFull({ date: today }) },
    ...cats.map((c) => ({ id: 'cat-' + c.id, title: `Категория: ${c.name}`, run: () => go({ kind: 'cat', id: c.id }) })),
    ...SETTINGS.map((x) => ({ id: 'set-' + x.sub, title: `Настройки: ${x.title}`, run: () => go({ kind: 'settings', sub: x.sub }) })),
    { id: 'look', title: 'Настройки: Оформление', run: () => setLook(true) },
  ]

  // Неделя и месяц занимают всю ширину; правая панель появляется, когда открыта задача.
  const wide = view.kind === 'plans' && mode !== 'list' && !opened
  return (
    <div className={`desk ${wide ? 'wide' : ''}`}>
      <aside className="desk-side" aria-label="Разделы">
        <div className="desk-brand"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={26} height={26} />DayFlow</div>
        <button className="desk-search" onClick={() => setPalette(true)}><Icon name="search" />Поиск и команды<kbd>Ctrl+K</kbd></button>
        <div className="desk-group">
          {nav({ kind: 'today' }, 'list', 'Сегодня', counts.today - counts.late, 'Ctrl+1', counts.late)}
          {nav({ kind: 'plans' }, 'cal', 'Планы', counts.plans, 'Ctrl+2')}
          {nav({ kind: 'undated' }, 'note', 'Без срока', counts.undated, 'Ctrl+3')}
        </div>
        {cats.length > 0 && (
          <div className="desk-group">
            <div className="desk-cap">Категории</div>
            {cats.map((c) => (
              <button key={c.id} className={`desk-nav ${view.kind === 'cat' && view.id === c.id ? 'on' : ''}`} onClick={() => go({ kind: 'cat', id: c.id })}>
                <i className="dot" style={{ background: catColor(c.color) }} /><span className="l">{c.name}</span>
                {(counts.byCat.get(c.id) ?? 0) > 0 && <span className="n">{counts.byCat.get(c.id)}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="desk-foot">
          <button className={`desk-nav ${view.kind === 'settings' ? 'on' : ''}`} onClick={() => go({ kind: 'settings', sub: 'notify' })} title="Ctrl+,">
            <Icon name="theme" /><span className="l">Настройки</span>
          </button>
        </div>
      </aside>

      <main className="desk-main">{center}</main>

      {view.kind !== 'settings' && !wide && (
        <aside className="desk-pane" aria-label={opened ? 'Задача' : 'Итог недели'}>
          {opened ? <><button className="desk-close" onClick={p.onCloseDetail} title="Закрыть (Esc)" aria-label="Закрыть задачу"><Icon name="x" /></button>{p.detail}</> : <WeekPanel tasks={tasks} occs={occs} today={today} now={now} lateCount={counts.late} undatedCount={counts.undated} onGo={go} />}
        </aside>
      )}

      {menu && (
        <ContextMenu state={menu} today={today} onClose={() => setMenu(null)}
          onToggle={() => onToggle(menu.item)} onOpen={() => onOpen(menu.item)} onEdit={() => p.onEdit(menu.item)}
          onMove={(d, label) => void doMove(menu.item, d, label)} onDelete={() => void doDelete(menu.item)} />
      )}
      {palette && <Palette tasks={tasks} cats={cats} commands={commands} today={today} onClose={() => setPalette(false)} onOpenTask={(t) => onOpen({ ...t, key: t.id, occ: null })} />}
      {look && <AppearanceSheet onClose={() => setLook(false)} />}
    </div>
  )
}

/** Дата для подписи «пн, 14 дек.» в заголовках колонок. */
export function shortDay(d: string): string {
  const x = parseLocalDate(d)
  return x.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' })
}
