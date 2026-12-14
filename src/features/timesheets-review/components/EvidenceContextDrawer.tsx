import { useId } from 'react'
import type { TaskRecord, TimesheetLineItem } from '@/context/Phase1Store'
import type {
  ActivityRollupBucket,
  Phase2EvidenceArtifact,
  SessionAnnotationItem,
} from '@/context/Phase2Store'
import { AccessibleModal } from '@/features/projects-tasks/components/AccessibleModal'
import { SubRangeMiniBar } from './SubRangeClarificationBar'

function fmtDur(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const h = Math.floor(safe / 60)
  const m = safe % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

function fmtMinuteOfDay(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function EvidenceContextDrawer({
  line,
  task,
  projectName,
  taskTotalLoggedMins,
  artifacts,
  rollups,
  annotations,
  isFinance,
  onClose,
}: {
  line: TimesheetLineItem | null
  task: TaskRecord | undefined
  projectName?: string
  taskTotalLoggedMins: number
  artifacts: Phase2EvidenceArtifact[]
  rollups: ActivityRollupBucket[]
  annotations: SessionAnnotationItem[]
  isFinance: boolean
  onClose: () => void
}) {
  const titleId = useId()
  if (!line) return null

  const linkedArtifacts = artifacts.filter(
    (a) =>
      a.taskId === line.taskId ||
      a.taskCode.toUpperCase() === line.taskCode.toUpperCase()
  )
  const dayRollups = rollups.filter(
    (r) => r.workDate === line.workDate && r.taskId === line.taskId
  )
  const dayAnnotations = annotations.filter(
    (a) => a.workDate === line.workDate && a.taskId === line.taskId
  )

  const estMins = task?.estimateMinutes ?? 0
  const budgetPct = estMins > 0 ? Math.round((taskTotalLoggedMins / estMins) * 100) : 0
  const overBudget = estMins > 0 && taskTotalLoggedMins > estMins

  return (
    <AccessibleModal
      open={Boolean(line)}
      onClose={onClose}
      ariaLabelledBy={titleId}
      zIndexClass="z-50"
      panelClassName="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#12121a] shadow-(--dp-shadow-popover) overflow-hidden max-h-[88vh] flex flex-col"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-zinc-100 dark:border-white/[0.06] flex items-start justify-between gap-3 shrink-0">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#6d25da]/12 text-[#6d25da] dark:bg-[#6d25da]/25 dark:text-[#c5a8f0]">
              {line.taskCode}
            </span>
            {projectName && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {projectName}
              </span>
            )}
          </div>
          <h3 id={titleId} className="text-base font-bold text-zinc-900 dark:text-white leading-snug">
            {line.taskTitle}
          </h3>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
            {line.developerName} · {line.workDate} · {line.startTime}–{line.endTime} ·{' '}
            <span className="capitalize">{line.workMode}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close evidence and context panel"
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-white/[0.07] dark:hover:text-white cursor-pointer shrink-0"
        >
          ✕
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-5 overflow-y-auto space-y-5 text-xs">
        {/* Task Budget & Acceptance Criteria */}
        {task && (
          <div className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Task Budget &amp; Acceptance Criteria
              </span>
              {estMins > 0 && (
                <span
                  className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    overBudget
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : budgetPct >= 90
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {fmtDur(taskTotalLoggedMins)} / {fmtDur(estMins)} ({budgetPct}%)
                </span>
              )}
            </div>

            {estMins > 0 && (
              <div className="h-1.5 w-full rounded-full bg-zinc-200/70 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    overBudget ? 'bg-rose-500' : budgetPct >= 90 ? 'bg-amber-500' : 'bg-[#6d25da]'
                  }`}
                  style={{ width: `${Math.min(100, budgetPct)}%` }}
                />
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-400">
                Acceptance Criteria
              </div>
              <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                {task.acceptanceCriteria || 'No acceptance criteria specified.'}
              </p>
            </div>
          </div>
        )}

        {/* Linked Git / IDE / CI Evidence Artifacts */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Linked Work Evidence ({linkedArtifacts.length})
          </div>
          {linkedArtifacts.length === 0 ? (
            <div className="rounded-xl bg-zinc-50 dark:bg-white/[0.025] p-3.5 text-zinc-400">
              No external Git/IDE artifacts linked to {line.taskCode} yet. Deep work and local debugging remain valid with developer notes.
            </div>
          ) : (
            <div className="space-y-2">
              {linkedArtifacts.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl bg-emerald-500/[0.06] dark:bg-emerald-500/[0.09] border border-emerald-500/20 px-3.5 py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {ev.summaryTitle}
                    </div>
                    <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      {ev.workDate} · {fmtMinuteOfDay(ev.minuteOfDay)} ·{' '}
                      {ev.sourceType.replace(/_/g, ' ')} · {ev.externalId} · {ev.actorName}
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    {Math.round(ev.linkConfidence * 100)}% match
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Observed Rollups & Developer Annotations (hidden for Finance role) */}
        {!isFinance && (dayRollups.length > 0 || dayAnnotations.length > 0) && (
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Session Activity Signals ({dayRollups.length} segment(s))
            </div>
            <div className="space-y-1.5">
              {dayRollups.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 ${
                    r.isObservationGap
                      ? 'bg-amber-500/[0.08] text-amber-800 dark:text-amber-200'
                      : 'bg-zinc-50 dark:bg-white/[0.03] text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold shrink-0">
                      {fmtMinuteOfDay(r.startMinuteOfDay)}–{fmtMinuteOfDay(r.endMinuteOfDay)}
                    </span>
                    <span className="capitalize truncate">
                      {r.isObservationGap
                        ? `Quiet gap${r.reconciliationChoice ? ` (${r.reconciliationChoice})` : ''}`
                        : `${r.appCategory} · ${r.workMode}`}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] shrink-0">{r.durationMinutes}m</span>
                </div>
              ))}
              {dayAnnotations.map((ann) => (
                <div
                  key={ann.id}
                  className="rounded-xl bg-[#6d25da]/[0.06] dark:bg-[#6d25da]/15 px-3 py-2 space-y-0.5"
                >
                  <div className="font-semibold text-[#581eae] dark:text-[#d8c4f8]">
                    {ann.title} ({fmtMinuteOfDay(ann.startMinuteOfDay)}–{fmtMinuteOfDay(ann.endMinuteOfDay)})
                  </div>
                  <p className="text-zinc-600 dark:text-zinc-300">{ann.contentMarkdown}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sub-Range Clarifications Summary */}
        {(line.clarificationRanges?.length ?? 0) > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Sub-Range Clarifications ({line.clarificationRanges!.length})
            </div>
            <SubRangeMiniBar
              startTime={line.startTime}
              endTime={line.endTime}
              ranges={line.clarificationRanges!}
            />
            <div className="space-y-2">
              {line.clarificationRanges!.map((cr) => (
                <div
                  key={cr.id}
                  className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                      {cr.startTime}–{cr.endTime} ({cr.durationMinutes}m)
                    </span>
                    <span className="text-[10.5px] font-semibold uppercase px-2 py-0.5 rounded-full bg-zinc-200/70 dark:bg-white/10 text-zinc-700 dark:text-zinc-300">
                      {cr.status}
                    </span>
                  </div>
                  <p className="text-zinc-700 dark:text-zinc-300">
                    <strong>{cr.requestedBy}:</strong> {cr.question}
                  </p>
                  {cr.response && (
                    <p className="text-[#581eae] dark:text-[#d8c4f8]">
                      <strong>{cr.respondedBy ?? line.developerName}:</strong> {cr.response}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Chronological Audit Timeline */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Chronological Review &amp; Audit Log ({line.disputeMessages.length})
          </div>
          {line.disputeMessages.length === 0 ? (
            <p className="text-zinc-400">No review decisions or comments logged yet.</p>
          ) : (
            <ol className="relative border-l border-zinc-200 dark:border-white/10 ml-2 pl-4 space-y-3">
              {line.disputeMessages.map((msg, idx) => (
                <li key={idx} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#6d25da] ring-2 ring-white dark:ring-[#12121a]" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-900 dark:text-white">
                      {msg.author}{' '}
                      <span className="font-normal text-zinc-400">
                        ({msg.role.replace(/_/g, ' ')})
                      </span>
                    </span>
                    <span className="font-mono text-[10.5px] text-zinc-400">{msg.timestamp}</span>
                  </div>
                  <p className="text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
                    {msg.text}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </AccessibleModal>
  )
}
