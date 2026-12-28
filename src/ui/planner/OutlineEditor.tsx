'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { PlannedObjective } from '../../learning/contracts/course'
import { moveObjective, renameObjective, setSkipped } from '../../learning/planner'
import type { PlannerCopy } from './copy'
import { field } from './styles'

const arrow = 'grid size-12 shrink-0 place-items-center rounded-control border border-border bg-surface hover:bg-surface-muted disabled:cursor-default disabled:opacity-35'

function NameField({ item, label, onRename }: { item: PlannedObjective, label: string, onRename: (title: string) => void }) {
  const [text, setText] = useState(item.title)
  return <input aria-label={label} value={text} maxLength={256} className={`${field} min-h-12 min-w-0 basis-full px-3 sm:flex-1 sm:basis-0`}
    onChange={event => { setText(event.target.value); onRename(event.target.value) }}
    onBlur={() => setText(item.title)} />
}

/** Every change here is local. Editing never asks the model for anything. */
export function OutlineEditor({ outline, onChange, t }: {
  outline: PlannedObjective[]
  onChange: (outline: PlannedObjective[]) => void
  t: PlannerCopy
}) {
  const list = useRef<HTMLOListElement>(null)
  const [moved, setMoved] = useState<{ id: string, by: -1 | 1 } | null>(null)
  useEffect(() => {
    if (!moved) return
    // Reordering can drop focus, so return it to the button the learner was using.
    const [up, down] = list.current?.querySelectorAll<HTMLButtonElement>(`[data-item="${moved.id}"] button`) ?? []
    const [wanted, other] = moved.by < 0 ? [up, down] : [down, up]
    ;(wanted?.disabled ? other : wanted)?.focus()
  }, [moved])
  const move = (id: string, by: -1 | 1) => { onChange(moveObjective(outline, id, by)); setMoved({ id, by }) }
  const place = moved ? outline.findIndex(item => item.id === moved.id) : -1

  return <>
    <ol ref={list} className="grid gap-2.5">
      {outline.map((item, index) => <li key={item.id} data-item={item.id}
        className="rounded-card border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <NameField item={item} label={t.nameOf(index + 1)} onRename={title => onChange(renameObjective(outline, item.id, title))} />
          <button type="button" className={arrow} disabled={index === 0} aria-label={t.moveUp(item.title)}
            onClick={() => move(item.id, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
          <button type="button" className={arrow} disabled={index === outline.length - 1} aria-label={t.moveDown(item.title)}
            onClick={() => move(item.id, 1)}><ArrowDown size={18} aria-hidden="true" /></button>
        </div>
        {item.skippable && <label className="mt-1.5 flex min-h-11 cursor-pointer items-center gap-2.5">
          <input type="checkbox" checked={item.skipped} className="size-5 accent-accent"
            onChange={event => onChange(setSkipped(outline, item.id, event.target.checked))} />{t.skip}
        </label>}
      </li>)}
    </ol>
    <p role="status" className="sr-only">{place >= 0 ? t.moved(outline[place].title, place + 1) : ''}</p>
  </>
}
