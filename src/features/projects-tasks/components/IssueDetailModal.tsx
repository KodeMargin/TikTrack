import { useId, useState } from 'react'
import type {
  AuditLogEntry,
  ProjectRecord,
  SprintRecord,
  TaskIssueType,
  TaskRecord,
  WorkspaceMember,
} from '@/context/Phase1Store'
import { usePhase2Store } from '@/context/Phase2Store'
import type { WorkMode } from '@/types/domain.types'
import {
  BOARD_COLUMNS,
  formatDuration,
  formatShortDate,
  ISSUE_TYPE_OPTIONS,
  isTaskOverdue,
  parseEstimateInput,
  PRIORITY_OPTIONS,
  WORK_MODE_OPTIONS,
  type ProjectPermissions,
  type TaskTimeStats,
} from '../types'
import { IssueTypeBadge, MemberAvatar, PriorityBadge } from './StatusPriorityBadges'
import { Select } from '@/components/Select'
import { AccessibleModal, ConfirmDialog } from './AccessibleModal'

export function IssueDetailModal({
  task,
  project,
  projectTasks,
  projectSprints,
  members,
  activeUser,
  stats,
  auditLogs,
  permissions,
  isTimerActive = false,
  onClose,
  onSelectTask,
  onUpdateTask,
  onDeleteTask,
  onArchiveTask,
  onAssignMembers,
  onAddAttachment,
  onRemoveAttachment,
  onAddNote,
  onDeleteNote,
  onCreateSubtask,
  onApproveTask,
  onLaunchTimer,
}: {
  task: TaskRecord
  project: ProjectRecord | undefined
  projectTasks: TaskRecord[]
  projectSprints: SprintRecord[]
  members: WorkspaceMember[]
  activeUser: WorkspaceMember
  stats?: TaskTimeStats
  auditLogs: AuditLogEntry[]
  permissions: ProjectPermissions
  isTimerActive?: boolean
  onClose: () => void
  onSelectTask: (taskId: string) => void
  onUpdateTask: (taskId: string, patch: Partial<Omit<TaskRecord, 'id' | 'tenantId'>>) => void
  onDeleteTask: (taskId: string) => Promise<boolean> | boolean | void
  onArchiveTask?: (taskId: string, archived: boolean) => Promise<boolean> | boolean | void
  onAssignMembers: (taskId: string, memberIds: string[]) => void
  onAddAttachment: (taskId: string, urlOrFile: string) => void
  onRemoveAttachment: (taskId: string, urlOrFile: string) => void
  onAddNote: (taskId: string, content: string) => void
  onDeleteNote: (taskId: string, noteId: string) => void
  onCreateSubtask: (parentTask: TaskRecord, title: string) => void
  onApproveTask: (task: TaskRecord) => void
  onLaunchTimer: (projectId: string, taskId: string, mode: WorkMode) => void
}) {
  const { evidenceArtifacts } = usePhase2Store()

  // Inline editing states
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(task.title)
  const [editingDesc, setEditingDesc] = useState(false)
  const [descDraft, setDescDraft] = useState(task.description ?? '')
  const [editingCriteria, setEditingCriteria] = useState(false)
  const [criteriaDraft, setCriteriaDraft] = useState(task.acceptanceCriteria)

  // Local estimate draft so typing never snaps mid-keystroke
  const [estimateDraft, setEstimateDraft] = useState<string | null>(null)
  const [storyPointsDraft, setStoryPointsDraft] = useState<string | null>(null)

  // Subtask, comment, attachment, label inputs
  const [addingSubtask, setAddingSubtask] = useState(false)
  const [subtaskTitle, setSubtaskTitle] = useState('')
  const [commentText, setCommentText] = useState('')
  const [attachmentUrl, setAttachmentUrl] = useState('')
  const [labelDraft, setLabelDraft] = useState('')
  const [activityTab, setActivityTab] = useState<'comments' | 'worklogs' | 'history'>('comments')
  const [copiedKey, setCopiedKey] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [archiving, setArchiving] = useState(false)

  // Confirmation dialogs
  const [confirmDeleteIssue, setConfirmDeleteIssue] = useState(false)
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState<string | null>(null)
  const [confirmDiscardEdits, setConfirmDiscardEdits] = useState(false)

  const modalTitleId = useId()
  const estimateInputId = useId()
  const pointsInputId = useId()
  const dueDateInputId = useId()

  const hasUnsavedDrafts =
    (editingTitle && titleDraft.trim() !== task.title) ||
    (editingDesc && descDraft.trim() !== (task.description ?? '').trim()) ||
    (editingCriteria && criteriaDraft.trim() !== task.acceptanceCriteria.trim()) ||
    commentText.trim().length > 0

  function handleRequestClose() {
    if (confirmDeleteIssue || pendingDeleteNoteId || confirmDiscardEdits) return
    if (hasUnsavedDrafts) {
      setConfirmDiscardEdits(true)
      return
    }
    onClose()
  }

  const parentTask = task.parentTaskId
    ? projectTasks.find((t) => t.id === task.parentTaskId) ?? null
    : null
  const subtasks = projectTasks.filter((t) => t.parentTaskId === task.id)
  const subtasksDone = subtasks.filter((t) => t.status === 'done').length
  const subtaskPct = subtasks.length > 0 ? Math.round((subtasksDone / subtasks.length) * 100) : 0

  const activeMembers = members.filter((m) => m.status === 'active' && !m.mustChangePassword)
  const linkedEvidence = evidenceArtifacts.filter(
    (ev) => ev.taskId === task.id || ev.taskCode.toUpperCase() === task.code.toUpperCase()
  )
  const taskAuditHistory = auditLogs.filter(
    (a) =>
      a.targetEntity.includes(task.code) ||
      a.targetEntity.includes(task.id) ||
      a.reason.includes(task.code)
  )

  const loggedMins = stats?.loggedMinutes ?? 0
  const approvedMins = stats?.approvedMinutes ?? 0
  const remainingMins = Math.max(0, task.estimateMinutes - loggedMins)
  const progressPct =
    task.estimateMinutes > 0
      ? Math.min(100, Math.round((loggedMins / task.estimateMinutes) * 100))
      : 0
  const isOverEstimate = task.estimateMinutes > 0 && loggedMins > task.estimateMinutes
  const overdue = isTaskOverdue(task)
  const notes = task.notes ?? []
  const labels = task.labels ?? []
  const entries = stats?.entries ?? []

  function saveTitle() {
    const trimmed = titleDraft.trim()
    if (trimmed && trimmed !== task.title) {
      onUpdateTask(task.id, { title: trimmed })
    } else {
      setTitleDraft(task.title)
    }
    setEditingTitle(false)
  }

  function saveDesc() {
    onUpdateTask(task.id, { description: descDraft.trim() })
    setEditingDesc(false)
  }

  function saveCriteria() {
    onUpdateTask(task.id, { acceptanceCriteria: criteriaDraft.trim() })
    setEditingCriteria(false)
  }

  function commitEstimate() {
    if (estimateDraft === null) return
    const parsed = parseEstimateInput(estimateDraft)
    if (parsed !== null && parsed > 0) {
      const clamped = Math.max(15, parsed)
      if (clamped !== task.estimateMinutes) {
        onUpdateTask(task.id, { estimateMinutes: clamped })
      }
    }
    setEstimateDraft(null)
  }

  function commitStoryPoints() {
    if (storyPointsDraft === null) return
    const trimmed = storyPointsDraft.trim()
    if (trimmed === '') {
      if (task.storyPoints !== null) onUpdateTask(task.id, { storyPoints: null })
    } else {
      const num = Math.max(0, Math.min(100, Number(trimmed)))
      if (!Number.isNaN(num) && num !== task.storyPoints) {
        onUpdateTask(task.id, { storyPoints: num })
      }
    }
    setStoryPointsDraft(null)
  }

  function toggleAssignee(memberId: string) {
    const exists = task.assignedMemberIds.includes(memberId)
    const next = exists
      ? task.assignedMemberIds.filter((id) => id !== memberId)
      : [...task.assignedMemberIds, memberId]
    onAssignMembers(task.id, next)
  }

  function handleAddLabel(e: React.FormEvent) {
    e.preventDefault()
    const clean = labelDraft.trim()
    if (!clean) return
    if (!labels.includes(clean)) {
      onUpdateTask(task.id, { labels: [...labels, clean] })
    }
    setLabelDraft('')
  }

  function removeLabel(lbl: string) {
    onUpdateTask(task.id, { labels: labels.filter((l) => l !== lbl) })
  }

  function handlePostComment(e?: React.FormEvent) {
    e?.preventDefault()
    const trimmed = commentText.trim()
    if (!trimmed) return
    onAddNote(task.id, trimmed)
    setCommentText('')
  }

  function handleAddSubtaskSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = subtaskTitle.trim()
    if (!trimmed) return
    onCreateSubtask(task, trimmed)
    setSubtaskTitle('')
    setAddingSubtask(false)
  }

  function copyKey() {
    void navigator.clipboard?.writeText(task.code)
    setCopiedKey(true)
    setTimeout(() => setCopiedKey(false), 1400)
  }

  async function executeDeleteTask() {
    if (deleting) return
    setDeleting(true)
    setConfirmDeleteIssue(false)
    try {
      const deleted = await onDeleteTask(task.id)
      if (deleted !== false) onClose()
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <AccessibleModal
        open={true}
        onClose={handleRequestClose}
        ariaLabelledBy={modalTitleId}
        panelClassName="w-full max-w-5xl rounded-2xl bg-white dark:bg-[#12121a] shadow-(--dp-shadow-popover) overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Top Breadcrumb Header */}
        <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 border-b border-zinc-100 dark:border-white/[0.06] shrink-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300 truncate max-w-[140px] sm:max-w-[180px]">
              {project?.name ?? 'Project'}
            </span>
            {parentTask && (
              <>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => onSelectTask(parentTask.id)}
                  className="inline-flex items-center gap-1 font-mono font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#6d25da] dark:hover:text-[#c5a8f0] cursor-pointer"
                >
                  <IssueTypeBadge type={parentTask.issueType ?? 'task'} size="xs" />
                  <span>{parentTask.code}</span>
                </button>
              </>
            )}
            <span aria-hidden="true">/</span>
            <div className="inline-flex items-center gap-1.5">
              {permissions.canEditTask ? (
                <Select
                  aria-label="Change issue type"
                  value={task.issueType ?? (task.parentTaskId ? 'subtask' : 'task')}
                  onChange={(e) =>
                    onUpdateTask(task.id, { issueType: e.target.value as TaskIssueType })
                  }
                  className="!py-0.5 !pl-2 !pr-6 !text-[11px] font-semibold"
                >
                  {ISSUE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              ) : (
                <IssueTypeBadge
                  type={task.issueType ?? (task.parentTaskId ? 'subtask' : 'task')}
                  showLabel
                  size="xs"
                />
              )}
              <button
                type="button"
                onClick={copyKey}
                title="Copy issue key"
                aria-label={`Copy issue key ${task.code}`}
                className="font-mono font-bold text-[#6d25da] dark:text-[#c5a8f0] hover:underline cursor-pointer"
              >
                {copiedKey ? 'Copied!' : task.code}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {permissions.canDeleteTask && onArchiveTask && (
              <button
                type="button"
                aria-label={task.isArchived ? 'Restore archived issue' : 'Archive issue'}
                title={task.isArchived ? 'Restore archived issue' : 'Archive issue'}
                disabled={archiving}
                onClick={async () => {
                  if (archiving) return
                  setArchiving(true)
                  try {
                    const ok = await onArchiveTask(task.id, !task.isArchived)
                    if (ok !== false && !task.isArchived) onClose()
                  } finally {
                    setArchiving(false)
                  }
                }}
                className={`h-8 w-8 inline-flex items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  task.isArchived
                    ? 'bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'text-zinc-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/60 dark:hover:text-amber-300'
                }`}
              >
                <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="5" x="2" y="3" rx="1" />
                  <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
                  <path d="M10 12h4" />
                </svg>
              </button>
            )}
            {permissions.canDeleteTask && (
              <button
                type="button"
                aria-label={`Delete issue ${task.code}`}
                title="Delete issue"
                disabled={deleting}
                onClick={() => setConfirmDeleteIssue(true)}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </button>
            )}

            {permissions.canDeleteTask && (
              <span
                aria-hidden="true"
                className="h-5 w-px bg-zinc-200 dark:bg-white/10 mx-1"
              />
            )}

            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close issue detail"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-white/[0.07] dark:hover:text-white transition cursor-pointer"
            >
              <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {task.isArchived && (
          <div className="px-5 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 flex items-center justify-between gap-3 text-xs shrink-0">
            <span className="text-amber-800 dark:text-amber-200 font-medium">
              This issue is archived and hidden from active boards. Logged time &amp; billing history remain preserved.
            </span>
            {permissions.canDeleteTask && onArchiveTask && (
              <button
                type="button"
                disabled={archiving}
                onClick={async () => {
                  if (archiving) return
                  setArchiving(true)
                  try {
                    await onArchiveTask(task.id, false)
                  } finally {
                    setArchiving(false)
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {archiving ? 'Restoring...' : 'Restore Issue'}
              </button>
            )}
          </div>
        )}

        {/* Responsive 2-Pane Body: single smooth scroll on < lg, dual independent scroll panes on lg+ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
          {/* LEFT PANE: Main Work Area */}
          <div className="lg:col-span-8 p-5 sm:p-6 space-y-6 lg:overflow-y-auto">
            {/* Inline Editable Title */}
            <div>
              {editingTitle && permissions.canEditTask ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    aria-label="Edit issue title"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        saveTitle()
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        e.stopPropagation()
                        setTitleDraft(task.title)
                        setEditingTitle(false)
                      }
                    }}
                    autoFocus
                    className="w-full px-3 py-2 text-base font-bold"
                  />
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={saveTitle}
                      className="px-3 py-1 rounded-lg bg-[#6d25da] text-white font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTitleDraft(task.title)
                        setEditingTitle(false)
                      }}
                      className="px-3 py-1 rounded-lg bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <h2
                  id={modalTitleId}
                  onClick={() => permissions.canEditTask && setEditingTitle(true)}
                  title={permissions.canEditTask ? 'Click to edit title' : undefined}
                  className={`text-xl font-bold text-zinc-900 dark:text-white leading-snug rounded-lg px-2 py-1 -mx-2 transition ${
                    permissions.canEditTask
                      ? 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] cursor-text'
                      : ''
                  }`}
                >
                  {task.title}
                </h2>
              )}
            </div>

            {/* Description */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Description
                </span>
                {permissions.canEditTask && !editingDesc && (
                  <button
                    type="button"
                    onClick={() => setEditingDesc(true)}
                    className="text-[11px] font-semibold text-[#6d25da] dark:text-[#c5a8f0] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                )}
              </div>
              {editingDesc && permissions.canEditTask ? (
                <div className="space-y-2">
                  <textarea
                    rows={4}
                    aria-label="Edit issue description"
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        e.stopPropagation()
                        setDescDraft(task.description ?? '')
                        setEditingDesc(false)
                      }
                    }}
                    placeholder="Add technical specifications, context, or reproduction steps..."
                    autoFocus
                    className="w-full px-3 py-2 text-xs resize-y"
                  />
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={saveDesc}
                      className="px-3 py-1.5 rounded-lg bg-[#6d25da] text-white font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDescDraft(task.description ?? '')
                        setEditingDesc(false)
                      }}
                      className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => permissions.canEditTask && setEditingDesc(true)}
                  className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap transition ${
                    task.description?.trim()
                      ? 'bg-zinc-50/90 dark:bg-white/[0.03] text-zinc-700 dark:text-zinc-300'
                      : 'bg-zinc-50/50 dark:bg-white/[0.02] text-zinc-400 italic'
                  } ${permissions.canEditTask ? 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] cursor-text' : ''}`}
                >
                  {task.description?.trim() || 'Add a detailed description...'}
                </div>
              )}
            </div>

            {/* Acceptance Criteria */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Acceptance Criteria (Review Sign-Off)
                </span>
                {permissions.canEditTask && !editingCriteria && (
                  <button
                    type="button"
                    onClick={() => setEditingCriteria(true)}
                    className="text-[11px] font-semibold text-[#6d25da] dark:text-[#c5a8f0] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                )}
              </div>
              {editingCriteria && permissions.canEditTask ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    aria-label="Edit acceptance criteria"
                    value={criteriaDraft}
                    onChange={(e) => setCriteriaDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        e.stopPropagation()
                        setCriteriaDraft(task.acceptanceCriteria)
                        setEditingCriteria(false)
                      }
                    }}
                    autoFocus
                    className="w-full px-3 py-2 text-xs resize-y"
                  />
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={saveCriteria}
                      className="px-3 py-1.5 rounded-lg bg-[#6d25da] text-white font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCriteriaDraft(task.acceptanceCriteria)
                        setEditingCriteria(false)
                      }}
                      className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => permissions.canEditTask && setEditingCriteria(true)}
                  className={`rounded-xl px-3.5 py-2.5 text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50/90 dark:bg-white/[0.03] leading-relaxed whitespace-pre-wrap ${
                    permissions.canEditTask
                      ? 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] cursor-text'
                      : ''
                  }`}
                >
                  {task.acceptanceCriteria || 'No acceptance criteria specified.'}
                </div>
              )}
            </div>

            {/* Child Subtasks Tree */}
            <div className="space-y-2.5 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Child Issues / Subtasks ({subtasksDone}/{subtasks.length})
                </span>
                {permissions.canCreateTask && (
                  <button
                    type="button"
                    onClick={() => setAddingSubtask((v) => !v)}
                    className="text-[11px] font-semibold text-[#6d25da] dark:text-[#c5a8f0] hover:underline cursor-pointer"
                  >
                    + Add subtask
                  </button>
                )}
              </div>

              {subtasks.length > 0 && (
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.07] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${subtaskPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    {subtaskPct}% Done
                  </span>
                </div>
              )}

              {subtasks.length > 0 && (
                <div className="space-y-1.5">
                  {subtasks.map((sub) => {
                    const isDone = sub.status === 'done'
                    return (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50/90 dark:bg-white/[0.03] hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] transition text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            aria-label={`Mark ${sub.code} as ${isDone ? 'active' : 'done'}`}
                            checked={isDone}
                            disabled={!permissions.canChangeTaskStatus}
                            onChange={() =>
                              onUpdateTask(sub.id, { status: isDone ? 'active' : 'done' })
                            }
                            className="h-4 w-4 rounded cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => onSelectTask(sub.id)}
                            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                          >
                            <span className="font-mono text-[11px] font-bold text-[#6d25da] dark:text-[#c5a8f0] shrink-0">
                              {sub.code}
                            </span>
                            <span
                              className={`font-medium truncate ${
                                isDone
                                  ? 'line-through text-zinc-400 dark:text-zinc-500'
                                  : 'text-zinc-800 dark:text-zinc-200'
                              }`}
                            >
                              {sub.title}
                            </span>
                          </button>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <PriorityBadge priority={sub.priority} compact />
                          <span className="text-[10.5px] capitalize px-2 py-0.5 rounded-full bg-white dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-300">
                            {sub.status}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {addingSubtask && (
                <form onSubmit={handleAddSubtaskSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Subtask title"
                    autoFocus
                    placeholder="Subtask title..."
                    value={subtaskTitle}
                    onChange={(e) => setSubtaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        e.stopPropagation()
                        setAddingSubtask(false)
                        setSubtaskTitle('')
                      }
                    }}
                    className="flex-1 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!subtaskTitle.trim()}
                    className="px-3 py-1.5 rounded-lg bg-[#6d25da] text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingSubtask(false)
                      setSubtaskTitle('')
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/[0.07] text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>

            {/* Linked Evidence (PRs/Commits) & Attachments */}
            <div className="space-y-2.5 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Linked Evidence &amp; Attachments ({linkedEvidence.length + task.attachments.length})
              </div>

              {linkedEvidence.length > 0 && (
                <div className="space-y-1.5">
                  {linkedEvidence.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08] border border-emerald-500/20 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {ev.summaryTitle}
                        </div>
                        <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400 font-mono">
                          {ev.sourceType.replace(/_/g, ' ')} · {ev.externalId} · {ev.actorName}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                        {Math.round(ev.linkConfidence * 100)}% verified
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {task.attachments.length > 0 && (
                <div className="space-y-1.5">
                  {task.attachments.map((att) => (
                    <div
                      key={att}
                      className="flex items-center justify-between gap-2 text-xs font-mono px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-white/[0.04] text-zinc-700 dark:text-zinc-300"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <svg
                          aria-hidden="true"
                          className="w-3.5 h-3.5 text-zinc-400 shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                        </svg>
                        {att.startsWith('http://') || att.startsWith('https://') ? (
                          <a
                            href={att}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#6d25da] dark:text-[#c5a8f0] hover:underline truncate"
                          >
                            {att}
                          </a>
                        ) : (
                          <span className="truncate">{att}</span>
                        )}
                      </div>
                      {permissions.canEditTask && (
                        <button
                          type="button"
                          aria-label={`Remove attachment ${att}`}
                          title="Remove attachment"
                          onClick={() => onRemoveAttachment(task.id, att)}
                          className="h-6 w-6 shrink-0 rounded-md inline-flex items-center justify-center text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {permissions.canEditTask && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Attachment or reference URL"
                    placeholder="Paste GitHub PR, Figma, or spec URL..."
                    value={attachmentUrl}
                    onChange={(e) => setAttachmentUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && attachmentUrl.trim()) {
                        e.preventDefault()
                        onAddAttachment(task.id, attachmentUrl.trim())
                        setAttachmentUrl('')
                      }
                    }}
                    className="flex-1 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={!attachmentUrl.trim()}
                    onClick={() => {
                      if (!attachmentUrl.trim()) return
                      onAddAttachment(task.id, attachmentUrl.trim())
                      setAttachmentUrl('')
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] disabled:opacity-45 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    Attach
                  </button>
                </div>
              )}
            </div>

            {/* Activity Tabs: Comments / Work Logs / History */}
            <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Issue activity">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-2">
                  Activity
                </span>
                {(
                  [
                    ['comments', `Comments (${notes.length})`],
                    ['worklogs', `Work Logs (${entries.length})`],
                    ['history', `History (${taskAuditHistory.length})`],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={activityTab === tabId}
                    onClick={() => setActivityTab(tabId)}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold transition cursor-pointer ${
                      activityTab === tabId
                        ? 'bg-[#6d25da]/12 text-[#6d25da] dark:bg-[#6d25da]/25 dark:text-[#d8c4f8]'
                        : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {activityTab === 'comments' && (
                <div className="space-y-3">
                  <form onSubmit={handlePostComment} className="space-y-2">
                    <textarea
                      rows={2}
                      aria-label="Write a comment"
                      placeholder="Write a comment or update... (Ctrl/Cmd + Enter to post)"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          handlePostComment()
                        }
                      }}
                      className="w-full px-3 py-2 text-xs resize-y"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!commentText.trim()}
                        className="px-3.5 py-1.5 rounded-lg bg-[#6d25da] hover:bg-[#581eae] disabled:opacity-45 text-xs font-semibold text-white cursor-pointer"
                      >
                        Post Comment
                      </button>
                    </div>
                  </form>

                  {notes.length === 0 ? (
                    <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2">
                      No comments yet. Share context, review notes, or blockers.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {notes.map((note) => (
                        <div
                          key={note.id}
                          className="rounded-xl bg-zinc-50/90 dark:bg-white/[0.03] p-3 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <MemberAvatar name={note.authorName} id={note.authorId} size="xs" />
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {note.authorName}
                              </span>
                              <span className="text-[10.5px] text-zinc-400 font-mono">
                                {new Date(note.createdAt).toLocaleString()}
                              </span>
                            </div>
                            {(note.authorId === activeUser.id || permissions.canDeleteTask) && (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteNoteId(note.id)}
                                className="text-[10.5px] text-zinc-400 hover:text-rose-500 cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                          <p className="text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap pl-7 leading-relaxed">
                            {note.contentMarkdown}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activityTab === 'worklogs' && (
                <div className="space-y-2">
                  {entries.length === 0 ? (
                    <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2">
                      No developer sessions logged against this issue yet.
                    </p>
                  ) : (
                    entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-white/[0.03] text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MemberAvatar name={entry.developerName} id={entry.developerId} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-zinc-900 dark:text-white truncate">
                              {entry.developerName}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                              {entry.workDate} · {entry.startTime}–{entry.endTime} ·{' '}
                              <span className="capitalize">{entry.workMode}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-bold text-zinc-900 dark:text-white">
                            {formatDuration(entry.claimedMinutes)}
                          </div>
                          <div className="text-[10.5px] capitalize text-zinc-500 dark:text-zinc-400">
                            {entry.evidenceStatus.replace(/_/g, ' ')}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activityTab === 'history' && (
                <div className="space-y-1.5">
                  {taskAuditHistory.length === 0 ? (
                    <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2">
                      No recent audit events recorded for {task.code}.
                    </p>
                  ) : (
                    taskAuditHistory.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-white/[0.03] text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                            {log.actorName}
                          </span>{' '}
                          <span className="text-zinc-500 dark:text-zinc-400">{log.reason}</span>
                        </div>
                        <span className="font-mono text-[10.5px] text-zinc-400 shrink-0">
                          {new Date(log.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT PANE: Structured Properties Sidebar */}
          <div className="lg:col-span-4 bg-zinc-50/90 dark:bg-[#0e0e14] p-5 border-t lg:border-t-0 lg:border-l border-zinc-100 dark:border-white/[0.06] lg:overflow-y-auto space-y-5">
            {/* Primary Workflow Actions */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Select
                  aria-label="Issue status"
                  value={task.status}
                  disabled={!permissions.canChangeTaskStatus}
                  onChange={(e) =>
                    onUpdateTask(task.id, { status: e.target.value as TaskRecord['status'] })
                  }
                  className={`flex-1 font-semibold ${
                    !permissions.canChangeTaskStatus ? 'opacity-60 cursor-not-allowed' : ''
                  }`}
                >
                  {BOARD_COLUMNS.map((c) => (
                    <option key={c.status} value={c.status}>
                      {c.label}
                    </option>
                  ))}
                </Select>

                {permissions.canApproveTask && task.status === 'review' && (
                  <button
                    type="button"
                    onClick={() => onApproveTask(task)}
                    title="Verify acceptance criteria & mark Done"
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shrink-0 cursor-pointer"
                  >
                    ✓ Sign-off
                  </button>
                )}
              </div>

              {permissions.canTrackTimer && (
                <button
                  type="button"
                  onClick={() =>
                    onLaunchTimer(task.projectId, task.id, task.defaultWorkMode)
                  }
                  className="w-full py-2.5 rounded-xl bg-[#6d25da] hover:bg-[#581eae] text-xs font-semibold text-white shadow-sm shadow-[#6d25da]/25 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  {isTimerActive ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                      <span>Timer Running ({task.defaultWorkMode})</span>
                    </>
                  ) : (
                    <>
                      <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="6 4 20 12 6 20 6 4" />
                      </svg>
                      <span>Start Focus Timer ({task.defaultWorkMode})</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Time Tracking Card */}
            <div className="rounded-xl bg-white dark:bg-[#14141c] p-3.5 space-y-2 shadow-[0_1px_2px_rgba(15,5,31,0.04),0_0_0_1px_rgba(15,5,31,0.06)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.06)]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Time Tracking
                </span>
                <span
                  className={`font-mono font-semibold ${
                    isOverEstimate
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[#6d25da] dark:text-[#c5a8f0]'
                  }`}
                >
                  {progressPct}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-white/[0.07] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isOverEstimate
                      ? 'bg-rose-500'
                      : task.status === 'done'
                        ? 'bg-emerald-500'
                        : 'bg-[#6d25da]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-1 pt-1 text-[10.5px] font-mono">
                <div>
                  <div className="text-zinc-400">Logged</div>
                  <div className="font-bold text-zinc-900 dark:text-white">
                    {formatDuration(loggedMins)}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-400">Approved</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400">
                    {formatDuration(approvedMins)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-zinc-400">Remaining</div>
                  <div className="font-bold text-zinc-700 dark:text-zinc-300">
                    {formatDuration(remainingMins)}
                  </div>
                </div>
              </div>
            </div>

            {/* Details Properties */}
            <div className="space-y-3 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Details
              </div>

              {/* Priority */}
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-zinc-500 dark:text-zinc-400">Priority</span>
                <div className="col-span-3">
                  <Select
                    aria-label="Issue priority"
                    value={task.priority}
                    disabled={!permissions.canEditTask}
                    onChange={(e) =>
                      onUpdateTask(task.id, { priority: e.target.value as TaskRecord['priority'] })
                    }
                    className="w-full !py-1 !text-xs"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Sprint */}
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-zinc-500 dark:text-zinc-400">Sprint</span>
                <div className="col-span-3">
                  <Select
                    aria-label="Issue sprint"
                    value={task.sprintId ?? ''}
                    disabled={!permissions.canEditTask}
                    onChange={(e) =>
                      onUpdateTask(task.id, { sprintId: e.target.value || null })
                    }
                    className="w-full !py-1 !text-xs"
                  >
                    <option value="">Backlog (None)</option>
                    {projectSprints.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.status})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Parent / Epic */}
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-zinc-500 dark:text-zinc-400">Parent</span>
                <div className="col-span-3">
                  <Select
                    aria-label="Parent issue or epic"
                    value={task.parentTaskId ?? ''}
                    disabled={!permissions.canEditTask}
                    onChange={(e) =>
                      onUpdateTask(task.id, { parentTaskId: e.target.value || undefined })
                    }
                    className="w-full !py-1 !text-xs"
                  >
                    <option value="">None (Top-Level)</option>
                    {projectTasks
                      .filter((pt) => pt.id !== task.id && !pt.parentTaskId)
                      .map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.code} · {pt.title.slice(0, 22)}
                        </option>
                      ))}
                  </Select>
                </div>
              </div>

              {/* Estimate (supports both minutes and human formats like "2h", "1.5h", "90m") */}
              <div className="grid grid-cols-5 items-center gap-2">
                <label
                  htmlFor={estimateInputId}
                  className="col-span-2 text-zinc-500 dark:text-zinc-400"
                >
                  Estimate
                  <span className="block text-[10px] font-mono text-zinc-400">
                    {formatDuration(task.estimateMinutes)}
                  </span>
                </label>
                <div className="col-span-3">
                  <input
                    id={estimateInputId}
                    type="text"
                    disabled={!permissions.canEditTask}
                    placeholder="e.g. 2h or 90m"
                    value={
                      estimateDraft !== null
                        ? estimateDraft
                        : formatDuration(task.estimateMinutes)
                    }
                    onFocus={() => setEstimateDraft(formatDuration(task.estimateMinutes))}
                    onChange={(e) => setEstimateDraft(e.target.value)}
                    onBlur={commitEstimate}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        commitEstimate()
                        ;(e.target as HTMLInputElement).blur()
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        e.stopPropagation()
                        setEstimateDraft(null)
                        ;(e.target as HTMLInputElement).blur()
                      }
                    }}
                    className="w-full !py-1 !px-2.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-5 items-center gap-2">
                <label
                  htmlFor={pointsInputId}
                  className="col-span-2 text-zinc-500 dark:text-zinc-400"
                >
                  Story Points
                </label>
                <div className="col-span-3">
                  <input
                    id={pointsInputId}
                    type="number"
                    min={0}
                    max={100}
                    placeholder="-"
                    disabled={!permissions.canEditTask}
                    value={
                      storyPointsDraft !== null
                        ? storyPointsDraft
                        : task.storyPoints ?? ''
                    }
                    onFocus={() =>
                      setStoryPointsDraft(
                        task.storyPoints !== null && task.storyPoints !== undefined
                          ? String(task.storyPoints)
                          : ''
                      )
                    }
                    onChange={(e) => setStoryPointsDraft(e.target.value)}
                    onBlur={commitStoryPoints}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        commitStoryPoints()
                        ;(e.target as HTMLInputElement).blur()
                      }
                    }}
                    className="w-full !py-1 !px-2.5 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Work Mode */}
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-zinc-500 dark:text-zinc-400">Work Mode</span>
                <div className="col-span-3">
                  <Select
                    aria-label="Default work mode"
                    value={task.defaultWorkMode}
                    disabled={!permissions.canEditTask}
                    onChange={(e) =>
                      onUpdateTask(task.id, { defaultWorkMode: e.target.value as WorkMode })
                    }
                    className="w-full !py-1 !text-xs capitalize"
                  >
                    {WORK_MODE_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m.charAt(0).toUpperCase() + m.slice(1)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Due Date */}
              <div className="grid grid-cols-5 items-center gap-2">
                <label
                  htmlFor={dueDateInputId}
                  className="col-span-2 text-zinc-500 dark:text-zinc-400"
                >
                  Due Date
                  {overdue && (
                    <span className="block text-[10px] font-semibold text-rose-500">Overdue</span>
                  )}
                </label>
                <div className="col-span-3">
                  <input
                    id={dueDateInputId}
                    type="date"
                    disabled={!permissions.canEditTask}
                    value={task.dueDate || ''}
                    onChange={(e) => onUpdateTask(task.id, { dueDate: e.target.value })}
                    className="w-full !py-1 !px-2.5 text-xs"
                  />
                </div>
              </div>

              {/* Billable */}
              <div className="grid grid-cols-5 items-center gap-2">
                <span className="col-span-2 text-zinc-500 dark:text-zinc-400">Billing</span>
                <div className="col-span-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!permissions.canEditTask}
                      checked={task.isBillable}
                      onChange={(e) =>
                        onUpdateTask(task.id, { isBillable: e.target.checked })
                      }
                    />
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {task.isBillable ? 'Billable' : 'Non-Billable'}
                    </span>
                  </label>
                </div>
              </div>

              {/* Labels */}
              <div className="pt-2 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-2">
                <div className="text-zinc-500 dark:text-zinc-400 font-medium">Labels</div>
                <div className="flex flex-wrap gap-1.5">
                  {labels.map((lbl) => (
                    <span
                      key={lbl}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#f4effc] text-[#581eae] dark:bg-[#6d25da]/22 dark:text-[#d8c4f8]"
                    >
                      <span>{lbl}</span>
                      {permissions.canEditTask && (
                        <button
                          type="button"
                          aria-label={`Remove label ${lbl}`}
                          onClick={() => removeLabel(lbl)}
                          className="h-4 w-4 rounded inline-flex items-center justify-center hover:text-rose-500 cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {permissions.canEditTask && (
                  <form onSubmit={handleAddLabel} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label="Add label"
                      placeholder="Add label..."
                      value={labelDraft}
                      onChange={(e) => setLabelDraft(e.target.value)}
                      className="flex-1 !py-1 !px-2 text-xs"
                    />
                    <button
                      type="submit"
                      aria-label="Add label"
                      className="px-2.5 py-1 rounded-lg bg-zinc-200/80 dark:bg-white/[0.08] text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      +
                    </button>
                  </form>
                )}
              </div>

              {/* Assignees */}
              <div className="pt-2 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-2">
                <div className="text-zinc-500 dark:text-zinc-400 font-medium">
                  Assignees
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeMembers.map((m) => {
                    const assigned = task.assignedMemberIds.includes(m.id)
                    if (!permissions.canAssignTask) {
                      if (!assigned) return null
                      return (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full text-[11px] font-medium bg-[#f4effc] dark:bg-[#6d25da]/20 text-[#581eae] dark:text-[#d8c4f8]"
                        >
                          <MemberAvatar name={m.name} id={m.id} size="xs" />
                          {m.name}
                        </span>
                      )
                    }
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={assigned}
                        onClick={() => toggleAssignee(m.id)}
                        className={`inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full text-[11px] font-medium transition cursor-pointer ${
                          assigned
                            ? 'bg-[#f4effc] dark:bg-[#6d25da]/22 text-[#581eae] dark:text-[#d8c4f8] ring-1 ring-[#6d25da]/25'
                            : 'bg-white dark:bg-white/[0.05] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <MemberAvatar name={m.name} id={m.id} size="xs" />
                        <span>{m.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Timestamps */}
              {(task.createdAt || task.updatedAt) && (
                <div className="pt-3 border-t border-zinc-200/70 dark:border-white/[0.06] text-[10.5px] text-zinc-400 space-y-0.5 font-mono">
                  {task.createdAt && <div>Created: {formatShortDate(task.createdAt)}</div>}
                  {task.updatedAt && <div>Updated: {formatShortDate(task.updatedAt)}</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      </AccessibleModal>

      {/* Delete Issue Confirmation */}
      <ConfirmDialog
        open={confirmDeleteIssue}
        title={`Delete ${task.code}?`}
        description={`Are you sure you want to delete "${task.title}"? If this issue has logged sessions or timesheets, you'll be prompted to safely archive it instead.`}
        confirmLabel="Delete Issue"
        cancelLabel="Cancel"
        tone="danger"
        busy={deleting}
        onConfirm={() => void executeDeleteTask()}
        onCancel={() => setConfirmDeleteIssue(false)}
      />

      {/* Delete Comment Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingDeleteNoteId)}
        title="Delete comment?"
        description="This comment will be permanently removed from the issue discussion."
        confirmLabel="Delete Comment"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteNoteId) {
            onDeleteNote(task.id, pendingDeleteNoteId)
          }
          setPendingDeleteNoteId(null)
        }}
        onCancel={() => setPendingDeleteNoteId(null)}
      />

      {/* Unsaved Drafts Confirmation */}
      <ConfirmDialog
        open={confirmDiscardEdits}
        title="Discard unsaved changes?"
        description="You have unsaved edits or an unposted comment on this issue. Closing now will discard them."
        confirmLabel="Discard"
        cancelLabel="Keep Editing"
        tone="warning"
        onConfirm={() => {
          setConfirmDiscardEdits(false)
          onClose()
        }}
        onCancel={() => setConfirmDiscardEdits(false)}
      />
    </>
  )
}
