import { useId, useMemo, useState } from 'react'
import type {
  ProjectRecord,
  SprintRecord,
  TaskIssueType,
  TaskRecord,
  WorkspaceMember,
} from '@/context/Phase1Store'
import type { WorkMode } from '@/types/domain.types'
import {
  BOARD_COLUMNS,
  formatDuration,
  generateNextTaskCode,
  getDefaultDueDate,
  ISSUE_TYPE_OPTIONS,
  parseEstimateInput,
  PRIORITY_OPTIONS,
  WORK_MODE_OPTIONS,
} from '../types'
import { MemberAvatar } from './StatusPriorityBadges'
import { Select } from '@/components/Select'
import { AccessibleModal, ConfirmDialog } from './AccessibleModal'

export function CreateIssueModal({
  open,
  project,
  allTasks,
  projectTasks,
  projectSprints,
  activeMembers,
  currentUserId,
  defaultStatus = 'backlog',
  defaultSprintId = null,
  defaultParentTaskId = '',
  onClose,
  onCreate,
}: {
  open: boolean
  project: ProjectRecord | undefined
  allTasks: TaskRecord[]
  projectTasks: TaskRecord[]
  projectSprints: SprintRecord[]
  activeMembers: WorkspaceMember[]
  currentUserId: string
  defaultStatus?: TaskRecord['status']
  defaultSprintId?: string | null
  defaultParentTaskId?: string
  onClose: () => void
  onCreate: (input: Omit<TaskRecord, 'id' | 'tenantId' | 'attachments'>) => void
}) {
  const [code, setCode] = useState(() => generateNextTaskCode(project, allTasks))
  const [issueType, setIssueType] = useState<TaskIssueType>(() =>
    defaultParentTaskId ? 'subtask' : 'task'
  )
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('')
  const [status, setStatus] = useState<TaskRecord['status']>(defaultStatus)
  const [priority, setPriority] = useState<TaskRecord['priority']>('medium')
  const [parentTaskId, setParentTaskId] = useState(defaultParentTaskId)
  const [sprintId, setSprintId] = useState<string>(defaultSprintId ?? '')
  const [estimateDraft, setEstimateDraft] = useState('2h')
  const [storyPoints, setStoryPoints] = useState<string>('')
  const [defaultWorkMode, setDefaultWorkMode] = useState<WorkMode>('coding')
  const [dueDate, setDueDate] = useState(() => getDefaultDueDate(7))
  const [isBillable, setIsBillable] = useState(true)
  const [labelsInput, setLabelsInput] = useState('')
  const [assignedMemberIds, setAssignedMemberIds] = useState<string[]>(() =>
    activeMembers.some((m) => m.id === currentUserId) ? [currentUserId] : []
  )
  const [showAdvanced, setShowAdvanced] = useState(Boolean(defaultParentTaskId))
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const titleId = useId()
  const summaryId = useId()
  const descId = useId()
  const typeId = useId()
  const priorityId = useId()
  const statusId = useId()
  const sprintIdInput = useId()
  const estimateId = useId()
  const keyId = useId()
  const parentId = useId()
  const modeId = useId()
  const pointsId = useId()
  const dueId = useId()
  const labelsId = useId()
  const criteriaId = useId()

  const existingCodesSet = useMemo(
    () => new Set(projectTasks.map((t) => t.code.trim().toUpperCase())),
    [projectTasks]
  )

  if (!open || !project) return null

  const normalizedCode = code.trim().toUpperCase()
  const isDuplicateCode = Boolean(normalizedCode && existingCodesSet.has(normalizedCode))
  const parsedEstimate = parseEstimateInput(estimateDraft)
  const isDirty = Boolean(
    title.trim() || description.trim() || acceptanceCriteria.trim() || labelsInput.trim()
  )

  function requestClose() {
    if (isDirty) {
      setConfirmDiscard(true)
    } else {
      onClose()
    }
  }

  function toggleMember(memberId: string) {
    setAssignedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    )
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!project) return
    if (!title.trim()) {
      setFormError('Please enter a short issue summary.')
      return
    }
    if (!normalizedCode) {
      setFormError('Issue Key is required.')
      setShowAdvanced(true)
      return
    }
    if (isDuplicateCode) {
      setFormError(`Issue Key "${normalizedCode}" already exists in ${project.name}.`)
      setShowAdvanced(true)
      return
    }
    const finalEstimate = parsedEstimate !== null ? Math.max(15, parsedEstimate) : 120

    const parsedLabels = Array.from(
      new Set(
        labelsInput
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean)
      )
    )
    const parsedPoints = storyPoints.trim() ? Number(storyPoints) : null

    onCreate({
      projectId: project.id,
      parentTaskId: parentTaskId || undefined,
      sprintId: sprintId || null,
      code: normalizedCode,
      title: title.trim(),
      description: description.trim(),
      acceptanceCriteria:
        acceptanceCriteria.trim() || '1. Implementation verified. 2. Code reviewed & tested.',
      issueType,
      status,
      priority,
      labels: parsedLabels,
      storyPoints: parsedPoints !== null && !Number.isNaN(parsedPoints) ? parsedPoints : null,
      estimateMinutes: finalEstimate,
      isBillable,
      defaultWorkMode,
      assignedMemberIds,
      dueDate,
    })

    onClose()
  }

  const parentCandidates = projectTasks.filter((t) => !t.parentTaskId)

  return (
    <>
      <AccessibleModal
        open={open}
        onClose={requestClose}
        ariaLabelledBy={titleId}
        panelClassName="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#13131b] shadow-(--dp-shadow-popover) overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 flex items-center justify-between border-b border-zinc-100 dark:border-white/[0.06] shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#6d25da]/12 text-[#6d25da] dark:bg-[#6d25da]/25 dark:text-[#c5a8f0]">
              {normalizedCode || project.code}
            </span>
            <h3 id={titleId} className="text-base font-bold text-zinc-900 dark:text-white">
              Create Issue
            </h3>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close create issue modal"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.07] dark:hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {formError}
            </div>
          )}

          {/* Core Field 1: Summary */}
          <div className="space-y-1">
            <label
              htmlFor={summaryId}
              className="block font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Summary *
            </label>
            <input
              id={summaryId}
              type="text"
              required
              autoFocus
              placeholder="Short, action-oriented issue summary..."
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                setFormError(null)
              }}
              className="w-full px-3 py-2 text-sm"
            />
          </div>

          {/* Core Field 2: Type, Priority, Status, Estimate */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label
                htmlFor={typeId}
                className="block font-semibold text-zinc-600 dark:text-zinc-400"
              >
                Issue Type
              </label>
              <Select
                id={typeId}
                value={issueType}
                onChange={(e) => setIssueType(e.target.value as TaskIssueType)}
                className="w-full"
              >
                {ISSUE_TYPE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={priorityId}
                className="block font-semibold text-zinc-600 dark:text-zinc-400"
              >
                Priority
              </label>
              <Select
                id={priorityId}
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskRecord['priority'])}
                className="w-full"
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={statusId}
                className="block font-semibold text-zinc-600 dark:text-zinc-400"
              >
                Status
              </label>
              <Select
                id={statusId}
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskRecord['status'])}
                className="w-full"
              >
                {BOARD_COLUMNS.map((c) => (
                  <option key={c.status} value={c.status}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor={estimateId}
                  className="block font-semibold text-zinc-600 dark:text-zinc-400"
                >
                  Estimate
                </label>
                {parsedEstimate !== null && (
                  <span className="font-mono text-[10px] text-zinc-400">
                    {formatDuration(Math.max(15, parsedEstimate))}
                  </span>
                )}
              </div>
              <input
                id={estimateId}
                type="text"
                placeholder="e.g. 2h or 90m"
                value={estimateDraft}
                onChange={(e) => setEstimateDraft(e.target.value)}
                className="w-full px-3 py-2 font-mono"
              />
            </div>
          </div>

          {/* Core Field 3: Description */}
          <div className="space-y-1">
            <label
              htmlFor={descId}
              className="block font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Description
            </label>
            <textarea
              id={descId}
              rows={3}
              placeholder="Technical context, reproduction steps, or implementation notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 resize-y"
            />
          </div>

          {/* Core Field 4: Sprint + Assignees */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
            <div className="space-y-1">
              <label
                htmlFor={sprintIdInput}
                className="block font-semibold text-zinc-600 dark:text-zinc-400"
              >
                Sprint
              </label>
              <Select
                id={sprintIdInput}
                value={sprintId}
                onChange={(e) => setSprintId(e.target.value)}
                className="w-full"
              >
                <option value="">Backlog (No Sprint)</option>
                {projectSprints
                  .filter((s) => s.status !== 'completed')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.status})
                    </option>
                  ))}
              </Select>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <span className="block font-semibold text-zinc-600 dark:text-zinc-400">
                Assignees
              </span>
              <div className="flex flex-wrap gap-1.5">
                {activeMembers.map((m) => {
                  const selected = assignedMemberIds.includes(m.id)
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleMember(m.id)}
                      className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                        selected
                          ? 'bg-[#6d25da]/14 text-[#581eae] dark:bg-[#6d25da]/25 dark:text-[#d8c4f8] ring-1 ring-[#6d25da]/30'
                          : 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      <MemberAvatar name={m.name} id={m.id} size="xs" />
                      <span>{m.name}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Progressive Disclosure: Secondary Planning & Metadata Fields */}
          <div className="rounded-xl border border-zinc-200/80 dark:border-white/[0.07] bg-zinc-50/70 dark:bg-white/[0.02]">
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
            >
              <span>
                More options{' '}
                <span className="font-normal text-zinc-400">
                  (Key, Due Date, Labels, Epic, Story Points, Billing)
                </span>
              </span>
              <svg
                aria-hidden="true"
                className={`w-4 h-4 text-zinc-400 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            {showAdvanced && (
              <div className="px-3.5 pb-3.5 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor={keyId}
                      className="block font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      Issue Key *
                    </label>
                    <input
                      id={keyId}
                      type="text"
                      required
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase())
                        setFormError(null)
                      }}
                      className={`w-full px-3 py-2 font-mono uppercase ${
                        isDuplicateCode ? '!border-rose-500 !ring-rose-500/30' : ''
                      }`}
                    />
                    {isDuplicateCode && (
                      <p className="text-[10.5px] text-rose-600 dark:text-rose-400">
                        Key already exists in this project.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={parentId}
                      className="block font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      Parent / Epic
                    </label>
                    <Select
                      id={parentId}
                      value={parentTaskId}
                      onChange={(e) => {
                        setParentTaskId(e.target.value)
                        if (e.target.value && issueType === 'task') {
                          setIssueType('subtask')
                        }
                      }}
                      className="w-full"
                    >
                      <option value="">Top-Level Issue</option>
                      {parentCandidates.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.code} · {pt.title.slice(0, 32)}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={modeId}
                      className="block font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      Default Work Mode
                    </label>
                    <Select
                      id={modeId}
                      value={defaultWorkMode}
                      onChange={(e) => setDefaultWorkMode(e.target.value as WorkMode)}
                      className="w-full capitalize"
                    >
                      {WORK_MODE_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m.charAt(0).toUpperCase() + m.slice(1)}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor={dueId}
                      className="block font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      Due Date
                    </label>
                    <input
                      id={dueId}
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full px-3 py-2"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={pointsId}
                      className="block font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      Story Points
                    </label>
                    <input
                      id={pointsId}
                      type="number"
                      min={0}
                      max={100}
                      placeholder="e.g. 3"
                      value={storyPoints}
                      onChange={(e) => setStoryPoints(e.target.value)}
                      className="w-full px-3 py-2 font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={labelsId}
                      className="block font-semibold text-zinc-600 dark:text-zinc-400"
                    >
                      Labels (comma-separated)
                    </label>
                    <input
                      id={labelsId}
                      type="text"
                      placeholder="api, frontend"
                      value={labelsInput}
                      onChange={(e) => setLabelsInput(e.target.value)}
                      className="w-full px-3 py-2"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={criteriaId}
                    className="block font-semibold text-zinc-600 dark:text-zinc-400"
                  >
                    Acceptance Criteria
                  </label>
                  <input
                    id={criteriaId}
                    type="text"
                    placeholder="Definition of done used during review & timesheet sign-off..."
                    value={acceptanceCriteria}
                    onChange={(e) => setAcceptanceCriteria(e.target.value)}
                    className="w-full px-3 py-2"
                  />
                </div>

                <label className="inline-flex items-center gap-2 pt-1 font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBillable}
                    onChange={(e) => setIsBillable(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span>Billable to Client</span>
                </label>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={requestClose}
              className="px-3.5 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isDuplicateCode}
              className="px-4 py-2 rounded-xl bg-[#6d25da] hover:bg-[#581eae] disabled:opacity-45 font-semibold text-white cursor-pointer"
            >
              Create Issue
            </button>
          </div>
        </form>
      </AccessibleModal>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard draft issue?"
        description="You have unsaved issue fields. Closing now will discard your draft."
        confirmLabel="Discard"
        cancelLabel="Keep Editing"
        tone="warning"
        onConfirm={() => {
          setConfirmDiscard(false)
          onClose()
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>
  )
}
