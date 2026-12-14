import { useId, useMemo, useState } from 'react'
import { notifyFeedback, notifyInfo } from '@/lib/notify'
import { usePhase1Store } from '@/context/Phase1Store'
import type { WorkMode } from '@/types/domain.types'
import { InfoTooltip } from '@/components/InfoTooltip'
import { ActiveRulesSummaryBanner } from '@/features/verification-ai/ActiveRulesSummaryBanner'
import { Select } from '@/components/Select'
import { ConfirmDialog } from '@/features/projects-tasks/components/AccessibleModal'

const WORK_MODE_DETAILS: {
  mode: WorkMode
  label: string
  deepWork: boolean
  description: string
}[] = [
  {
    mode: 'coding',
    label: 'Coding',
    deepWork: false,
    description: 'Active implementation linked to your assigned project and task.',
  },
  {
    mode: 'thinking',
    label: 'Thinking',
    deepWork: true,
    description: 'Declared deep reasoning or whiteboarding. Zero keyboard activity required.',
  },
  {
    mode: 'debugging',
    label: 'Debugging',
    deepWork: false,
    description: 'Root-cause investigation, stepping through debugger and test suites.',
  },
  {
    mode: 'research',
    label: 'Research',
    deepWork: true,
    description: 'Reading RFCs, specifications, or vendor docs without forced input.',
  },
  {
    mode: 'testing',
    label: 'Testing',
    deepWork: false,
    description: 'Writing and running automated test suites or QA checks.',
  },
  {
    mode: 'review',
    label: 'Code Review',
    deepWork: true,
    description: 'Reviewing pull requests, architecture docs, or security policies.',
  },
  {
    mode: 'meeting',
    label: 'Meeting / Pair',
    deepWork: true,
    description: 'Collaborative session or client sync where another person may type.',
  },
  {
    mode: 'design',
    label: 'System Design',
    deepWork: true,
    description: 'Schema design, wireframing, or technical specification writing.',
  },
]

function formatSecondsHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':')
}

function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const h = Math.floor(safe / 60)
  const m = safe % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatHmFromDate(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function parseHmToMinutes(hm: string): number | null {
  const match = hm.match(/^(\d{2}):(\d{2})$/)
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return h * 60 + m
}

function minutesToHm(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function getDefaultTimeWindow(durationMins: number): {
  date: string
  start: string
  end: string
} {
  const now = new Date()
  const endMins = Math.max(durationMins, now.getHours() * 60 + now.getMinutes())
  const startMins = Math.max(0, endMins - durationMins)
  return {
    date: getLocalIsoDate(now),
    start: minutesToHm(startMins),
    end: minutesToHm(Math.max(startMins + 1, endMins)),
  }
}

interface SessionOverrides {
  date?: string
  start?: string
  end?: string
  elapsedMins?: number
  breakMins?: number
}

interface PendingTaskSwitch {
  projectId: string
  taskId: string
  workMode: WorkMode
  targetLabel: string
  autoStart?: boolean
}

export function WorkSessionTimerView() {
  const {
    activeTenant,
    activeUser,
    acknowledgeCurrentPolicy,
    projects,
    tasks,
    timer,
    setTimerTaskAndMode,
    setTimerSessionNote,
    transitionTimer,
    toggleOfflineMode,
    resetTimerClock,
    completeAndRecordSession,
    addManualTimeEntry,
    timesheetLines,
    hasPermission,
  } = usePhase1Store()

  // Initial local defaults (computed once on mount using today's date, never hardcoded)
  const [idleDefaults, setIdleDefaults] = useState(() => getDefaultTimeWindow(30))
  const [sessionOverrides, setSessionOverrides] = useState<SessionOverrides | null>(null)

  // Manual time entry state (independent project & task selection, today's date)
  const [manualProjectId, setManualProjectId] = useState<string | null>(null)
  const [manualTaskId, setManualTaskId] = useState<string | null>(null)
  const [manualDate, setManualDate] = useState(() => getLocalIsoDate())
  const [manualStart, setManualStart] = useState(() => getDefaultTimeWindow(60).start)
  const [manualEnd, setManualEnd] = useState(() => getDefaultTimeWindow(60).end)
  const [manualDuration, setManualDuration] = useState(60)
  const [manualMode, setManualMode] = useState<WorkMode>('thinking')
  const [manualReason, setManualReason] = useState('')
  const [manualNote, setManualNote] = useState('')

  // Safety confirmation dialogs
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false)
  const [pendingSwitch, setPendingSwitch] = useState<PendingTaskSwitch | null>(null)

  // Accessible form IDs
  const liveProjectSelectId = useId()
  const liveTaskSelectId = useId()
  const sessionDateId = useId()
  const sessionStartId = useId()
  const sessionEndId = useId()
  const sessionElapsedId = useId()
  const sessionBreakId = useId()
  const sessionNoteId = useId()
  const manualProjectSelectId = useId()
  const manualTaskSelectId = useId()
  const manualDateId = useId()
  const manualModeId = useId()
  const manualStartId = useId()
  const manualEndId = useId()
  const manualDurationId = useId()
  const manualReasonId = useId()
  const manualNoteId = useId()

  const canTrackTimer = hasPermission('timer:start_stop')
  const policyPending = activeUser.consentedPolicyVersion !== activeTenant.policyVersion

  const canViewTeamSessions =
    activeUser.role === 'super_admin' ||
    activeUser.role === 'tenant_owner' ||
    hasPermission('timer:view_team') ||
    hasPermission('timesheet:view_team')

  const scopedLogs = useMemo(() => {
    return canViewTeamSessions
      ? timesheetLines
      : timesheetLines.filter((l) => l.developerId === activeUser.id)
  }, [canViewTeamSessions, timesheetLines, activeUser.id])

  const recentLogs = useMemo(() => scopedLogs.slice(0, 6), [scopedLogs])

  // Exclude archived tasks from active tracking pickers
  const activeTasks = useMemo(() => tasks.filter((t) => !t.isArchived), [tasks])

  const activeProjectId = projects.some((p) => p.id === timer.projectId)
    ? timer.projectId
    : (projects[0]?.id ?? '')
  const projectTasks = useMemo(
    () => activeTasks.filter((t) => t.projectId === activeProjectId),
    [activeTasks, activeProjectId]
  )
  const currentTask = projectTasks.find((t) => t.id === timer.taskId) ?? projectTasks[0]
  const currentModeInfo =
    WORK_MODE_DETAILS.find((m) => m.mode === timer.workMode) ??
    WORK_MODE_DETAILS[0]

  // Independent Manual Entry project/task resolution
  const effManualProjectId =
    manualProjectId && projects.some((p) => p.id === manualProjectId)
      ? manualProjectId
      : activeProjectId
  const manualProjectTasks = useMemo(
    () => activeTasks.filter((t) => t.projectId === effManualProjectId),
    [activeTasks, effManualProjectId]
  )
  const manualTask =
    manualProjectTasks.find((t) => t.id === manualTaskId) ?? manualProjectTasks[0]

  // Derive live session form values directly from active timer unless user overrides
  const hasLiveElapsed = timer.elapsedSeconds > 0 || timer.breakSeconds > 0
  const isTimerActiveSession =
    hasLiveElapsed || timer.lifecycle === 'running' || timer.lifecycle === 'on_break'

  const liveDerived = useMemo(() => {
    const breakMins = Math.floor(timer.breakSeconds / 60)
    const activeWorkMins =
      timer.elapsedSeconds > 0 ? Math.max(1, Math.round(timer.elapsedSeconds / 60)) : 0
    const totalWallMins = activeWorkMins + breakMins

    if (!hasLiveElapsed) {
      return {
        date: idleDefaults.date,
        start: idleDefaults.start,
        end: idleDefaults.end,
        elapsedMins: 30,
        breakMins: 0,
      }
    }

    const parsedStart = new Date(timer.startedAtIso)
    const validStart = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart
    const startMins = validStart.getHours() * 60 + validStart.getMinutes()
    const endMins = Math.min(23 * 60 + 59, startMins + Math.max(1, totalWallMins))

    return {
      date: getLocalIsoDate(validStart),
      start: formatHmFromDate(validStart),
      end: minutesToHm(endMins),
      elapsedMins: Math.max(1, totalWallMins),
      breakMins,
    }
  }, [
    hasLiveElapsed,
    timer.elapsedSeconds,
    timer.breakSeconds,
    timer.startedAtIso,
    idleDefaults,
  ])

  const sessionDate = sessionOverrides?.date ?? liveDerived.date
  const startTime = sessionOverrides?.start ?? liveDerived.start
  const endTime = sessionOverrides?.end ?? liveDerived.end
  const durationMinutes = sessionOverrides?.elapsedMins ?? liveDerived.elapsedMins
  const breakMinutes = sessionOverrides?.breakMins ?? liveDerived.breakMins

  const sessionTimeInvalid = Boolean(startTime && endTime && endTime <= startTime)
  const netClaimedMins = Math.max(0, durationMinutes - breakMinutes)
  const liveBreakMins = Math.floor(timer.breakSeconds / 60)
  const breakDiffersFromLive =
    hasLiveElapsed &&
    sessionOverrides?.breakMins !== undefined &&
    sessionOverrides.breakMins !== liveBreakMins

  const manualTimeInvalid = Boolean(manualStart && manualEnd && manualEnd <= manualStart)
  const manualReasonLen = manualReason.trim().length
  const manualReasonTooShort = manualReasonLen > 0 && manualReasonLen < 10

  // Bi-directional Start/End <-> Duration handlers for Live Session form
  function handleSessionStartChange(nextStart: string) {
    const s = parseHmToMinutes(nextStart)
    const e = parseHmToMinutes(endTime)
    const nextElapsed = s !== null && e !== null && e > s ? e - s : durationMinutes
    setSessionOverrides((prev) => ({
      ...prev,
      start: nextStart,
      elapsedMins: nextElapsed,
    }))
  }

  function handleSessionEndChange(nextEnd: string) {
    const s = parseHmToMinutes(startTime)
    const e = parseHmToMinutes(nextEnd)
    const nextElapsed = s !== null && e !== null && e > s ? e - s : durationMinutes
    setSessionOverrides((prev) => ({
      ...prev,
      end: nextEnd,
      elapsedMins: nextElapsed,
    }))
  }

  function handleSessionElapsedChange(nextVal: string) {
    const parsed = Math.max(0, Math.min(720, Number(nextVal) || 0))
    const s = parseHmToMinutes(startTime)
    const nextEnd = s !== null && parsed > 0 ? minutesToHm(s + parsed) : endTime
    setSessionOverrides((prev) => ({
      ...prev,
      elapsedMins: parsed,
      end: nextEnd,
    }))
  }

  // Bi-directional Start/End <-> Duration handlers for Manual Time Entry form
  function handleManualStartChange(nextStart: string) {
    setManualStart(nextStart)
    const s = parseHmToMinutes(nextStart)
    const e = parseHmToMinutes(manualEnd)
    if (s !== null && e !== null && e > s) {
      setManualDuration(e - s)
    }
  }

  function handleManualEndChange(nextEnd: string) {
    setManualEnd(nextEnd)
    const s = parseHmToMinutes(manualStart)
    const e = parseHmToMinutes(nextEnd)
    if (s !== null && e !== null && e > s) {
      setManualDuration(e - s)
    }
  }

  function handleManualDurationChange(nextVal: string) {
    const parsed = Math.max(0, Math.min(720, Number(nextVal) || 0))
    setManualDuration(parsed)
    const s = parseHmToMinutes(manualStart)
    if (s !== null && parsed > 0) {
      setManualEnd(minutesToHm(s + parsed))
    }
  }

  // Safe Project/Task switching with confirmation when a timer session is already underway
  function requestTaskSwitch(next: PendingTaskSwitch) {
    const sameTask =
      next.projectId === activeProjectId && next.taskId === (currentTask?.id ?? '')
    if (!sameTask && isTimerActiveSession) {
      setPendingSwitch(next)
      return
    }
    setTimerTaskAndMode(next.projectId, next.taskId, next.workMode)
    if (next.autoStart) {
      transitionTimer('running')
    }
  }

  function confirmTaskSwitch() {
    if (!pendingSwitch) return
    setTimerTaskAndMode(
      pendingSwitch.projectId,
      pendingSwitch.taskId,
      pendingSwitch.workMode
    )
    if (pendingSwitch.autoStart) {
      transitionTimer('running')
    }
    notifyInfo(`Active timer reassigned to ${pendingSwitch.targetLabel}.`)
    setPendingSwitch(null)
  }

  function handleCompleteSession() {
    if (!currentTask) {
      notifyFeedback({
        ok: false,
        text: 'Select or create an active task before logging a session.',
      })
      return
    }
    const res = completeAndRecordSession(
      durationMinutes,
      startTime,
      endTime,
      sessionDate,
      breakMinutes
    )
    notifyFeedback({ ok: res.ok, text: res.message })
    if (res.ok) {
      setSessionOverrides(null)
      setIdleDefaults(getDefaultTimeWindow(30))
    }
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!manualTask) {
      notifyFeedback({
        ok: false,
        text: 'Select an active project and task before submitting manual time.',
      })
      return
    }
    const res = addManualTimeEntry({
      projectId: manualTask.projectId,
      taskId: manualTask.id,
      workDate: manualDate,
      startTime: manualStart,
      endTime: manualEnd,
      durationMinutes: manualDuration,
      workMode: manualMode,
      manualReason,
      developerNote: manualNote,
    })
    notifyFeedback({ ok: res.ok, text: res.message })
    if (res.ok) {
      setManualReason('')
      setManualNote('')
      const nextWin = getDefaultTimeWindow(60)
      setManualDate(nextWin.date)
      setManualStart(nextWin.start)
      setManualEnd(nextWin.end)
      setManualDuration(60)
    }
  }

  const lifecyclePill =
    timer.lifecycle === 'running'
      ? {
          label: `Recording · ${currentModeInfo.label}`,
          dot: 'dp-beacon text-[#8b51e1] bg-[#8b51e1]',
          cls: 'bg-[#6d25da]/10 text-[#581eae] dark:bg-[#6d25da]/25 dark:text-[#d8c4f8] ring-1 ring-[#6d25da]/25',
        }
      : timer.lifecycle === 'on_break'
        ? {
            label: 'On Break (Excluded)',
            dot: 'bg-amber-500',
            cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/20',
          }
        : timer.elapsedSeconds > 0
          ? {
              label: 'Paused · Zero Collection',
              dot: 'bg-amber-500',
              cls: 'bg-zinc-100 text-zinc-700 dark:bg-white/[0.07] dark:text-zinc-200',
            }
          : {
              label: 'Ready to Track',
              dot: 'bg-zinc-400',
              cls: 'bg-zinc-100 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300',
            }

  const canPause =
    canTrackTimer && (timer.lifecycle === 'running' || timer.lifecycle === 'on_break')
  const canTakeBreak =
    canTrackTimer &&
    timer.lifecycle !== 'on_break' &&
    (timer.lifecycle === 'running' || timer.elapsedSeconds > 0)
  const canLogSession =
    canTrackTimer &&
    Boolean(currentTask) &&
    !policyPending &&
    !sessionTimeInvalid &&
    netClaimedMins > 0

  return (
    <div className="space-y-6">
      {/* Live Screen-Reader Status Region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        Focus timer status: {lifecyclePill.label}
      </div>

      {/* Top Policy Consent Alert — shown upfront BEFORE user tracks or tries to log */}
      {policyPending && (
        <div
          role="region"
          aria-label="Tracking policy consent required"
          className="rounded-2xl border border-[#6d25da]/30 bg-[#6d25da]/[0.07] dark:bg-[#6d25da]/[0.15] px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs"
        >
          <div className="space-y-1 max-w-2xl">
            <div className="font-bold text-[#581eae] dark:text-[#d8c4f8] flex items-center gap-2">
              <span>Tracking Policy Acknowledgment Required ({activeTenant.policyVersion})</span>
            </div>
            <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
              Before logging sessions, please acknowledge your workspace's active tracking policy. TikTrack records coarse session time, work modes, and linked work context — never screenshots or raw keystrokes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              acknowledgeCurrentPolicy()
              notifyFeedback({
                ok: true,
                text: `Tracking policy ${activeTenant.policyVersion} acknowledged.`,
              })
            }}
            className="shrink-0 px-4 py-2 rounded-xl bg-[#6d25da] hover:bg-[#581eae] text-white font-semibold transition cursor-pointer shadow-sm shadow-[#6d25da]/25"
          >
            Acknowledge Policy
          </button>
        </div>
      )}

      {/* Crash Recovery Banner (Discard now requires confirmation) */}
      {timer.recoveredFromCrash && (
        <div className="dp-view-enter rounded-xl bg-[#6d25da]/10 ring-1 ring-[#6d25da]/25 px-4 py-3 text-xs text-[#581eae] dark:text-[#c5a8f0] flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Crash Recovery:</strong> Restored your in-progress session timer (
            <span className="font-mono font-semibold">{formatSecondsHms(timer.elapsedSeconds)}</span>) from local persistence.
          </span>
          <button
            type="button"
            onClick={() => setConfirmDiscardOpen(true)}
            className="underline font-semibold cursor-pointer"
          >
            Discard recovered session
          </button>
        </div>
      )}

      {/* Read-only RBAC Banner if user lacks timer:start_stop */}
      {!canTrackTimer && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          Your current role has view-only access to the Focus Timer. Contact a workspace admin for <code className="font-mono font-semibold">timer:start_stop</code> permission to track or log sessions.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Hero Focus Timer & Finish/Log Session */}
        <div className="lg:col-span-7 space-y-5">
          {/* Hero Live Timer Card */}
          <div className="rounded-2xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] shadow-[0_1px_2px_rgba(15,5,31,0.04),0_8px_24px_-10px_rgba(15,5,31,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_10px_28px_-10px_rgba(0,0,0,0.55)] overflow-hidden">
            {/* Top Status Bar */}
            <div className="px-5 py-3.5 bg-zinc-50/80 dark:bg-white/[0.025] border-b border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold ${lifecyclePill.cls}`}
              >
                <span className={`h-2 w-2 rounded-full ${lifecyclePill.dot}`} />
                {lifecyclePill.label}
              </span>

              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium ${
                    timer.isOfflineQueueActive
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/30'
                      : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      timer.isOfflineQueueActive ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                  />
                  <span>
                    {timer.isOfflineQueueActive
                      ? `Offline Queue (${timer.queuedOfflineBatches.length})`
                      : 'Online · Synced'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={toggleOfflineMode}
                  title={
                    timer.isOfflineQueueActive
                      ? 'Flush queued offline batches and return to online sync'
                      : 'Queue session updates locally (useful on unstable connections)'
                  }
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-zinc-100 hover:bg-zinc-200/80 text-zinc-600 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] dark:text-zinc-300 transition cursor-pointer"
                >
                  {timer.isOfflineQueueActive ? 'Reconnect & Sync' : 'Queue Offline'}
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* Hero Clock & Controls Row */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div
                    aria-label={`Elapsed time ${formatSecondsHms(timer.elapsedSeconds)}`}
                    className="text-4xl sm:text-5xl font-bold font-mono tracking-tight text-zinc-900 dark:text-white"
                  >
                    {formatSecondsHms(timer.elapsedSeconds)}
                  </div>
                  {timer.breakSeconds > 0 && (
                    <div className="text-xs font-mono text-amber-600 dark:text-amber-400 mt-1">
                      Break excluded: {formatSecondsHms(timer.breakSeconds)}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canTrackTimer || timer.lifecycle === 'running' || !currentTask}
                    onClick={() => transitionTimer('running')}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      timer.lifecycle === 'running'
                        ? 'bg-[#6d25da] text-white shadow-md shadow-[#6d25da]/25'
                        : 'bg-[#702fe3] hover:bg-[#5f21cc] text-white shadow-xs'
                    }`}
                  >
                    <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="6 4 20 12 6 20 6 4" />
                    </svg>
                    <span>
                      {timer.lifecycle === 'running'
                        ? 'Running'
                        : timer.lifecycle === 'on_break'
                          ? 'Resume Work'
                          : timer.elapsedSeconds > 0
                            ? 'Resume'
                            : 'Start'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!canPause}
                    onClick={() => transitionTimer('paused')}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition active:scale-[0.98] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      timer.lifecycle === 'paused' && timer.elapsedSeconds > 0
                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                        : 'bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-zinc-200'
                    }`}
                  >
                    <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                    <span>Pause</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canTakeBreak}
                    title={
                      !canTakeBreak && timer.lifecycle !== 'on_break'
                        ? 'Start a session first before taking a break'
                        : 'Pause work clock and track excluded break time'
                    }
                    onClick={() => transitionTimer('on_break')}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition active:scale-[0.98] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      timer.lifecycle === 'on_break'
                        ? 'bg-amber-600 text-white'
                        : 'bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-zinc-200'
                    }`}
                  >
                    <svg
                      aria-hidden="true"
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
                      <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
                      <line x1="6" x2="6" y1="2" y2="4" />
                      <line x1="10" x2="10" y1="2" y2="4" />
                      <line x1="14" x2="14" y1="2" y2="4" />
                    </svg>
                    <span>Break</span>
                  </button>

                  {canTrackTimer && hasLiveElapsed && (
                    <button
                      type="button"
                      aria-label="Discard current timer session"
                      title="Discard and reset timer"
                      onClick={() => setConfirmDiscardOpen(true)}
                      className="min-h-[40px] inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-950/50 transition cursor-pointer"
                    >
                      <span>Discard</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Project & Task Picker (excludes archived tasks, confirms mid-session switch) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
                <div>
                  <label
                    htmlFor={liveProjectSelectId}
                    className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-1.5"
                  >
                    Project
                  </label>
                  <Select
                    id={liveProjectSelectId}
                    disabled={!canTrackTimer}
                    value={activeProjectId}
                    onChange={(e) => {
                      const nextProjId = e.target.value
                      const firstTask = activeTasks.find((t) => t.projectId === nextProjId)
                      const nextProj = projects.find((p) => p.id === nextProjId)
                      requestTaskSwitch({
                        projectId: nextProjId,
                        taskId: firstTask?.id ?? '',
                        workMode: firstTask?.defaultWorkMode ?? timer.workMode,
                        targetLabel: firstTask
                          ? `${firstTask.code}: ${firstTask.title}`
                          : nextProj?.name ?? 'selected project',
                      })
                    }}
                    className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-2 text-zinc-900 dark:text-white font-medium"
                  >
                    {projects.length === 0 && <option value="">No projects yet</option>}
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label
                    htmlFor={liveTaskSelectId}
                    className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-1.5"
                  >
                    Active Task
                  </label>
                  <Select
                    id={liveTaskSelectId}
                    disabled={!canTrackTimer}
                    value={currentTask?.id ?? ''}
                    onChange={(e) => {
                      const nextTask = projectTasks.find((t) => t.id === e.target.value)
                      requestTaskSwitch({
                        projectId: activeProjectId,
                        taskId: e.target.value,
                        workMode: nextTask?.defaultWorkMode ?? timer.workMode,
                        targetLabel: nextTask
                          ? `${nextTask.code}: ${nextTask.title}`
                          : 'selected task',
                      })
                    }}
                    className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-2 text-zinc-900 dark:text-white font-medium"
                  >
                    {projectTasks.length === 0 && <option value="">No active tasks</option>}
                    {projectTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.code}: {t.title}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Work Mode Picker + Inline Description (visible on touch & desktop) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    <span>Work Mode</span>
                    <InfoTooltip
                      align="left"
                      text="Deep-work modes (Thinking, Research, Review, Meeting, Design) do not require continuous keyboard input."
                    />
                  </span>
                  {currentModeInfo.deepWork && (
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#6d25da]/10 dark:bg-[#6d25da]/20 text-[#581eae] dark:text-[#c5a8f0] font-semibold">
                      Deep Work Mode
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {WORK_MODE_DETAILS.map((item) => {
                    const active = item.mode === timer.workMode
                    return (
                      <button
                        key={item.mode}
                        type="button"
                        disabled={!canTrackTimer}
                        aria-pressed={active}
                        onClick={() =>
                          setTimerTaskAndMode(
                            activeProjectId,
                            currentTask?.id ?? '',
                            item.mode
                          )
                        }
                        className={`min-h-[38px] px-3 py-2 rounded-xl text-left text-xs font-semibold transition active:scale-[0.98] cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'bg-[#6d25da] text-white shadow-xs'
                            : 'bg-zinc-50 dark:bg-white/[0.04] text-zinc-700 dark:text-zinc-300 ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.07] hover:ring-[#6d25da]/30'
                        }`}
                      >
                        <div className="truncate">{item.label}</div>
                      </button>
                    )
                  })}
                </div>

                <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 rounded-xl bg-zinc-50/90 dark:bg-white/[0.025] px-3 py-2">
                  <strong className="text-zinc-700 dark:text-zinc-200">
                    {currentModeInfo.label}:
                  </strong>{' '}
                  {currentModeInfo.description}
                </p>
              </div>
            </div>
          </div>

          {/* Finish & Log Live Session Card (automatically synced to live timer!) */}
          <div className="rounded-2xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] p-5 space-y-4 shadow-[0_1px_2px_rgba(15,5,31,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                    Finish &amp; Log Live Session
                  </h3>
                  {hasLiveElapsed && !sessionOverrides && (
                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#6d25da]/10 text-[#6d25da] dark:bg-[#6d25da]/25 dark:text-[#d8c4f8]">
                      Synced to clock
                    </span>
                  )}
                  {sessionOverrides && hasLiveElapsed && (
                    <button
                      type="button"
                      onClick={() => setSessionOverrides(null)}
                      className="text-[11px] font-semibold text-[#6d25da] dark:text-[#c5a8f0] hover:underline cursor-pointer"
                    >
                      Re-sync from clock
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {currentTask
                    ? `Logging to ${currentTask.code} · ${currentTask.title}`
                    : 'Select an active task above to record time.'}
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-zinc-400">Net Claimed</div>
                <div
                  className={`text-sm font-bold font-mono ${
                    netClaimedMins > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatDuration(netClaimedMins)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div>
                <label
                  htmlFor={sessionDateId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Date
                </label>
                <input
                  id={sessionDateId}
                  type="date"
                  disabled={!canTrackTimer}
                  value={sessionDate}
                  onChange={(e) =>
                    setSessionOverrides((prev) => ({ ...prev, date: e.target.value }))
                  }
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor={sessionStartId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Start
                </label>
                <input
                  id={sessionStartId}
                  type="time"
                  disabled={!canTrackTimer}
                  value={startTime}
                  onChange={(e) => handleSessionStartChange(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor={sessionEndId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  End
                </label>
                <input
                  id={sessionEndId}
                  type="time"
                  disabled={!canTrackTimer}
                  value={endTime}
                  onChange={(e) => handleSessionEndChange(e.target.value)}
                  className={`w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 px-2.5 py-1.5 text-zinc-900 dark:text-white font-mono ${
                    sessionTimeInvalid
                      ? 'ring-rose-500'
                      : 'ring-zinc-950/[0.08] dark:ring-white/[0.1]'
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor={sessionElapsedId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Elapsed (m)
                </label>
                <input
                  id={sessionElapsedId}
                  type="number"
                  min={1}
                  max={720}
                  disabled={!canTrackTimer}
                  value={durationMinutes}
                  onChange={(e) => handleSessionElapsedChange(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor={sessionBreakId}
                  className="block text-[11px] text-amber-600 dark:text-amber-400 mb-1"
                >
                  Break (m)
                </label>
                <input
                  id={sessionBreakId}
                  type="number"
                  min={0}
                  max={240}
                  disabled={!canTrackTimer}
                  value={breakMinutes}
                  onChange={(e) =>
                    setSessionOverrides((prev) => ({
                      ...prev,
                      breakMins: Math.max(0, Math.min(240, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-amber-700 dark:text-amber-300 font-mono"
                />
              </div>
            </div>

            {(sessionTimeInvalid || netClaimedMins <= 0 || breakDiffersFromLive) && (
              <div className="space-y-1 text-[11px]">
                {sessionTimeInvalid && (
                  <p role="alert" className="text-rose-600 dark:text-rose-400 font-medium">
                    End time must be later than start time.
                  </p>
                )}
                {netClaimedMins <= 0 && (
                  <p role="alert" className="text-rose-600 dark:text-rose-400 font-medium">
                    Net claimed time must be at least 1 minute (Elapsed must exceed Break).
                  </p>
                )}
                {breakDiffersFromLive && (
                  <p className="text-amber-600 dark:text-amber-400">
                    Note: Live break clock recorded {liveBreakMins}m; you manually adjusted it to {breakMinutes}m.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor={sessionNoteId}
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300"
              >
                Session Context Note
              </label>
              <textarea
                id={sessionNoteId}
                rows={2}
                disabled={!canTrackTimer}
                value={timer.sessionNote}
                onChange={(e) => setTimerSessionNote(e.target.value)}
                placeholder="What did you accomplish during this session?"
                className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-2 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6d25da]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                {policyPending
                  ? 'Acknowledge the tracking policy above to enable logging.'
                  : timer.lifecycle === 'running'
                    ? 'Logging will stop the active timer and record this session.'
                    : 'Recorded as a draft timesheet line for weekly review.'}
              </span>
              <button
                type="button"
                disabled={!canLogSession}
                onClick={handleCompleteSession}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] text-xs font-semibold text-white transition cursor-pointer shadow-xs"
              >
                ✓ Log Session ({formatDuration(netClaimedMins)})
              </button>
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Independent Manual Time Entry & Policy Status */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handleManualSubmit}
            className="rounded-2xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] p-5 space-y-4 shadow-[0_1px_2px_rgba(15,5,31,0.03)]"
          >
            <div>
              <div className="inline-flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-white">
                <span>Manual Time Entry</span>
                <InfoTooltip
                  align="left"
                  text="Use this for past or offline work not captured by the live timer. Entries include an audit reason for quick reviewer sign-off."
                />
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                Log past or offline work independently from your active timer.
              </p>
            </div>

            {/* Dedicated Project & Task Pickers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label
                  htmlFor={manualProjectSelectId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Project
                </label>
                <Select
                  id={manualProjectSelectId}
                  disabled={!canTrackTimer}
                  value={effManualProjectId}
                  onChange={(e) => {
                    const nextProjId = e.target.value
                    setManualProjectId(nextProjId)
                    const firstTask = activeTasks.find((t) => t.projectId === nextProjId)
                    setManualTaskId(firstTask?.id ?? null)
                  }}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white"
                >
                  {projects.length === 0 && <option value="">No projects yet</option>}
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  htmlFor={manualTaskSelectId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Task
                </label>
                <Select
                  id={manualTaskSelectId}
                  disabled={!canTrackTimer}
                  value={manualTask?.id ?? ''}
                  onChange={(e) => setManualTaskId(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white"
                >
                  {manualProjectTasks.length === 0 && <option value="">No active tasks</option>}
                  {manualProjectTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code}: {t.title}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* Date & Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label
                  htmlFor={manualDateId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Work Date
                </label>
                <input
                  id={manualDateId}
                  type="date"
                  disabled={!canTrackTimer}
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor={manualModeId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Work Mode
                </label>
                <Select
                  id={manualModeId}
                  disabled={!canTrackTimer}
                  value={manualMode}
                  onChange={(e) => setManualMode(e.target.value as WorkMode)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white"
                >
                  {WORK_MODE_DETAILS.map((m) => (
                    <option key={m.mode} value={m.mode}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* Dedicated non-cramped Start, End, and Claimed Duration cells */}
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div>
                <label
                  htmlFor={manualStartId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Start Time
                </label>
                <input
                  id={manualStartId}
                  type="time"
                  disabled={!canTrackTimer}
                  value={manualStart}
                  onChange={(e) => handleManualStartChange(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2 py-1.5 text-zinc-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor={manualEndId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  End Time
                </label>
                <input
                  id={manualEndId}
                  type="time"
                  disabled={!canTrackTimer}
                  value={manualEnd}
                  onChange={(e) => handleManualEndChange(e.target.value)}
                  className={`w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 px-2 py-1.5 text-zinc-900 dark:text-white font-mono ${
                    manualTimeInvalid
                      ? 'ring-rose-500'
                      : 'ring-zinc-950/[0.08] dark:ring-white/[0.1]'
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor={manualDurationId}
                  className="block text-[11px] text-zinc-500 dark:text-zinc-400 mb-1"
                >
                  Claimed (m)
                </label>
                <input
                  id={manualDurationId}
                  type="number"
                  min={1}
                  max={720}
                  disabled={!canTrackTimer}
                  value={manualDuration}
                  onChange={(e) => handleManualDurationChange(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-2.5 py-1.5 text-zinc-900 dark:text-white font-mono"
                />
              </div>
            </div>

            {manualTimeInvalid && (
              <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                End time must be later than start time.
              </p>
            )}

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor={manualReasonId}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300"
                  >
                    <span>Audit Reason *</span>
                  </label>
                  <span
                    className={`font-mono text-[10.5px] ${
                      manualReasonLen >= 10
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : manualReasonTooShort
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-zinc-400'
                    }`}
                  >
                    {manualReasonLen}/10 min chars
                  </span>
                </div>
                <input
                  id={manualReasonId}
                  type="text"
                  minLength={10}
                  disabled={!canTrackTimer}
                  placeholder="e.g. Offline architecture whiteboarding session"
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6d25da]"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor={manualNoteId}
                  className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1"
                >
                  Work Note *
                </label>
                <input
                  id={manualNoteId}
                  type="text"
                  disabled={!canTrackTimer}
                  placeholder="Summary of work completed..."
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6d25da]"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={
                !canTrackTimer ||
                !manualTask ||
                policyPending ||
                manualTimeInvalid ||
                manualDuration <= 0 ||
                manualReasonLen < 10
              }
              className="w-full min-h-[40px] py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] text-xs font-semibold text-white transition cursor-pointer shadow-xs"
            >
              + Submit Manual Entry ({formatDuration(manualDuration)})
            </button>
          </form>

          {/* Compact Policy Status Card (when already acknowledged) */}
          {!policyPending && (
            <div className="rounded-2xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] p-4 flex items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-white">
                  <span>Tracking Policy</span>
                  <InfoTooltip
                    align="left"
                    text="Sessions record the active tracking policy version in effect when started."
                  />
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Active: <span className="font-mono">{activeTenant.policyVersion}</span> · Signed:{' '}
                  <span className="font-mono text-zinc-800 dark:text-zinc-200">
                    {activeUser.consentedPolicyVersion}
                  </span>
                </div>
              </div>
              <span className="shrink-0 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                ✓ Acknowledged
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Transparent Active Workspace Review Rules Banner */}
      <ActiveRulesSummaryBanner />

      {/* Recent Logged Sessions Strip (accurate scoped denominator + one-click Track Again) */}
      <div className="rounded-2xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] p-5 space-y-3.5 shadow-[0_1px_2px_rgba(15,5,31,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
            {canViewTeamSessions ? 'Recent Team Logged Sessions' : 'Your Recent Logged Sessions'}
          </h3>
          <span className="text-xs font-mono text-zinc-400">
            Showing {recentLogs.length} of {scopedLogs.length}
          </span>
        </div>

        {recentLogs.length === 0 ? (
          <div className="text-xs text-zinc-400 dark:text-zinc-500 py-4 text-center">
            No sessions logged yet. Start the timer or submit a manual entry above.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {recentLogs.map((log) => {
              const linkedActiveTask = activeTasks.find((t) => t.id === log.taskId)
              return (
                <div
                  key={log.id}
                  className="rounded-xl bg-zinc-50/90 dark:bg-white/[0.03] px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] transition"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-[#6d25da] dark:text-[#c5a8f0]">
                        {log.taskCode}
                      </span>
                      <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                        {log.taskTitle}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {log.developerName} · {log.workDate} · {log.startTime}–{log.endTime} ·{' '}
                      <span className="capitalize">{log.workMode}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="font-mono text-xs font-bold text-zinc-900 dark:text-white">
                        {formatDuration(log.claimedMinutes)}
                      </div>
                      <div className="text-[10.5px] capitalize text-zinc-500 dark:text-zinc-400">
                        {log.evidenceStatus.replace(/_/g, ' ')}
                      </div>
                    </div>
                    {canTrackTimer && linkedActiveTask && (
                      <button
                        type="button"
                        aria-label={`Track ${log.taskCode} again in ${log.workMode} mode`}
                        title={`Track ${log.taskCode} again (${log.workMode})`}
                        onClick={() =>
                          requestTaskSwitch({
                            projectId: linkedActiveTask.projectId,
                            taskId: linkedActiveTask.id,
                            workMode: log.workMode,
                            targetLabel: `${linkedActiveTask.code}: ${linkedActiveTask.title}`,
                            autoStart: true,
                          })
                        }
                        className="h-8 w-8 rounded-lg inline-flex items-center justify-center bg-[#6d25da]/10 hover:bg-[#6d25da] text-[#6d25da] hover:text-white dark:bg-[#6d25da]/25 dark:text-[#c5a8f0] dark:hover:bg-[#6d25da] dark:hover:text-white transition cursor-pointer"
                      >
                        <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="6 4 20 12 6 20 6 4" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Discard Timer Session Confirmation */}
      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Discard active timer session?"
        description={`This will reset the clock (${formatSecondsHms(timer.elapsedSeconds)} elapsed${
          timer.breakSeconds > 0 ? `, ${formatSecondsHms(timer.breakSeconds)} break` : ''
        }) and clear your unsaved session note without recording a timesheet entry.`}
        confirmLabel="Discard Session"
        cancelLabel="Keep Timer"
        tone="danger"
        onConfirm={() => {
          resetTimerClock()
          setSessionOverrides(null)
          setConfirmDiscardOpen(false)
          notifyInfo('Timer session discarded and reset.')
        }}
        onCancel={() => setConfirmDiscardOpen(false)}
      />

      {/* Mid-Session Task Switch Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingSwitch)}
        title="Reassign active timer session?"
        description={
          pendingSwitch
            ? `Your current session (${formatSecondsHms(timer.elapsedSeconds)} elapsed) will be reassigned to "${pendingSwitch.targetLabel}". If this is separate work, log the current session first.`
            : ''
        }
        confirmLabel="Reassign Timer"
        cancelLabel="Cancel"
        tone="warning"
        onConfirm={confirmTaskSwitch}
        onCancel={() => setPendingSwitch(null)}
      />
    </div>
  )
}
