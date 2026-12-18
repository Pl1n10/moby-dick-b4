import { useState, useEffect, useRef } from 'react'
import S from '../../styles.js'

// `emptyLabel` makes the field optional: the menu starts with an empty choice
// ("—") and an empty value shows this text, so there is something to click.
export default function EditableSelect({ value, options, onChange, renderValue, emptyLabel }) {
  const [editing, setEditing] = useState(false)
  const ref = useRef(null)

  useEffect(() => { if (editing && ref.current) ref.current.focus() }, [editing])

  const current = value ?? ''
  const isEmpty = current === ''
  const choices = options.map(o => (o && typeof o === 'object') ? o : { value: o, label: o })
  // The current value must always be in the menu (e.g. an owner who left the
  // board): otherwise the browser preselects the first choice, and picking
  // that one fires no change event.
  if (!isEmpty && !choices.some(o => o.value === current)) choices.unshift({ value: current, label: current })
  if (emptyLabel || isEmpty) choices.unshift({ value: '', label: '—' })

  if (editing) {
    return (
      <select
        ref={ref}
        value={current}
        onChange={e => { onChange(e.target.value); setEditing(false) }}
        onBlur={() => setEditing(false)}
        style={{
          ...S.inputBase,
          cursor: 'pointer',
          width: 'auto',
          minWidth: '100px',
        }}
      >
        {choices.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )
  }

  return (
    <span
      onClick={() => setEditing(true)}
      title="Click to change"
      style={{
        cursor: 'pointer',
        display: 'inline-block',
        padding: '2px 4px',
        borderRadius: '4px',
        transition: 'background 0.1s',
      }}
      onMouseEnter={e => e.currentTarget.style.background = 'var(--surface-hover)'}
      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
    >
      {isEmpty && emptyLabel
        ? <span style={{ color: 'var(--muted)', fontStyle: 'italic', whiteSpace: 'nowrap' }}>{emptyLabel}</span>
        : renderValue ? renderValue(value) : value}
    </span>
  )
}
