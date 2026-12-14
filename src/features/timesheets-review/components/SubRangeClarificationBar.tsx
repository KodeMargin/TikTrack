import { useId, useMemo, useRef, useState } from 'react'
import type { SubRangeClarification, TimesheetLineItem } from '@/context/Phase1Store'
import type {
  ActivityRollupBucket,
  Phase2EvidenceArtifact,
} from '@/context/Phase2Store'

function parseHm(hm: string): number {
  const m = hm.match(/^(\d{2}):(\d{2})$/)
  if (!m) return 0
  return Number(m[1]) * 60 + Number(m[2])
}

function fmtHm(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function fmtDur(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const h = Math.floor(safe / 60)
  const m = safe % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

/** Compact visual timeline bar shown directly on cards that have sub-range clarifications */
export function SubRangeMiniBar({
  startTime,
  endTime,
  ranges,
}: {
  startTime: string
  endTime: string
  ranges: SubRangeClarification[]
}) {
  const startM = parseHm(startTime)
  const endM = Math.max(startM + 1, parseHm(endTime))
  const span = endM - startM

  return (
    <div className="space-y-1">
      <div className="relative h-2.5 w-full rounded-full bg-emerald-500/20 dark:bg-emerald-500/15 overflow-hidden ring-1 ring-inset ring-zinc-950/[0.06] dark:ring-white/[0.06]">
        {ranges.map((r) => {
          const rs = Math.max(startM, parseHm(r.startTime))
          const re = Math.min(endM, Math.max(rs + 1, parseHm(r.endTime)))
          const left = ((rs - startM) / span) * 100
          const width = Math.max(2, ((re - rs) / span) * 100)
          const cls =
            r.status === 'resolved'
              ? r.resolutionOutcome === 'excluded_slice'
                ? 'bg-zinc-400 dark:bg-zinc-600'
                : 'bg-emerald-500'
              : r.status === 'answered'
                ? 'bg-[#6d25da]'
                : 'bg-amber-500'
          return (
            <div
              key={r.id}
              title={`${r.startTime}–${r.endTime} (${r.durationMinutes}m) · ${r.status}`}
              style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
              className={`absolute inset-y-0 ${cls}`}
            />
          )
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
        <span>{startTime}</span>
        <span>{endTime}</span>
      </div>
    </div>
  )
}

export function SubRangeClarificationBar({
  line,
  rollups,
  artifacts,
  hideObservationDetails = false,
  onRequestClarification,
}: {
  line: TimesheetLineItem
  rollups: ActivityRollupBucket[]
  artifacts: Phase2EvidenceArtifact[]
  hideObservationDetails?: boolean
  onRequestClarification: (input: {
    startTime: string
    endTime: string
    question: string
    approveRestNow: boolean
  }) => void
}) {
  const lineStartM = parseHm(line.startTime)
  const lineEndM = Math.max(lineStartM + 5, parseHm(line.endTime))
  const totalSpan = lineEndM - lineStartM
  const snapStep = totalSpan <= 20 ? 1 : 5

  // Match rollups & artifacts overlapping this entry's window
  const matchingRollups = useMemo(
    () =>
      rollups.filter(
        (r) =>
          r.workDate === line.workDate &&
          r.taskId === line.taskId &&
          r.endMinuteOfDay > lineStartM &&
          r.startMinuteOfDay < lineEndM
      ),
    [rollups, line.workDate, line.taskId, lineStartM, lineEndM]
  )

  const quietGaps = useMemo(
    () => matchingRollups.filter((r) => r.isObservationGap || !r.hasInputSignal),
    [matchingRollups]
  )

  const matchingArtifacts = useMemo(
    () =>
      artifacts.filter(
        (a) =>
          (a.taskId === line.taskId ||
            a.taskCode.toUpperCase() === line.taskCode.toUpperCase()) &&
          a.workDate === line.workDate &&
          a.minuteOfDay >= lineStartM &&
          a.minuteOfDay <= lineEndM
      ),
    [artifacts, line.taskId, line.taskCode, line.workDate, lineStartM, lineEndM]
  )

  // Default selection: first detected quiet gap if one exists, otherwise middle 25% slice
  const initialSlice = useMemo(() => {
    if (!hideObservationDetails && quietGaps.length > 0) {
      const g = quietGaps[0]
      const s = Math.max(lineStartM, g.startMinuteOfDay)
      const e = Math.min(lineEndM, Math.max(s + snapStep, g.endMinuteOfDay))
      return { start: s, end: e }
    }
    const quarter = Math.max(snapStep, Math.round((totalSpan * 0.25) / snapStep) * snapStep)
    const midStart =
      lineStartM + Math.round(((totalSpan - quarter) / 2) / snapStep) * snapStep
    return {
      start: Math.max(lineStartM, midStart),
      end: Math.min(lineEndM, midStart + quarter),
    }
  }, [hideObservationDetails, quietGaps, lineStartM, lineEndM, totalSpan, snapStep])

  const [selStartM, setSelStartM] = useState<number>(initialSlice.start)
  const [selEndM, setSelEndM] = useState<number>(initialSlice.end)
  const [question, setQuestion] = useState('')
  const [approveRestNow, setApproveRestNow] = useState(true)

  const trackRef = useRef<HTMLDivElement>(null)
  const dragAnchorRef = useRef<number | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const fromId = useId()
  const toId = useId()
  const questionId = useId()

  function pointerToMinute(clientX: number): number {
    const el = trackRef.current
    if (!el) return lineStartM
    const rect = el.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
    const raw = lineStartM + ratio * totalSpan
    const snapped = Math.round(raw / snapStep) * snapStep
    return Math.max(lineStartM, Math.min(lineEndM, snapped))
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    const m = pointerToMinute(e.clientX)
    dragAnchorRef.current = m
    setIsDragging(true)
    const endCandidate = Math.min(lineEndM, m + snapStep)
    const startCandidate = endCandidate === m ? Math.max(lineStartM, m - snapStep) : m
    setSelStartM(startCandidate)
    setSelEndM(Math.max(startCandidate + 1, endCandidate))
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!isDragging || dragAnchorRef.current === null) return
    const cur = pointerToMinute(e.clientX)
    const anchor = dragAnchorRef.current
    const a = Math.min(anchor, cur)
    const b = Math.max(anchor, cur)
    if (b - a < snapStep) {
      setSelStartM(Math.max(lineStartM, a))
      setSelEndM(Math.min(lineEndM, a + snapStep))
    } else {
      setSelStartM(a)
      setSelEndM(b)
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (isDragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // Ignore if not captured
      }
      setIsDragging(false)
      dragAnchorRef.current = null
    }
  }

  const clampedStart = Math.max(lineStartM, Math.min(lineEndM - 1, selStartM))
  const clampedEnd = Math.max(clampedStart + 1, Math.min(lineEndM, selEndM))
  const sliceMins = Math.min(line.claimedMinutes, clampedEnd - clampedStart)
  const remainingUncontested = Math.max(0, line.claimedMinutes - sliceMins)

  const selLeftPct = ((clampedStart - lineStartM) / totalSpan) * 100
  const selWidthPct = Math.max(2, ((clampedEnd - clampedStart) / totalSpan) * 100)

  const qTrim = question.trim()
  const canSubmit = qTrim.length >= 5 && sliceMins > 0

  return (
    <div className="rounded-xl bg-white dark:bg-[#14141c] ring-1 ring-amber-500/25 p-3.5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
            <span>Highlight Sub-Range to Clarify</span>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
              {fmtHm(clampedStart)}–{fmtHm(clampedEnd)} ({fmtDur(sliceMins)})
            </span>
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Drag across the timeline bar below or pick exact times within {line.startTime}–{line.endTime}.
          </p>
        </div>

        {/* Quick-select buttons for detected quiet gaps */}
        {!hideObservationDetails && quietGaps.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {quietGaps.slice(0, 2).map((gap) => {
              const gs = Math.max(lineStartM, gap.startMinuteOfDay)
              const ge = Math.min(lineEndM, gap.endMinuteOfDay)
              if (ge <= gs) return null
              return (
                <button
                  key={gap.id}
                  type="button"
                  onClick={() => {
                    setSelStartM(gs)
                    setSelEndM(ge)
                  }}
                  className="px-2 py-1 rounded-lg bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10.5px] font-semibold font-mono transition cursor-pointer"
                >
                  Select gap {fmtHm(gs)}–{fmtHm(ge)} ({ge - gs}m)
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Interactive Brush Timeline Bar */}
      <div className="space-y-1.5 select-none">
        <div
          ref={trackRef}
          role="group"
          aria-label={`Session timeline from ${line.startTime} to ${line.endTime}. Drag to highlight a time slice.`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative h-10 w-full rounded-xl bg-zinc-100 dark:bg-white/[0.05] ring-1 ring-inset ring-zinc-950/[0.08] dark:ring-white/[0.08] overflow-hidden cursor-crosshair touch-none"
        >
          {/* Underlying observed activity vs quiet gap segments */}
          {!hideObservationDetails &&
            matchingRollups.map((r) => {
              const rs = Math.max(lineStartM, r.startMinuteOfDay)
              const re = Math.min(lineEndM, r.endMinuteOfDay)
              if (re <= rs) return null
              const left = ((rs - lineStartM) / totalSpan) * 100
              const width = ((re - rs) / totalSpan) * 100
              const isGap = r.isObservationGap || !r.hasInputSignal
              return (
                <div
                  key={r.id}
                  title={
                    isGap
                      ? `Quiet gap: ${fmtHm(rs)}–${fmtHm(re)} (${re - rs}m)`
                      : `Observed ${r.appCategory}: ${fmtHm(rs)}–${fmtHm(re)}`
                  }
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className={`absolute inset-y-1 rounded-xs pointer-events-none ${
                    isGap
                      ? 'bg-amber-400/25 dark:bg-amber-400/20 border-y border-dashed border-amber-500/40'
                      : 'bg-sky-500/20 dark:bg-sky-400/20'
                  }`}
                />
              )
            })}

          {/* Existing clarification ranges */}
          {(line.clarificationRanges ?? []).map((cr) => {
            const rs = Math.max(lineStartM, parseHm(cr.startTime))
            const re = Math.min(lineEndM, parseHm(cr.endTime))
            if (re <= rs) return null
            const left = ((rs - lineStartM) / totalSpan) * 100
            const width = ((re - rs) / totalSpan) * 100
            return (
              <div
                key={cr.id}
                title={`Existing clarification: ${cr.startTime}–${cr.endTime} (${cr.status})`}
                style={{ left: `${left}%`, width: `${width}%` }}
                className="absolute bottom-0 h-1.5 bg-[#6d25da]/70 pointer-events-none"
              />
            )
          })}

          {/* Linked commit / PR / debug artifact pins */}
          {matchingArtifacts.map((art) => {
            const left = ((art.minuteOfDay - lineStartM) / totalSpan) * 100
            return (
              <div
                key={art.id}
                title={`${fmtHm(art.minuteOfDay)} · ${art.summaryTitle} (${art.externalId})`}
                style={{ left: `${left}%` }}
                className="absolute top-1 -translate-x-1/2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#14141c] pointer-events-none"
              />
            )
          })}

          {/* Active Highlighted Sub-Range Selection */}
          <div
            style={{
              left: `${selLeftPct}%`,
              width: `${Math.min(100 - selLeftPct, selWidthPct)}%`,
            }}
            className="absolute inset-y-0 bg-amber-500/30 dark:bg-amber-400/30 border-x-2 border-amber-600 dark:border-amber-400 pointer-events-none flex items-center justify-center"
          >
            <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-mono text-[10px] font-bold shadow-xs truncate">
              {fmtDur(sliceMins)}
            </span>
          </div>
        </div>

        {/* Scale Ticks + Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-zinc-400">
          <span>{line.startTime}</span>
          <div className="flex flex-wrap items-center gap-3 font-sans text-[10.5px]">
            {!hideObservationDetails && matchingRollups.length > 0 && (
              <>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-sky-500/40" /> Observed
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-xs bg-amber-400/50" /> Quiet gap
                </span>
              </>
            )}
            {matchingArtifacts.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> {matchingArtifacts.length} evidence pin(s)
              </span>
            )}
          </div>
          <span>{line.endTime}</span>
        </div>
      </div>

      {/* Fine-Tune Time Inputs + Question */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className="sm:col-span-3">
          <label
            htmlFor={fromId}
            className="block text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1"
          >
            From
          </label>
          <input
            id={fromId}
            type="time"
            min={line.startTime}
            max={line.endTime}
            value={fmtHm(clampedStart)}
            onChange={(e) => {
              const next = parseHm(e.target.value)
              const bounded = Math.max(lineStartM, Math.min(lineEndM - 1, next))
              setSelStartM(bounded)
              if (selEndM <= bounded) setSelEndM(Math.min(lineEndM, bounded + snapStep))
            }}
            className="w-full rounded-lg bg-zinc-50 dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-1.5 font-mono text-xs"
          />
        </div>
        <div className="sm:col-span-3">
          <label
            htmlFor={toId}
            className="block text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1"
          >
            To
          </label>
          <input
            id={toId}
            type="time"
            min={fmtHm(clampedStart + 1)}
            max={line.endTime}
            value={fmtHm(clampedEnd)}
            onChange={(e) => {
              const next = parseHm(e.target.value)
              const bounded = Math.max(clampedStart + 1, Math.min(lineEndM, next))
              setSelEndM(bounded)
            }}
            className="w-full rounded-lg bg-zinc-50 dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-1.5 font-mono text-xs"
          />
        </div>
        <div className="sm:col-span-6">
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor={questionId}
              className="text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-400"
            >
              Question for this slice *
            </label>
            <span
              className={`font-mono text-[10px] ${
                qTrim.length >= 5
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-zinc-400'
              }`}
            >
              {qTrim.length}/5 min
            </span>
          </div>
          <input
            id={questionId}
            type="text"
            placeholder={`e.g. What was worked on between ${fmtHm(clampedStart)} and ${fmtHm(clampedEnd)}?`}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="w-full rounded-lg bg-zinc-50 dark:bg-zinc-900 ring-1 ring-zinc-200 dark:ring-white/10 px-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Partial Approval Option + Submit */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {remainingUncontested > 0 ? (
          <label className="inline-flex items-center gap-2 text-[11.5px] text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={approveRestNow}
              onChange={(e) => setApproveRestNow(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            <span>
              Approve remaining{' '}
              <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                {fmtDur(remainingUncontested)}
              </strong>{' '}
              now &amp; hold only {fmtHm(clampedStart)}–{fmtHm(clampedEnd)}
            </span>
          </label>
        ) : (
          <span className="text-[11px] text-zinc-400">
            Full session range selected ({fmtDur(sliceMins)}).
          </span>
        )}

        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => {
            if (!canSubmit) return
            onRequestClarification({
              startTime: fmtHm(clampedStart),
              endTime: fmtHm(clampedEnd),
              question: qTrim,
              approveRestNow: approveRestNow && remainingUncontested > 0,
            })
            setQuestion('')
          }}
          className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold transition cursor-pointer"
        >
          Clarify {fmtHm(clampedStart)}–{fmtHm(clampedEnd)} ({fmtDur(sliceMins)})
        </button>
      </div>
    </div>
  )
}
