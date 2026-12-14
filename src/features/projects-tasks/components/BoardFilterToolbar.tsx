import { useEffect, useRef, useState } from 'react'
import type { SprintRecord, TaskIssueType, WorkspaceMember } from '@/context/Phase1Store'
import type { WorkMode } from '@/types/domain.types'
import {
  countActiveFilters,
  DEFAULT_BOARD_FILTERS,
  ISSUE_TYPE_OPTIONS,
  PRIORITY_OPTIONS,
  WORK_MODE_OPTIONS,
  type BoardFilters,
  type SwimlaneMode,
  type TaskPriority,
} from '../types'
import { MemberAvatar } from './StatusPriorityBadges'
import { Select } from '@/components/Select'

export function BoardFilterToolbar({
  filters,
  onChangeFilters,
  activeMembers,
  sprints,
  showSwimlanes = false,
  swimlaneMode = 'none',
  onChangeSwimlaneMode,
  totalCount,
  filteredCount,
  archivedCount = 0,
  showArchived = false,
  onToggleShowArchived,
}: {
  filters: BoardFilters
  onChangeFilters: (next: BoardFilters) => void
  activeMembers: WorkspaceMember[]
  sprints: SprintRecord[]
  showSwimlanes?: boolean
  swimlaneMode?: SwimlaneMode
  onChangeSwimlaneMode?: (mode: SwimlaneMode) => void
  totalCount: number
  filteredCount: number
  archivedCount?: number
  showArchived?: boolean
  onToggleShowArchived?: () => void
}) {
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [assigneesOpen, setAssigneesOpen] = useState(false)
  const [memberSearch, setMemberSearch] = useState('')
  const filtersRef = useRef<HTMLDivElement>(null)
  const assigneesRef = useRef<HTMLDivElement>(null)

  const activeCount = countActiveFilters(filters)
  const secondaryFilterCount =
    (filters.unassignedOnly ? 1 : 0) +
    (filters.overdueOnly ? 1 : 0) +
    (filters.overEstimateOnly ? 1 : 0) +
    (filters.priorities.length > 0 ? 1 : 0) +
    (filters.issueTypes.length > 0 ? 1 : 0) +
    (filters.workModes.length > 0 ? 1 : 0) +
    (filters.billable !== 'all' ? 1 : 0) +
    (filters.sprintFilter !== 'all' ? 1 : 0) +
    (showArchived ? 1 : 0)

  useEffect(() => {
    if (!filtersOpen && !assigneesOpen) return
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node
      // Do not close if clicking inside Select's portaled dropdown menu
      if (
        target instanceof HTMLElement &&
        target.closest('[data-dp-select-menu="true"]')
      ) {
        return
      }
      if (filtersOpen && filtersRef.current && !filtersRef.current.contains(target)) {
        setFiltersOpen(false)
      }
      if (assigneesOpen && assigneesRef.current && !assigneesRef.current.contains(target)) {
        setAssigneesOpen(false)
        setMemberSearch('')
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (filtersOpen) setFiltersOpen(false)
        if (assigneesOpen) {
          setAssigneesOpen(false)
          setMemberSearch('')
        }
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [filtersOpen, assigneesOpen])

  function toggleAssignee(memberId: string) {
    const exists = filters.assigneeIds.includes(memberId)
    onChangeFilters({
      ...filters,
      unassignedOnly: false,
      assigneeIds: exists
        ? filters.assigneeIds.filter((id) => id !== memberId)
        : [...filters.assigneeIds, memberId],
    })
  }

  function togglePriority(priority: TaskPriority) {
    const exists = filters.priorities.includes(priority)
    onChangeFilters({
      ...filters,
      priorities: exists
        ? filters.priorities.filter((p) => p !== priority)
        : [...filters.priorities, priority],
    })
  }

  function toggleIssueType(issueType: TaskIssueType) {
    const exists = filters.issueTypes.includes(issueType)
    onChangeFilters({
      ...filters,
      issueTypes: exists
        ? filters.issueTypes.filter((t) => t !== issueType)
        : [...filters.issueTypes, issueType],
    })
  }

  function toggleWorkMode(mode: WorkMode) {
    const exists = filters.workModes.includes(mode)
    onChangeFilters({
      ...filters,
      workModes: exists
        ? filters.workModes.filter((m) => m !== mode)
        : [...filters.workModes, mode],
    })
  }

  const visibleMembers = activeMembers.slice(0, 5)
  const overflowMembers = activeMembers.slice(5)
  const hiddenSelectedCount = overflowMembers.filter((m) =>
    filters.assigneeIds.includes(m.id)
  ).length

  const filteredPopoverMembers = activeMembers.filter((m) => {
    const q = memberSearch.trim().toLowerCase()
    if (!q) return true
    return (
      m.name.toLowerCase().includes(q) ||
      m.role.replace(/_/g, ' ').toLowerCase().includes(q)
    )
  })

  // Build concise removable active filter chips
  const activeChips: { key: string; label: string; onRemove: () => void }[] = []
  if (filters.onlyMyIssues) {
    activeChips.push({
      key: 'my',
      label: 'My issues',
      onRemove: () => onChangeFilters({ ...filters, onlyMyIssues: false }),
    })
  }
  if (filters.unassignedOnly) {
    activeChips.push({
      key: 'unassigned',
      label: 'Unassigned',
      onRemove: () => onChangeFilters({ ...filters, unassignedOnly: false }),
    })
  }
  for (const id of filters.assigneeIds) {
    const member = activeMembers.find((m) => m.id === id)
    if (member) {
      activeChips.push({
        key: `assignee:${id}`,
        label: `Assignee: ${member.name}`,
        onRemove: () => toggleAssignee(id),
      })
    }
  }
  if (filters.sprintFilter !== 'all') {
    const sprintLabel =
      filters.sprintFilter === 'active_sprint'
        ? 'Active Sprint'
        : filters.sprintFilter === 'backlog_only'
          ? 'Backlog Only'
          : sprints.find((s) => s.id === filters.sprintFilter)?.name ?? 'Sprint'
    activeChips.push({
      key: 'sprint',
      label: `Sprint: ${sprintLabel}`,
      onRemove: () => onChangeFilters({ ...filters, sprintFilter: 'all' }),
    })
  }
  for (const p of filters.priorities) {
    activeChips.push({
      key: `priority:${p}`,
      label: `Priority: ${p}`,
      onRemove: () => togglePriority(p),
    })
  }
  for (const it of filters.issueTypes) {
    activeChips.push({
      key: `type:${it}`,
      label: `Type: ${it}`,
      onRemove: () => toggleIssueType(it),
    })
  }
  for (const wm of filters.workModes) {
    activeChips.push({
      key: `mode:${wm}`,
      label: `Mode: ${wm}`,
      onRemove: () => toggleWorkMode(wm),
    })
  }
  if (filters.billable !== 'all') {
    activeChips.push({
      key: 'billable',
      label: filters.billable === 'billable' ? 'Billable only' : 'Non-billable',
      onRemove: () => onChangeFilters({ ...filters, billable: 'all' }),
    })
  }
  if (filters.overdueOnly) {
    activeChips.push({
      key: 'overdue',
      label: 'Overdue',
      onRemove: () => onChangeFilters({ ...filters, overdueOnly: false }),
    })
  }
  if (filters.overEstimateOnly) {
    activeChips.push({
      key: 'overest',
      label: 'Over estimate',
      onRemove: () => onChangeFilters({ ...filters, overEstimateOnly: false }),
    })
  }
  if (showArchived && onToggleShowArchived) {
    activeChips.push({
      key: 'archived',
      label: `Including archived (${archivedCount})`,
      onRemove: onToggleShowArchived,
    })
  }

  return (
    <div className="rounded-xl bg-white/95 dark:bg-[#111117] px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,5,31,0.04),0_0_0_1px_rgba(15,5,31,0.07)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.07)] space-y-2.5">
      {/* Primary Compact Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Search + Assignee Picker + My Issues */}
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <div className="relative w-full sm:w-56">
            <svg
              aria-hidden="true"
              className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              aria-label="Search issues by key, title, or label"
              value={filters.search}
              onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
              placeholder="Search key, title, label..."
              className="w-full !pl-8 !pr-2.5 !py-1.5 min-h-[36px] text-xs"
            />
          </div>

          {/* Assignee Avatar Stack + Interactive +N Picker */}
          {activeMembers.length > 0 && (
            <div className="relative flex items-center -space-x-1 pl-0.5" ref={assigneesRef}>
              {visibleMembers.map((m) => {
                const selected = filters.assigneeIds.includes(m.id)
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={`Filter by ${m.name}`}
                    aria-pressed={selected}
                    onClick={() => toggleAssignee(m.id)}
                    title={`Filter by ${m.name}`}
                    className={`relative p-0.5 rounded-full transition hover:z-10 hover:scale-105 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6d25da] ${
                      selected
                        ? 'z-10 ring-2 ring-[#6d25da] dark:ring-[#a87ce9]'
                        : 'opacity-85 hover:opacity-100'
                    }`}
                  >
                    <MemberAvatar name={m.name} id={m.id} size="md" ring />
                  </button>
                )
              })}
              {overflowMembers.length > 0 && (
                <button
                  type="button"
                  aria-label={`Show all ${activeMembers.length} assignees`}
                  aria-expanded={assigneesOpen}
                  aria-haspopup="true"
                  onClick={() => {
                    setAssigneesOpen((v) => !v)
                    setFiltersOpen(false)
                  }}
                  title="Browse all team members"
                  className={`relative h-8 min-w-8 px-1.5 rounded-full text-[10.5px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-[#111117] transition cursor-pointer ${
                    hiddenSelectedCount > 0 || assigneesOpen
                      ? 'bg-[#6d25da] text-white z-10'
                      : 'bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-zinc-700 dark:text-zinc-200'
                  }`}
                >
                  +{overflowMembers.length}
                  {hiddenSelectedCount > 0 && (
                    <span className="sr-only"> ({hiddenSelectedCount} selected)</span>
                  )}
                </button>
              )}

              {assigneesOpen && (
                <div className="dp-popover-enter absolute left-0 top-full mt-2 w-64 rounded-2xl bg-white dark:bg-[#15151d] shadow-(--dp-shadow-popover) border border-zinc-200/80 dark:border-white/[0.08] p-2.5 z-40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Filter by Assignee
                    </span>
                    {filters.assigneeIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChangeFilters({ ...filters, assigneeIds: [] })}
                        className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <input
                    type="search"
                    aria-label="Search team members"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search member..."
                    autoFocus
                    className="w-full !px-2.5 !py-1.5 text-xs"
                  />
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    {filteredPopoverMembers.length === 0 ? (
                      <div className="py-4 text-center text-xs text-zinc-400">No members found</div>
                    ) : (
                      filteredPopoverMembers.map((m) => {
                        const checked = filters.assigneeIds.includes(m.id)
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleAssignee(m.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition cursor-pointer ${
                              checked
                                ? 'bg-[#6d25da]/12 text-[#581eae] dark:bg-[#6d25da]/25 dark:text-[#d8c4f8] font-semibold'
                                : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <MemberAvatar name={m.name} id={m.id} size="xs" />
                              <span className="truncate">{m.name}</span>
                            </span>
                            {checked && (
                              <span aria-hidden="true" className="text-[#6d25da] dark:text-[#c5a8f0]">
                                ✓
                              </span>
                            )}
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            aria-pressed={filters.onlyMyIssues}
            onClick={() =>
              onChangeFilters({
                ...filters,
                onlyMyIssues: !filters.onlyMyIssues,
                unassignedOnly: false,
              })
            }
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold transition cursor-pointer ${
              filters.onlyMyIssues
                ? 'bg-[#6d25da] text-white'
                : 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/[0.09]'
            }`}
          >
            My Issues
          </button>
        </div>

        {/* Right: Filters Popover + Swimlanes + Clear */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Unified Multi-Select Filters Popover */}
          <div className="relative" ref={filtersRef}>
            <button
              type="button"
              aria-expanded={filtersOpen}
              aria-haspopup="true"
              onClick={() => {
                setFiltersOpen((v) => !v)
                setAssigneesOpen(false)
              }}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                filtersOpen || secondaryFilterCount > 0
                  ? 'bg-[#6d25da]/12 text-[#581eae] dark:bg-[#6d25da]/25 dark:text-[#d8c4f8] ring-1 ring-[#6d25da]/30'
                  : 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/[0.09]'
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
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              <span>Filters</span>
              {secondaryFilterCount > 0 && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-[#6d25da] text-white">
                  {secondaryFilterCount}
                </span>
              )}
            </button>

            {filtersOpen && (
              <div className="dp-popover-enter absolute right-0 top-full mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-white dark:bg-[#15151d] shadow-(--dp-shadow-popover) border border-zinc-200/80 dark:border-white/[0.08] p-4 z-40 space-y-4 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-white/[0.06]">
                  <span className="font-bold text-zinc-900 dark:text-white">Filter Issues</span>
                  {activeCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onChangeFilters(DEFAULT_BOARD_FILTERS)}
                      className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Reset all
                    </button>
                  )}
                </div>

                {/* Multi-select Priority */}
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Priority (multi-select)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PRIORITY_OPTIONS.map((p) => {
                      const active = filters.priorities.includes(p.value)
                      return (
                        <button
                          key={p.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => togglePriority(p.value)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                            active
                              ? 'bg-[#6d25da] text-white'
                              : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-white/[0.1]'
                          }`}
                        >
                          {p.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Multi-select Issue Type */}
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Issue Type (multi-select)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ISSUE_TYPE_OPTIONS.map((t) => {
                      const active = filters.issueTypes.includes(t.value)
                      return (
                        <button
                          key={t.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleIssueType(t.value)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                            active
                              ? 'bg-[#6d25da] text-white'
                              : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-white/[0.1]'
                          }`}
                        >
                          {t.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Multi-select Work Mode */}
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Work Mode (multi-select)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WORK_MODE_OPTIONS.map((m) => {
                      const active = filters.workModes.includes(m)
                      return (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleWorkMode(m)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition cursor-pointer ${
                            active
                              ? 'bg-[#6d25da] text-white'
                              : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-white/[0.1]'
                          }`}
                        >
                          {m}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Sprint & Billing */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {sprints.length > 0 && (
                    <div className="space-y-1">
                      <span className="block text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Sprint
                      </span>
                      <Select
                        aria-label="Filter by sprint"
                        value={filters.sprintFilter}
                        onChange={(e) =>
                          onChangeFilters({ ...filters, sprintFilter: e.target.value })
                        }
                        className="w-full !py-1.5 !text-xs"
                      >
                        <option value="all">All Sprints</option>
                        <option value="active_sprint">Active Sprint</option>
                        <option value="backlog_only">Backlog Only</option>
                        {sprints.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.status})
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <span className="block text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Billing
                    </span>
                    <Select
                      aria-label="Filter by billing status"
                      value={filters.billable}
                      onChange={(e) =>
                        onChangeFilters({
                          ...filters,
                          billable: e.target.value as BoardFilters['billable'],
                        })
                      }
                      className="w-full !py-1.5 !text-xs"
                    >
                      <option value="all">All</option>
                      <option value="billable">Billable Only</option>
                      <option value="non_billable">Non-Billable</option>
                    </Select>
                  </div>
                </div>

                {/* Quick Flags */}
                <div className="space-y-1.5 pt-1 border-t border-zinc-100 dark:border-white/[0.06]">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Conditions
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={filters.unassignedOnly}
                      onClick={() =>
                        onChangeFilters({
                          ...filters,
                          unassignedOnly: !filters.unassignedOnly,
                          onlyMyIssues: false,
                          assigneeIds: [],
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                        filters.unassignedOnly
                          ? 'bg-[#6d25da] text-white'
                          : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      Unassigned
                    </button>
                    <button
                      type="button"
                      aria-pressed={filters.overdueOnly}
                      onClick={() =>
                        onChangeFilters({ ...filters, overdueOnly: !filters.overdueOnly })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                        filters.overdueOnly
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      Overdue
                    </button>
                    <button
                      type="button"
                      aria-pressed={filters.overEstimateOnly}
                      onClick={() =>
                        onChangeFilters({
                          ...filters,
                          overEstimateOnly: !filters.overEstimateOnly,
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                        filters.overEstimateOnly
                          ? 'bg-amber-600 text-white'
                          : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      Over Estimate
                    </button>
                    {archivedCount > 0 && onToggleShowArchived && (
                      <button
                        type="button"
                        aria-pressed={showArchived}
                        onClick={onToggleShowArchived}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          showArchived
                            ? 'bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900'
                            : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {showArchived
                          ? `Showing Archived (${archivedCount})`
                          : `Include Archived (${archivedCount})`}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {showSwimlanes && onChangeSwimlaneMode && (
            <Select
              aria-label="Group board by swimlanes"
              value={swimlaneMode}
              onChange={(e) => onChangeSwimlaneMode(e.target.value as SwimlaneMode)}
              className="min-h-[36px] !py-1 !pl-2.5 !pr-2 !text-xs"
            >
              <option value="none">Group: None</option>
              <option value="assignee">Swimlanes: Assignee</option>
              <option value="priority">Swimlanes: Priority</option>
              <option value="parent">Swimlanes: Parent / Epic</option>
            </Select>
          )}

          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeFilters(DEFAULT_BOARD_FILTERS)}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
            >
              <span>Clear</span>
              <span className="text-[10.5px] opacity-75 font-mono">
                {filteredCount}/{totalCount}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Removable Active Filter Chips Strip */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
          <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 mr-0.5">
            Showing {filteredCount} of {totalCount}:
          </span>
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-[#f4effc] dark:bg-[#6d25da]/22 text-[#581eae] dark:text-[#d8c4f8] text-[11px] font-semibold capitalize"
            >
              <span>{chip.label}</span>
              <button
                type="button"
                aria-label={`Remove ${chip.label} filter`}
                onClick={chip.onRemove}
                className="h-4 w-4 rounded inline-flex items-center justify-center hover:bg-[#6d25da]/20 cursor-pointer"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
