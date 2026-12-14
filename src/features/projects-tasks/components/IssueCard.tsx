import type { DraggableAttributes } from '@dnd-kit/core'
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { TaskRecord, WorkspaceMember } from '@/context/Phase1Store'
import type { WorkMode } from '@/types/domain.types'
import {
  formatDuration,
  formatShortDate,
  isTaskOverdue,
  type TaskTimeStats,
} from '../types'
import { IssueTypeBadge, MemberAvatar, PriorityBadge } from './StatusPriorityBadges'

export interface IssueCardProps {
  task: TaskRecord
  sortableId?: string
  parentTask?: TaskRecord | null
  subtaskCount: number
  subtaskDoneCount: number
  assignedMembers: WorkspaceMember[]
  stats?: TaskTimeStats
  canDrag: boolean
  canTrackTimer: boolean
  isTimerActive?: boolean
  onSelect: (taskId: string) => void
  onLaunchTimer: (projectId: string, taskId: string, mode: WorkMode) => void
  isDragOverlay?: boolean
  dragHandleAttributes?: DraggableAttributes
  dragHandleListeners?: SyntheticListenerMap
}

export function IssueCardContent({
  task,
  parentTask,
  subtaskCount,
  subtaskDoneCount,
  assignedMembers,
  stats,
  canDrag = false,
  canTrackTimer,
  isTimerActive = false,
  onSelect,
  onLaunchTimer,
  isDragOverlay = false,
  dragHandleAttributes,
  dragHandleListeners,
}: Omit<IssueCardProps, 'canDrag'> & { canDrag?: boolean }) {
  const loggedMins = stats?.loggedMinutes ?? 0
  const progressPct =
    task.estimateMinutes > 0
      ? Math.min(100, Math.round((loggedMins / task.estimateMinutes) * 100))
      : 0
  const isOverEstimate =
    task.estimateMinutes > 0 && loggedMins > task.estimateMinutes
  const overdue = isTaskOverdue(task)
  const commentCount =
    task.notes?.filter((n) => n.contentMarkdown.trim().length > 0).length ?? 0
  const labels = task.labels ?? []

  return (
    <article
      onClick={(e) => {
        // Ignore clicks originating from dedicated buttons inside the card
        if ((e.target as HTMLElement).closest('button')) return
        onSelect(task.id)
      }}
      className={`group rounded-xl bg-white dark:bg-[#14141b] p-3 space-y-2.5 transition-all duration-150 cursor-pointer ${
        isDragOverlay
          ? 'shadow-[0_18px_40px_-10px_rgba(109,37,218,0.28),0_0_0_1.5px_rgba(109,37,218,0.5)] rotate-[1deg] scale-[1.02]'
          : isTimerActive
            ? 'shadow-[0_4px_16px_-4px_rgba(109,37,218,0.25),0_0_0_1.5px_rgba(109,37,218,0.55)]'
            : 'shadow-[0_1px_2px_rgba(15,5,31,0.05),0_0_0_1px_rgba(15,5,31,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_2px_8px_-2px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.06)] hover:shadow-[0_6px_18px_-6px_rgba(109,37,218,0.16),0_0_0_1px_rgba(109,37,218,0.28)] hover:-translate-y-[1px]'
      }`}
    >
      {/* Row 1: Drag Handle + Type + Key + Priority & Story Points */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {canDrag && !isDragOverlay && (
            <button
              type="button"
              aria-label={`Drag ${task.code} to reorder or change status`}
              title="Drag to move"
              {...dragHandleAttributes}
              {...dragHandleListeners}
              onClick={(e) => e.stopPropagation()}
              className="p-1 -ml-1 rounded-md text-zinc-300 hover:text-zinc-600 hover:bg-zinc-100 dark:text-zinc-600 dark:hover:text-zinc-300 dark:hover:bg-white/[0.06] cursor-grab active:cursor-grabbing touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6d25da]"
            >
              <svg
                aria-hidden="true"
                className="w-3.5 h-3.5"
                viewBox="0 0 16 16"
                fill="currentColor"
              >
                <circle cx="5.5" cy="3.5" r="1.2" />
                <circle cx="10.5" cy="3.5" r="1.2" />
                <circle cx="5.5" cy="8" r="1.2" />
                <circle cx="10.5" cy="8" r="1.2" />
                <circle cx="5.5" cy="12.5" r="1.2" />
                <circle cx="10.5" cy="12.5" r="1.2" />
              </svg>
            </button>
          )}
          <IssueTypeBadge
            type={task.issueType ?? (task.parentTaskId ? 'subtask' : 'task')}
            size="xs"
          />
          <span className="font-mono text-[11px] font-bold text-[#6d25da] dark:text-[#c5a8f0] shrink-0">
            {task.code}
          </span>
          {parentTask && (
            <span
              title={`Parent: ${parentTask.code} ${parentTask.title}`}
              className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400 truncate max-w-[85px]"
            >
              ↳ {parentTask.code}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {task.storyPoints !== null && task.storyPoints !== undefined && (
            <span
              title={`${task.storyPoints} story points`}
              className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-zinc-100 dark:bg-white/[0.08] font-mono text-[10.5px] font-bold text-zinc-600 dark:text-zinc-300"
            >
              {task.storyPoints}
            </span>
          )}
          <PriorityBadge priority={task.priority} compact />
        </div>
      </div>

      {/* Row 2: Accessible Semantic Title Trigger */}
      <button
        type="button"
        onClick={() => onSelect(task.id)}
        className="block w-full text-left text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2 group-hover:text-[#6d25da] dark:group-hover:text-[#d8c4f8] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6d25da] rounded"
      >
        {task.title}
      </button>

      {/* Row 3: Labels (capped at 2 visible for visual clarity) */}
      {labels.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {labels.slice(0, 2).map((label) => (
            <span
              key={label}
              className="px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold bg-[#f4effc] text-[#581eae] dark:bg-[#6d25da]/20 dark:text-[#c5a8f0] truncate max-w-[110px]"
            >
              {label}
            </span>
          ))}
          {labels.length > 2 && (
            <span
              title={labels.slice(2).join(', ')}
              className="text-[10.5px] font-medium text-zinc-400"
            >
              +{labels.length - 2}
            </span>
          )}
        </div>
      )}

      {/* Row 4: Time Progress Strip */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span
            className={
              isOverEstimate
                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                : loggedMins > 0
                  ? 'text-zinc-700 dark:text-zinc-200 font-semibold'
                  : 'text-zinc-400 dark:text-zinc-500'
            }
          >
            {formatDuration(loggedMins)} logged
          </span>
          <span className="text-zinc-400 dark:text-zinc-500">
            Est. {formatDuration(task.estimateMinutes)}
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-white/[0.07] overflow-hidden">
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
      </div>

      {/* Row 5: Metadata SVG Chips + Assignees + Focus Timer */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11px] text-zinc-500 dark:text-zinc-400">
          {task.dueDate && (
            <span
              title={overdue ? `Overdue (due ${task.dueDate})` : `Due ${task.dueDate}`}
              className={`font-mono px-1.5 py-0.5 rounded ${
                overdue
                  ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 font-semibold'
                  : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {formatShortDate(task.dueDate)}
            </span>
          )}

          {subtaskCount > 0 && (
            <span
              title={`${subtaskDoneCount} of ${subtaskCount} subtasks completed`}
              className={`inline-flex items-center gap-0.5 font-mono ${
                subtaskDoneCount === subtaskCount
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : ''
              }`}
            >
              <svg
                aria-hidden="true"
                className="w-3 h-3"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>
                {subtaskDoneCount}/{subtaskCount}
              </span>
            </span>
          )}

          {commentCount > 0 && (
            <span
              title={`${commentCount} comment${commentCount === 1 ? '' : 's'}`}
              className="inline-flex items-center gap-0.5 font-mono"
            >
              <svg
                aria-hidden="true"
                className="w-3 h-3"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>{commentCount}</span>
            </span>
          )}

          {task.attachments.length > 0 && (
            <span
              title={`${task.attachments.length} attachment${task.attachments.length === 1 ? '' : 's'}`}
              className="inline-flex items-center gap-0.5 font-mono"
            >
              <svg
                aria-hidden="true"
                className="w-3 h-3"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
              <span>{task.attachments.length}</span>
            </span>
          )}

          {task.isBillable && (
            <span
              title="Billable task"
              className="font-mono text-emerald-600 dark:text-emerald-400 font-bold"
            >
              $
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {assignedMembers.length > 0 && (
            <div className="flex items-center -space-x-1.5">
              {assignedMembers.slice(0, 2).map((m) => (
                <MemberAvatar key={m.id} name={m.name} id={m.id} size="xs" ring />
              ))}
              {assignedMembers.length > 2 && (
                <span className="h-5 w-5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-[9.5px] font-bold text-zinc-700 dark:text-zinc-200 flex items-center justify-center ring-2 ring-white dark:ring-[#14141b]">
                  +{assignedMembers.length - 2}
                </span>
              )}
            </div>
          )}

          {canTrackTimer && (
            <button
              type="button"
              aria-label={
                isTimerActive
                  ? `Focus timer currently running on ${task.code}`
                  : `Start focus timer on ${task.code} (${task.defaultWorkMode})`
              }
              title={
                isTimerActive
                  ? `Timer running on ${task.code}`
                  : `Start focus timer (${task.defaultWorkMode})`
              }
              onClick={(e) => {
                e.stopPropagation()
                onLaunchTimer(task.projectId, task.id, task.defaultWorkMode)
              }}
              className={`h-7 min-w-7 px-2 rounded-lg inline-flex items-center justify-center gap-1 text-[10.5px] font-semibold transition active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6d25da] ${
                isTimerActive
                  ? 'bg-[#6d25da] text-white shadow-sm shadow-[#6d25da]/30'
                  : 'bg-[#6d25da]/10 hover:bg-[#6d25da] text-[#6d25da] hover:text-white dark:bg-[#6d25da]/25 dark:text-[#c5a8f0] dark:hover:bg-[#6d25da] dark:hover:text-white'
              }`}
            >
              {isTimerActive ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  <span>Live</span>
                </>
              ) : (
                <svg
                  aria-hidden="true"
                  className="w-3 h-3"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <polygon points="6 4 20 12 6 20 6 4" />
                </svg>
              )}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export function SortableIssueCard(props: IssueCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: props.sortableId ?? props.task.id,
    disabled: !props.canDrag,
    data: {
      type: 'task',
      taskId: props.task.id,
      task: props.task,
    },
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  }

  return (
    <div ref={setNodeRef} style={style}>
      <IssueCardContent
        {...props}
        dragHandleAttributes={attributes}
        dragHandleListeners={listeners}
      />
    </div>
  )
}
