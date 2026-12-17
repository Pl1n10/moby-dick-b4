import Icon from '../components/Icon.jsx'
import { XMAS_SEASON, toggleXmas, useXmas } from './xmas.js'

export default function XmasToggle() {
  const on = useXmas()
  if (!XMAS_SEASON) return null
  const title = on ? 'Spegni le decorazioni di Natale' : 'Accendi le decorazioni di Natale'
  return (
    <button type="button" aria-pressed={on} aria-label="Decorazioni di Natale" title={title} onClick={toggleXmas} style={{
      padding: '4px 9px', border: '1px solid var(--border)', borderRadius: '6px', cursor: 'pointer',
      background: on ? 'var(--accent-bg)' : 'transparent',
      color: on ? 'var(--accent)' : 'var(--muted)',
      fontSize: '13px', lineHeight: 1,
    }}><Icon name="tree" /></button>
  )
}
