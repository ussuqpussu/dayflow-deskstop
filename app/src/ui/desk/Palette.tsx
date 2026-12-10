import { useMemo, useRef, useState } from 'react'
import { formatRelative } from '../../domain/dates'
import { matchesQuery } from '../../domain/tasks'
import type { Category, Task } from '../../domain/types'
import { Icon } from '../Icon'

export interface Command { id: string; title: string; hint?: string; run: () => void }

interface Props {
  tasks: Task[]
  cats: Category[]
  commands: Command[]
  today: string
  onClose: () => void
  onOpenTask: (t: Task) => void
}

const fold = (s: string) => s.toLowerCase().replace(/ё/g, 'е')

/** Ctrl+K: поиск задач и команд в одном окне. ↑/↓ — выбор, Enter — выполнить, Esc — закрыть. */
export function Palette({ tasks, cats, commands, today, onClose, onOpenTask }: Props) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const catName = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats])
  const results = useMemo(() => {
    const f = fold(q.trim())
    const cmds = commands.filter((c) => !f || fold(c.title).includes(f)).map((c) => ({ key: c.id, title: c.title, hint: c.hint ?? '', kind: 'cmd' as const, run: c.run }))
    const found = f
      ? tasks.filter((t) => t.deletedAt === null && t.status !== 'cancelled' && matchesQuery(t, q, t.categoryId ? catName.get(t.categoryId) : undefined)).slice(0, 30)
      : []
    const ts = found.map((t) => ({
      key: 't' + t.id, title: t.title, hint: t.date ? formatRelative(t.date, today) + (t.time ? ', ' + t.time : '') : 'без срока',
      kind: 'task' as const, done: t.status === 'done', run: () => onOpenTask(t),
    }))
    return [...ts, ...cmds.slice(0, f ? 8 : 20)]
  }, [q, commands, tasks, catName, today, onOpenTask])
  const cur = Math.min(i, Math.max(0, results.length - 1))
  const pick = (n: number) => { const r = results[n]; if (r) { onClose(); r.run() } }

  return (
    <>
      <div className="pal-dim" onMouseDown={onClose} />
      <div className="pal" role="dialog" aria-modal="true" aria-label="Поиск и команды">
        <div className="pal-in">
          <Icon name="search" />
          <input autoFocus value={q} placeholder="Найти задачу или команду…" aria-label="Поиск"
            role="combobox" aria-expanded="true" aria-controls="pal-list" aria-activedescendant={results[cur] ? 'pal-' + results[cur].key : undefined}
            onChange={(e) => { setQ(e.target.value); setI(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(results.length - 1, cur + 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(0, cur - 1)) }
              else if (e.key === 'Enter') { e.preventDefault(); pick(cur) }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
              requestAnimationFrame(() => list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }))
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-list" id="pal-list" role="listbox" ref={list}>
          {results.map((r, n) => (
            <button key={r.key} id={'pal-' + r.key} role="option" aria-selected={n === cur} className={n === cur ? 'on' : ''}
              onMouseMove={() => setI(n)} onClick={() => pick(n)}>
              <Icon name={r.kind === 'task' ? (('done' in r && r.done) ? 'check' : 'list') : 'right'} />
              <span className="t">{r.title}</span>
              <span className="h">{r.hint}</span>
            </button>
          ))}
          {!results.length && <div className="pal-empty">Ничего не найдено</div>}
        </div>
      </div>
    </>
  )
}
