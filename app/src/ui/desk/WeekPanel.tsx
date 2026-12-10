import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '../../db/db'
import { addDays, formatRelative, plural } from '../../domain/dates'
import { dayMap } from '../../domain/desk'
import { computeStats, periodRange } from '../../domain/stats'
import type { Occurrence, Task } from '../../domain/types'
import { Icon } from '../Icon'
import type { DeskView } from './Desk'

interface Props {
  tasks: Task[]
  occs: Occurrence[]
  today: string
  now: Date
  lateCount: number
  undatedCount: number
  onGo: (v: DeskView) => void
}

/** Правая панель, когда задача не выбрана: итог недели и что впереди. Заменяет отдельную вкладку статистики. */
export function WeekPanel({ tasks, occs, today, lateCount, undatedCount, onGo }: Props) {
  const events = useLiveQuery(() => db.events.toArray(), []) ?? []
  const range = periodRange('week', today)
  const s = useMemo(() => computeStats(tasks, occs, events, 'week', range, today), [tasks, occs, events, range.from, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, ...s.buckets.map((b) => b.planned))
  const next = useMemo(() => {
    const m = dayMap(tasks, occs, addDays(today, 1), addDays(today, 14))
    return [...m.values()].flat().filter((x) => x.status === 'active').slice(0, 5)
  }, [tasks, occs, today])

  return (
    <div className="wp">
      <h2>Итог недели</h2>
      <div className="wp-rate">
        <b>{s.rate === null ? '—' : `${s.rate}%`}</b>
        <span>{s.total ? `выполнено ${s.done} из ${s.total}` : 'на этой неделе задач нет'}</span>
      </div>
      <div className="wp-bars" role="img" aria-label={s.buckets.map((b) => `${b.label}: ${b.done} из ${b.planned}`).join(', ')}>
        {s.buckets.map((b) => (
          <div key={b.from} className={`wp-bar ${b.from === today ? 'now' : ''}`} title={`${b.label}: сделано ${b.done} из ${b.planned}`}>
            <div className="col"><i style={{ height: `${(b.planned / max) * 100}%` }}><em style={{ height: b.planned ? `${(b.done / b.planned) * 100}%` : 0 }} /></i></div>
            <span>{b.label}</span>
          </div>
        ))}
      </div>
      <div className="wp-tiles">
        <button className={lateCount ? 'late' : ''} onClick={() => onGo({ kind: 'today' })}><b>{lateCount}</b>{plural(lateCount, ['просрочена', 'просрочены', 'просрочено'])}</button>
        <button onClick={() => onGo({ kind: 'undated' })}><b>{undatedCount}</b>без срока</button>
        <div><b>{s.rescheduled}</b>{plural(s.rescheduled, ['перенос', 'переноса', 'переносов'])}</div>
      </div>
      <h3>Впереди</h3>
      {next.length ? (
        <ul className="wp-next">
          {next.map((x) => <li key={x.key}><span>{x.title}</span><em>{formatRelative(x.date!, today)}{x.time ? `, ${x.time}` : ''}</em></li>)}
        </ul>
      ) : <p className="wp-muted">Ближайшие две недели свободны.</p>}
      <button className="wp-link" onClick={() => onGo({ kind: 'plans' })}>Все планы<Icon name="right" /></button>
      <p className="wp-hint">Выберите задачу в списке, чтобы открыть её здесь. ↑/↓ — по списку, пробел — выполнить, Ctrl+K — поиск.</p>
    </div>
  )
}
