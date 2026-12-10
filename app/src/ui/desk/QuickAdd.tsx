import { useMemo, useState, type RefObject } from 'react'
import { formatRelative } from '../../domain/dates'
import { quickDraft } from '../../domain/desk'
import { describeRule } from '../../domain/recurrence'
import { emptyDraft, type TaskDraft } from '../../domain/tasks'
import type { Task } from '../../domain/types'
import { Icon } from '../Icon'
import { repo } from '../store'

interface Props {
  inputRef: RefObject<HTMLInputElement | null>
  today: string
  /** Дата по умолчанию для фразы без даты (null — без срока). */
  date: string | null
  categoryId: string | null
  onCreated: (t: Task) => void
  onMore: (d: Partial<TaskDraft>) => void
  notify: (text: string) => void
}

/** Строка быстрого ввода: пишете фразу, Enter — задача создана, распознанное применяется сразу. */
export function QuickAdd({ inputRef, today, date, categoryId, onCreated, onMore, notify }: Props) {
  const [text, setText] = useState('')
  const [picks, setPicks] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const r = useMemo(() => quickDraft(text, today, picks, date, categoryId), [text, today, picks, date, categoryId])

  const create = async () => {
    if (r.kind !== 'ready' || busy) return
    setBusy(true)
    try {
      const t = await repo.createTask(emptyDraft(r.draft))
      setText('')
      setPicks({})
      onCreated(t)
    } catch (e) {
      notify(`Не удалось создать: ${(e as Error).message}`)
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  let preview = null
  if (r.kind === 'ready') {
    const d = r.draft
    const parts = [
      d.date ? formatRelative(d.date, today) : 'без срока',
      d.time,
      d.repeat ? describeRule(d.repeat, d.date ?? null) : null,
    ].filter(Boolean)
    preview = <span className="qa-prev"><b>{d.title}</b> · {parts.join(' · ')}<kbd>Enter</kbd></span>
  }

  return (
    <div className="qa">
      <div className="qa-row">
        <Icon name="plus" />
        <input ref={inputRef} value={text} aria-label="Новая задача" placeholder="Новая задача, например «завтра в 10 созвон с куратором»"
          onChange={(e) => { setText(e.target.value); setPicks({}) }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); void create() }
            if (e.key === 'Escape' && text) { e.stopPropagation(); setText(''); setPicks({}) }
          }} />
        {text.trim() && (
          <button className="qa-more" title="Открыть форму с подробностями"
            onClick={() => { onMore(r.kind === 'ready' ? r.draft : { title: text.trim(), date }); setText(''); setPicks({}) }}>
            Подробнее…
          </button>
        )}
      </div>
      {r.kind === 'ready' && preview}
      {r.kind === 'choose' && (
        <div className="qa-choose">
          <span>{r.question}</span>
          {r.options.map((o) => (
            <button key={o.value} className="pill" onClick={() => { setPicks((p) => ({ ...p, [r.index]: o.value })); inputRef.current?.focus() }}>{o.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}
