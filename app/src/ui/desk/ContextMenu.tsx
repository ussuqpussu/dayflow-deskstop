import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addDays } from '../../domain/dates'
import { mondayOf } from '../../domain/desk'
import type { Item } from '../../domain/expand'
import { Icon } from '../Icon'

export interface MenuState { item: Item; x: number; y: number }

interface Props {
  state: MenuState
  today: string
  onClose: () => void
  onToggle: () => void
  onOpen: () => void
  onEdit: () => void
  onMove: (date: string, label: string) => void
  onDelete: () => void
}

/** Меню по правой кнопке мыши на задаче. Управляется и клавиатурой: ↑/↓, Enter, Esc. */
export function ContextMenu({ state, today, onClose, onToggle, onOpen, onEdit, onMove, onDelete }: Props) {
  const it = state.item
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: state.x, y: state.y })
  const nextMon = addDays(mondayOf(today), 7)
  const items: { icon: string; t: string; run: () => void; danger?: boolean; sep?: boolean }[] = [
    { icon: 'check', t: it.status === 'done' ? 'Вернуть в работу' : 'Выполнить', run: onToggle },
    { icon: 'right', t: 'Открыть', run: onOpen },
    { icon: 'edit', t: 'Изменить…', run: onEdit },
    ...(it.status === 'done' ? [] : [
      { icon: 'move', t: 'На сегодня', run: () => onMove(today, 'сегодня'), sep: true },
      { icon: 'move', t: 'На завтра', run: () => onMove(addDays(today, 1), 'завтра') },
      { icon: 'move', t: 'На следующую неделю', run: () => onMove(nextMon, 'следующий понедельник') },
    ]),
    { icon: 'trash', t: 'Удалить', run: onDelete, danger: true, sep: true },
  ]
  // Меню не вылезает за край окна.
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    setPos({ x: Math.min(state.x, innerWidth - r.width - 8), y: Math.min(state.y, innerHeight - r.height - 8) })
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [state.x, state.y])
  useEffect(() => {
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', onClose); window.removeEventListener('resize', onClose) }
  }, [onClose])
  return (
    <div ref={ref} className="ctx" role="menu" aria-label={it.title} style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        const bs = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
        const i = bs.indexOf(document.activeElement as HTMLButtonElement)
        if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); bs[(i + 1) % bs.length]?.focus() }
        if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); bs[(i - 1 + bs.length) % bs.length]?.focus() }
        if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      }}>
      {items.map((x) => (
        <div key={x.t}>
          {x.sep && <hr />}
          <button role="menuitem" className={x.danger ? 'danger' : ''} onClick={() => { onClose(); x.run() }}><Icon name={x.icon} />{x.t}</button>
        </div>
      ))}
    </div>
  )
}
