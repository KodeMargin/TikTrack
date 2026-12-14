import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { notifyFeedback } from '@/lib/notify'
import { usePhase1Store, type TimesheetLineItem } from '@/context/Phase1Store'
import { usePhase2Store } from '@/context/Phase2Store'
import type { WorkMode } from '@/types/domain.types'
import { ActiveRulesSummaryBanner } from '@/features/verification-ai/ActiveRulesSummaryBanner'
import { PortableWorkReportPanel } from '@/features/timesheets-review/PortableWorkReportPanel'
import { Select } from '@/components/Select'
import { ConfirmDialog } from '@/features/projects-tasks/components/AccessibleModal'
import {
  SubRangeClarificationBar,
  SubRangeMiniBar,
} from './components/SubRangeClarificationBar'
import { EvidenceContextDrawer } from './components/EvidenceContextDrawer'
import { WeeklyMatrixView } from './components/WeeklyMatrixView'

type ViewMode = 'entries' | 'by_developer' | 'weekly_grid' | 'reports'
type PeriodPreset = 'all' | 'this_week' | 'last_week' | 'this_month' | 'custom'
type SortOption = 'date_desc' | 'date_asc' | 'hours_desc' | 'attention' | 'developer'

const VALID_VIEWS: ViewMode[] = ['entries', 'by_developer', 'weekly_grid', 'reports']
const VALID_PERIODS: PeriodPreset[] = [
  'all',
  'this_week',
  'last_week',
  'this_month',
  'custom',
]
const WORK_MODES: WorkMode[] = [
  'coding',
  'thinking',
  'debugging',
  'research',
  'testing',
  'review',
  'meeting',
  'design',
]

function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const h = Math.floor(safe / 60)
  const m = safe % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${currency || 'USD'} ${amount.toFixed(2)}`
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseHm(hm: string): number {
  const m = hm.match(/^(\d{2}):(\d{2})$/)
  if (!m) return 0
  return Number(m[1]) * 60 + Number(m[2])
}

function fmtHm(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)))
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`
}

function getMidpointTime(start: string, end: string): string {
  const s = parseHm(start)
  const e = parseHm(end)
  if (e <= s + 1) return start
  return fmtHm(Math.floor((s + e) / 2))
}

function getPeriodBounds(
  preset: PeriodPreset,
  customStart: string,
  customEnd: string
): { start: string | null; end: string | null } {
  if (preset === 'all') return { start: null, end: null }
  if (preset === 'custom') {
    return { start: customStart || null, end: customEnd || null }
  }
  const now = new Date()
  const dayOfWeek = (now.getDay() + 6) % 7
  if (preset === 'this_week') {
    const mon = new Date(now)
    mon.setDate(now.getDate() - dayOfWeek)
    const sun = new Date(mon)
    sun.setDate(mon.getDate() + 6)
    return { start: toIsoDate(mon), end: toIsoDate(sun) }
  }
  if (preset === 'last_week') {
    const mon = new Date(now)
    mon.setDate(now.getDate() - dayOfWeek - 7)
    const sun = new Date(mon)
    sun.setDate(mon.getDate() + 6)
    return { start: toIsoDate(mon), end: toIsoDate(sun) }
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return { start: toIsoDate(start), end: toIsoDate(end) }
}

function readTimesheetUrlParams(): {
  view: ViewMode
  project: string
  dev: string
  status: string
  period: PeriodPreset
  line: string | null
} {
  if (typeof window === 'undefined') {
    return {
      view: 'entries',
      project: 'all',
      dev: 'all',
      status: 'all',
      period: 'all',
      line: null,
    }
  }
  const params = new URLSearchParams(window.location.search)
  const rawView = params.get('view') as ViewMode | null
  const rawPeriod = params.get('period') as PeriodPreset | null
  return {
    view: rawView && VALID_VIEWS.includes(rawView) ? rawView : 'entries',
    project: params.get('project') || 'all',
    dev: params.get('dev') || 'all',
    status: params.get('status') || 'all',
    period: rawPeriod && VALID_PERIODS.includes(rawPeriod) ? rawPeriod : 'all',
    line: params.get('line') || null,
  }
}

function writeTimesheetUrlParams(next: {
  view: ViewMode
  project: string
  dev: string
  status: string
  period: PeriodPreset
}) {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  const setOrDel = (k: string, val: string, def: string) => {
    if (val && val !== def) url.searchParams.set(k, val)
    else url.searchParams.delete(k)
  }
  setOrDel('view', next.view, 'entries')
  setOrDel('project', next.project, 'all')
  setOrDel('dev', next.dev, 'all')
  setOrDel('status', next.status, 'all')
  setOrDel('period', next.period, 'all')

  const nextHref = `${url.pathname}${url.search}${url.hash}`
  const curHref = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (nextHref !== curHref) {
    window.history.replaceState({}, '', nextHref)
  }
}

function csvEscape(value: string | number | boolean | undefined): string {
  const s = String(value ?? '')
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

function downloadTimesheetsCsv(
  lines: TimesheetLineItem[],
  projectMap: Map<string, { code: string; name: string }>,
  currency: string,
  includeBilling: boolean,
  filenamePrefix: string
) {
  const headers = [
    'Date',
    'Start',
    'End',
    'Developer',
    'Project',
    'Task Code',
    'Task Title',
    'Work Mode',
    'Provenance',
    'Period Status',
    'Evidence Status',
    'Claimed (min)',
    'Approved (min)',
    ...(includeBilling ? [`Hourly Rate (${currency})`, `Approved Amount (${currency})`] : []),
    'Locked',
    'Developer Note',
    'Reviewer Comment',
  ]
  const rows = lines.map((l) => {
    const proj = projectMap.get(l.projectId)
    const amount = ((l.approvedBillableMinutes / 60) * l.snapshotHourlyRate).toFixed(2)
    return [
      l.workDate,
      l.startTime,
      l.endTime,
      l.developerName,
      proj ? `${proj.code} - ${proj.name}` : l.projectId,
      l.taskCode,
      l.taskTitle,
      l.workMode,
      l.provenance,
      l.timesheetStatus ?? 'draft',
      l.evidenceStatus,
      l.claimedMinutes,
      l.approvedBillableMinutes,
      ...(includeBilling ? [l.snapshotHourlyRate, amount] : []),
      l.isLocked ? 'Yes' : 'No',
      l.developerNote,
      l.managerComment ?? '',
    ].map(csvEscape)
  })
  const csv = [headers.map(csvEscape).join(','), ...rows.map((r) => r.join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filenamePrefix}-${toIsoDate(new Date())}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

const STATUS_META: Record<
  string,
  { label: string; dot: string; badge: string; attentionRank: number }
> = {
  disputed: {
    label: 'Disputed',
    dot: 'bg-rose-500',
    badge: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 ring-1 ring-rose-500/25',
    attentionRank: 0,
  },
  needs_clarification: {
    label: 'Needs Clarification',
    dot: 'bg-amber-500',
    badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25',
    attentionRank: 1,
  },
  context_added: {
    label: 'Context Added',
    dot: 'bg-[#6d25da] dark:bg-[#a87ce9]',
    badge:
      'bg-[#6d25da]/10 text-[#581eae] dark:text-[#c5a8f0] ring-1 ring-[#6d25da]/20',
    attentionRank: 2,
  },
  observed: {
    label: 'Observed',
    dot: 'bg-sky-500',
    badge: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-1 ring-sky-500/20',
    attentionRank: 3,
  },
  approved: {
    label: 'Approved',
    dot: 'bg-emerald-500',
    badge:
      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20',
    attentionRank: 4,
  },
}

const PERIOD_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: {
    label: 'Draft',
    cls: 'bg-zinc-100 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300',
  },
  submitted: {
    label: 'Submitted',
    cls: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  partially_approved: {
    label: 'Partially Approved',
    cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  approved: {
    label: 'Period Approved',
    cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  locked: {
    label: 'Locked',
    cls: 'bg-zinc-200/80 text-zinc-700 dark:bg-white/10 dark:text-zinc-300',
  },
}

function getStatusMeta(status: string) {
  return (
    STATUS_META[status] ?? {
      label: status.replace(/_/g, ' '),
      dot: 'bg-zinc-400',
      badge: 'bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 ring-1 ring-zinc-500/20',
      attentionRank: 5,
    }
  )
}

interface PendingReviewConfirm {
  line: TimesheetLineItem
  decision: 'adjust_with_reason' | 'reject'
  reason: string
  adjustedMinutes?: number
  lockLine: boolean
}

interface PendingDisputeConfirm {
  line: TimesheetLineItem
  reason: string
}

export interface TimesheetsAndReviewViewProps {
  focusRequest?: {
    lineId?: string
    status?: string
    token: number
  } | null
  onConsumeFocusRequest?: () => void
}

export function TimesheetsAndReviewView({
  focusRequest,
  onConsumeFocusRequest,
}: TimesheetsAndReviewViewProps = {}) {
  const {
    activeTenant,
    activeUser,
    projects,
    tasks,
    timesheetLines,
    workspacePaymentPolicy,
    submitTimesheetPeriod,
    respondToClarification,
    openDisputeOnLine,
    reviewTimesheetLine,
    approveUncontestedTimesheetLines,
    requestSubRangeClarification,
    respondToSubRangeClarification,
    resolveSubRangeClarification,
    updateDraftTimesheetLine,
    splitDraftTimesheetLine,
    lockSelectedTimesheetLines,
    hasPermission,
  } = usePhase1Store()

  const { activityRollups, evidenceArtifacts, sessionAnnotations: annotations } =
    usePhase2Store()

  // Granular RBAC permissions
  const isSuperOrOwner =
    activeUser.role === 'super_admin' || activeUser.role === 'tenant_owner'
  const canViewTeam = isSuperOrOwner || hasPermission('timesheet:view_team')
  const canApprove =
    activeUser.role === 'super_admin' || hasPermission('timesheet:approve')
  const canReject =
    activeUser.role === 'super_admin' ||
    hasPermission('timesheet:reject') ||
    canApprove
  const canLock = isSuperOrOwner || hasPermission('timesheet:lock')
  const canReview = canApprove || canReject
  const isFinance = activeUser.role === 'finance' && !canReview
  const canSubmit =
    !isFinance && (hasPermission('timesheet:submit') || activeUser.role === 'developer')
  const canSeeClientBilling =
    !workspacePaymentPolicy.hideClientBillingRatesFromDevelopers ||
    isSuperOrOwner ||
    hasPermission('billing:view')

  const [initialUrl] = useState(() => readTimesheetUrlParams())

  // Unified filters & view state (synced to URL)
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (initialUrl.view === 'by_developer' && !canViewTeam) return 'entries'
    return initialUrl.view
  })
  const [filterDeveloperId, setFilterDeveloperId] = useState<string>(() => initialUrl.dev)
  const [filterProjectId, setFilterProjectId] = useState<string>(() => initialUrl.project)
  const [filterStatus, setFilterStatus] = useState<string>(() => initialUrl.status)
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>(() => initialUrl.period)
  const [customStart, setCustomStart] = useState<string>('')
  const [customEnd, setCustomEnd] = useState<string>('')
  const [sortBy, setSortBy] = useState<SortOption>('date_desc')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [focusQueueMode, setFocusQueueMode] = useState(false)
  const [focusedIndex, setFocusedIndex] = useState(0)
  const [highlightedLineId, setHighlightedLineId] = useState<string | null>(
    () => initialUrl.line
  )
  const [handledFocusToken, setHandledFocusToken] = useState<number | null>(null)

  // Progressive disclosure state per card
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({})
  const [openReviewId, setOpenReviewId] = useState<string | null>(null)
  const [reviewPanelTab, setReviewPanelTab] = useState<Record<string, 'whole' | 'slice'>>({})
  const [openClarifyId, setOpenClarifyId] = useState<string | null>(null)
  const [openDraftEditId, setOpenDraftEditId] = useState<string | null>(null)
  const [draftEditTab, setDraftEditTab] = useState<Record<string, 'edit' | 'split'>>({})
  const [collapsedDevGroups, setCollapsedDevGroups] = useState<Record<string, boolean>>({})
  const [evidenceDrawerLineId, setEvidenceDrawerLineId] = useState<string | null>(null)

  // Handle incoming deep-link navigation (from header notifications or Disputes page)
  if (focusRequest && focusRequest.token !== handledFocusToken) {
    setHandledFocusToken(focusRequest.token)
    setViewMode('entries')
    setFilterProjectId('all')
    setFilterDeveloperId('all')
    setPeriodPreset('all')
    setCustomStart('')
    setCustomEnd('')
    setSearchQuery('')
    setFocusQueueMode(false)
    if (focusRequest.lineId) {
      setFilterStatus('all')
      setHighlightedLineId(focusRequest.lineId)
      const targetLine = timesheetLines.find((l) => l.id === focusRequest.lineId)
      const hasOpenSlices = (targetLine?.clarificationRanges ?? []).some(
        (r) => r.status === 'open'
      )
      if (
        targetLine &&
        targetLine.developerId === activeUser.id &&
        !targetLine.isLocked &&
        targetLine.evidenceStatus === 'needs_clarification' &&
        !hasOpenSlices
      ) {
        setOpenClarifyId(targetLine.id)
      }
    } else if (focusRequest.status) {
      setFilterStatus(focusRequest.status)
    }
  }

  useEffect(() => {
    if (!focusRequest) return
    const timerId = window.setTimeout(() => {
      onConsumeFocusRequest?.()
    }, 0)
    return () => window.clearTimeout(timerId)
  }, [focusRequest, onConsumeFocusRequest])

  useEffect(() => {
    if (!highlightedLineId) return
    const rafId = window.requestAnimationFrame(() => {
      const el = cardRefs.current[highlightedLineId]
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    })
    const clearId = window.setTimeout(() => {
      setHighlightedLineId((prev) => (prev === highlightedLineId ? null : prev))
    }, 4500)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.clearTimeout(clearId)
    }
  }, [highlightedLineId])

  // Unfiltered count of developer's own entries awaiting clarification reply
  const myPendingClarificationLines = useMemo(() => {
    return timesheetLines.filter(
      (l) =>
        l.developerId === activeUser.id &&
        !l.isLocked &&
        (l.evidenceStatus === 'needs_clarification' ||
          (l.clarificationRanges ?? []).some((r) => r.status === 'open'))
    )
  }, [timesheetLines, activeUser.id])

  const myOpenSliceCount = useMemo(() => {
    return myPendingClarificationLines.reduce(
      (sum, l) =>
        sum + (l.clarificationRanges ?? []).filter((r) => r.status === 'open').length,
      0
    )
  }, [myPendingClarificationLines])

  function jumpToClarificationLine(line: TimesheetLineItem, filterToClarifications = false) {
    setViewMode('entries')
    setFilterProjectId('all')
    setFilterDeveloperId('all')
    setPeriodPreset('all')
    setCustomStart('')
    setCustomEnd('')
    setSearchQuery('')
    setFocusQueueMode(false)
    setFilterStatus(filterToClarifications ? 'needs_clarification' : 'all')
    setHighlightedLineId(line.id)
    const hasOpenSlices = (line.clarificationRanges ?? []).some((r) => r.status === 'open')
    if (!hasOpenSlices && line.developerId === activeUser.id && !line.isLocked) {
      setOpenClarifyId(line.id)
    }
  }

  // Selective multi-select state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // Per-card form drafts & lock flags
  const [clarificationDrafts, setClarificationDrafts] = useState<Record<string, string>>({})
  const [sliceReplyDrafts, setSliceReplyDrafts] = useState<Record<string, string>>({})
  const [managerReasons, setManagerReasons] = useState<Record<string, string>>({})
  const [managerAdjustDrafts, setManagerAdjustDrafts] = useState<Record<string, string>>({})
  const [lockPerCard, setLockPerCard] = useState<Record<string, boolean>>({})

  // Draft edit / split local states
  const [draftTaskId, setDraftTaskId] = useState<Record<string, string>>({})
  const [draftWorkMode, setDraftWorkMode] = useState<Record<string, WorkMode>>({})
  const [draftNote, setDraftNote] = useState<Record<string, string>>({})
  const [splitTimeDraft, setSplitTimeDraft] = useState<Record<string, string>>({})
  const [splitSecondTaskId, setSplitSecondTaskId] = useState<Record<string, string>>({})
  const [splitSecondMode, setSplitSecondMode] = useState<Record<string, WorkMode>>({})
  const [splitSecondNote, setSplitSecondNote] = useState<Record<string, string>>({})

  // Confirmation dialogs
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)
  const [confirmBulkApproveOpen, setConfirmBulkApproveOpen] = useState(false)
  const [confirmSelectedApproveOpen, setConfirmSelectedApproveOpen] = useState(false)
  const [confirmSelectedLockOpen, setConfirmSelectedLockOpen] = useState(false)
  const [pendingReviewConfirm, setPendingReviewConfirm] =
    useState<PendingReviewConfirm | null>(null)
  const [pendingDisputeConfirm, setPendingDisputeConfirm] =
    useState<PendingDisputeConfirm | null>(null)

  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const cardRefs = useRef<Record<string, HTMLElement | null>>({})
  const selectAllRef = useRef<HTMLInputElement>(null)
  const customStartId = useId()
  const customEndId = useId()

  // Sync URL query params
  useEffect(() => {
    writeTimesheetUrlParams({
      view: viewMode,
      project: filterProjectId,
      dev: filterDeveloperId,
      status: filterStatus,
      period: periodPreset,
    })
  }, [viewMode, filterProjectId, filterDeveloperId, filterStatus, periodPreset])

  useEffect(() => {
    function onPopState() {
      const next = readTimesheetUrlParams()
      setViewMode(next.view === 'by_developer' && !canViewTeam ? 'entries' : next.view)
      setFilterProjectId(next.project)
      setFilterDeveloperId(next.dev)
      setFilterStatus(next.status)
      setPeriodPreset(next.period)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [canViewTeam])

  const activeTasks = useMemo(() => tasks.filter((t) => !t.isArchived), [tasks])
  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])

  // Total logged minutes per task (for budget / over-estimate warnings)
  const taskLoggedMinutesMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const l of timesheetLines) {
      map.set(l.taskId, (map.get(l.taskId) ?? 0) + l.claimedMinutes)
    }
    return map
  }, [timesheetLines])

  const artifactCountByTask = useMemo(() => {
    const map = new Map<string, number>()
    for (const a of evidenceArtifacts) {
      map.set(a.taskId, (map.get(a.taskId) ?? 0) + 1)
    }
    return map
  }, [evidenceArtifacts])

  const scopedLines = useMemo(() => {
    if (canViewTeam) return timesheetLines
    return timesheetLines.filter((line) => line.developerId === activeUser.id)
  }, [canViewTeam, timesheetLines, activeUser.id])

  const periodBounds = useMemo(
    () => getPeriodBounds(periodPreset, customStart, customEnd),
    [periodPreset, customStart, customEnd]
  )

  const periodFilteredLines = useMemo(() => {
    if (!periodBounds.start && !periodBounds.end) return scopedLines
    return scopedLines.filter((line) => {
      if (periodBounds.start && line.workDate < periodBounds.start) return false
      if (periodBounds.end && line.workDate > periodBounds.end) return false
      return true
    })
  }, [scopedLines, periodBounds])

  const developerSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string
        name: string
        claimedMinutes: number
        approvedMinutes: number
        pendingCount: number
        entryCount: number
        billableAmount: number
      }
    >()
    for (const line of periodFilteredLines) {
      const existing = map.get(line.developerId) ?? {
        id: line.developerId,
        name: line.developerName,
        claimedMinutes: 0,
        approvedMinutes: 0,
        pendingCount: 0,
        entryCount: 0,
        billableAmount: 0,
      }
      existing.claimedMinutes += line.claimedMinutes
      existing.approvedMinutes += line.approvedBillableMinutes
      existing.entryCount += 1
      if (line.evidenceStatus !== 'approved') existing.pendingCount += 1
      existing.billableAmount +=
        (line.approvedBillableMinutes / 60) * line.snapshotHourlyRate
      map.set(line.developerId, existing)
    }
    return Array.from(map.values()).sort(
      (a, b) => b.claimedMinutes - a.claimedMinutes
    )
  }, [periodFilteredLines])

  const projectMap = useMemo(() => {
    const map = new Map<string, { code: string; name: string }>()
    for (const p of projects) map.set(p.id, { code: p.code, name: p.name })
    return map
  }, [projects])

  const isExceptionLine = useCallback(
    (line: TimesheetLineItem): boolean => {
      if (line.evidenceStatus === 'disputed' || line.evidenceStatus === 'needs_clarification') {
        return true
      }
      if ((line.clarificationRanges ?? []).some((r) => r.status !== 'resolved')) {
        return true
      }
      if (line.provenance === 'manual_entry' && line.evidenceStatus !== 'approved') {
        return true
      }
      const t = taskById.get(line.taskId)
      if (t && t.estimateMinutes > 0 && line.evidenceStatus !== 'approved') {
        const totalLogged = taskLoggedMinutesMap.get(line.taskId) ?? 0
        if (totalLogged > t.estimateMinutes) return true
      }
      return false
    },
    [taskById, taskLoggedMinutesMap]
  )

  const baseFilteredLines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return periodFilteredLines.filter((line) => {
      if (filterDeveloperId !== 'all' && line.developerId !== filterDeveloperId) {
        return false
      }
      if (filterProjectId !== 'all' && line.projectId !== filterProjectId) {
        return false
      }
      if (focusQueueMode && !isExceptionLine(line)) {
        return false
      }
      if (q) {
        const match =
          line.taskCode.toLowerCase().includes(q) ||
          line.taskTitle.toLowerCase().includes(q) ||
          line.developerName.toLowerCase().includes(q) ||
          line.developerNote.toLowerCase().includes(q) ||
          line.workMode.toLowerCase().includes(q)
        if (!match) return false
      }
      return true
    })
  }, [
    periodFilteredLines,
    filterDeveloperId,
    filterProjectId,
    focusQueueMode,
    isExceptionLine,
    searchQuery,
  ])

  const exceptionCount = useMemo(
    () => periodFilteredLines.filter(isExceptionLine).length,
    [periodFilteredLines, isExceptionLine]
  )

  const statusCounts = useMemo(() => {
    const counts = {
      all: baseFilteredLines.length,
      pending: 0,
      approved: 0,
      needs_clarification: 0,
      disputed: 0,
      flagged: 0,
    }
    for (const l of baseFilteredLines) {
      if (l.evidenceStatus === 'approved') counts.approved += 1
      else counts.pending += 1
      if (l.evidenceStatus === 'needs_clarification') counts.needs_clarification += 1
      if (l.evidenceStatus === 'disputed') counts.disputed += 1
      if (
        l.evidenceStatus === 'needs_clarification' ||
        l.evidenceStatus === 'disputed'
      ) {
        counts.flagged += 1
      }
    }
    return counts
  }, [baseFilteredLines])

  const filteredLines = useMemo(() => {
    const statusFiltered =
      filterStatus === 'all'
        ? baseFilteredLines
        : filterStatus === 'pending'
          ? baseFilteredLines.filter((l) => l.evidenceStatus !== 'approved')
          : filterStatus === 'flagged'
            ? baseFilteredLines.filter(
                (l) =>
                  l.evidenceStatus === 'needs_clarification' ||
                  l.evidenceStatus === 'disputed'
              )
            : baseFilteredLines.filter((l) => l.evidenceStatus === filterStatus)

    return [...statusFiltered].sort((a, b) => {
      if (sortBy === 'date_desc') {
        const d = b.workDate.localeCompare(a.workDate)
        return d !== 0 ? d : b.startTime.localeCompare(a.startTime)
      }
      if (sortBy === 'date_asc') {
        const d = a.workDate.localeCompare(b.workDate)
        return d !== 0 ? d : a.startTime.localeCompare(b.startTime)
      }
      if (sortBy === 'hours_desc') {
        return b.claimedMinutes - a.claimedMinutes
      }
      if (sortBy === 'attention') {
        const r =
          getStatusMeta(a.evidenceStatus).attentionRank -
          getStatusMeta(b.evidenceStatus).attentionRank
        return r !== 0 ? r : b.workDate.localeCompare(a.workDate)
      }
      return a.developerName.localeCompare(b.developerName)
    })
  }, [baseFilteredLines, filterStatus, sortBy])

  // Scoped multi-select state (only IDs present in current filteredLines)
  const filteredIdSet = useMemo(
    () => new Set(filteredLines.map((l) => l.id)),
    [filteredLines]
  )
  const activeSelectedIds = useMemo(() => {
    const s = new Set<string>()
    selectedIds.forEach((id) => {
      if (filteredIdSet.has(id)) s.add(id)
    })
    return s
  }, [selectedIds, filteredIdSet])

  const selectedLines = useMemo(
    () => filteredLines.filter((l) => activeSelectedIds.has(l.id)),
    [filteredLines, activeSelectedIds]
  )
  const selectedApprovableLines = useMemo(
    () => selectedLines.filter((l) => !l.isLocked && l.evidenceStatus !== 'approved'),
    [selectedLines]
  )
  const selectedLockableLines = useMemo(
    () => selectedLines.filter((l) => !l.isLocked && l.evidenceStatus === 'approved'),
    [selectedLines]
  )

  const allVisibleSelected =
    filteredLines.length > 0 && activeSelectedIds.size === filteredLines.length
  const someVisibleSelected =
    activeSelectedIds.size > 0 && !allVisibleSelected

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected
    }
  }, [someVisibleSelected])

  const submittableDrafts = useMemo(() => {
    const ownOnly = !canApprove && !isSuperOrOwner
    return baseFilteredLines.filter(
      (l) =>
        (!ownOnly || l.developerId === activeUser.id) &&
        (l.timesheetStatus === 'draft' || !l.timesheetStatus)
    )
  }, [baseFilteredLines, canApprove, isSuperOrOwner, activeUser.id])

  const approvableUncontested = useMemo(() => {
    return baseFilteredLines.filter(
      (l) =>
        !l.isLocked &&
        l.evidenceStatus !== 'approved' &&
        l.evidenceStatus !== 'disputed' &&
        l.evidenceStatus !== 'needs_clarification'
    )
  }, [baseFilteredLines])

  const heldContestedCount = useMemo(() => {
    return baseFilteredLines.filter(
      (l) =>
        l.evidenceStatus === 'disputed' ||
        l.evidenceStatus === 'needs_clarification'
    ).length
  }, [baseFilteredLines])

  const totals = useMemo(() => {
    const devIds = new Set<string>()
    const res = filteredLines.reduce(
      (acc, l) => {
        devIds.add(l.developerId)
        acc.elapsed += l.elapsedMinutes
        acc.claimed += l.claimedMinutes
        acc.observed += l.observedMinutes
        acc.supported += l.supportedMinutes
        acc.approved += l.approvedBillableMinutes
        acc.billableAmount += (l.approvedBillableMinutes / 60) * l.snapshotHourlyRate
        if (l.evidenceStatus !== 'approved') acc.pendingCount += 1
        if (
          l.evidenceStatus === 'needs_clarification' ||
          l.evidenceStatus === 'disputed'
        ) {
          acc.attentionCount += 1
        }
        return acc
      },
      {
        elapsed: 0,
        claimed: 0,
        observed: 0,
        supported: 0,
        approved: 0,
        billableAmount: 0,
        pendingCount: 0,
        attentionCount: 0,
      }
    )
    return { ...res, uniqueDevCount: Math.max(1, devIds.size) }
  }, [filteredLines])

  const capDenominatorMinutes =
    activeTenant.weeklyCapMinutes * totals.uniqueDevCount
  const weeklyCapPct = Math.min(
    100,
    Math.round((totals.claimed / Math.max(1, capDenominatorMinutes)) * 100)
  )
  const approvalPct =
    totals.claimed > 0
      ? Math.min(100, Math.round((totals.approved / totals.claimed) * 100))
      : 0

  const hasActiveFilters =
    filterDeveloperId !== 'all' ||
    filterProjectId !== 'all' ||
    filterStatus !== 'all' ||
    periodPreset !== 'all' ||
    focusQueueMode ||
    searchQuery.trim().length > 0

  function resetFilters() {
    setFilterDeveloperId('all')
    setFilterProjectId('all')
    setFilterStatus('all')
    setPeriodPreset('all')
    setCustomStart('')
    setCustomEnd('')
    setFocusQueueMode(false)
    setSearchQuery('')
  }

  const executeManagerDecision = useCallback(
    (
      lineId: string,
      decision: 'approve' | 'ask_clarification' | 'adjust_with_reason' | 'reject',
      reason: string,
      adjustedMinutes?: number,
      lockLine = false
    ) => {
      const res = reviewTimesheetLine(
        lineId,
        decision,
        reason,
        adjustedMinutes,
        canLock ? lockLine : false
      )
      notifyFeedback({ ok: res.ok, text: res.message })
      if (res.ok) {
        setOpenReviewId((prev) => (prev === lineId ? null : prev))
        setLockPerCard((prev) => ({ ...prev, [lineId]: false }))
      }
    },
    [reviewTimesheetLine, canLock]
  )

  const handleQuickApprove = useCallback(
    (line: TimesheetLineItem) => {
      executeManagerDecision(
        line.id,
        'approve',
        'Verified against task acceptance criteria and developer notes.',
        undefined,
        false
      )
    },
    [executeManagerDecision]
  )

  // Keyboard Triage Shortcuts (J/K navigate, A quick approve, C clarify time slice, E evidence drawer)
  const safeFocusedIndex =
    filteredLines.length === 0 ? -1 : Math.min(focusedIndex, filteredLines.length - 1)
  const focusedLine =
    focusQueueMode && safeFocusedIndex >= 0 ? filteredLines[safeFocusedIndex] : null

  useEffect(() => {
    if (!focusQueueMode || viewMode !== 'entries' || filteredLines.length === 0) return
    function handleKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (evidenceDrawerLineId || pendingReviewConfirm || pendingDisputeConfirm) return

      const key = e.key.toLowerCase()
      if (key === 'j') {
        e.preventDefault()
        setFocusedIndex((idx) => {
          const next = Math.min(filteredLines.length - 1, idx + 1)
          const line = filteredLines[next]
          if (line) cardRefs.current[line.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          return next
        })
      } else if (key === 'k') {
        e.preventDefault()
        setFocusedIndex((idx) => {
          const next = Math.max(0, idx - 1)
          const line = filteredLines[next]
          if (line) cardRefs.current[line.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          return next
        })
      } else if (key === 'a' && focusedLine && canApprove && !focusedLine.isLocked && focusedLine.evidenceStatus !== 'approved') {
        e.preventDefault()
        handleQuickApprove(focusedLine)
      } else if (key === 'c' && focusedLine && canReview && !focusedLine.isLocked) {
        e.preventDefault()
        setOpenReviewId(focusedLine.id)
        setReviewPanelTab((prev) => ({ ...prev, [focusedLine.id]: 'slice' }))
      } else if (key === 'e' && focusedLine) {
        e.preventDefault()
        setEvidenceDrawerLineId(focusedLine.id)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [
    focusQueueMode,
    viewMode,
    filteredLines,
    focusedLine,
    canApprove,
    canReview,
    evidenceDrawerLineId,
    pendingReviewConfirm,
    pendingDisputeConfirm,
    handleQuickApprove,
  ])

  function handlePanelDecision(
    line: TimesheetLineItem,
    decision: 'approve' | 'ask_clarification' | 'adjust_with_reason' | 'reject'
  ) {
    const defaultReason =
      decision === 'approve'
        ? 'Verified against task acceptance criteria and developer notes.'
        : decision === 'ask_clarification'
          ? 'Please add a brief note explaining the unobserved interval before billing close.'
          : ''
    const reason = (managerReasons[line.id] ?? defaultReason).trim()
    const lockLine = Boolean(canLock && lockPerCard[line.id])

    if (decision === 'adjust_with_reason') {
      const rawDraft = managerAdjustDrafts[line.id]
      const adjusted =
        rawDraft !== undefined && rawDraft.trim() !== ''
          ? Math.max(0, Math.min(720, Math.round(Number(rawDraft))))
          : line.claimedMinutes
      if (Number.isNaN(adjusted)) return
      setPendingReviewConfirm({
        line,
        decision,
        reason,
        adjustedMinutes: adjusted,
        lockLine,
      })
      return
    }

    if (decision === 'reject') {
      setPendingReviewConfirm({
        line,
        decision,
        reason,
        lockLine: false,
      })
      return
    }

    executeManagerDecision(line.id, decision, reason, undefined, lockLine)
  }

  function toggleSelect(lineId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(lineId)) next.delete(lineId)
      else next.add(lineId)
      return next
    })
  }

  function toggleSelectGroup(lineIds: string[]) {
    const allSelected = lineIds.every((id) => activeSelectedIds.has(id))
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allSelected) {
        lineIds.forEach((id) => next.delete(id))
      } else {
        lineIds.forEach((id) => next.add(id))
      }
      return next
    })
  }

  const visibleTabs: { id: ViewMode; label: string }[] = useMemo(() => {
    const tabs: { id: ViewMode; label: string }[] = [{ id: 'entries', label: 'Entries' }]
    if (canViewTeam) tabs.push({ id: 'by_developer', label: 'By Developer' })
    tabs.push({ id: 'weekly_grid', label: 'Weekly Grid' })
    tabs.push({ id: 'reports', label: 'Work Reports' })
    return tabs
  }, [canViewTeam])

  function handleViewTabKeyDown(e: React.KeyboardEvent, idx: number) {
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % visibleTabs.length
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + visibleTabs.length) % visibleTabs.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = visibleTabs.length - 1
    if (nextIdx !== null) {
      e.preventDefault()
      const target = visibleTabs[nextIdx]
      setViewMode(target.id)
      tabRefs.current[target.id]?.focus()
    }
  }

  function openDraftEditor(line: TimesheetLineItem) {
    if (openDraftEditId === line.id) {
      setOpenDraftEditId(null)
      return
    }
    setOpenDraftEditId(line.id)
    setDraftTaskId((prev) => ({ ...prev, [line.id]: line.taskId }))
    setDraftWorkMode((prev) => ({ ...prev, [line.id]: line.workMode }))
    setDraftNote((prev) => ({ ...prev, [line.id]: line.developerNote }))
    setSplitTimeDraft((prev) => ({
      ...prev,
      [line.id]: getMidpointTime(line.startTime, line.endTime),
    }))
    const projectTasks = activeTasks.filter((t) => t.projectId === line.projectId)
    const fallbackSecond =
      projectTasks.find((t) => t.id !== line.taskId)?.id ?? line.taskId
    setSplitSecondTaskId((prev) => ({ ...prev, [line.id]: fallbackSecond }))
    setSplitSecondMode((prev) => ({ ...prev, [line.id]: line.workMode }))
  }

  function renderTimesheetCard(line: TimesheetLineItem, idxInList?: number) {
    const status = getStatusMeta(line.evidenceStatus)
    const periodBadge =
      PERIOD_STATUS_BADGE[line.timesheetStatus ?? 'draft'] ?? PERIOD_STATUS_BADGE.draft
    const proj = projectMap.get(line.projectId)
    const task = taskById.get(line.taskId)
    const totalTaskLogged = taskLoggedMinutesMap.get(line.taskId) ?? 0
    const taskEst = task?.estimateMinutes ?? 0
    const taskBudgetPct = taskEst > 0 ? Math.round((totalTaskLogged / taskEst) * 100) : 0
    const showBudgetWarning = taskEst > 0 && taskBudgetPct >= 90

    const artifactCount = artifactCountByTask.get(line.taskId) ?? 0
    const lineBillableValue =
      (line.approvedBillableMinutes / 60) * line.snapshotHourlyRate
    const isExpanded = Boolean(expandedDetails[line.id])
    const isReviewOpen = openReviewId === line.id
    const currentReviewTab = reviewPanelTab[line.id] ?? 'slice'
    const isClarifyOpen = openClarifyId === line.id
    const isDraftEditOpen = openDraftEditId === line.id
    const currentDraftTab = draftEditTab[line.id] ?? 'edit'
    const isOwnEntry = line.developerId === activeUser.id
    const canClarifyOwn =
      !line.isLocked &&
      (isOwnEntry || activeUser.role === 'developer') &&
      !isFinance
    const canEditDraft =
      !line.isLocked &&
      (!line.timesheetStatus || line.timesheetStatus === 'draft') &&
      (isOwnEntry || isSuperOrOwner) &&
      !isFinance

    const isFocused =
      focusQueueMode && idxInList !== undefined && idxInList === safeFocusedIndex
    const isSelected = activeSelectedIds.has(line.id)

    const clarifyText = (clarificationDrafts[line.id] ?? '').trim()
    const clarifyValid = clarifyText.length >= 5

    const managerReasonText = (managerReasons[line.id] ?? '').trim()
    const managerReasonValid = managerReasonText.length >= 5
    const adjustDraftStr =
      managerAdjustDrafts[line.id] ?? String(line.claimedMinutes)
    const adjustNum =
      adjustDraftStr.trim() === ''
        ? null
        : Math.max(0, Math.min(720, Math.round(Number(adjustDraftStr))))
    const adjustValid = adjustNum !== null && !Number.isNaN(adjustNum)

    const clarificationRanges = line.clarificationRanges ?? []
    const isHighlighted = highlightedLineId === line.id

    return (
      <article
        key={line.id}
        ref={(el) => {
          cardRefs.current[line.id] = el
        }}
        className={`group rounded-2xl bg-white dark:bg-[#131319] transition-all duration-200 overflow-hidden ${
          isHighlighted
            ? 'ring-2 ring-amber-500 shadow-[0_0_0_4px_rgba(245,158,11,0.18),0_10px_28px_-8px_rgba(245,158,11,0.28)]'
            : isFocused
              ? 'ring-2 ring-[#6d25da] shadow-[0_8px_28px_-8px_rgba(109,37,218,0.28)]'
              : isSelected
                ? 'ring-2 ring-[#6d25da]/60 bg-[#6d25da]/[0.02] dark:bg-[#6d25da]/[0.06]'
                : 'ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] shadow-[0_1px_2px_rgba(15,5,31,0.03),0_4px_14px_-6px_rgba(15,5,31,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_6px_18px_-8px_rgba(0,0,0,0.45)] hover:ring-[#6d25da]/25 dark:hover:ring-[#a87ce9]/30'
        }`}
      >
        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Row 1: Checkbox + Identity + Budget Warning + Status Pills */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="pt-1 shrink-0">
                <input
                  type="checkbox"
                  aria-label={`Select ${line.taskCode} by ${line.developerName} on ${line.workDate}`}
                  checked={isSelected}
                  onChange={() => toggleSelect(line.id)}
                  className="h-4 w-4 rounded cursor-pointer"
                />
              </div>

              <div
                title={line.developerName}
                className="h-9 w-9 rounded-xl bg-[#6d25da]/10 dark:bg-[#6d25da]/20 text-[#581eae] dark:text-[#c5a8f0] font-bold text-xs flex items-center justify-center shrink-0 ring-1 ring-[#6d25da]/15"
              >
                {getInitials(line.developerName)}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#6d25da] dark:text-[#c5a8f0] bg-[#6d25da]/[0.08] dark:bg-[#6d25da]/20 px-2 py-0.5 rounded-md">
                    {line.taskCode}
                  </span>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-white leading-snug">
                    {line.taskTitle}
                  </h3>
                  {showBudgetWarning && (
                    <span
                      title={`Task total logged (${formatDuration(totalTaskLogged)}) vs estimate (${formatDuration(taskEst)})`}
                      className={`inline-flex items-center gap-1 text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-full ${
                        taskBudgetPct > 100
                          ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 ring-1 ring-rose-500/25'
                          : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25'
                      }`}
                    >
                      {taskBudgetPct}% of {formatDuration(taskEst)} est.
                    </span>
                  )}
                  {line.isLocked && (
                    <span
                      title="Locked for closed billing period — immutable. Issue a credit/adjustment entry if changes are needed."
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-300"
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
                        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                      <span>Locked</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">
                    {line.developerName}
                  </span>
                  {proj && (
                    <>
                      <span className="opacity-40">•</span>
                      <span className="truncate max-w-[180px]">{proj.name}</span>
                    </>
                  )}
                  <span className="opacity-40">•</span>
                  <span className="font-mono text-zinc-600 dark:text-zinc-300">
                    {line.workDate} · {line.startTime}–{line.endTime}
                  </span>
                  <span className="opacity-40">•</span>
                  <span className="capitalize text-[#6d25da] dark:text-[#c5a8f0] font-medium">
                    {line.workMode}
                  </span>
                  {line.provenance === 'manual_entry' && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium">
                      Manual
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <span
                title={`Timesheet period status: ${periodBadge.label}`}
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${periodBadge.cls}`}
              >
                {periodBadge.label}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${status.badge}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                {status.label}
              </span>
            </div>
          </div>

          {/* Row 2: Hours & Formatted Currency Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl bg-zinc-50/90 dark:bg-white/[0.03] px-3.5 py-2.5">
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Claimed</div>
              <div className="text-sm font-bold font-mono text-zinc-900 dark:text-white">
                {formatDuration(line.claimedMinutes)}
                <span className="ml-1 text-[11px] font-normal text-zinc-400">
                  ({line.claimedMinutes}m)
                </span>
              </div>
            </div>

            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Approved</div>
              <div className="text-sm font-bold font-mono text-emerald-700 dark:text-emerald-300">
                {formatDuration(line.approvedBillableMinutes)}
              </div>
            </div>

            {canSeeClientBilling ? (
              <>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Rate</div>
                  <div className="text-sm font-semibold font-mono text-zinc-800 dark:text-zinc-200">
                    {formatCurrency(line.snapshotHourlyRate, activeTenant.currency)}/hr
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Billable</div>
                  <div className="text-sm font-bold font-mono text-[#6d25da] dark:text-[#c5a8f0]">
                    {formatCurrency(lineBillableValue, activeTenant.currency)}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Observed</div>
                  <div className="text-sm font-semibold font-mono text-zinc-800 dark:text-zinc-200">
                    {formatDuration(line.observedMinutes)}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Supported</div>
                  <div className="text-sm font-bold font-mono text-[#6d25da] dark:text-[#c5a8f0]">
                    {formatDuration(line.supportedMinutes)}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Row 2b: Targeted Sub-Range Clarifications (inline visual slices + developer reply + PO slice resolution!) */}
          {clarificationRanges.length > 0 && !isFinance && (
            <div className="rounded-xl bg-amber-500/[0.06] dark:bg-amber-500/[0.09] ring-1 ring-amber-500/20 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-amber-800 dark:text-amber-300 text-[11.5px]">
                  Time-Slice Clarifications ({clarificationRanges.length})
                </span>
                <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                  Specific interval questions within {line.startTime}–{line.endTime}
                </span>
              </div>

              <SubRangeMiniBar
                startTime={line.startTime}
                endTime={line.endTime}
                ranges={clarificationRanges}
              />

              <div className="space-y-2">
                {clarificationRanges.map((cr) => {
                  const replyText = (sliceReplyDrafts[cr.id] ?? '').trim()
                  return (
                    <div
                      key={cr.id}
                      className="rounded-xl bg-white/90 dark:bg-[#14141c] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.07] p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300">
                            {cr.startTime}–{cr.endTime} · {formatDuration(cr.durationMinutes)}
                          </span>
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Asked by <strong>{cr.requestedBy}</strong>
                          </span>
                        </div>
                        <span
                          className={`text-[10.5px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            cr.status === 'resolved'
                              ? cr.resolutionOutcome === 'excluded_slice'
                                ? 'bg-zinc-200 dark:bg-white/10 text-zinc-600 dark:text-zinc-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : cr.status === 'answered'
                                ? 'bg-[#6d25da]/15 text-[#581eae] dark:text-[#d8c4f8]'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {cr.status === 'resolved'
                            ? cr.resolutionOutcome === 'excluded_slice'
                              ? 'Excluded'
                              : 'Slice Approved'
                            : cr.status}
                        </span>
                      </div>

                      <p className="text-zinc-800 dark:text-zinc-200 leading-relaxed">
                        {cr.question}
                      </p>

                      {cr.response && (
                        <div className="rounded-lg bg-[#6d25da]/[0.06] dark:bg-[#6d25da]/15 px-3 py-2 text-zinc-700 dark:text-zinc-200">
                          <span className="font-semibold text-[#581eae] dark:text-[#d8c4f8]">
                            {cr.respondedBy ?? line.developerName}:{' '}
                          </span>
                          {cr.response}
                        </div>
                      )}

                      {/* Developer direct reply to this specific slice */}
                      {cr.status === 'open' && canClarifyOwn && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            aria-label={`Explain ${cr.startTime} to ${cr.endTime}`}
                            placeholder={`Explain what happened during ${cr.startTime}–${cr.endTime} (min 5 chars)...`}
                            value={sliceReplyDrafts[cr.id] ?? ''}
                            onChange={(e) =>
                              setSliceReplyDrafts((prev) => ({
                                ...prev,
                                [cr.id]: e.target.value,
                              }))
                            }
                            className="flex-1 min-w-48 rounded-lg bg-zinc-50 dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={replyText.length < 5}
                            onClick={() => {
                              const res = respondToSubRangeClarification(
                                line.id,
                                cr.id,
                                replyText
                              )
                              notifyFeedback({ ok: res.ok, text: res.message })
                              if (res.ok) {
                                setSliceReplyDrafts((prev) => ({ ...prev, [cr.id]: '' }))
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#6d25da] hover:bg-[#581eae] disabled:opacity-45 text-white font-semibold cursor-pointer"
                          >
                            Reply to Slice
                          </button>
                        </div>
                      )}

                      {/* Reviewer quick resolution for this slice */}
                      {cr.status !== 'resolved' && canReview && !line.isLocked && (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          {canApprove && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = resolveSubRangeClarification(
                                  line.id,
                                  cr.id,
                                  'approved_slice',
                                  cr.response ? 'Developer clarification accepted.' : undefined
                                )
                                notifyFeedback({ ok: res.ok, text: res.message })
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              ✓ Approve Slice (+{formatDuration(cr.durationMinutes)})
                            </button>
                          )}
                          {canReject && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = resolveSubRangeClarification(
                                  line.id,
                                  cr.id,
                                  'excluded_slice',
                                  'Excluded after sub-range review.'
                                )
                                notifyFeedback({ ok: res.ok, text: res.message })
                              }}
                              className="px-2.5 py-1 rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-white/10 dark:hover:bg-white/15 text-zinc-800 dark:text-zinc-200 text-[11px] font-semibold cursor-pointer"
                            >
                              Exclude {formatDuration(cr.durationMinutes)}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Row 3: Note Preview */}
          {!isFinance && (line.developerNote || line.manualReason || line.managerComment) && (
            <div className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
              {line.developerNote && (
                <p className="line-clamp-2 leading-relaxed">
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                    Note:{' '}
                  </span>
                  {line.developerNote}
                </p>
              )}
              {line.manualReason && (
                <p className="text-amber-700 dark:text-amber-300">
                  <span className="font-semibold">Manual reason: </span>
                  {line.manualReason}
                </p>
              )}
              {line.managerComment && (
                <p className="text-[#581eae] dark:text-[#c5a8f0]">
                  <span className="font-semibold">Reviewer: </span>
                  {line.managerComment}
                </p>
              )}
            </div>
          )}

          {/* Row 4: Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() =>
                  setExpandedDetails((prev) => ({
                    ...prev,
                    [line.id]: !prev[line.id],
                  }))
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition cursor-pointer"
              >
                <svg
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 18l6-6-6-6" />
                </svg>
                <span>
                  {isExpanded ? 'Hide' : 'Breakdown'}
                  {line.disputeMessages.length > 0
                    ? ` & timeline (${line.disputeMessages.length})`
                    : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setEvidenceDrawerLineId(line.id)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6d25da] dark:text-[#c5a8f0] hover:underline cursor-pointer"
              >
                <span>Evidence &amp; Context</span>
                {artifactCount > 0 && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-[#6d25da]/12 dark:bg-[#6d25da]/25">
                    {artifactCount}
                  </span>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {line.isLocked && (
                <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                  Locked billing entry (read-only)
                </span>
              )}

              {canEditDraft && (
                <button
                  type="button"
                  aria-expanded={isDraftEditOpen}
                  onClick={() => openDraftEditor(line)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isDraftEditOpen
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-zinc-200'
                  }`}
                >
                  {isDraftEditOpen ? 'Close Edit' : 'Edit / Split Draft'}
                </button>
              )}

              {canClarifyOwn && (
                <button
                  type="button"
                  aria-expanded={isClarifyOpen}
                  onClick={() =>
                    setOpenClarifyId((prev) => (prev === line.id ? null : line.id))
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isClarifyOpen
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-zinc-200'
                  }`}
                >
                  {isClarifyOpen ? 'Close Note' : 'Clarify / Dispute'}
                </button>
              )}

              {canReview && !line.isLocked && (
                <>
                  {canApprove && line.evidenceStatus !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleQuickApprove(line)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-xs font-semibold transition cursor-pointer shadow-xs"
                    >
                      ✓ Quick Approve ({formatDuration(line.claimedMinutes)})
                    </button>
                  )}
                  <button
                    type="button"
                    aria-expanded={isReviewOpen}
                    onClick={() =>
                      setOpenReviewId((prev) => (prev === line.id ? null : line.id))
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      isReviewOpen
                        ? 'bg-[#6d25da] text-white'
                        : 'bg-[#6d25da]/10 hover:bg-[#6d25da]/15 text-[#581eae] dark:bg-[#6d25da]/20 dark:hover:bg-[#6d25da]/30 dark:text-[#c5a8f0]'
                    }`}
                  >
                    {isReviewOpen ? 'Close Review' : 'Review / Clarify Slice'}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Expandable Breakdown & Structured Chronological Timeline */}
          {isExpanded && (
            <div className="dp-view-enter pt-3 border-t border-zinc-100 dark:border-white/[0.06] space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] px-3 py-2">
                  <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400">Elapsed</div>
                  <div className="font-mono font-semibold text-zinc-900 dark:text-white">
                    {line.elapsedMinutes}m
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] px-3 py-2">
                  <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400">Claimed</div>
                  <div className="font-mono font-semibold text-zinc-900 dark:text-white">
                    {line.claimedMinutes}m
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] px-3 py-2">
                  <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400">Observed</div>
                  <div className="font-mono font-semibold text-zinc-900 dark:text-white">
                    {isFinance ? 'Restricted' : `${line.observedMinutes}m`}
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] px-3 py-2">
                  <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400">Supported</div>
                  <div className="font-mono font-semibold text-zinc-900 dark:text-white">
                    {line.supportedMinutes}m
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] px-3 py-2">
                  <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400">Period</div>
                  <div className="font-mono font-semibold capitalize text-zinc-900 dark:text-white">
                    {(line.timesheetStatus ?? 'draft').replace(/_/g, ' ')}
                  </div>
                </div>
              </div>

              {line.disputeMessages.length > 0 && (
                <div className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] p-3.5 space-y-2 text-xs">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Chronological Review &amp; Revision Timeline
                  </div>
                  <ol className="relative border-l border-zinc-200 dark:border-white/10 ml-1.5 pl-4 space-y-2.5">
                    {line.disputeMessages.map((msg, idx) => (
                      <li key={idx} className="relative">
                        <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-[#6d25da]" />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-zinc-900 dark:text-white">
                            {msg.author}{' '}
                            <span className="font-normal text-zinc-400">
                              ({msg.role.replace(/_/g, ' ')})
                            </span>
                          </span>
                          <span className="text-[10.5px] font-mono text-zinc-400">
                            {msg.timestamp}
                          </span>
                        </div>
                        <p className="text-zinc-700 dark:text-zinc-300 mt-0.5 leading-relaxed">
                          {msg.text}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}

          {/* Expandable Draft Edit & Time Split Drawer (for developers on unlocked drafts) */}
          {isDraftEditOpen && canEditDraft && (
            <div className="dp-view-enter rounded-xl bg-zinc-50 dark:bg-white/[0.03] ring-1 ring-zinc-200/70 dark:ring-white/[0.08] p-3.5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-zinc-200/70 dark:bg-white/[0.06] p-0.5">
                  <button
                    type="button"
                    onClick={() => setDraftEditTab((p) => ({ ...p, [line.id]: 'edit' }))}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      currentDraftTab === 'edit'
                        ? 'bg-white dark:bg-[#1a1a24] text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Edit Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftEditTab((p) => ({ ...p, [line.id]: 'split' }))}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      currentDraftTab === 'split'
                        ? 'bg-white dark:bg-[#1a1a24] text-zinc-900 dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    Split Across Two Tasks
                  </button>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  {line.startTime}–{line.endTime} ({formatDuration(line.claimedMinutes)})
                </span>
              </div>

              {currentDraftTab === 'edit' ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <span className="block text-[10.5px] font-semibold text-zinc-500 mb-1">
                        Task
                      </span>
                      <Select
                        aria-label="Edit draft task"
                        value={draftTaskId[line.id] ?? line.taskId}
                        onChange={(e) =>
                          setDraftTaskId((p) => ({ ...p, [line.id]: e.target.value }))
                        }
                        className="w-full !py-1.5 !text-xs"
                      >
                        {activeTasks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code}: {t.title}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <span className="block text-[10.5px] font-semibold text-zinc-500 mb-1">
                        Work Mode
                      </span>
                      <Select
                        aria-label="Edit draft work mode"
                        value={draftWorkMode[line.id] ?? line.workMode}
                        onChange={(e) =>
                          setDraftWorkMode((p) => ({
                            ...p,
                            [line.id]: e.target.value as WorkMode,
                          }))
                        }
                        className="w-full !py-1.5 !text-xs capitalize"
                      >
                        {WORK_MODES.map((m) => (
                          <option key={m} value={m}>
                            {m.charAt(0).toUpperCase() + m.slice(1)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div>
                    <span className="block text-[10.5px] font-semibold text-zinc-500 mb-1">
                      Developer Note
                    </span>
                    <input
                      type="text"
                      aria-label="Edit draft note"
                      value={draftNote[line.id] ?? line.developerNote}
                      onChange={(e) =>
                        setDraftNote((p) => ({ ...p, [line.id]: e.target.value }))
                      }
                      className="w-full rounded-lg bg-white dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setOpenDraftEditId(null)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-white/[0.07] text-zinc-700 dark:text-zinc-300 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = updateDraftTimesheetLine(line.id, {
                          taskId: draftTaskId[line.id] ?? line.taskId,
                          workMode: draftWorkMode[line.id] ?? line.workMode,
                          developerNote: draftNote[line.id] ?? line.developerNote,
                        })
                        notifyFeedback({ ok: res.ok, text: res.message })
                        if (res.ok) setOpenDraftEditId(null)
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#6d25da] hover:bg-[#581eae] text-white font-semibold cursor-pointer"
                    >
                      Save Draft
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Forgot to switch tasks mid-session? Split {line.startTime}–{line.endTime} at a midpoint into two contiguous entries.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <span className="block text-[10.5px] font-semibold text-zinc-500 mb-1">
                        Split At ({line.startTime}–{line.endTime})
                      </span>
                      <input
                        type="time"
                        aria-label="Split time"
                        min={line.startTime}
                        max={line.endTime}
                        value={
                          splitTimeDraft[line.id] ??
                          getMidpointTime(line.startTime, line.endTime)
                        }
                        onChange={(e) =>
                          setSplitTimeDraft((p) => ({ ...p, [line.id]: e.target.value }))
                        }
                        className="w-full rounded-lg bg-white dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <span className="block text-[10.5px] font-semibold text-zinc-500 mb-1">
                        Second Half Task
                      </span>
                      <Select
                        aria-label="Task for second split entry"
                        value={splitSecondTaskId[line.id] ?? line.taskId}
                        onChange={(e) =>
                          setSplitSecondTaskId((p) => ({ ...p, [line.id]: e.target.value }))
                        }
                        className="w-full !py-1.5 !text-xs"
                      >
                        {activeTasks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code}: {t.title}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <span className="block text-[10.5px] font-semibold text-zinc-500 mb-1">
                        Second Half Mode
                      </span>
                      <Select
                        aria-label="Work mode for second split entry"
                        value={splitSecondMode[line.id] ?? line.workMode}
                        onChange={(e) =>
                          setSplitSecondMode((p) => ({
                            ...p,
                            [line.id]: e.target.value as WorkMode,
                          }))
                        }
                        className="w-full !py-1.5 !text-xs capitalize"
                      >
                        {WORK_MODES.map((m) => (
                          <option key={m} value={m}>
                            {m.charAt(0).toUpperCase() + m.slice(1)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <input
                    type="text"
                    aria-label="Note for second split entry"
                    placeholder="Optional note for the second half..."
                    value={splitSecondNote[line.id] ?? ''}
                    onChange={(e) =>
                      setSplitSecondNote((p) => ({ ...p, [line.id]: e.target.value }))
                    }
                    className="w-full rounded-lg bg-white dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-3 py-1.5 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setOpenDraftEditId(null)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-white/[0.07] text-zinc-700 dark:text-zinc-300 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = splitDraftTimesheetLine(line.id, {
                          splitTime:
                            splitTimeDraft[line.id] ??
                            getMidpointTime(line.startTime, line.endTime),
                          secondTaskId: splitSecondTaskId[line.id] ?? line.taskId,
                          secondWorkMode: splitSecondMode[line.id] ?? line.workMode,
                          secondNote: splitSecondNote[line.id] ?? '',
                        })
                        notifyFeedback({ ok: res.ok, text: res.message })
                        if (res.ok) setOpenDraftEditId(null)
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#6d25da] hover:bg-[#581eae] text-white font-semibold cursor-pointer"
                    >
                      Split Entry
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Expandable Developer Clarification / Dispute Drawer */}
          {isClarifyOpen && canClarifyOwn && (
            <div className="dp-view-enter rounded-xl bg-zinc-50 dark:bg-white/[0.03] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  Add General Clarification or Open Dispute
                </span>
                <span
                  className={`font-mono text-[10.5px] ${
                    clarifyValid
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-zinc-400'
                  }`}
                >
                  {clarifyText.length}/5 min chars
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  aria-label={`Clarification or dispute explanation for ${line.taskCode}`}
                  placeholder="Write your explanation or dispute reason (min 5 chars)..."
                  value={clarificationDrafts[line.id] ?? ''}
                  onChange={(e) =>
                    setClarificationDrafts((prev) => ({
                      ...prev,
                      [line.id]: e.target.value,
                    }))
                  }
                  className="flex-1 min-w-56 rounded-lg bg-white dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6d25da]"
                />
                <button
                  type="button"
                  disabled={!clarifyValid}
                  onClick={() => {
                    if (!clarifyValid) return
                    respondToClarification(line.id, clarifyText)
                    setClarificationDrafts((prev) => ({ ...prev, [line.id]: '' }))
                    setOpenClarifyId(null)
                    notifyFeedback({
                      ok: true,
                      text: 'Clarification note added to timesheet entry.',
                    })
                  }}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold transition cursor-pointer"
                >
                  Send Clarification
                </button>
                <button
                  type="button"
                  disabled={!clarifyValid}
                  onClick={() => {
                    if (!clarifyValid) return
                    setPendingDisputeConfirm({ line, reason: clarifyText })
                  }}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold transition cursor-pointer"
                >
                  Open Dispute
                </button>
              </div>
            </div>
          )}

          {/* Expandable Reviewer Decision Panel — Tabs: Clarify Time Slice (Interactive Brush!) OR Whole Entry Decision */}
          {isReviewOpen && canReview && !line.isLocked && (
            <div className="dp-view-enter rounded-xl bg-[#6d25da]/[0.04] dark:bg-[#6d25da]/10 ring-1 ring-[#6d25da]/15 p-3.5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-white/80 dark:bg-white/[0.06] p-0.5 ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08]">
                  <button
                    type="button"
                    onClick={() =>
                      setReviewPanelTab((prev) => ({ ...prev, [line.id]: 'slice' }))
                    }
                    className={`px-3 py-1 rounded-md font-semibold transition cursor-pointer ${
                      currentReviewTab === 'slice'
                        ? 'bg-[#6d25da] text-white shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    Clarify Time Slice
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReviewPanelTab((prev) => ({ ...prev, [line.id]: 'whole' }))
                    }
                    className={`px-3 py-1 rounded-md font-semibold transition cursor-pointer ${
                      currentReviewTab === 'whole'
                        ? 'bg-[#6d25da] text-white shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    Whole Entry Decision
                  </button>
                </div>

                {canLock && currentReviewTab === 'whole' && (
                  <label className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(lockPerCard[line.id])}
                      onChange={(e) =>
                        setLockPerCard((prev) => ({
                          ...prev,
                          [line.id]: e.target.checked,
                        }))
                      }
                    />
                    Lock this entry on approval
                  </label>
                )}
              </div>

              {currentReviewTab === 'slice' ? (
                <SubRangeClarificationBar
                  line={line}
                  rollups={activityRollups}
                  artifacts={evidenceArtifacts}
                  hideObservationDetails={isFinance}
                  onRequestClarification={(input) => {
                    const res = requestSubRangeClarification(line.id, input)
                    notifyFeedback({ ok: res.ok, text: res.message })
                    if (res.ok) {
                      setOpenReviewId(null)
                    }
                  }}
                />
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Audit reason for ${line.taskCode}`}
                      placeholder="Enter audit reason (required for Adjust or Reject, min 5 chars)..."
                      value={managerReasons[line.id] ?? ''}
                      onChange={(e) =>
                        setManagerReasons((prev) => ({
                          ...prev,
                          [line.id]: e.target.value,
                        }))
                      }
                      className="flex-1 min-w-56 rounded-lg bg-white dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-3 py-2 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6d25da]"
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Adjusted (m):
                      </span>
                      <input
                        type="number"
                        aria-label={`Adjusted billable minutes for ${line.taskCode}`}
                        min={0}
                        max={720}
                        value={adjustDraftStr}
                        onChange={(e) =>
                          setManagerAdjustDrafts((prev) => ({
                            ...prev,
                            [line.id]: e.target.value,
                          }))
                        }
                        className="w-20 rounded-lg bg-white dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-2 text-zinc-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-[#6d25da]"
                        title="Adjusted billable minutes"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {canApprove && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePanelDecision(line, 'approve')}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition cursor-pointer"
                          >
                            ✓ Approve ({formatDuration(line.claimedMinutes)})
                          </button>
                          <button
                            type="button"
                            disabled={!managerReasonValid || !adjustValid}
                            onClick={() => handlePanelDecision(line, 'adjust_with_reason')}
                            className="px-3.5 py-1.5 rounded-lg bg-[#702fe3] hover:bg-[#5f21cc] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold transition cursor-pointer"
                          >
                            Approve Adjusted ({adjustValid ? formatDuration(adjustNum!) : '—'})
                          </button>
                        </>
                      )}
                      {canReject && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePanelDecision(line, 'ask_clarification')}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold transition cursor-pointer"
                          >
                            Ask Clarification (Full)
                          </button>
                          <button
                            type="button"
                            disabled={!managerReasonValid}
                            onClick={() => handlePanelDecision(line, 'reject')}
                            className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold transition cursor-pointer"
                          >
                            Reject / Dispute
                          </button>
                        </>
                      )}
                    </div>
                    <span
                      className={`font-mono text-[10.5px] ${
                        managerReasonValid
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-zinc-400'
                      }`}
                    >
                      {managerReasonText.length}/5 min chars
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </article>
    )
  }

  const groupedByDeveloper = useMemo(() => {
    const groups = new Map<
      string,
      {
        developerId: string
        developerName: string
        lines: TimesheetLineItem[]
        claimed: number
        approved: number
        pending: number
        billable: number
      }
    >()
    for (const line of filteredLines) {
      const g = groups.get(line.developerId) ?? {
        developerId: line.developerId,
        developerName: line.developerName,
        lines: [],
        claimed: 0,
        approved: 0,
        pending: 0,
        billable: 0,
      }
      g.lines.push(line)
      g.claimed += line.claimedMinutes
      g.approved += line.approvedBillableMinutes
      if (line.evidenceStatus !== 'approved') g.pending += 1
      g.billable += (line.approvedBillableMinutes / 60) * line.snapshotHourlyRate
      groups.set(line.developerId, g)
    }
    return Array.from(groups.values()).sort((a, b) => b.claimed - a.claimed)
  }, [filteredLines])

  const selectedProjectName =
    filterProjectId === 'all'
      ? 'all projects'
      : projectMap.get(filterProjectId)?.name ?? 'selected project'

  const draftMinutesTotal = submittableDrafts.reduce(
    (sum, l) => sum + l.claimedMinutes,
    0
  )
  const uncontestedMinutesTotal = approvableUncontested.reduce(
    (sum, l) => sum + l.claimedMinutes,
    0
  )

  const evidenceDrawerLine = evidenceDrawerLineId
    ? timesheetLines.find((l) => l.id === evidenceDrawerLineId) ?? null
    : null

  return (
    <div className="space-y-6">
      {/* Unified Header + Accessible View Switcher + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white">
            {canViewTeam
              ? 'Team Timesheets & Review'
              : isFinance
                ? 'Approved Billing Hours'
                : `${activeUser.name}’s Timesheets`}
          </h2>
          {viewMode !== 'reports' && (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-300">
              {filteredLines.length} {filteredLines.length === 1 ? 'entry' : 'entries'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div
            role="tablist"
            aria-label="Timesheets view mode"
            className="inline-flex rounded-xl bg-zinc-100 dark:bg-white/[0.05] p-0.5"
          >
            {visibleTabs.map((tab, idx) => {
              const active = viewMode === tab.id
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => setViewMode(tab.id)}
                  onKeyDown={(e) => handleViewTabKeyDown(e, idx)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6d25da] ${
                    active
                      ? 'bg-white dark:bg-[#1a1a24] text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          {viewMode !== 'reports' && canSubmit && (
            <button
              type="button"
              disabled={submittableDrafts.length === 0}
              onClick={() => setConfirmSubmitOpen(true)}
              className="min-h-[36px] px-3.5 py-2 rounded-xl bg-[#702fe3] hover:bg-[#5f21cc] disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] font-semibold text-white transition cursor-pointer shadow-xs"
            >
              Submit Drafts ({submittableDrafts.length})
            </button>
          )}

          {viewMode !== 'reports' && canApprove && (
            <button
              type="button"
              disabled={approvableUncontested.length === 0}
              onClick={() => setConfirmBulkApproveOpen(true)}
              className="min-h-[36px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] font-semibold text-white transition cursor-pointer shadow-xs"
            >
              ✓ Approve Uncontested ({approvableUncontested.length})
            </button>
          )}
        </div>
      </div>

      {/* Pinned Developer Action Banner: Never miss an asked clarification even under active filters */}
      {viewMode !== 'reports' && myPendingClarificationLines.length > 0 && (
        <div
          role="region"
          aria-label="Clarifications waiting for your reply"
          className="rounded-2xl bg-amber-500/[0.08] dark:bg-amber-500/[0.12] ring-1 ring-amber-500/30 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
              <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                {myPendingClarificationLines.length}{' '}
                {myPendingClarificationLines.length === 1
                  ? 'submitted entry is'
                  : 'submitted entries are'}{' '}
                waiting for your clarification
                {myOpenSliceCount > 0
                  ? ` (${myOpenSliceCount} specific time ${myOpenSliceCount === 1 ? 'slice' : 'slices'})`
                  : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {myPendingClarificationLines.slice(0, 4).map((l) => {
                const openSlices = (l.clarificationRanges ?? []).filter(
                  (r) => r.status === 'open'
                )
                const chipLabel =
                  openSlices.length > 0
                    ? `${l.taskCode} · ${openSlices[0].startTime}–${openSlices[0].endTime}${
                        openSlices.length > 1 ? ` (+${openSlices.length - 1})` : ''
                      }`
                    : `${l.taskCode} · ${l.workDate}`
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => jumpToClarificationLine(l, false)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#15151d] hover:bg-amber-500/15 ring-1 ring-amber-500/25 text-[11px] font-semibold text-amber-900 dark:text-amber-200 transition cursor-pointer"
                  >
                    <span className="font-mono">{chipLabel}</span>
                    <span aria-hidden="true">→</span>
                  </button>
                )
              })}
              {myPendingClarificationLines.length > 4 && (
                <span className="text-[11px] font-medium text-amber-800/80 dark:text-amber-300/80 px-1">
                  +{myPendingClarificationLines.length - 4} more
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => jumpToClarificationLine(myPendingClarificationLines[0], true)}
            className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            Review &amp; Reply ({myPendingClarificationLines.length})
          </button>
        </div>
      )}

      {/* Verified Work Reports Tab */}
      {viewMode === 'reports' ? (
        <PortableWorkReportPanel onFeedback={notifyFeedback} />
      ) : (
        <>
          {/* Clickable 4-Card KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <div className="rounded-2xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] p-4 space-y-2.5 shadow-[0_1px_2px_rgba(15,5,31,0.03)]">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-medium">Claimed Time</span>
                <span
                  title={
                    totals.uniqueDevCount > 1
                      ? `${totals.uniqueDevCount} developers × ${formatDuration(activeTenant.weeklyCapMinutes)}/wk cap`
                      : `Weekly cap: ${formatDuration(activeTenant.weeklyCapMinutes)}`
                  }
                  className="font-mono text-[11px] text-[#6d25da] dark:text-[#c5a8f0] font-semibold"
                >
                  {weeklyCapPct}% of cap
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono tracking-tight text-zinc-900 dark:text-white">
                  {formatDuration(totals.claimed)}
                </span>
                <span className="text-xs font-mono text-zinc-400">
                  / {formatDuration(capDenominatorMinutes)}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-white/[0.07] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    totals.claimed > capDenominatorMinutes
                      ? 'bg-rose-500'
                      : 'bg-[#6d25da]'
                  }`}
                  style={{ width: `${weeklyCapPct}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setFilterStatus((prev) => (prev === 'approved' ? 'all' : 'approved'))
              }
              title="Click to filter Approved entries"
              className={`text-left rounded-2xl bg-white dark:bg-[#131319] ring-1 p-4 space-y-2.5 shadow-[0_1px_2px_rgba(15,5,31,0.03)] transition cursor-pointer ${
                filterStatus === 'approved'
                  ? 'ring-emerald-500/60'
                  : 'ring-zinc-950/[0.06] dark:ring-white/[0.08] hover:ring-emerald-500/35'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-medium">Approved Hours</span>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  {approvalPct}%
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono tracking-tight text-zinc-900 dark:text-white">
                  {formatDuration(totals.approved)}
                </span>
                <span className="text-xs font-mono text-zinc-400">
                  ({totals.approved}m)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${approvalPct}%` }}
                />
              </div>
            </button>

            <div
              className={`rounded-2xl bg-white dark:bg-[#131319] ring-1 p-4 space-y-2 shadow-[0_1px_2px_rgba(15,5,31,0.03)] transition ${
                filterStatus === 'pending' || filterStatus === 'flagged'
                  ? 'ring-amber-500/60'
                  : 'ring-zinc-950/[0.06] dark:ring-white/[0.08]'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                <button
                  type="button"
                  onClick={() =>
                    setFilterStatus((prev) => (prev === 'pending' ? 'all' : 'pending'))
                  }
                  className="font-medium hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  Awaiting Review
                </button>
                {totals.attentionCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setFilterStatus((prev) => (prev === 'flagged' ? 'all' : 'flagged'))
                    }
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 cursor-pointer"
                  >
                    {totals.attentionCount} flagged
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  setFilterStatus((prev) => (prev === 'pending' ? 'all' : 'pending'))
                }
                className="flex items-baseline gap-2 cursor-pointer text-left"
              >
                <span className="text-2xl font-bold font-mono tracking-tight text-zinc-900 dark:text-white">
                  {totals.pendingCount}
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  {totals.pendingCount === 1 ? 'entry pending' : 'entries pending'}
                </span>
              </button>
              <div className="text-[11px] text-zinc-400 dark:text-zinc-500 font-mono">
                Observed: {isFinance ? 'Restricted' : formatDuration(totals.observed)} ·
                Supported: {formatDuration(totals.supported)}
              </div>
            </div>

            <div className="rounded-2xl bg-[#6d25da]/[0.06] dark:bg-[#6d25da]/15 ring-1 ring-[#6d25da]/20 dark:ring-[#8b51e1]/30 p-4 space-y-2 shadow-[0_1px_2px_rgba(109,37,218,0.06)]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#581eae] dark:text-[#c5a8f0]">
                  {canSeeClientBilling ? 'Approved Billable' : 'Total Elapsed'}
                </span>
                <span className="font-mono text-[11px] text-[#6d25da] dark:text-[#c5a8f0]">
                  {canSeeClientBilling ? activeTenant.currency : 'Tracked'}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tracking-tight text-zinc-900 dark:text-white">
                {canSeeClientBilling
                  ? formatCurrency(totals.billableAmount, activeTenant.currency)
                  : formatDuration(totals.elapsed)}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                {canSeeClientBilling
                  ? `Elapsed total: ${formatDuration(totals.elapsed)}`
                  : 'View personal pay in Payments'}
              </div>
            </div>
          </div>

          <ActiveRulesSummaryBanner />

          {/* Scalable Developer Quick-Filter Strip */}
          {canViewTeam && developerSummaries.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Filter by Developer
                </span>
                {developerSummaries.length > 8 && (
                  <Select
                    aria-label="Select any developer"
                    searchable
                    value={filterDeveloperId}
                    onChange={(e) => setFilterDeveloperId(e.target.value)}
                    className="!py-1 !text-xs w-52"
                  >
                    <option value="all">
                      All Developers ({developerSummaries.length})
                    </option>
                    {developerSummaries.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({formatDuration(d.claimedMinutes)})
                      </option>
                    ))}
                  </Select>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={filterDeveloperId === 'all'}
                  onClick={() => setFilterDeveloperId('all')}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    filterDeveloperId === 'all'
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-xs'
                      : 'bg-white dark:bg-[#131319] text-zinc-600 dark:text-zinc-300 ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] hover:ring-[#6d25da]/30'
                  }`}
                >
                  <span>All Developers</span>
                  <span className="font-mono opacity-75">
                    ({developerSummaries.length})
                  </span>
                </button>

                {developerSummaries.slice(0, 8).map((dev) => {
                  const selected = filterDeveloperId === dev.id
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setFilterDeveloperId((prev) =>
                          prev === dev.id ? 'all' : dev.id
                        )
                      }
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                        selected
                          ? 'bg-[#6d25da] text-white shadow-xs'
                          : 'bg-white dark:bg-[#131319] text-zinc-700 dark:text-zinc-200 ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] hover:ring-[#6d25da]/30'
                      }`}
                    >
                      <span
                        className={`h-5 w-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                          selected
                            ? 'bg-white/20 text-white'
                            : 'bg-[#6d25da]/10 text-[#581eae] dark:bg-[#6d25da]/25 dark:text-[#c5a8f0]'
                        }`}
                      >
                        {getInitials(dev.name)}
                      </span>
                      <span className="font-semibold">{dev.name}</span>
                      <span
                        className={`font-mono text-[11px] ${
                          selected
                            ? 'text-white/85'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {formatDuration(dev.claimedMinutes)}
                      </span>
                      {dev.pendingCount > 0 && (
                        <span
                          className={`h-2 w-2 rounded-full ${
                            selected ? 'bg-amber-300' : 'bg-amber-500'
                          }`}
                          title={`${dev.pendingCount} pending`}
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Unified Filter, Focus Triage, Period, Sort & CSV Export Toolbar */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Status Filter Pills + Select All + Focus Queue */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {viewMode !== 'weekly_grid' && filteredLines.length > 0 && (
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.07] dark:ring-white/[0.08] text-zinc-600 dark:text-zinc-300 font-medium cursor-pointer mr-1">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="Select all visible entries"
                      checked={allVisibleSelected}
                      onChange={() => {
                        if (allVisibleSelected) setSelectedIds(new Set())
                        else setSelectedIds(new Set(filteredLines.map((l) => l.id)))
                      }}
                      className="h-3.5 w-3.5 rounded cursor-pointer"
                    />
                    <span className="hidden sm:inline">Select all</span>
                  </label>
                )}

                {[
                  { id: 'all', label: 'All', count: statusCounts.all },
                  { id: 'pending', label: 'Pending', count: statusCounts.pending },
                  { id: 'approved', label: 'Approved', count: statusCounts.approved },
                  {
                    id: 'needs_clarification',
                    label: 'Clarification',
                    count: statusCounts.needs_clarification,
                  },
                  { id: 'disputed', label: 'Disputed', count: statusCounts.disputed },
                ].map((tab) => {
                  const active = filterStatus === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilterStatus(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[#6d25da]/12 text-[#581eae] dark:bg-[#6d25da]/25 dark:text-[#c5a8f0] font-semibold ring-1 ring-[#6d25da]/25'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono text-[11px] opacity-75">
                        {tab.count}
                      </span>
                    </button>
                  )
                })}

                {canReview && (
                  <button
                    type="button"
                    aria-pressed={focusQueueMode}
                    onClick={() => {
                      setFocusQueueMode((v) => !v)
                      setFocusedIndex(0)
                      if (!focusQueueMode) {
                        setViewMode('entries')
                        setSortBy('attention')
                      }
                    }}
                    title="Show only exceptions needing review (disputed, flagged, manual, over-estimate) with keyboard shortcuts"
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer ${
                      focusQueueMode
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/18'
                    }`}
                  >
                    <span>Focus Queue</span>
                    <span className="font-mono text-[11px] opacity-85">
                      {exceptionCount}
                    </span>
                  </button>
                )}
              </div>

              {/* Search, Project, Period, Sort & Export CSV */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="search"
                  aria-label="Search timesheet entries by task, developer, or note"
                  placeholder="Search task, developer, note..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full sm:w-48 rounded-xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-1.5 text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#6d25da]"
                />

                <Select
                  value={filterProjectId}
                  onChange={(e) => setFilterProjectId(e.target.value)}
                  aria-label="Filter and scope actions by project"
                  className="rounded-xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-1.5 text-zinc-900 dark:text-white"
                >
                  <option value="all">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </Select>

                <Select
                  value={periodPreset}
                  onChange={(e) => setPeriodPreset(e.target.value as PeriodPreset)}
                  aria-label="Filter by pay period or date range"
                  className="rounded-xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-1.5 text-zinc-900 dark:text-white"
                >
                  <option value="all">All Dates</option>
                  <option value="this_week">This Week</option>
                  <option value="last_week">Last Week</option>
                  <option value="this_month">This Month</option>
                  <option value="custom">Custom Range...</option>
                </Select>

                {viewMode !== 'weekly_grid' && (
                  <Select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Sort timesheet entries"
                    className="rounded-xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] px-3 py-1.5 text-zinc-900 dark:text-white"
                  >
                    <option value="date_desc">Sort: Newest</option>
                    <option value="date_asc">Sort: Oldest</option>
                    <option value="hours_desc">Sort: Most Hours</option>
                    <option value="attention">Sort: Needs Attention</option>
                    <option value="developer">Sort: Developer A–Z</option>
                  </Select>
                )}

                <button
                  type="button"
                  disabled={filteredLines.length === 0}
                  onClick={() => {
                    downloadTimesheetsCsv(
                      filteredLines,
                      projectMap,
                      activeTenant.currency,
                      canSeeClientBilling,
                      'tiktrack-timesheets'
                    )
                    notifyFeedback({
                      ok: true,
                      text: `Exported ${filteredLines.length} filtered timesheet entry(s) to CSV.`,
                    })
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.08] dark:ring-white/[0.1] hover:bg-zinc-50 dark:hover:bg-white/[0.05] disabled:opacity-45 font-semibold text-zinc-700 dark:text-zinc-200 transition cursor-pointer"
                >
                  Export CSV
                </button>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-2.5 py-1.5 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold transition cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {periodPreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <label htmlFor={customStartId} className="font-semibold text-zinc-500 dark:text-zinc-400">
                    From
                  </label>
                  <input
                    id={customStartId}
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="rounded-lg bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-1 font-mono"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor={customEndId} className="font-semibold text-zinc-500 dark:text-zinc-400">
                    To
                  </label>
                  <input
                    id={customEndId}
                    type="date"
                    min={customStart || undefined}
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="rounded-lg bg-zinc-50 dark:bg-white/[0.04] ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-1 font-mono"
                  />
                </div>
              </div>
            )}

            {/* Keyboard Triage Hint Bar (Focus Queue Mode) */}
            {focusQueueMode && viewMode === 'entries' && filteredLines.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/[0.08] dark:bg-amber-500/[0.12] ring-1 ring-amber-500/25 px-4 py-2 text-[11.5px] text-amber-900 dark:text-amber-200">
                <span className="font-semibold">
                  Focus Queue Active ({safeFocusedIndex + 1} of {filteredLines.length} exceptions)
                </span>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                  <span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 font-bold">J</kbd> /{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 font-bold">K</kbd> Navigate
                  </span>
                  <span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 font-bold">A</kbd> Quick Approve
                  </span>
                  <span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 font-bold">C</kbd> Clarify Slice
                  </span>
                  <span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 font-bold">E</kbd> Evidence
                  </span>
                </div>
              </div>
            )}

            {/* Selective Multi-Select Bulk Action Bar */}
            {activeSelectedIds.size > 0 && viewMode !== 'weekly_grid' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#6d25da] text-white px-4 py-2.5 text-xs shadow-md shadow-[#6d25da]/25">
                <div className="flex items-center gap-2 font-semibold">
                  <span className="px-2 py-0.5 rounded-full bg-white/20 font-mono">
                    {activeSelectedIds.size}
                  </span>
                  <span>entry(s) selected</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canApprove && selectedApprovableLines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmSelectedApproveOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 font-semibold text-white cursor-pointer"
                    >
                      ✓ Approve Selected ({selectedApprovableLines.length})
                    </button>
                  )}

                  {canLock && selectedLockableLines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmSelectedLockOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 font-semibold text-white cursor-pointer"
                    >
                      Lock Approved ({selectedLockableLines.length})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      downloadTimesheetsCsv(
                        selectedLines,
                        projectMap,
                        activeTenant.currency,
                        canSeeClientBilling,
                        'tiktrack-selected-timesheets'
                      )
                      notifyFeedback({
                        ok: true,
                        text: `Exported ${selectedLines.length} selected entry(s) to CSV.`,
                      })
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-semibold text-white cursor-pointer"
                  >
                    Export Selected CSV
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Weekly Matrix Grid View, Empty State, Grouped By Developer, or Entries List */}
          {viewMode === 'weekly_grid' ? (
            <WeeklyMatrixView
              lines={baseFilteredLines}
              projectMap={projectMap}
              onSelectCell={({ projectId, search, date }) => {
                setFilterProjectId(projectId)
                setSearchQuery(search)
                setPeriodPreset('custom')
                setCustomStart(date)
                setCustomEnd(date)
                setViewMode('entries')
              }}
            />
          ) : filteredLines.length === 0 ? (
            <div className="rounded-2xl bg-zinc-50 dark:bg-white/[0.02] ring-1 ring-dashed ring-zinc-300 dark:ring-white/10 p-10 text-center space-y-2.5">
              <div className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {focusQueueMode
                  ? 'All clear — no exception entries awaiting review!'
                  : 'No logged task entries match your filters'}
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {scopedLines.length === 0
                  ? 'Sessions logged via Focus Timer or Manual Time Entry will appear here automatically.'
                  : 'Try adjusting the developer, project, period, status filter, or search query.'}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-1 px-3.5 py-1.5 rounded-xl bg-[#6d25da] hover:bg-[#581eae] text-white text-xs font-semibold transition cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : viewMode === 'by_developer' && canViewTeam ? (
            <div className="space-y-4">
              {groupedByDeveloper.map((group) => {
                const collapsed = Boolean(collapsedDevGroups[group.developerId])
                const groupLineIds = group.lines.map((l) => l.id)
                const allGroupSelected = groupLineIds.every((id) =>
                  activeSelectedIds.has(id)
                )
                return (
                  <section
                    key={group.developerId}
                    className="rounded-2xl bg-zinc-50/70 dark:bg-white/[0.02] ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.06] p-3 sm:p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          aria-label={`Select all ${group.lines.length} entries for ${group.developerName}`}
                          checked={allGroupSelected}
                          onChange={() => toggleSelectGroup(groupLineIds)}
                          className="h-4 w-4 rounded cursor-pointer"
                        />
                        <button
                          type="button"
                          aria-expanded={!collapsed}
                          onClick={() =>
                            setCollapsedDevGroups((prev) => ({
                              ...prev,
                              [group.developerId]: !prev[group.developerId],
                            }))
                          }
                          className="flex items-center gap-3 text-left cursor-pointer"
                        >
                          <div className="h-9 w-9 rounded-xl bg-[#6d25da] text-white font-bold text-xs flex items-center justify-center shadow-xs">
                            {getInitials(group.developerName)}
                          </div>
                          <div>
                            <div className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                              <span>{group.developerName}</span>
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white dark:bg-white/[0.07] text-zinc-600 dark:text-zinc-300">
                                {group.lines.length}{' '}
                                {group.lines.length === 1 ? 'log' : 'logs'}
                              </span>
                              {group.pending > 0 && (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                  {group.pending} pending
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                              Claimed {formatDuration(group.claimed)} · Approved{' '}
                              {formatDuration(group.approved)}
                              {canSeeClientBilling
                                ? ` · ${formatCurrency(group.billable, activeTenant.currency)}`
                                : ''}
                            </div>
                          </div>
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label={`Toggle ${group.developerName}'s entries`}
                        aria-expanded={!collapsed}
                        onClick={() =>
                          setCollapsedDevGroups((prev) => ({
                            ...prev,
                            [group.developerId]: !prev[group.developerId],
                          }))
                        }
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                      >
                        <svg
                          aria-hidden="true"
                          className={`w-4 h-4 transition-transform duration-200 ${collapsed ? '-rotate-90' : ''}`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </button>
                    </div>

                    {!collapsed && (
                      <div className="space-y-3">
                        {group.lines.map((line) => renderTimesheetCard(line))}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLines.map((line, idx) => renderTimesheetCard(line, idx))}
            </div>
          )}
        </>
      )}

      {/* Inline Evidence & Task Context Slide-Over Drawer */}
      <EvidenceContextDrawer
        line={evidenceDrawerLine}
        task={evidenceDrawerLine ? taskById.get(evidenceDrawerLine.taskId) : undefined}
        projectName={
          evidenceDrawerLine ? projectMap.get(evidenceDrawerLine.projectId)?.name : undefined
        }
        taskTotalLoggedMins={
          evidenceDrawerLine ? taskLoggedMinutesMap.get(evidenceDrawerLine.taskId) ?? 0 : 0
        }
        artifacts={evidenceArtifacts}
        rollups={activityRollups}
        annotations={annotations}
        isFinance={isFinance}
        onClose={() => setEvidenceDrawerLineId(null)}
      />

      {/* Confirmation: Submit Drafts */}
      <ConfirmDialog
        open={confirmSubmitOpen}
        title={`Submit ${submittableDrafts.length} draft entry${submittableDrafts.length === 1 ? '' : 's'}?`}
        description={`You are submitting ${submittableDrafts.length} draft entry${
          submittableDrafts.length === 1 ? '' : 's'
        } (${formatDuration(draftMinutesTotal)} total) in ${selectedProjectName} for manager review.`}
        confirmLabel={`Submit ${submittableDrafts.length} Draft(s)`}
        cancelLabel="Cancel"
        tone="primary"
        onConfirm={() => {
          const res = submitTimesheetPeriod(filterProjectId, {
            lineIds: submittableDrafts.map((l) => l.id),
            ownOnly: !canApprove && !isSuperOrOwner,
          })
          notifyFeedback({ ok: res.ok, text: res.message })
          setConfirmSubmitOpen(false)
        }}
        onCancel={() => setConfirmSubmitOpen(false)}
      />

      {/* Confirmation: Bulk Approve Uncontested */}
      <ConfirmDialog
        open={confirmBulkApproveOpen}
        title={`Approve ${approvableUncontested.length} uncontested entry${approvableUncontested.length === 1 ? '' : 's'}?`}
        description={`This will approve ${approvableUncontested.length} uncontested entry${
          approvableUncontested.length === 1 ? '' : 's'
        } (${formatDuration(uncontestedMinutesTotal)} total) in ${selectedProjectName}.${
          heldContestedCount > 0
            ? ` ${heldContestedCount} disputed or flagged entry${heldContestedCount === 1 ? '' : 's'} will remain held for manual review.`
            : ''
        }`}
        confirmLabel={`Approve ${approvableUncontested.length} Entry(s)`}
        cancelLabel="Cancel"
        tone="primary"
        onConfirm={() => {
          const res = approveUncontestedTimesheetLines(
            filterProjectId,
            approvableUncontested.map((l) => l.id)
          )
          notifyFeedback({ ok: res.ok, text: res.message })
          setConfirmBulkApproveOpen(false)
        }}
        onCancel={() => setConfirmBulkApproveOpen(false)}
      />

      {/* Confirmation: Approve Selected Entries */}
      <ConfirmDialog
        open={confirmSelectedApproveOpen}
        title={`Approve ${selectedApprovableLines.length} selected entry${selectedApprovableLines.length === 1 ? '' : 's'}?`}
        description={`This will approve ${selectedApprovableLines.length} selected unlocked entry${
          selectedApprovableLines.length === 1 ? '' : 's'
        } (${formatDuration(
          selectedApprovableLines.reduce((s, l) => s + l.claimedMinutes, 0)
        )} total).`}
        confirmLabel={`Approve ${selectedApprovableLines.length} Selected`}
        cancelLabel="Cancel"
        tone="primary"
        onConfirm={() => {
          let approved = 0
          for (const l of selectedApprovableLines) {
            const res = reviewTimesheetLine(
              l.id,
              'approve',
              'Batch approved via multi-select review.',
              undefined,
              false
            )
            if (res.ok) approved += 1
          }
          notifyFeedback({
            ok: approved > 0,
            text: `Approved ${approved} selected entry${approved === 1 ? '' : 's'}.`,
          })
          setSelectedIds(new Set())
          setConfirmSelectedApproveOpen(false)
        }}
        onCancel={() => setConfirmSelectedApproveOpen(false)}
      />

      {/* Confirmation: Lock Selected Approved Entries */}
      <ConfirmDialog
        open={confirmSelectedLockOpen}
        title={`Lock ${selectedLockableLines.length} approved entry${selectedLockableLines.length === 1 ? '' : 's'}?`}
        description="Locked billing entries become immutable for invoicing and audit compliance. Future changes require a credit/adjustment entry."
        confirmLabel={`Lock ${selectedLockableLines.length} Entry(s)`}
        cancelLabel="Cancel"
        tone="warning"
        onConfirm={() => {
          const res = lockSelectedTimesheetLines(selectedLockableLines.map((l) => l.id))
          notifyFeedback({ ok: res.ok, text: res.message })
          setSelectedIds(new Set())
          setConfirmSelectedLockOpen(false)
        }}
        onCancel={() => setConfirmSelectedLockOpen(false)}
      />

      {/* Confirmation: Reviewer Adjust or Reject */}
      <ConfirmDialog
        open={Boolean(pendingReviewConfirm)}
        title={
          pendingReviewConfirm?.decision === 'reject'
            ? `Reject & dispute ${pendingReviewConfirm.line.taskCode}?`
            : pendingReviewConfirm
              ? `Approve adjusted time (${formatDuration(pendingReviewConfirm.adjustedMinutes ?? 0)}) for ${pendingReviewConfirm.line.taskCode}?`
              : ''
        }
        description={
          pendingReviewConfirm?.decision === 'reject'
            ? `This will set approved billable time to 0m and route ${pendingReviewConfirm.line.developerName}'s entry (${formatDuration(pendingReviewConfirm.line.claimedMinutes)}) into dispute resolution. Reason: "${pendingReviewConfirm.reason}"`
            : pendingReviewConfirm
              ? `This will adjust ${pendingReviewConfirm.line.developerName}'s claimed ${formatDuration(pendingReviewConfirm.line.claimedMinutes)} to ${formatDuration(pendingReviewConfirm.adjustedMinutes ?? 0)}${
                  pendingReviewConfirm.lockLine ? ' and permanently lock the entry' : ''
                }. Reason: "${pendingReviewConfirm.reason}"`
              : ''
        }
        confirmLabel={
          pendingReviewConfirm?.decision === 'reject'
            ? 'Reject & Open Dispute'
            : 'Confirm Adjustment'
        }
        cancelLabel="Cancel"
        tone={pendingReviewConfirm?.decision === 'reject' ? 'danger' : 'warning'}
        onConfirm={() => {
          if (pendingReviewConfirm) {
            executeManagerDecision(
              pendingReviewConfirm.line.id,
              pendingReviewConfirm.decision,
              pendingReviewConfirm.reason,
              pendingReviewConfirm.adjustedMinutes,
              pendingReviewConfirm.lockLine
            )
          }
          setPendingReviewConfirm(null)
        }}
        onCancel={() => setPendingReviewConfirm(null)}
      />

      {/* Confirmation: Developer Open Dispute */}
      <ConfirmDialog
        open={Boolean(pendingDisputeConfirm)}
        title={
          pendingDisputeConfirm
            ? `Open formal dispute on ${pendingDisputeConfirm.line.taskCode}?`
            : ''
        }
        description={
          pendingDisputeConfirm
            ? `This will flag the entry as Disputed and escalate it for second-level review with your reason: "${pendingDisputeConfirm.reason}"`
            : ''
        }
        confirmLabel="Open Dispute"
        cancelLabel="Cancel"
        tone="danger"
        onConfirm={() => {
          if (pendingDisputeConfirm) {
            openDisputeOnLine(
              pendingDisputeConfirm.line.id,
              pendingDisputeConfirm.reason
            )
            setClarificationDrafts((prev) => ({
              ...prev,
              [pendingDisputeConfirm.line.id]: '',
            }))
            setOpenClarifyId(null)
            notifyFeedback({
              ok: true,
              text: 'Dispute opened for second-level review.',
            })
          }
          setPendingDisputeConfirm(null)
        }}
        onCancel={() => setPendingDisputeConfirm(null)}
      />
    </div>
  )
}
