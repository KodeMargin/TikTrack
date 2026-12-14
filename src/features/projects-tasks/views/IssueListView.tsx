import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from '@/lib/notify'
import type {
  SprintRecord,
  TaskRecord,
  WorkspaceMember,
} from '@/context/Phase1Store'
import type { WorkMode } from '@/types/domain.types'
import {
  BOARD_COLUMNS,
  compareTaskCodes,
  formatDuration,
  formatShortDate,
  isTaskOverdue,
  PRIORITY_OPTIONS,
  STATUS_ORDER,
  type ProjectPermissions,
  type TaskPriority,
  type TaskStatus,
  type TaskTimeStatsMap,
} from '../types'
import { IssueTypeBadge, MemberAvatar } from '../components/StatusPriorityBadges'
import { Select } from '@/components/Select'
import { ConfirmDialog } from '../components/AccessibleModal'

type SortField = 'code' | 'title' | 'priority' | 'status' | 'dueDate' | 'logged'

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

export function IssueListView({
  tasks,
  sprints,
  activeMembers,
  taskTimeStats,
  permissions,
  activeTimerTaskId,
  isTimerRunning = false,
  onSelectTask,
  onUpdateTask,
  onDeleteTask,
  onBulkDeleteTasks,
  onApproveTask,
  onLaunchTimer,
}: {
  tasks: TaskRecord[]
  sprints: SprintRecord[]
  activeMembers: WorkspaceMember[]
  taskTimeStats: TaskTimeStatsMap
  permissions: ProjectPermissions
  activeTimerTaskId?: string | null
  isTimerRunning?: boolean
  onSelectTask: (taskId: string) => void
  onUpdateTask: (taskId: string, patch: Partial<Omit<TaskRecord, 'id' | 'tenantId'>>) => void
  onDeleteTask: (taskId: string) => Promise<boolean> | boolean | void
  onBulkDeleteTasks: (taskIds: string[]) => Promise<void>
  onApproveTask: (task: TaskRecord) => void
  onLaunchTimer: (projectId: string, taskId: string, mode: WorkMode) => void
}) {
  const [sortField, setSortField] = useState<SortField>('code')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({})
  const [pendingDeleteTask, setPendingDeleteTask] = useState<TaskRecord | null>(null)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)

  const selectAllRef = useRef<HTMLInputElement>(null)

  const sprintById = useMemo(
    () => new Map(sprints.map((s) => [s.id, s])),
    [sprints]
  )

  const taskById = useMemo(
    () => new Map(tasks.map((t) => [t.id, t])),
    [tasks]
  )

  const taskIdsSet = useMemo(() => new Set(tasks.map((t) => t.id)), [tasks])

  const compareTasks = useMemo(() => {
    return (a: TaskRecord, b: TaskRecord) => {
      let cmp = 0
      if (sortField === 'code') cmp = compareTaskCodes(a.code, b.code)
      else if (sortField === 'title') cmp = a.title.localeCompare(b.title)
      else if (sortField === 'priority')
        cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
      else if (sortField === 'status')
        cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99)
      else if (sortField === 'dueDate')
        cmp = (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99')
      else if (sortField === 'logged') {
        const la = taskTimeStats.get(a.id)?.loggedMinutes ?? 0
        const lb = taskTimeStats.get(b.id)?.loggedMinutes ?? 0
        cmp = la - lb
      }
      return sortDir === 'asc' ? cmp : -cmp
    }
  }, [sortField, sortDir, taskTimeStats])

  const childrenByParent = useMemo(() => {
    const map = new Map<string, TaskRecord[]>()
    for (const t of tasks) {
      if (t.parentTaskId && taskIdsSet.has(t.parentTaskId)) {
        const list = map.get(t.parentTaskId) ?? []
        list.push(t)
        map.set(t.parentTaskId, list)
      }
    }
    for (const [k, list] of map.entries()) {
      map.set(k, [...list].sort(compareTasks))
    }
    return map
  }, [tasks, taskIdsSet, compareTasks])

  const topLevelTasks = useMemo(() => {
    const roots = tasks.filter(
      (t) => !t.parentTaskId || !taskIdsSet.has(t.parentTaskId)
    )
    return [...roots].sort(compareTasks)
  }, [tasks, taskIdsSet, compareTasks])

  // Track only currently visible rows so Select All never silently grabs collapsed subtasks
  const visibleTaskIds = useMemo(() => {
    const ids: string[] = []
    for (const root of topLevelTasks) {
      ids.push(root.id)
      const isExpanded = expandedParents[root.id] ?? true
      if (isExpanded) {
        const children = childrenByParent.get(root.id) ?? []
        for (const c of children) ids.push(c.id)
      }
    }
    return ids
  }, [topLevelTasks, expandedParents, childrenByParent])

  const activeSelectedIds = useMemo(() => {
    const next = new Set<string>()
    selectedIds.forEach((id) => {
      if (taskIdsSet.has(id)) next.add(id)
    })
    return next
  }, [selectedIds, taskIdsSet])

  const allVisibleSelected =
    visibleTaskIds.length > 0 && visibleTaskIds.every((id) => activeSelectedIds.has(id))
  const someVisibleSelected =
    visibleTaskIds.some((id) => activeSelectedIds.has(id)) && !allVisibleSelected

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected
    }
  }, [someVisibleSelected])

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  function toggleSelect(taskId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(taskId)) next.delete(taskId)
      else next.add(taskId)
      return next
    })
  }

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(visibleTaskIds))
    }
  }

  function applyBulkPatch(
    patch: Partial<Omit<TaskRecord, 'id' | 'tenantId'>>,
    summaryLabel: string
  ) {
    const ids = Array.from(activeSelectedIds)
    if (ids.length === 0) return

    // Capture previous values for one-click Undo
    const snapshots = ids
      .map((id) => {
        const t = taskById.get(id)
        if (!t) return null
        const prevPatch: Partial<Omit<TaskRecord, 'id' | 'tenantId'>> = {}
        if ('status' in patch) prevPatch.status = t.status
        if ('priority' in patch) prevPatch.priority = t.priority
        if ('sprintId' in patch) prevPatch.sprintId = t.sprintId
        return { id, prevPatch }
      })
      .filter((s): s is { id: string; prevPatch: Partial<Omit<TaskRecord, 'id' | 'tenantId'>> } => Boolean(s))

    ids.forEach((id) => onUpdateTask(id, patch))
    setSelectedIds(new Set())

    toast.success(`Updated ${ids.length} issue(s): ${summaryLabel}`, {
      duration: 5000,
      action: {
        label: 'Undo',
        onClick: () => {
          snapshots.forEach(({ id, prevPatch }) => onUpdateTask(id, prevPatch))
          toast.info(`Reverted ${snapshots.length} issue(s).`)
        },
      },
    })
  }

  async function executeBulkDelete() {
    const ids = Array.from(activeSelectedIds)
    if (ids.length === 0) return
    setBulkDeleting(true)
    setConfirmBulkDelete(false)
    try {
      await onBulkDeleteTasks(ids)
      setSelectedIds(new Set())
    } finally {
      setBulkDeleting(false)
    }
  }

  function renderRow(task: TaskRecord, isChild = false) {
    const children = childrenByParent.get(task.id) ?? []
    const isExpanded = expandedParents[task.id] ?? true
    const stats = taskTimeStats.get(task.id)
    const loggedMins = stats?.loggedMinutes ?? 0
    const pct =
      task.estimateMinutes > 0
        ? Math.min(100, Math.round((loggedMins / task.estimateMinutes) * 100))
        : 0
    const over = task.estimateMinutes > 0 && loggedMins > task.estimateMinutes
    const overdue = isTaskOverdue(task)
    const assigned = activeMembers.filter((m) =>
      task.assignedMemberIds.includes(m.id)
    )
    const sprint = task.sprintId ? sprintById.get(task.sprintId) : null
    const isTimerActive = isTimerRunning && activeTimerTaskId === task.id

    return (
      <Fragment key={task.id}>
        <tr
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button, input, [data-dp-select-trigger="true"]')) {
              return
            }
            onSelectTask(task.id)
          }}
          className={`cursor-pointer ${
            activeSelectedIds.has(task.id)
              ? 'bg-[#6d25da]/[0.06] dark:bg-[#6d25da]/[0.14]'
              : ''
          }`}
        >
          <td className="py-3 pl-4 pr-2 w-10" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              aria-label={`Select ${task.code}`}
              checked={activeSelectedIds.has(task.id)}
              onChange={() => toggleSelect(task.id)}
              className="h-4 w-4 rounded cursor-pointer"
            />
          </td>

          <td className="py-3 px-3">
            <div className={`flex items-center gap-2 ${isChild ? 'pl-6' : ''}`}>
              {!isChild && children.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={(e) => {
                    e.stopPropagation()
                    setExpandedParents((prev) => ({
                      ...prev,
                      [task.id]: !isExpanded,
                    }))
                  }}
                  className="p-1 rounded hover:bg-zinc-200/70 dark:hover:bg-white/10 text-zinc-400 cursor-pointer"
                  aria-label={`Toggle subtasks for ${task.code}`}
                >
                  <svg
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 transition-transform ${isExpanded ? '' : '-rotate-90'}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              ) : (
                <span className="w-5 shrink-0" />
              )}

              <IssueTypeBadge
                type={task.issueType ?? (isChild ? 'subtask' : 'task')}
                size="xs"
              />
              <span className="font-mono font-bold text-[#6d25da] dark:text-[#c5a8f0] shrink-0">
                {task.code}
              </span>
              <button
                type="button"
                onClick={() => onSelectTask(task.id)}
                className="font-semibold text-zinc-900 dark:text-white hover:text-[#6d25da] dark:hover:text-[#d8c4f8] truncate max-w-[300px] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6d25da] rounded"
              >
                {task.title}
              </button>
              {children.length > 0 && (
                <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.07] text-zinc-500 dark:text-zinc-400 shrink-0">
                  {children.filter((c) => c.status === 'done').length}/{children.length}
                </span>
              )}
              {sprint && (
                <span className="hidden 2xl:inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#f4effc] dark:bg-[#6d25da]/20 text-[#581eae] dark:text-[#c5a8f0] shrink-0">
                  {sprint.name}
                </span>
              )}
            </div>
          </td>

          <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
            <Select
              aria-label={`Status for ${task.code}`}
              value={task.status}
              disabled={!permissions.canChangeTaskStatus}
              onChange={(e) =>
                onUpdateTask(task.id, { status: e.target.value as TaskStatus })
              }
              className="!py-1 !pl-2 !pr-7 !text-[11.5px] font-semibold"
            >
              {BOARD_COLUMNS.map((c) => (
                <option key={c.status} value={c.status}>
                  {c.label}
                </option>
              ))}
            </Select>
          </td>

          <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
            <Select
              aria-label={`Priority for ${task.code}`}
              value={task.priority}
              disabled={!permissions.canEditTask}
              onChange={(e) =>
                onUpdateTask(task.id, { priority: e.target.value as TaskPriority })
              }
              className="!py-1 !pl-2 !pr-7 !text-[11.5px]"
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </td>

          <td className="py-3 px-3">
            {assigned.length === 0 ? (
              <span className="text-[11px] text-zinc-400">Unassigned</span>
            ) : (
              <div className="flex items-center -space-x-1">
                {assigned.slice(0, 3).map((m) => (
                  <MemberAvatar key={m.id} name={m.name} id={m.id} size="xs" ring />
                ))}
                {assigned.length > 3 && (
                  <span className="h-5 w-5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-[9px] font-bold flex items-center justify-center">
                    +{assigned.length - 3}
                  </span>
                )}
              </div>
            )}
          </td>

          <td className="py-3 px-3 font-mono text-[11px]">
            {task.dueDate ? (
              <span
                className={
                  overdue
                    ? 'text-rose-600 dark:text-rose-400 font-bold'
                    : 'text-zinc-600 dark:text-zinc-300'
                }
              >
                {formatShortDate(task.dueDate)}
              </span>
            ) : (
              <span className="text-zinc-400">-</span>
            )}
          </td>

          <td className="py-3 px-3 w-40">
            <div className="flex items-center justify-between font-mono text-[11px] mb-1">
              <span
                className={
                  over
                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                    : 'text-zinc-800 dark:text-zinc-200 font-semibold'
                }
              >
                {formatDuration(loggedMins)}
              </span>
              <span className="text-zinc-400">/ {formatDuration(task.estimateMinutes)}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-white/[0.07] overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  over
                    ? 'bg-rose-500'
                    : task.status === 'done'
                      ? 'bg-emerald-500'
                      : 'bg-[#6d25da]'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </td>

          <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-end gap-1.5">
              {permissions.canApproveTask && task.status === 'review' && (
                <button
                  type="button"
                  aria-label={`Sign off and mark ${task.code} done`}
                  title="Approve Acceptance Criteria & Mark Done"
                  onClick={() => onApproveTask(task)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] cursor-pointer"
                >
                  ✓ Approve
                </button>
              )}
              {permissions.canTrackTimer && (
                <button
                  type="button"
                  aria-label={`Start focus timer for ${task.code}`}
                  onClick={() =>
                    onLaunchTimer(task.projectId, task.id, task.defaultWorkMode)
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-white font-semibold text-[11px] cursor-pointer inline-flex items-center gap-1 ${
                    isTimerActive
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-[#6d25da] hover:bg-[#581eae]'
                  }`}
                >
                  {isTimerActive ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                      <span>Live</span>
                    </>
                  ) : (
                    <>
                      <svg aria-hidden="true" className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="6 4 20 12 6 20 6 4" />
                      </svg>
                      <span>Track</span>
                    </>
                  )}
                </button>
              )}
              {permissions.canDeleteTask && (
                <button
                  type="button"
                  aria-label={`Delete ${task.code}`}
                  title="Delete issue"
                  onClick={() => setPendingDeleteTask(task)}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-lg bg-zinc-100 dark:bg-white/[0.07] hover:bg-rose-100 dark:hover:bg-rose-950/60 text-zinc-500 hover:text-rose-600 text-[11px] cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </td>
        </tr>

        {!isChild &&
          isExpanded &&
          children.map((child) => renderRow(child, true))}
      </Fragment>
    )
  }

  return (
    <div className="space-y-3">
      {/* Multi-Select Bulk Action Bar */}
      {activeSelectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#6d25da] text-white px-4 py-2.5 text-xs shadow-md shadow-[#6d25da]/25">
          <div className="flex items-center gap-2 font-semibold">
            <span className="px-2 py-0.5 rounded-full bg-white/20 font-mono">
              {activeSelectedIds.size}
            </span>
            <span>issue(s) selected</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.canChangeTaskStatus && (
              <Select
                aria-label="Bulk change status"
                value=""
                onChange={(e) => {
                  const val = e.target.value as TaskStatus
                  if (val) {
                    const label = BOARD_COLUMNS.find((c) => c.status === val)?.label ?? val
                    applyBulkPatch({ status: val }, `Status → ${label}`)
                  }
                }}
                className="!py-1 !text-xs !bg-white !text-zinc-900"
              >
                <option value="" disabled>
                  Move status...
                </option>
                {BOARD_COLUMNS.map((c) => (
                  <option key={c.status} value={c.status}>
                    {c.label}
                  </option>
                ))}
              </Select>
            )}

            {permissions.canEditTask && (
              <Select
                aria-label="Bulk change priority"
                value=""
                onChange={(e) => {
                  const val = e.target.value as TaskPriority
                  if (val) {
                    applyBulkPatch({ priority: val }, `Priority → ${val}`)
                  }
                }}
                className="!py-1 !text-xs !bg-white !text-zinc-900"
              >
                <option value="" disabled>
                  Set priority...
                </option>
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            )}

            {permissions.canEditTask && sprints.length > 0 && (
              <Select
                aria-label="Bulk assign sprint"
                value=""
                onChange={(e) => {
                  const val = e.target.value
                  if (val === '__backlog__') {
                    applyBulkPatch({ sprintId: null }, 'Moved to Backlog')
                  } else if (val) {
                    const spName = sprintById.get(val)?.name ?? 'Sprint'
                    applyBulkPatch({ sprintId: val }, `Moved to ${spName}`)
                  }
                }}
                className="!py-1 !text-xs !bg-white !text-zinc-900"
              >
                <option value="" disabled>
                  Move to sprint...
                </option>
                <option value="__backlog__">Backlog (Remove Sprint)</option>
                {sprints
                  .filter((s) => s.status !== 'completed')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </Select>
            )}

            {permissions.canDeleteTask && (
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={() => setConfirmBulkDelete(true)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 font-semibold text-white cursor-pointer"
              >
                {bulkDeleting ? 'Deleting...' : 'Delete'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-semibold cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Sortable Tree Table */}
      <div className="rounded-2xl bg-white dark:bg-[#111117] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-50/90 dark:bg-white/[0.03] text-zinc-500 dark:text-zinc-400 uppercase text-[10.5px] font-bold tracking-wider">
            <tr>
              <th className="py-3 pl-4 pr-2 w-10">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  aria-label="Select all visible issues"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="h-4 w-4 rounded cursor-pointer"
                />
              </th>
              <th className="py-3 px-3">
                <div className="inline-flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('code')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <span>Key</span>
                    {sortField === 'code' && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSort('title')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <span>Title</span>
                    {sortField === 'title' && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                  </button>
                </div>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('status')}
                  className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <span>Status</span>
                  {sortField === 'status' && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('priority')}
                  className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <span>Priority</span>
                  {sortField === 'priority' && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                </button>
              </th>
              <th className="py-3 px-3">Assignees</th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('dueDate')}
                  className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <span>Due</span>
                  {sortField === 'dueDate' && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('logged')}
                  className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <span>Logged / Est.</span>
                  {sortField === 'logged' && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                </button>
              </th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {topLevelTasks.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-zinc-400">
                  No issues match your current filters.
                </td>
              </tr>
            ) : (
              topLevelTasks.map((t) => renderRow(t, false))
            )}
          </tbody>
        </table>
      </div>

      {/* Single Issue Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingDeleteTask)}
        title={pendingDeleteTask ? `Delete ${pendingDeleteTask.code}?` : 'Delete issue?'}
        description={
          pendingDeleteTask
            ? `Are you sure you want to delete "${pendingDeleteTask.title}"? Issues with logged sessions will prompt to archive safely instead.`
            : ''
        }
        confirmLabel="Delete Issue"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeleteTask
          setPendingDeleteTask(null)
          if (target) {
            void onDeleteTask(target.id)
          }
        }}
        onCancel={() => setPendingDeleteTask(null)}
      />

      {/* Bulk Delete Confirmation */}
      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${activeSelectedIds.size} selected issue(s)?`}
        description="Issues without logged sessions will be deleted immediately. Any issues with logged time or timesheets will open a review prompt to archive safely."
        confirmLabel={`Delete ${activeSelectedIds.size} Issue(s)`}
        cancelLabel="Cancel"
        tone="danger"
        busy={bulkDeleting}
        onConfirm={() => void executeBulkDelete()}
        onCancel={() => setConfirmBulkDelete(false)}
      />
    </div>
  )
}
