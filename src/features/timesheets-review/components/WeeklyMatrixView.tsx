import { useMemo, useState } from 'react'
import type { TimesheetLineItem } from '@/context/Phase1Store'

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function getMondayOf(isoDate: string): Date {
  const parts = isoDate.slice(0, 10).split('-').map(Number)
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  const dow = (d.getDay() + 6) % 7 // Monday = 0
  d.setDate(d.getDate() - dow)
  return d
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

function fmtDur(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const h = Math.floor(safe / 60)
  const m = safe % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function WeeklyMatrixView({
  lines,
  projectMap,
  onSelectCell,
}: {
  lines: TimesheetLineItem[]
  projectMap: Map<string, { code: string; name: string }>
  onSelectCell: (filter: { projectId: string; search: string; date: string }) => void
}) {
  const latestLoggedDate = useMemo(() => {
    if (lines.length === 0) return toIsoDate(new Date())
    return lines.reduce(
      (max, l) => (l.workDate > max ? l.workDate : max),
      lines[0].workDate
    )
  }, [lines])

  const [weekMondayIso, setWeekMondayIso] = useState<string>(() =>
    toIsoDate(getMondayOf(latestLoggedDate))
  )

  const weekDays = useMemo(() => {
    const mon = getMondayOf(weekMondayIso)
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i)
      return {
        iso: toIsoDate(d),
        dayLabel: DAY_SHORT[i],
        shortDate: `${d.toLocaleString(undefined, { month: 'short' })} ${d.getDate()}`,
      }
    })
  }, [weekMondayIso])

  const weekStartIso = weekDays[0].iso
  const weekEndIso = weekDays[6].iso

  const weekLines = useMemo(
    () => lines.filter((l) => l.workDate >= weekStartIso && l.workDate <= weekEndIso),
    [lines, weekStartIso, weekEndIso]
  )

  const matrixRows = useMemo(() => {
    const rowMap = new Map<
      string,
      {
        key: string
        projectId: string
        taskCode: string
        taskTitle: string
        byDate: Map<
          string,
          { claimed: number; approved: number; hasDispute: boolean; hasPending: boolean }
        >
        totalClaimed: number
        totalApproved: number
      }
    >()

    for (const l of weekLines) {
      const key = `${l.projectId}::${l.taskCode}`
      const row = rowMap.get(key) ?? {
        key,
        projectId: l.projectId,
        taskCode: l.taskCode,
        taskTitle: l.taskTitle,
        byDate: new Map(),
        totalClaimed: 0,
        totalApproved: 0,
      }
      const cell = row.byDate.get(l.workDate) ?? {
        claimed: 0,
        approved: 0,
        hasDispute: false,
        hasPending: false,
      }
      cell.claimed += l.claimedMinutes
      cell.approved += l.approvedBillableMinutes
      if (l.evidenceStatus === 'disputed') cell.hasDispute = true
      if (l.evidenceStatus !== 'approved') cell.hasPending = true
      row.byDate.set(l.workDate, cell)
      row.totalClaimed += l.claimedMinutes
      row.totalApproved += l.approvedBillableMinutes
      rowMap.set(key, row)
    }

    return Array.from(rowMap.values()).sort((a, b) => b.totalClaimed - a.totalClaimed)
  }, [weekLines])

  const dailyTotals = useMemo(() => {
    return weekDays.map((d) =>
      weekLines
        .filter((l) => l.workDate === d.iso)
        .reduce((sum, l) => sum + l.claimedMinutes, 0)
    )
  }, [weekDays, weekLines])

  const grandTotal = dailyTotals.reduce((s, m) => s + m, 0)

  function shiftWeek(deltaDays: number) {
    const mon = getMondayOf(weekMondayIso)
    setWeekMondayIso(toIsoDate(addDays(mon, deltaDays)))
  }

  return (
    <div className="rounded-2xl bg-white dark:bg-[#131319] ring-1 ring-zinc-950/[0.06] dark:ring-white/[0.08] overflow-hidden shadow-xs">
      {/* Week Header Bar */}
      <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
            Weekly Timesheet Matrix ({weekDays[0].shortDate} – {weekDays[6].shortDate})
          </h3>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Click any populated cell to jump directly to those entries for review or clarification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            aria-label="Previous week"
            onClick={() => shiftWeek(-7)}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            ← Prev
          </button>
          <button
            type="button"
            onClick={() => setWeekMondayIso(toIsoDate(getMondayOf(toIsoDate(new Date()))))}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            This Week
          </button>
          <button
            type="button"
            aria-label="Next week"
            onClick={() => shiftWeek(7)}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            Next →
          </button>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[760px]">
          <thead className="bg-zinc-50/90 dark:bg-white/[0.025] text-zinc-500 dark:text-zinc-400 text-[11px] font-bold uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4 w-64">Project / Task</th>
              {weekDays.map((d) => (
                <th key={d.iso} className="py-3 px-2 text-center">
                  <div>{d.dayLabel}</div>
                  <div className="font-mono text-[10px] font-normal text-zinc-400 normal-case">
                    {d.shortDate}
                  </div>
                </th>
              ))}
              <th className="py-3 px-4 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
            {matrixRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center space-y-2">
                  <div className="text-zinc-500 dark:text-zinc-400">
                    No entries logged during {weekDays[0].shortDate} – {weekDays[6].shortDate}.
                  </div>
                  {lines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setWeekMondayIso(toIsoDate(getMondayOf(latestLoggedDate)))}
                      className="px-3 py-1.5 rounded-lg bg-[#6d25da]/10 hover:bg-[#6d25da]/20 text-[#581eae] dark:text-[#d8c4f8] text-xs font-semibold cursor-pointer"
                    >
                      Jump to week of {latestLoggedDate}
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              matrixRows.map((row) => {
                const proj = projectMap.get(row.projectId)
                return (
                  <tr key={row.key} className="hover:bg-zinc-50/60 dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-[#6d25da] dark:text-[#c5a8f0] shrink-0">
                          {row.taskCode}
                        </span>
                        <span className="font-semibold text-zinc-900 dark:text-white truncate max-w-[190px]">
                          {row.taskTitle}
                        </span>
                      </div>
                      {proj && (
                        <div className="text-[10.5px] text-zinc-400 truncate max-w-[230px]">
                          {proj.name}
                        </div>
                      )}
                    </td>
                    {weekDays.map((d) => {
                      const cell = row.byDate.get(d.iso)
                      if (!cell) {
                        return (
                          <td
                            key={d.iso}
                            className="py-3 px-2 text-center font-mono text-zinc-300 dark:text-zinc-700"
                          >
                            –
                          </td>
                        )
                      }
                      const tone = cell.hasDispute
                        ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 ring-1 ring-rose-500/25'
                        : cell.hasPending
                          ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25'
                          : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/25'
                      return (
                        <td key={d.iso} className="py-3 px-1.5 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectCell({
                                projectId: row.projectId,
                                search: row.taskCode,
                                date: d.iso,
                              })
                            }
                            title={`${row.taskCode} on ${d.iso}: ${fmtDur(cell.claimed)} claimed (${fmtDur(cell.approved)} approved)`}
                            className={`px-2 py-1 rounded-lg font-mono text-[11px] font-bold transition hover:scale-105 cursor-pointer ${tone}`}
                          >
                            {fmtDur(cell.claimed)}
                          </button>
                        </td>
                      )
                    })}
                    <td className="py-3 px-4 text-right font-mono font-bold text-zinc-900 dark:text-white">
                      {fmtDur(row.totalClaimed)}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
          {matrixRows.length > 0 && (
            <tfoot className="bg-zinc-50/90 dark:bg-white/[0.03] border-t border-zinc-200/70 dark:border-white/[0.08] font-mono font-bold text-zinc-800 dark:text-zinc-100">
              <tr>
                <td className="py-3 px-4 font-sans text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Daily Totals
                </td>
                {dailyTotals.map((mins, idx) => (
                  <td key={weekDays[idx].iso} className="py-3 px-2 text-center">
                    {mins > 0 ? fmtDur(mins) : '–'}
                  </td>
                ))}
                <td className="py-3 px-4 text-right text-[#6d25da] dark:text-[#c5a8f0]">
                  {fmtDur(grandTotal)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
