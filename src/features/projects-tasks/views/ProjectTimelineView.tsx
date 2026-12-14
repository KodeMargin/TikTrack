import { useMemo, useState } from 'react'
import type { SprintRecord, TaskRecord } from '@/context/Phase1Store'
import {
  formatDuration,
  formatShortDate,
  isTaskOverdue,
  type TaskTimeStatsMap,
} from '../types'
import { IssueTypeBadge } from '../components/StatusPriorityBadges'

function parseDayMs(iso?: string | null): number | null {
  if (!iso) return null
  const t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(t) ? null : t
}

const DAY_MS = 86400000

type TimelineZoom = '4w' | '3m' | 'fit'

export function ProjectTimelineView({
  tasks,
  sprints,
  taskTimeStats,
  onSelectTask,
}: {
  tasks: TaskRecord[]
  sprints: SprintRecord[]
  taskTimeStats: TaskTimeStatsMap
  onSelectTask: (taskId: string) => void
}) {
  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10))
  const [zoom, setZoom] = useState<TimelineZoom>('4w')
  const [offsetDays, setOffsetDays] = useState(0)

  const sprintById = useMemo(
    () => new Map(sprints.map((s) => [s.id, s])),
    [sprints]
  )

  const { scheduledTasks, unscheduledTasks } = useMemo(() => {
    const scheduled: TaskRecord[] = []
    const unscheduled: TaskRecord[] = []
    for (const t of tasks) {
      const sprint = t.sprintId ? sprintById.get(t.sprintId) : null
      if (parseDayMs(t.dueDate) || parseDayMs(sprint?.endDate)) {
        scheduled.push(t)
      } else {
        unscheduled.push(t)
      }
    }
    scheduled.sort((a, b) =>
      (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99')
    )
    return { scheduledTasks: scheduled, unscheduledTasks: unscheduled }
  }, [tasks, sprintById])

  const { windowStartMs, windowEndMs, totalDays, tickLabels, todayPct, showTodayLine } =
    useMemo(() => {
      const todayMs = parseDayMs(todayIso) ?? 0
      let minMs: number
      let maxMs: number

      if (zoom === '4w') {
        minMs = todayMs + (offsetDays - 7) * DAY_MS
        maxMs = minMs + 28 * DAY_MS
      } else if (zoom === '3m') {
        minMs = todayMs + (offsetDays - 14) * DAY_MS
        maxMs = minMs + 90 * DAY_MS
      } else {
        const timestamps: number[] = [todayMs]
        for (const s of sprints) {
          const a = parseDayMs(s.startDate)
          const b = parseDayMs(s.endDate)
          if (a) timestamps.push(a)
          if (b) timestamps.push(b)
        }
        for (const t of scheduledTasks) {
          const due = parseDayMs(t.dueDate)
          if (due) {
            timestamps.push(due - 4 * DAY_MS)
            timestamps.push(due)
          }
        }
        minMs = Math.min(...timestamps) - 3 * DAY_MS
        maxMs = Math.max(...timestamps, minMs + 28 * DAY_MS) + 4 * DAY_MS
      }

      const days = Math.max(14, Math.ceil((maxMs - minMs) / DAY_MS))

      // Cap tick labels to at most 9 evenly spaced ticks so labels never overlap
      const desiredTicks = 8
      const stepDays = Math.max(1, Math.ceil(days / desiredTicks))
      const ticks: { label: string; pct: number }[] = []
      for (let d = 0; d <= days; d += stepDays) {
        const pct = (d / days) * 100
        if (pct > 96 && ticks.length > 0) continue
        const iso = new Date(minMs + d * DAY_MS).toISOString().slice(0, 10)
        ticks.push({ label: formatShortDate(iso), pct })
      }

      const rawTodayPct = ((todayMs - minMs) / (days * DAY_MS)) * 100
      const visibleToday = rawTodayPct >= 0 && rawTodayPct <= 100

      return {
        windowStartMs: minMs,
        windowEndMs: minMs + days * DAY_MS,
        totalDays: days,
        tickLabels: ticks,
        todayPct: Math.max(0, Math.min(100, rawTodayPct)),
        showTodayLine: visibleToday,
      }
    }, [scheduledTasks, sprints, todayIso, zoom, offsetDays])

  function rangeBarStyle(
    startMs: number,
    endMs: number
  ): { left: string; width: string; outOfRange: boolean } {
    if (endMs < windowStartMs || startMs > windowEndMs) {
      return { left: '0%', width: '0%', outOfRange: true }
    }
    const span = windowEndMs - windowStartMs
    const clampedStart = Math.max(windowStartMs, Math.min(windowEndMs, startMs))
    const clampedEnd = Math.max(clampedStart + DAY_MS, Math.min(windowEndMs, endMs))
    const leftPct = ((clampedStart - windowStartMs) / span) * 100
    const widthPct = Math.max(3, ((clampedEnd - clampedStart) / span) * 100)
    return {
      left: `${leftPct}%`,
      width: `${Math.min(100 - leftPct, widthPct)}%`,
      outOfRange: false,
    }
  }

  const panStep = zoom === '3m' ? 30 : 14

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white dark:bg-[#111117] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] overflow-hidden">
        {/* Header with Zoom & Pan Controls + Complete Legend */}
        <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
              Roadmap &amp; Schedule Timeline
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {sprints.length} sprint(s) · {scheduledTasks.length} scheduled issue(s) across{' '}
              {totalDays} days
              {unscheduledTasks.length > 0 ? ` · ${unscheduledTasks.length} unscheduled` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Zoom / Range Controls */}
            <div className="inline-flex items-center rounded-lg bg-zinc-100 dark:bg-white/[0.06] p-0.5 text-[11px] font-semibold">
              {(
                [
                  ['4w', '4 Weeks'],
                  ['3m', '3 Months'],
                  ['fit', 'Fit All'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setZoom(id)
                    if (id === 'fit') setOffsetDays(0)
                  }}
                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                    zoom === id
                      ? 'bg-white dark:bg-[#1b1b26] text-[#6d25da] dark:text-[#d8c4f8] shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {zoom !== 'fit' && (
              <div className="inline-flex items-center gap-1 text-[11px]">
                <button
                  type="button"
                  aria-label="Pan earlier"
                  onClick={() => setOffsetDays((d) => d - panStep)}
                  className="px-2 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => setOffsetDays(0)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Pan later"
                  onClick={() => setOffsetDays((d) => d + panStep)}
                  className="px-2 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  →
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Complete Legend Strip */}
        <div className="px-5 py-2 border-b border-zinc-100 dark:border-white/[0.05] bg-zinc-50/50 dark:bg-white/[0.015] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-zinc-300 dark:bg-zinc-600" /> To Do
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#6d25da]" /> Active
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" /> In Review
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Done
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" /> Overdue
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 bg-rose-500" /> Today ({formatShortDate(todayIso)})
          </span>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            {/* Date Axis Header */}
            <div className="grid grid-cols-12 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/90 dark:bg-white/[0.025] text-[10.5px] font-mono text-zinc-500 dark:text-zinc-400">
              <div className="col-span-4 sticky left-0 z-10 bg-zinc-50 dark:bg-[#15151e] px-4 py-2.5 font-sans font-bold uppercase tracking-wider border-r border-zinc-100 dark:border-white/[0.06]">
                Sprint / Issue
              </div>
              <div className="col-span-8 relative py-2.5 px-3">
                {tickLabels.map((t, idx) => (
                  <span
                    key={idx}
                    style={{ left: `${t.pct}%` }}
                    className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap ${
                      idx === 0 ? 'translate-x-2' : '-translate-x-1/2'
                    }`}
                  >
                    {t.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Timeline Rows */}
            <div className="divide-y divide-zinc-100 dark:divide-white/[0.05] relative">
              {/* Sprint Windows */}
              {sprints.map((sp) => {
                const sMs = parseDayMs(sp.startDate)
                const eMs = parseDayMs(sp.endDate)
                const hasDates = Boolean(sMs || eMs)
                const effStart = sMs ?? (eMs ? eMs - 14 * DAY_MS : windowStartMs)
                const effEnd = eMs ?? effStart + 14 * DAY_MS
                const bar = rangeBarStyle(effStart, effEnd)
                return (
                  <div
                    key={sp.id}
                    className="grid grid-cols-12 items-center bg-[#f6f4fc]/60 dark:bg-[#6d25da]/[0.06]"
                  >
                    <div className="col-span-4 sticky left-0 z-10 bg-[#f6f4fc] dark:bg-[#171426] border-r border-zinc-100 dark:border-white/[0.06] px-4 py-2.5 text-xs flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-bold text-[#581eae] dark:text-[#d8c4f8] truncate block">
                          {sp.name}
                        </span>
                        <span className="text-[10.5px] text-zinc-500 capitalize">
                          {sp.status} sprint
                        </span>
                      </div>
                      <span className="font-mono text-[10.5px] text-zinc-500 shrink-0">
                        {hasDates
                          ? `${formatShortDate(sp.startDate)} – ${formatShortDate(sp.endDate)}`
                          : 'No dates'}
                      </span>
                    </div>
                    <div className="col-span-8 relative h-10">
                      {showTodayLine && (
                        <div
                          style={{ left: `${todayPct}%` }}
                          className="absolute inset-y-0 w-px bg-rose-500/60 pointer-events-none"
                        />
                      )}
                      {hasDates && !bar.outOfRange ? (
                        <div
                          style={{ left: bar.left, width: bar.width }}
                          className="absolute top-2 bottom-2 rounded-lg bg-[#6d25da]/20 dark:bg-[#6d25da]/35 border border-[#6d25da]/45 flex items-center px-2 text-[10.5px] font-bold text-[#581eae] dark:text-[#e2d3f8] truncate"
                        >
                          {sp.name}
                        </div>
                      ) : (
                        <div className="h-full flex items-center px-3 text-[10.5px] text-zinc-400 italic">
                          {hasDates ? 'Outside visible date range' : 'No sprint dates set'}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}

              {/* Scheduled Task Bars */}
              {scheduledTasks.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-400">
                  No issues with due dates to display on the timeline.
                </div>
              ) : (
                scheduledTasks.map((task) => {
                  const sprint = task.sprintId ? sprintById.get(task.sprintId) : null
                  const dueMs = (parseDayMs(task.dueDate) ?? parseDayMs(sprint?.endDate))!
                  const estDays = Math.max(2, Math.ceil(task.estimateMinutes / 240))
                  const sprintStartMs = parseDayMs(sprint?.startDate)
                  const startMs = sprintStartMs
                    ? Math.min(sprintStartMs, dueMs - estDays * DAY_MS)
                    : dueMs - estDays * DAY_MS
                  const bar = rangeBarStyle(startMs, dueMs)
                  const overdue = isTaskOverdue(task)
                  const loggedMins = taskTimeStats.get(task.id)?.loggedMinutes ?? 0

                  const barColor = overdue
                    ? 'bg-rose-500 text-white'
                    : task.status === 'done'
                      ? 'bg-emerald-500 text-white'
                      : task.status === 'review'
                        ? 'bg-amber-500 text-white'
                        : task.status === 'active'
                          ? 'bg-[#6d25da] text-white'
                          : 'bg-zinc-300 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-100'

                  return (
                    <div
                      key={task.id}
                      className="grid grid-cols-12 items-center hover:bg-zinc-50 dark:hover:bg-white/[0.025] transition"
                    >
                      <div className="col-span-4 sticky left-0 z-10 bg-white dark:bg-[#111117] border-r border-zinc-100 dark:border-white/[0.06] px-4 py-2.5 flex items-center gap-2 text-xs min-w-0">
                        <IssueTypeBadge type={task.issueType ?? 'task'} size="xs" />
                        <span className="font-mono font-bold text-[#6d25da] dark:text-[#c5a8f0] shrink-0">
                          {task.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className="font-medium text-zinc-800 dark:text-zinc-200 hover:text-[#6d25da] dark:hover:text-[#d8c4f8] truncate text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6d25da] rounded"
                        >
                          {task.title}
                        </button>
                      </div>
                      <div
                        className="col-span-8 relative h-10 cursor-pointer"
                        onClick={() => onSelectTask(task.id)}
                      >
                        {showTodayLine && (
                          <div
                            style={{ left: `${todayPct}%` }}
                            className="absolute inset-y-0 w-px bg-rose-500/45 pointer-events-none"
                          />
                        )}
                        {!bar.outOfRange ? (
                          <div
                            style={{ left: bar.left, width: bar.width }}
                            title={`${task.code}: ${task.title} · Logged ${formatDuration(loggedMins)} / Est. ${formatDuration(task.estimateMinutes)}`}
                            className={`absolute top-2 bottom-2 rounded-lg px-2 flex items-center justify-between gap-1 text-[10.5px] font-semibold shadow-xs truncate ${barColor}`}
                          >
                            <span className="truncate">{task.code}</span>
                            <span className="font-mono opacity-85 shrink-0">
                              {formatShortDate(task.dueDate || sprint?.endDate)}
                            </span>
                          </div>
                        ) : (
                          <div className="h-full flex items-center px-3 text-[10.5px] text-zinc-400">
                            Due {formatShortDate(task.dueDate || sprint?.endDate)} (outside view)
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Unscheduled Issues Drawer (no fabricated dates!) */}
      {unscheduledTasks.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#111117] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Unscheduled Issues — No Due Date ({unscheduledTasks.length})
            </h4>
            <span className="text-[11px] text-zinc-400">
              Click an issue to set a due date
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {unscheduledTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTask(t.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-50 hover:bg-zinc-100 dark:bg-white/[0.03] dark:hover:bg-white/[0.07] text-xs transition cursor-pointer"
              >
                <IssueTypeBadge type={t.issueType ?? 'task'} size="xs" />
                <span className="font-mono font-bold text-[#6d25da] dark:text-[#c5a8f0]">
                  {t.code}
                </span>
                <span className="text-zinc-700 dark:text-zinc-200 truncate max-w-[200px]">
                  {t.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
