import { useState, useEffect, useRef, useCallback } from 'react'
import { formatTaskCode, compareByPosition } from './utils.js'
import useTasks from './hooks/useTasks.js'
import useRecurring from './hooks/useRecurring.js'
import useOnCall from './hooks/useOnCall.js'
import { useUndoState, undoLast } from './undo/undoStore.js'
import { useUserInfo } from './auth/UserInfoProvider.jsx'
import { useBoard, useCanWrite, useFeature, useIdPrefix, useLabel } from './board/BoardProvider.jsx'
import { useOwners } from './auth/OwnersProvider.jsx'
import Header from './components/Header.jsx'
import Footer from './components/Footer.jsx'
import IntegrationsAlert from './components/IntegrationsAlert.jsx'
import TabNav from './components/TabNav.jsx'
import Toolbar from './components/Toolbar.jsx'
import TaskTable from './components/TaskTable.jsx'
import RecurringModal from './components/RecurringModal.jsx'
import OnCallBar from './components/OnCallBar.jsx'
import Icon from './components/Icon.jsx'
import Garland from './xmas/Garland.jsx'
import SnowGlobe from './xmas/SnowGlobe.jsx'
import Snow from './xmas/Snow.jsx'
import { useXmas } from './xmas/xmas.js'

// Rendered once per board (BoardApp keys it by slug): everything below is
// about the current board — its sections, labels, features and API.
export default function App() {
  const { slug, pillars, role, operatorGroups } = useBoard()
  const hasReperibile = useFeature('reperibile')
  const idPrefix = useIdPrefix()
  const label = useLabel()

  // Last open tab, remembered per board.
  const activeGroupKey = `kanbanops:activeGroup:${slug}`
  const isValidGroup = (v) => v === '__storico__' || (v === '__reperibile__' && hasReperibile) || pillars.includes(v)
  const [activeGroup, setActiveGroup] = useState(() => {
    let saved = null
    try {
      saved = localStorage.getItem(activeGroupKey)
      // Before multi-board there was one key for the one board: the backup
      // team keeps its remembered tab across the deploy.
      if (saved === null && slug === 'backup') saved = localStorage.getItem('kanbanops:activeGroup')
    } catch { /* storage blocked */ }
    return isValidGroup(saved) ? saved : (pillars[0] ?? '__storico__')
  })

  useEffect(() => {
    try { localStorage.setItem(activeGroupKey, activeGroup) } catch { /* storage blocked */ }
  }, [activeGroupKey, activeGroup])
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterOwner, setFilterOwner] = useState('')
  const [filterGroup, setFilterGroup] = useState('')

  // Vendor-case tasks (Cohesity…) can crowd a section: a per-board, per-browser
  // switch hides them all. Not a filter: it survives "Clear" and keeps drag &
  // drop on (see AGENTS.md "Case vendor sulla lavagna").
  const hideCasesKey = `kanbanops:hideVendorCases:${slug}`
  const [hideCases, setHideCases] = useState(() => {
    try { return localStorage.getItem(hideCasesKey) === '1' } catch { return false }
  })
  useEffect(() => {
    try { localStorage.setItem(hideCasesKey, hideCases ? '1' : '0') } catch { /* storage blocked */ }
  }, [hideCasesKey, hideCases])

  const isStorico = activeGroup === '__storico__'
  // Cross-pillar view of the tasks flagged "info reperibile". Not a copy of
  // them: same task rows, filtered — see CLAUDE.md "Info Reperibile".
  const isReperibile = activeGroup === '__reperibile__'
  const isCrossPillar = isStorico || isReperibile

  const clearFilters = () => { setSearch(''); setFilterStatus(''); setFilterOwner(''); setFilterGroup('') }

  const xmas = useXmas()

  // Bottom-right toast: undo outcomes and changes the server refused.
  const [undoToast, setUndoToast] = useState(null)
  const toastTimer = useRef(null)
  const showToast = useCallback((kind, msg, ms = 4000) => {
    setUndoToast({ kind, msg })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setUndoToast(null), ms)
  }, [])

  const { tasks, setTasks, updateTask, moveTask, handleAdd, handleDelete, updateSubtaskCounters, refetchTasks } = useTasks({
    onError: (msg) => showToast('warn', msg, 7000),
  })
  const { recurring, setRecurring, showRecurringModal, setShowRecurringModal } = useRecurring(setTasks)
  const { onCall, loading: onCallLoading, setOnCallPerson } = useOnCall(hasReperibile)
  const userInfo = useUserInfo()
  const owners = useOwners()
  const canWrite = useCanWrite()
  // Default owner of a new task: the caller, if they are an owner on this
  // board (owners are per board); otherwise the first one.
  const defaultOwner = owners.includes(userInfo.owner) ? userInfo.owner : (owners[0] || '')
  const canAdd = !isCrossPillar && canWrite(activeGroup)

  // ── Per-user undo ───────────────────────────────────────
  // Pure read-only users never accumulate undoable actions: hide the button.
  const canWriteAnything = role === 'admin' || operatorGroups.length > 0
  const undoState = useUndoState()

  const handleUndo = useCallback(async () => {
    const result = await undoLast()
    if (!result) return
    if (result.ok) {
      // Undo mutates server state at API level: resync the board.
      refetchTasks(true)
      showToast('ok', `Annullato: ${result.label}`)
    } else {
      showToast('warn', `Undo saltato (${result.label}): ${result.reason}`)
    }
  }, [refetchTasks, showToast])

  // Ctrl+Z / Cmd+Z, only when not typing: inside text fields the browser's
  // native text undo must keep working. Checkbox/radio/button inputs have no
  // native undo and keep focus after a click — those must NOT swallow Ctrl+Z
  // (unchecking a ticket by mistake is exactly the main undo use case).
  useEffect(() => {
    const NON_TEXT_INPUT_TYPES = ['checkbox', 'radio', 'button', 'submit', 'range']
    const onKeyDown = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      if (e.key.toLowerCase() !== 'z') return
      const t = e.target
      if (t && (t.tagName === 'TEXTAREA' || t.isContentEditable
        || (t.tagName === 'INPUT' && !NON_TEXT_INPUT_TYPES.includes(t.type)))) return
      e.preventDefault()
      handleUndo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleUndo])

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const viewTasks = tasks
    .filter(t => {
      if (isStorico) {
        if (t.status !== 'Closed') return false
        if (filterGroup && t.group !== filterGroup) return false
      } else if (isReperibile) {
        if (!t.reperibile) return false
        if (t.status === 'Closed') return false      // closed ones live in Storico
        if (filterGroup && t.group !== filterGroup) return false
      } else {
        if (t.group !== activeGroup) return false
        if (t.status === 'Closed') return false
      }
      return true
    })

  // Storico keeps its closed cases: they are history. A search shows cases
  // even when hidden, so looking up a case number never comes back empty.
  const viewCaseCount = isStorico ? 0 : viewTasks.filter(t => t.vendorCase).length
  const casesHidden = hideCases && !isStorico && !search
  const hiddenCaseCount = casesHidden ? viewCaseCount : 0

  const filteredTasks = viewTasks
    .filter(t => !(casesHidden && t.vendorCase))
    .filter(t => {
      if (search) {
        const q = search.toLowerCase()
        if (!t.reference.toLowerCase().includes(q)
          && !(formatTaskCode(t.number, idPrefix) || '').toLowerCase().includes(q)
          && !t.description.toLowerCase().includes(q)
          && !(t.subtasksText || '').toLowerCase().includes(q)
          && !(t.vendorCase?.number || '').toLowerCase().includes(q)) return false
      }
      if (!isStorico && filterStatus && t.status !== filterStatus) return false
      if (filterOwner && t.owner !== filterOwner) return false
      return true
    })
    // Sections follow the manual order (drag & drop): an edit no longer moves
    // the row. Storico stays chronological (last change first). Info
    // Reperibile mixes sections: grouped by section, each in its own order.
    .sort(isStorico
      ? (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
      : isReperibile
        ? (a, b) => pillars.indexOf(a.group) - pillars.indexOf(b.group) || compareByPosition(a, b)
        : compareByPosition)

  const totalGroupTasks = isStorico
    ? tasks.filter(t => t.status === 'Closed').length
    : isReperibile
      ? tasks.filter(t => t.reperibile && t.status !== 'Closed').length
      : tasks.filter(t => t.group === activeGroup && t.status !== 'Closed').length
  const hasActiveFilters = search || filterStatus || filterOwner || (isCrossPillar && filterGroup)
  // Drag & drop only inside a section, for whoever can write it. With a
  // filter on, the grips are hidden (column kept): dropping between two
  // visible rows would say nothing about the hidden ones in between. Hidden
  // vendor cases do not count: the switch is a lasting view preference, and a
  // drop still means "right above the next visible task".
  const showDragHandle = canAdd
  const canReorder = showDragHandle && !hasActiveFilters

  return (
    // isolate: the snow (z-index -1) falls above this background, below the text.
    <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', isolation: 'isolate' }}>
      {xmas && <><Snow /><Garland /></>}
      <Header />
      <IntegrationsAlert />

      <TabNav tasks={tasks} activeGroup={activeGroup} onChangeGroup={setActiveGroup} pillars={pillars} showReperibile={hasReperibile} />

      <main style={{ padding: '24px 32px' }}>
        {isReperibile && (
          <OnCallBar onCall={onCall} loading={onCallLoading} onChange={setOnCallPerson} />
        )}

        <Toolbar
          isStorico={isStorico}
          showGroupFilter={isCrossPillar}
          showRecurring={!isCrossPillar}
          search={search} onSearchChange={setSearch}
          filterGroup={filterGroup} onFilterGroupChange={setFilterGroup}
          filterStatus={filterStatus} onFilterStatusChange={setFilterStatus}
          filterOwner={filterOwner} onFilterOwnerChange={setFilterOwner}
          hasActiveFilters={hasActiveFilters} onClearFilters={clearFilters}
          filteredCount={filteredTasks.length} totalCount={totalGroupTasks}
          showCaseToggle={viewCaseCount > 0}
          hideCases={hideCases} onToggleHideCases={() => setHideCases(v => !v)}
          hiddenCaseCount={hiddenCaseCount}
          recurring={recurring} onOpenRecurring={() => setShowRecurringModal(true)}
          onAdd={() => handleAdd(activeGroup, clearFilters, defaultOwner)}
          // Loaded on click: the xlsx writer stays out of the main bundle.
          onExport={() => import('./exportXlsx.js').then(m => m.exportTasksToXlsx(
            filteredTasks,
            isStorico ? 'Storico' : isReperibile ? 'Info Reperibile' : activeGroup,
            { prefix: idPrefix, referenceLabel: label('reference', 'Riferimento'), reperibile: hasReperibile, slug },
          )).catch(err => console.error('Excel export failed', err))}
          canAdd={canAdd}
          showUndo={canWriteAnything}
          canUndo={undoState.canUndo}
          undoLabel={undoState.nextLabel}
          onUndo={handleUndo}
        />

        <TaskTable
          filteredTasks={filteredTasks}
          canWrite={canWrite}
          isStorico={isStorico}
          showGroup={isCrossPillar}
          showReperibile={hasReperibile}
          // Inside the Info Reperibile tab every row is flagged: the amber bar
          // and on-call badge would mark everything, i.e. nothing.
          highlightReperibile={!isReperibile}
          emptyMessage={hiddenCaseCount > 0
            ? `Qui ci sono solo case fornitori, nascosti (${hiddenCaseCount}). Premi "Case fornitori" nella barra per vederli.`
            : isReperibile
              ? 'Nessun task marcato "info reperibile". Spunta la casella Rep. su un task per farlo comparire qui.'
              : undefined}
          hasActiveFilters={hasActiveFilters}
          search={search}
          onUpdate={updateTask}
          onMove={moveTask}
          showDragHandle={showDragHandle}
          canReorder={canReorder}
          onDelete={handleDelete}
          onSubtaskCountChange={updateSubtaskCounters}
        />
      </main>

      {xmas && <SnowGlobe />}
      <Footer />

      {undoToast && (
        <div style={{
          position: 'fixed', bottom: '24px', right: '24px', zIndex: 1000,
          maxWidth: '380px', padding: '10px 14px',
          background: 'var(--surface)', borderRadius: '8px',
          border: `1px solid ${undoToast.kind === 'warn' ? 'var(--amber)' : 'var(--success)'}`,
          color: 'var(--text)', fontSize: '13px',
          boxShadow: '0 4px 16px var(--shadow)',
        }}>
          <Icon name={undoToast.kind === 'warn' ? 'exclamation-triangle-fill' : 'arrow-counterclockwise'} style={{ marginRight: '6px' }} />{undoToast.msg}
        </div>
      )}

      {showRecurringModal && (
        <RecurringModal
          templates={recurring}
          onSave={setRecurring}
          onClose={() => setShowRecurringModal(false)}
        />
      )}
    </div>
  )
}
