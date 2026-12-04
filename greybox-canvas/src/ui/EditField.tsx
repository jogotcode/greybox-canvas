import { useState } from 'react'
import { useOnUnmount } from '../hooks/useOnUnmount'

interface EditFieldProps {
  label: string
  unit?: string
  initial: string
  /** Applies the text. Returning false means it was refused and the box goes back. */
  onCommit(text: string): boolean
}

/**
 * A text box, used in the pop-outs and the side panel: applies on Enter or when it loses focus,
 * reverts on Escape.
 */
export function EditField({ label, unit, initial, onCommit }: EditFieldProps) {
  const [text, setText] = useState(initial)
  const commit = () => {
    if (text.trim() === initial) return
    if (!onCommit(text)) setText(initial)
  }
  // Closing the pop-out by clicking outside removes the box before it loses focus, so what was
  // typed is applied here instead. Applying the same text twice changes nothing the second time.
  useOnUnmount(() => {
    if (text.trim() !== initial) onCommit(text)
  })
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="text"
        className={unit ? undefined : 'wide'}
        inputMode={unit ? 'decimal' : undefined}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setText(initial)
            // Leave the box without applying; the pop-out stays open.
            e.stopPropagation()
            const input = e.currentTarget
            setTimeout(() => input.blur())
          }
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </label>
  )
}
