import S from '../styles.js'
import { STATUSES, PRIORITIES } from '../data.js'
import { useOwners } from '../auth/OwnersProvider.jsx'
import { formatDate, formatDeadline, isOverdue, formatTaskCode } from '../utils.js'
import Highlight from './Highlight.jsx'
import { useIdPrefix, useLabel } from '../board/BoardProvider.jsx'
import Linkify from './Linkify.jsx'
import StatusBadge from './StatusBadge.jsx'
import PriorityBadge from './PriorityBadge.jsx'
import EditableText from './editable/EditableText.jsx'
import EditableSelect from './editable/EditableSelect.jsx'
import EditableDate from './editable/EditableDate.jsx'
import Icon from './Icon.jsx'

// Height of the band above a row that carries a vendor case tab.
const CASE_BAND = 30

// Priority options for the inline select: numeric value, "Px" label.
const PRIORITY_OPTIONS = PRIORITIES.map(n => ({ value: n, label: `P${n}` }))

export default function TaskRow({ task, search, onUpdate, onDelete, readOnly = false, showDelete = false, showGroup = false, showReperibile = true, highlightReperibile = true, expanded = false, onToggleExpand, dragHandle = null }) {
  const owners = useOwners()
  const idPrefix = useIdPrefix()
  const label = useLabel()
  const total = task.subtasksTotal ?? 0
  const open = task.subtasksOpen ?? 0
  const hasChecklist = total > 0
  const allDone = hasChecklist && open === 0

  // P0 = drop-everything. Outline the whole row by drawing red borders on the
  // cell edges (top/bottom on every cell, left on the first, right on the
  // last). Cell borders win over the row's grey border in border-collapse, and
  // this keeps the row text on the normal background — no readability hit.
  const isP0 = task.priority === 0
  // 2px so the top edge wins the border-collapse conflict against the header's
  // 1px grey bottom border (wider border wins, before the position tie-break);
  // otherwise the top outline of the first row gets eaten by the <th> border.
  const edge = `2px solid ${S.p0Red}`
  const tb = isP0 ? { borderTop: edge, borderBottom: edge } : null
  const leftEdge = isP0 ? { borderLeft: edge } : null
  const rightEdge = isP0 ? { borderRight: edge } : null
  // The first cell carries the left edge: the drag grip when shown, else the
  // "Rep." checkbox on boards with the reperibile feature, else the ID. The last cell varies too
  // (actions column only outside Storico).
  const lastCellEdge = showDelete ? null : rightEdge     // applied to Scadenza when no actions col

  // "Info reperibile" marker: an amber bar down the left of the row. Drawn as
  // an INSET box-shadow rather than a border so it occupies a different visual
  // channel than the P0 outline — on a row that is both, the amber sits just
  // inside the red instead of fighting it for the same edge.
  // Suppressed inside the Info Reperibile tab itself, where every row is
  // flagged and the marker would be pure noise (highlightReperibile=false).
  const isReperibile = showReperibile && task.reperibile === true
  const showReperibileMark = isReperibile && highlightReperibile
  const repBar = showReperibileMark
    ? { boxShadow: `inset 3px 0 0 ${S.reperibileAmber}` }
    : null
  const firstCell = dragHandle ? 'drag' : showReperibile ? 'rep' : 'id'

  // Mirrored vendor support case (integrations): a folder tab on top of the row.
  // Every cell gets a band on top; a 1px line drawn at the bottom of the band
  // (background gradient, so it runs across the whole row without touching the
  // borders P0 uses) is the folder edge, and the tab sits on it in the
  // reference cell. Amber when the provider says the case waits for us
  // (Cohesity: "Customer pending").
  const vc = task.vendorCase || null
  const caseWaitsForUs = vc?.waitingOnUs === true
  const caseLine = caseWaitsForUs ? 'var(--amber)' : 'var(--accent-border)'
  const cell = {
    ...tb,
    ...(vc ? {
      paddingTop: `${CASE_BAND}px`,
      backgroundImage: `linear-gradient(to bottom, transparent ${CASE_BAND - 7}px, ${caseLine} ${CASE_BAND - 7}px, ${caseLine} ${CASE_BAND - 6}px, transparent ${CASE_BAND - 6}px)`,
    } : null),
  }

  return (
    <tr style={{
      borderBottom: '1px solid var(--border-subtle)', transition: 'background 0.1s',
    }}
      onMouseEnter={e => e.currentTarget.style.background = 'var(--surface)'}
      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
    >
      {/* Drag grip (manual order). Only the grip starts a drag: the rest of
          the row stays clickable for inline editing. Shown on hover (CSS
          .task-grip); when reordering is off (filters, no write scope) the
          cell stays, so columns don't shift, but the grip is not rendered. */}
      {dragHandle && <td style={{ padding: '4px 0 4px 6px', width: '28px', ...cell, ...leftEdge, ...repBar }}>
        {!dragHandle.disabled && <button
          type="button"
          className="task-grip"
          ref={dragHandle.ref}
          {...dragHandle.attributes}
          {...dragHandle.listeners}
          title="Trascina per riordinare"
          aria-label="Trascina per riordinare"
        ><Icon name="grip-vertical" /></button>}
      </td>}
      {/* "Info reperibile": a flag on this very task, not a copy. Ticking it
          makes the task appear in the Info Reperibile tab, where it stays the
          same task — edits and closes there apply here too. */}
      {showReperibile && <td style={{ padding: '8px 10px', textAlign: 'center', ...cell, ...(firstCell === 'rep' ? { ...leftEdge, ...repBar } : null) }}>
        <input
          type="checkbox"
          checked={task.reperibile === true}
          disabled={readOnly}
          onChange={e => onUpdate('reperibile', e.target.checked)}
          title={readOnly
            ? 'Info reperibile (sola lettura)'
            : 'Mostra questo task nella tab Info Reperibile'}
          style={{
            accentColor: 'var(--amber)', width: '14px', height: '14px',
            cursor: readOnly ? 'default' : 'pointer',
            opacity: readOnly && !task.reperibile ? 0.4 : 1,
          }}
        />
      </td>}
      {/* Task number (MD001…): assigned by the server, never editable.
          "…" for the instant between the optimistic insert and the POST reply. */}
      <td style={{
        padding: '8px 10px', fontFamily: S.mono, fontSize: '11px',
        color: 'var(--muted)', whiteSpace: 'nowrap', ...cell, ...(firstCell === 'id' ? leftEdge : null),
      }}>
        {task.number != null
          ? <Highlight text={formatTaskCode(task.number, idPrefix)} query={search} />
          : '…'}
      </td>
      {showGroup && (
        <td style={{ padding: '8px 14px', fontFamily: S.sans, fontSize: '12px', color: 'var(--muted)', whiteSpace: 'nowrap', ...cell }}>
          {task.group}
        </td>
      )}
      <td style={{ padding: '8px 14px', whiteSpace: 'nowrap', position: vc ? 'relative' : undefined, ...cell }}>
        {vc && <CaseTab vc={vc} line={caseLine} waitsForUs={caseWaitsForUs} search={search} />}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            onClick={onToggleExpand}
            title={expanded ? 'Collassa checklist' : 'Espandi checklist'}
            style={{
              background: 'none', border: 'none', cursor: 'pointer', padding: '0 2px',
              color: hasChecklist ? 'var(--accent)' : 'var(--faint)',
              fontSize: '10px', fontFamily: S.mono, lineHeight: 1, flexShrink: 0,
            }}
          ><Icon name={expanded ? 'chevron-down' : 'chevron-right'} /></button>
          {hasChecklist && (
            <span title={`${open} aperti / ${total} totali`} style={{
              fontSize: '10px', fontFamily: S.mono, padding: '1px 5px', borderRadius: '8px',
              background: allDone ? 'var(--success-bg)' : 'var(--accent-bg)',
              color: allDone ? 'var(--success-text)' : 'var(--accent)',
              flexShrink: 0,
            }}>{total - open}/{total}</span>
          )}
          {task.recurringTemplateId && (
            <span title="Created from recurring template" style={{
              fontSize: '12px', color: 'var(--muted)', flexShrink: 0,
            }}><Icon name="arrow-repeat" /></span>
          )}
          {showReperibileMark && (
            <span title="Info reperibile" style={{
              fontSize: '12px', flexShrink: 0, lineHeight: 1, color: 'var(--amber)',
            }}><Icon name="telephone-fill" /></span>
          )}
          {readOnly ? (
            <span style={{ fontFamily: S.mono, fontSize: '12px', color: 'var(--accent)', padding: '2px 4px' }}>
              {task.reference ? <Highlight text={task.reference} query={search} /> : '—'}
            </span>
          ) : (
            <EditableText
              value={task.reference}
              onChange={v => onUpdate('reference', v)}
              mono
              placeholder={`add ${label('reference', 'reference').toLowerCase()}`}
              highlight={search}
            />
          )}
        </div>
      </td>
      <td style={{ padding: '8px 14px', maxWidth: '400px', ...cell }}>
        {readOnly ? (
          <span style={{ color: 'var(--text-2)', padding: '2px 4px', display: 'block' }}>
            {task.description ? <Linkify text={task.description} query={search} /> : '—'}
          </span>
        ) : (
          <EditableText
            value={task.description}
            onChange={v => onUpdate('description', v)}
            placeholder="add description"
            multiline
            highlight={search}
            linkify
          />
        )}
      </td>
      <td style={{ padding: '8px 14px', whiteSpace: 'nowrap', ...cell }}>
        {readOnly ? (
          <PriorityBadge priority={task.priority} />
        ) : (
          <EditableSelect
            value={task.priority ?? 3}
            options={PRIORITY_OPTIONS}
            onChange={v => onUpdate('priority', Number(v))}
            renderValue={v => <PriorityBadge priority={v} />}
          />
        )}
      </td>
      <td style={{ padding: '8px 14px', ...cell }}>
        {readOnly ? (
          <StatusBadge status={task.status} />
        ) : (
          <EditableSelect
            value={task.status}
            options={STATUSES}
            onChange={v => onUpdate('status', v)}
            renderValue={v => <StatusBadge status={v} />}
          />
        )}
      </td>
      <td style={{ padding: '8px 14px', ...cell }}>
        {readOnly ? (
          <span style={{ padding: '2px 4px' }}>{task.owner}</span>
        ) : (
          <EditableSelect
            value={task.owner}
            options={owners}
            onChange={v => onUpdate('owner', v)}
            emptyLabel="Assegna…"
          />
        )}
      </td>
      <td style={{
        padding: '8px 14px', fontFamily: S.mono, fontSize: '11px',
        color: 'var(--muted)', whiteSpace: 'nowrap', ...cell,
      }}>
        {formatDate(task.updatedAt)}
      </td>
      <td style={{
        padding: '8px 14px', whiteSpace: 'nowrap',
        ...(isOverdue(task.deadline) && task.status !== 'Closed' && task.status !== 'Resolved'
          ? { background: 'var(--danger-faint)' } : {}),
        ...cell, ...lastCellEdge,
      }}>
        {readOnly ? (
          <span style={{
            fontFamily: S.mono, fontSize: '11px', padding: '2px 4px',
            color: isOverdue(task.deadline) ? 'var(--danger)' : 'var(--muted)',
            fontWeight: isOverdue(task.deadline) ? 600 : 400,
          }}>
            {task.deadline ? formatDeadline(task.deadline) : '—'}
          </span>
        ) : (
          <EditableDate
            value={task.deadline}
            onChange={v => onUpdate('deadline', v)}
          />
        )}
      </td>
      {showDelete && (
        <td style={{ padding: '8px 8px', textAlign: 'center', ...cell, ...rightEdge }}>
          {!readOnly && (
            <button onClick={onDelete} title="Delete task" style={{
              background: 'none', border: 'none', color: 'var(--faint)',
              cursor: 'pointer', fontSize: '14px', padding: '4px 6px',
              borderRadius: '4px', transition: 'all 0.15s',
            }}
              onMouseEnter={e => { e.currentTarget.style.color = 'var(--danger)'; e.currentTarget.style.background = 'var(--danger-soft)' }}
              onMouseLeave={e => { e.currentTarget.style.color = 'var(--faint)'; e.currentTarget.style.background = 'none' }}
            ><Icon name="x-lg" /></button>
          )}
        </td>
      )}
    </tr>
  )
}

// The folder tab: case number + vendor status, opens the case on the portal.
function CaseTab({ vc, line, waitsForUs, search }) {
  const color = waitsForUs ? 'var(--amber)' : 'var(--accent)'
  return (
    <a
      href={vc.url || undefined}
      target="_blank"
      rel="noopener noreferrer"
      title={`${vc.integration || vc.providerLabel}: ${waitsForUs
        ? `${vc.providerLabel} aspetta una risposta da noi. Apri il case sul portale`
        : `apri il case sul portale ${vc.providerLabel}`}`}
      style={{
        position: 'absolute', left: '10px', top: `${CASE_BAND - 25}px`, height: '18px',
        display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '0 9px',
        border: `1px solid ${line}`, borderBottom: 'none', borderRadius: '6px 6px 0 0',
        background: waitsForUs ? 'var(--amber-bg)' : 'var(--accent-bg-faint)',
        color, fontFamily: S.mono, fontSize: '10px', lineHeight: 1, whiteSpace: 'nowrap',
        textDecoration: 'none',
      }}
    >
      <Icon name="folder2-open" />
      <span style={{ fontWeight: 600 }}>CASE <Highlight text={vc.number} query={search} /></span>
      <span style={{ opacity: 0.8 }}>· {vc.status}</span>
    </a>
  )
}
