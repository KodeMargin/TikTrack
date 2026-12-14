import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { notifyFeedback, notifyInfo, toast } from '@/lib/notify'
import {
  usePhase1Store,
  type TaskIssueType,
  type TaskRecord,
} from '@/context/Phase1Store'
import type { WorkMode } from '@/types/domain.types'
import {
  applyBoardFilters,
  countActiveFilters,
  DEFAULT_BOARD_FILTERS,
  generateNextTaskCode,
  getActiveMembers,
  getDefaultDueDate,
  type BoardFilters,
  type ProjectPermissions,
  type ProjectTab,
  type SwimlaneMode,
  type TaskStatus,
  type TaskTimeStatsMap,
} from './types'
import { ProjectHeaderBar } from './components/ProjectHeaderBar'
import { BoardFilterToolbar } from './components/BoardFilterToolbar'
import { CreateProjectModal } from './components/CreateProjectModal'
import { CreateIssueModal } from './components/CreateIssueModal'
import { IssueDetailModal } from './components/IssueDetailModal'
import { AccessibleModal } from './components/AccessibleModal'
import { KanbanBoardView } from './views/KanbanBoardView'
import { BacklogSprintView } from './views/BacklogSprintView'
import { IssueListView } from './views/IssueListView'
import { ProjectSummaryView } from './views/ProjectSummaryView'
import { ProjectTimelineView } from './views/ProjectTimelineView'
import { ProjectSettingsView } from './views/ProjectSettingsView'

const VALID_TABS: ProjectTab[] = [
  'board',
  'backlog',
  'list',
  'summary',
  'timeline',
  'settings',
]

function readProjectsUrlParams(): {
  project: string | null
  tab: ProjectTab | null
  issue: string | null
} {
  if (typeof window === 'undefined') {
    return { project: null, tab: null, issue: null }
  }
  const params = new URLSearchParams(window.location.search)
  const rawTab = params.get('tab') as ProjectTab | null
  return {
    project: params.get('project'),
    tab: rawTab && VALID_TABS.includes(rawTab) ? rawTab : null,
    issue: params.get('issue'),
  }
}

function writeProjectsUrlParams(
  next: { project?: string | null; tab?: ProjectTab | null; issue?: string | null },
  mode: 'push' | 'replace' = 'replace'
) {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (next.project) url.searchParams.set('project', next.project)
  else url.searchParams.delete('project')

  if (next.tab && next.tab !== 'board') url.searchParams.set('tab', next.tab)
  else url.searchParams.delete('tab')

  if (next.issue) url.searchParams.set('issue', next.issue)
  else url.searchParams.delete('issue')

  const nextHref = `${url.pathname}${url.search}${url.hash}`
  const curHref = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (nextHref === curHref) return

  if (mode === 'push') {
    window.history.pushState({}, '', nextHref)
  } else {
    window.history.replaceState({}, '', nextHref)
  }
}

interface PendingDeleteItem {
  task: TaskRecord
  canForceDelete: boolean
  workSessionsCount: number
  timeSegmentsCount: number
  timesheetLinesCount: number
  lockedOrProtectedLinesCount: number
}

export function ProjectsTasksView({
  activeTimerTaskId,
  isTimerRunning = false,
  onLaunchTimerForTask,
}: {
  activeTimerTaskId?: string | null
  isTimerRunning?: boolean
  onLaunchTimerForTask: (projectId: string, taskId: string, mode: WorkMode) => void
}) {
  const {
    activeTenant,
    activeUser,
    members,
    projects,
    createProject,
    updateProject,
    deleteProject,
    upsertProjectMember,
    removeProjectMember,
    sprints,
    createSprint,
    updateSprint,
    deleteSprint,
    tasks,
    createTask,
    updateTask,
    reorderTasks,
    deleteTask,
    archiveTask,
    assignTaskMembers,
    addTaskAttachment,
    removeTaskAttachment,
    addTaskNote,
    deleteTaskNote,
    timesheetLines,
    auditLogs,
    hasPermission,
  } = usePhase1Store()

  const [initialUrl] = useState(() => readProjectsUrlParams())

  // `null` = not yet explicitly chosen by user (resolve from URL param or default to first project)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<ProjectTab>(() => initialUrl.tab ?? 'board')
  const [swimlaneMode, setSwimlaneMode] = useState<SwimlaneMode>('none')
  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_BOARD_FILTERS)
  // `undefined` = follow initial URL ?issue= param until user explicitly opens/closes a task
  const [selectedTaskId, setSelectedTaskId] = useState<string | null | undefined>(undefined)
  const [showNewProjectModal, setShowNewProjectModal] = useState(false)
  const [showNewIssueModal, setShowNewIssueModal] = useState(false)
  const [createIssueModalSeed, setCreateIssueModalSeed] = useState(0)
  const [showArchived, setShowArchived] = useState(false)

  // Queue for logged-time delete prompts so bulk deletes never race or overwrite each other
  const [pendingDeleteQueue, setPendingDeleteQueue] = useState<PendingDeleteItem[]>([])
  const [forceConfirmCode, setForceConfirmCode] = useState('')
  const [deleteActionBusy, setDeleteActionBusy] = useState(false)

  const deleteModalTitleId = useId()
  const pendingDeletePrompt = pendingDeleteQueue[0] ?? null

  const permissions: ProjectPermissions = useMemo(
    () => ({
      canCreateProject: hasPermission('project:create'),
      canEditProject: hasPermission('project:edit'),
      canDeleteProject: hasPermission('project:delete'),
      canCreateTask: hasPermission('task:create'),
      canEditTask: hasPermission('task:edit'),
      canDeleteTask: hasPermission('task:delete'),
      canAssignTask: hasPermission('task:assign'),
      canChangeTaskStatus: hasPermission('task:status_change'),
      canApproveTask: hasPermission('task:approve'),
      canTrackTimer: hasPermission('timer:start_stop'),
    }),
    [hasPermission]
  )

  const canViewTeamLogs =
    activeUser.role === 'super_admin' ||
    activeUser.role === 'tenant_owner' ||
    hasPermission('timesheet:view_team')

  const selectedTask = useMemo(() => {
    if (selectedTaskId === null) return null
    if (typeof selectedTaskId === 'string') {
      return tasks.find((t) => t.id === selectedTaskId) ?? null
    }
    if (initialUrl.issue) {
      return (
        tasks.find(
          (t) =>
            t.id === initialUrl.issue ||
            t.code.toLowerCase() === initialUrl.issue!.toLowerCase()
        ) ?? null
      )
    }
    return null
  }, [tasks, selectedTaskId, initialUrl.issue])

  const currentProject = useMemo(() => {
    if (selectedProjectId) {
      const explicit = projects.find((p) => p.id === selectedProjectId)
      if (explicit) return explicit
    }
    if (selectedTask) {
      const fromTask = projects.find((p) => p.id === selectedTask.projectId)
      if (fromTask) return fromTask
    }
    if (initialUrl.project) {
      const fromUrl = projects.find(
        (p) =>
          p.id === initialUrl.project ||
          p.code.toLowerCase() === initialUrl.project!.toLowerCase()
      )
      if (fromUrl) return fromUrl
    }
    return projects[0]
  }, [projects, selectedProjectId, selectedTask, initialUrl.project])

  // Sync browser Back/Forward navigation
  useEffect(() => {
    function handlePopState() {
      const urlParams = readProjectsUrlParams()
      if (urlParams.project) {
        const match = projects.find(
          (p) =>
            p.id === urlParams.project ||
            p.code.toLowerCase() === urlParams.project!.toLowerCase()
        )
        if (match) setSelectedProjectId(match.id)
      }
      setActiveTab(urlParams.tab ?? 'board')
      if (urlParams.issue) {
        const match = tasks.find(
          (t) =>
            t.id === urlParams.issue ||
            t.code.toLowerCase() === urlParams.issue!.toLowerCase()
        )
        setSelectedTaskId(match?.id ?? null)
      } else {
        setSelectedTaskId(null)
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [projects, tasks])

  // Keep URL aligned with current project (by code for clean readable links), tab, and open issue
  useEffect(() => {
    if (!currentProject) return
    writeProjectsUrlParams(
      {
        project: currentProject.code,
        tab: activeTab,
        issue: selectedTask?.code ?? null,
      },
      'replace'
    )
  }, [currentProject, activeTab, selectedTask?.code])

  const selectProjectWithHistory = useCallback(
    (projectId: string) => {
      const hadFilters = countActiveFilters(filters) > 0 || showArchived
      const nextProj = projects.find((p) => p.id === projectId)
      setSelectedProjectId(projectId)
      setShowArchived(false)
      setFilters(DEFAULT_BOARD_FILTERS)
      setSelectedTaskId(null)
      if (hadFilters) {
        notifyInfo('Filters were reset for the selected project.')
      }
      if (nextProj) {
        writeProjectsUrlParams(
          { project: nextProj.code, tab: activeTab, issue: null },
          'push'
        )
      }
    },
    [filters, showArchived, projects, activeTab]
  )

  const selectTabWithHistory = useCallback(
    (tab: ProjectTab) => {
      setActiveTab(tab)
      if (currentProject) {
        writeProjectsUrlParams(
          { project: currentProject.code, tab, issue: selectedTask?.code ?? null },
          'push'
        )
      }
    },
    [currentProject, selectedTask?.code]
  )

  const selectTaskWithHistory = useCallback(
    (taskId: string | null) => {
      setSelectedTaskId(taskId)
      const targetTask = taskId ? tasks.find((t) => t.id === taskId) : null
      if (currentProject) {
        writeProjectsUrlParams(
          {
            project: currentProject.code,
            tab: activeTab,
            issue: targetTask?.code ?? null,
          },
          'push'
        )
      }
    },
    [currentProject, activeTab, tasks]
  )

  const activeMembers = useMemo(() => getActiveMembers(members), [members])

  const taskCountByProject = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of tasks) {
      if (t.isArchived) continue
      map.set(t.projectId, (map.get(t.projectId) ?? 0) + 1)
    }
    return map
  }, [tasks])

  const scopedTimesheetLines = useMemo(() => {
    if (canViewTeamLogs) return timesheetLines
    return timesheetLines.filter((l) => l.developerId === activeUser.id)
  }, [canViewTeamLogs, timesheetLines, activeUser.id])

  const taskTimeStats: TaskTimeStatsMap = useMemo(() => {
    const map: TaskTimeStatsMap = new Map()
    for (const line of scopedTimesheetLines) {
      const existing = map.get(line.taskId) ?? {
        loggedMinutes: 0,
        approvedMinutes: 0,
        entries: [],
      }
      existing.loggedMinutes += line.claimedMinutes
      existing.approvedMinutes += line.approvedBillableMinutes
      existing.entries.push(line)
      map.set(line.taskId, existing)
    }
    return map
  }, [scopedTimesheetLines])

  const allProjectTasks = useMemo(
    () => (currentProject ? tasks.filter((t) => t.projectId === currentProject.id) : []),
    [tasks, currentProject]
  )

  const archivedTasksCount = useMemo(
    () => allProjectTasks.filter((t) => t.isArchived).length,
    [allProjectTasks]
  )

  const projectTasks = useMemo(
    () => (showArchived ? allProjectTasks : allProjectTasks.filter((t) => !t.isArchived)),
    [allProjectTasks, showArchived]
  )

  const projectSprints = useMemo(
    () => (currentProject ? sprints.filter((s) => s.projectId === currentProject.id) : []),
    [sprints, currentProject]
  )

  const activeSprint = useMemo(
    () => projectSprints.find((s) => s.status === 'active'),
    [projectSprints]
  )

  const filteredTasks = useMemo(
    () =>
      applyBoardFilters(
        projectTasks,
        filters,
        activeUser.id,
        taskTimeStats,
        projectSprints
      ),
    [projectTasks, filters, activeUser.id, taskTimeStats, projectSprints]
  )

  const isFiltered = countActiveFilters(filters) > 0

  const backlogCount = useMemo(() => {
    const activeIds = new Set(
      projectSprints.filter((s) => s.status !== 'completed').map((s) => s.id)
    )
    return projectTasks.filter((t) => !t.sprintId || !activeIds.has(t.sprintId)).length
  }, [projectTasks, projectSprints])

  function handleQuickCreateOnBoard(
    status: TaskStatus,
    title: string,
    issueType: TaskIssueType
  ) {
    if (!currentProject) return
    const nextCode = generateNextTaskCode(currentProject, tasks)
    const defaultSprint =
      filters.sprintFilter === 'active_sprint'
        ? activeSprint?.id ?? null
        : filters.sprintFilter !== 'all' && filters.sprintFilter !== 'backlog_only'
          ? filters.sprintFilter
          : activeSprint?.id ?? null

    const due = getDefaultDueDate(7)
    const created = createTask({
      projectId: currentProject.id,
      sprintId: defaultSprint,
      code: nextCode,
      title,
      description: '',
      acceptanceCriteria: '1. Implementation verified. 2. Code reviewed & tested.',
      issueType,
      status,
      priority: 'medium',
      labels: [],
      storyPoints: null,
      estimateMinutes: 120,
      isBillable: true,
      defaultWorkMode: 'coding',
      assignedMemberIds: activeMembers.some((m) => m.id === activeUser.id)
        ? [activeUser.id]
        : [],
      dueDate: due,
    })

    toast.success(`Created ${created.code} (2h est · due ${due})`, {
      duration: 4000,
      action: {
        label: 'Edit',
        onClick: () => selectTaskWithHistory(created.id),
      },
    })
  }

  function handleQuickCreateInBacklog(
    sprintId: string | null,
    title: string,
    issueType: TaskIssueType
  ) {
    if (!currentProject) return
    const nextCode = generateNextTaskCode(currentProject, tasks)
    const due = getDefaultDueDate(10)
    const created = createTask({
      projectId: currentProject.id,
      sprintId,
      code: nextCode,
      title,
      description: '',
      acceptanceCriteria: '1. Implementation verified. 2. Code reviewed & tested.',
      issueType,
      status: sprintId ? 'active' : 'backlog',
      priority: 'medium',
      labels: [],
      storyPoints: null,
      estimateMinutes: 120,
      isBillable: true,
      defaultWorkMode: 'coding',
      assignedMemberIds: [],
      dueDate: due,
    })

    toast.success(`Created ${created.code} (2h est · due ${due})`, {
      duration: 4000,
      action: {
        label: 'Edit',
        onClick: () => selectTaskWithHistory(created.id),
      },
    })
  }

  function handleCreateSubtask(parentTask: TaskRecord, title: string) {
    if (!currentProject) return
    const nextCode = generateNextTaskCode(currentProject, tasks)
    createTask({
      projectId: parentTask.projectId,
      parentTaskId: parentTask.id,
      sprintId: parentTask.sprintId ?? null,
      code: nextCode,
      title,
      description: '',
      acceptanceCriteria: 'Subtask deliverables completed and verified.',
      issueType: 'subtask',
      status: 'backlog',
      priority: parentTask.priority,
      labels: [],
      storyPoints: null,
      estimateMinutes: 60,
      isBillable: parentTask.isBillable,
      defaultWorkMode: parentTask.defaultWorkMode,
      assignedMemberIds: parentTask.assignedMemberIds,
      dueDate: parentTask.dueDate || getDefaultDueDate(7),
    })
  }

  function handleApproveTask(task: TaskRecord) {
    updateTask(task.id, { status: 'done' })
    notifyFeedback({
      ok: true,
      text: `Issue ${task.code} acceptance criteria signed off & marked Done.`,
    })
  }

  async function handleDeleteTaskWithFeedback(taskId: string): Promise<boolean> {
    const res = await deleteTask(taskId)
    if (!res.ok && res.code === 'HAS_LOGGED_TIME') {
      const target = tasks.find((t) => t.id === taskId)
      if (target) {
        setForceConfirmCode('')
        setPendingDeleteQueue((prev) => [
          ...prev.filter((item) => item.task.id !== target.id),
          {
            task: target,
            canForceDelete: Boolean(res.canForceDelete),
            workSessionsCount: res.workSessionsCount ?? 0,
            timeSegmentsCount: res.timeSegmentsCount ?? 0,
            timesheetLinesCount: res.timesheetLinesCount ?? 0,
            lockedOrProtectedLinesCount: res.lockedOrProtectedLinesCount ?? 0,
          },
        ])
        return false
      }
    }
    notifyFeedback(res)
    return res.ok
  }

  // Sequential bulk delete that queues logged-time prompts cleanly without race conditions
  async function handleBulkDeleteTasks(taskIds: string[]): Promise<void> {
    let deletedCount = 0
    const needsReview: PendingDeleteItem[] = []
    let errorCount = 0

    for (const id of taskIds) {
      const res = await deleteTask(id)
      if (res.ok) {
        deletedCount += 1
        if (selectedTaskId === id) setSelectedTaskId(null)
      } else if (res.code === 'HAS_LOGGED_TIME') {
        const target = tasks.find((t) => t.id === id)
        if (target) {
          needsReview.push({
            task: target,
            canForceDelete: Boolean(res.canForceDelete),
            workSessionsCount: res.workSessionsCount ?? 0,
            timeSegmentsCount: res.timeSegmentsCount ?? 0,
            timesheetLinesCount: res.timesheetLinesCount ?? 0,
            lockedOrProtectedLinesCount: res.lockedOrProtectedLinesCount ?? 0,
          })
        }
      } else {
        errorCount += 1
      }
    }

    if (deletedCount > 0) {
      notifyFeedback({
        ok: true,
        text: `Deleted ${deletedCount} issue(s).${
          needsReview.length > 0
            ? ` ${needsReview.length} issue(s) have logged time and need review.`
            : ''
        }`,
      })
    } else if (errorCount > 0 && needsReview.length === 0) {
      notifyFeedback({ ok: false, text: `Could not delete ${errorCount} issue(s).` })
    }

    if (needsReview.length > 0) {
      setForceConfirmCode('')
      setPendingDeleteQueue((prev) => {
        const existingIds = new Set(prev.map((p) => p.task.id))
        return [...prev, ...needsReview.filter((item) => !existingIds.has(item.task.id))]
      })
    }
  }

  function advanceDeleteQueue() {
    setForceConfirmCode('')
    setPendingDeleteQueue((prev) => prev.slice(1))
  }

  async function handleArchiveTaskWithFeedback(
    taskId: string,
    archived: boolean
  ): Promise<boolean> {
    const res = await archiveTask(taskId, archived)
    notifyFeedback(res)
    return res.ok
  }

  async function handleConfirmArchiveFromPrompt() {
    if (!pendingDeletePrompt || deleteActionBusy) return
    setDeleteActionBusy(true)
    try {
      const ok = await handleArchiveTaskWithFeedback(pendingDeletePrompt.task.id, true)
      if (ok) {
        if (selectedTaskId === pendingDeletePrompt.task.id) {
          selectTaskWithHistory(null)
        }
        advanceDeleteQueue()
      }
    } finally {
      setDeleteActionBusy(false)
    }
  }

  async function handleConfirmForceDeleteFromPrompt() {
    if (!pendingDeletePrompt || deleteActionBusy) return
    if (
      forceConfirmCode.trim().toUpperCase() !==
      pendingDeletePrompt.task.code.toUpperCase()
    ) {
      return
    }
    setDeleteActionBusy(true)
    try {
      const res = await deleteTask(pendingDeletePrompt.task.id, { force: true })
      notifyFeedback(res)
      if (res.ok) {
        if (selectedTaskId === pendingDeletePrompt.task.id) {
          selectTaskWithHistory(null)
        }
        advanceDeleteQueue()
      }
    } finally {
      setDeleteActionBusy(false)
    }
  }

  function handleSummaryDrillDown(filterPatch: Partial<BoardFilters>) {
    setFilters({ ...DEFAULT_BOARD_FILTERS, ...filterPatch })
    selectTabWithHistory('list')
  }

  const showFilterBar =
    Boolean(currentProject) &&
    (activeTab === 'board' || activeTab === 'backlog' || activeTab === 'list')

  return (
    <div className="space-y-4">
      {/* Project Header & Accessible Sub-Navigation Tabs */}
      <ProjectHeaderBar
        tenantName={activeTenant.name}
        projects={projects}
        currentProject={currentProject}
        activeSprint={activeSprint}
        taskCountByProject={taskCountByProject}
        activeTab={activeTab}
        onSelectTab={selectTabWithHistory}
        onSelectProject={selectProjectWithHistory}
        onOpenNewProject={() => setShowNewProjectModal(true)}
        onOpenNewIssue={() => {
          setCreateIssueModalSeed((n) => n + 1)
          setShowNewIssueModal(true)
        }}
        permissions={permissions}
        projectTaskCount={projectTasks.length}
        filteredTaskCount={filteredTasks.length}
        isFiltered={isFiltered}
        backlogTaskCount={backlogCount}
      />

      {/* Empty Workspace Onboarding State */}
      {!currentProject ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-white/10 bg-white dark:bg-[#111117] p-12 text-center space-y-4">
          <div className="h-12 w-12 mx-auto rounded-2xl bg-[#6d25da]/12 text-[#6d25da] dark:bg-[#6d25da]/25 dark:text-[#c5a8f0] flex items-center justify-center font-mono text-lg font-bold">
            +
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white">
              Create your first software project
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Organize epics, sprints, drag-and-drop Kanban boards, acceptance sign-offs, and billable time tracking in one unified workspace.
            </p>
          </div>
          {permissions.canCreateProject && (
            <button
              type="button"
              onClick={() => setShowNewProjectModal(true)}
              className="px-4 py-2 rounded-xl bg-[#6d25da] hover:bg-[#581eae] text-xs font-semibold text-white cursor-pointer"
            >
              + Create First Project
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Streamlined Multi-Select Filter & Swimlane Toolbar */}
          {showFilterBar && (
            <BoardFilterToolbar
              filters={filters}
              onChangeFilters={setFilters}
              activeMembers={activeMembers}
              sprints={projectSprints}
              showSwimlanes={activeTab === 'board'}
              swimlaneMode={swimlaneMode}
              onChangeSwimlaneMode={setSwimlaneMode}
              totalCount={projectTasks.length}
              filteredCount={filteredTasks.length}
              archivedCount={archivedTasksCount}
              showArchived={showArchived}
              onToggleShowArchived={() => setShowArchived((prev) => !prev)}
            />
          )}

          {/* Active Tab Workspace */}
          {activeTab === 'board' && (
            <KanbanBoardView
              project={currentProject}
              tasks={filteredTasks}
              allProjectTasks={projectTasks}
              activeMembers={activeMembers}
              taskTimeStats={taskTimeStats}
              swimlaneMode={swimlaneMode}
              permissions={permissions}
              activeTimerTaskId={activeTimerTaskId}
              isTimerRunning={isTimerRunning}
              onSelectTask={selectTaskWithHistory}
              onReorderTasks={reorderTasks}
              onUpdateTask={updateTask}
              onAssignMembers={assignTaskMembers}
              onQuickCreate={handleQuickCreateOnBoard}
              onLaunchTimer={onLaunchTimerForTask}
            />
          )}

          {activeTab === 'backlog' && (
            <BacklogSprintView
              project={currentProject}
              tasks={filteredTasks}
              allProjectTasks={projectTasks}
              sprints={projectSprints}
              activeMembers={activeMembers}
              taskTimeStats={taskTimeStats}
              permissions={permissions}
              onOpenTaskModal={selectTaskWithHistory}
              onUpdateTask={updateTask}
              onReorderTasks={reorderTasks}
              onQuickCreate={handleQuickCreateInBacklog}
              onCreateSprint={(input) => {
                const res = createSprint(input)
                notifyFeedback(res)
              }}
              onUpdateSprint={updateSprint}
              onDeleteSprint={deleteSprint}
              onLaunchTimer={onLaunchTimerForTask}
            />
          )}

          {activeTab === 'list' && (
            <IssueListView
              tasks={filteredTasks}
              sprints={projectSprints}
              activeMembers={activeMembers}
              taskTimeStats={taskTimeStats}
              permissions={permissions}
              activeTimerTaskId={activeTimerTaskId}
              isTimerRunning={isTimerRunning}
              onSelectTask={selectTaskWithHistory}
              onUpdateTask={updateTask}
              onDeleteTask={handleDeleteTaskWithFeedback}
              onBulkDeleteTasks={handleBulkDeleteTasks}
              onApproveTask={handleApproveTask}
              onLaunchTimer={onLaunchTimerForTask}
            />
          )}

          {activeTab === 'summary' && (
            <ProjectSummaryView
              project={currentProject}
              tasks={projectTasks}
              sprints={projectSprints}
              activeMembers={activeMembers}
              taskTimeStats={taskTimeStats}
              auditLogs={auditLogs}
              onSelectTask={selectTaskWithHistory}
              onDrillDown={handleSummaryDrillDown}
            />
          )}

          {activeTab === 'timeline' && (
            <ProjectTimelineView
              tasks={projectTasks}
              sprints={projectSprints}
              taskTimeStats={taskTimeStats}
              onSelectTask={selectTaskWithHistory}
            />
          )}

          {activeTab === 'settings' && (
            <ProjectSettingsView
              key={currentProject.id}
              project={currentProject}
              activeMembers={activeMembers}
              permissions={permissions}
              onUpdateProject={updateProject}
              onDeleteProject={async (projectId, options) => {
                const res = await deleteProject(projectId, options)
                if (res.ok && !res.archivedOnly) {
                  selectTabWithHistory('board')
                }
                return res
              }}
              onUpsertMember={upsertProjectMember}
              onRemoveMember={removeProjectMember}
              onNotify={notifyFeedback}
            />
          )}
        </>
      )}

      {/* Create Project Portal Modal */}
      <CreateProjectModal
        open={showNewProjectModal}
        onClose={() => setShowNewProjectModal(false)}
        onCreate={({ code, name, clientName, description }) => {
          const res = createProject(code, name, clientName, description)
          notifyFeedback(res)
          if (res.ok && res.projectId) {
            selectProjectWithHistory(res.projectId)
          }
          return res
        }}
      />

      {/* Create Issue Portal Modal — keyed by explicit open-seed so background task updates never wipe form drafts */}
      {showNewIssueModal && currentProject && (
        <CreateIssueModal
          key={`${currentProject.id}-${createIssueModalSeed}`}
          open={showNewIssueModal}
          project={currentProject}
          allTasks={tasks}
          projectTasks={projectTasks}
          projectSprints={projectSprints}
          activeMembers={activeMembers}
          currentUserId={activeUser.id}
          defaultSprintId={activeSprint?.id ?? null}
          onClose={() => setShowNewIssueModal(false)}
          onCreate={(input) => {
            const created = createTask(input)
            notifyFeedback({
              ok: true,
              text: `Issue ${created.code} created in ${currentProject?.name ?? 'project'}.`,
            })
          }}
        />
      )}

      {/* Wide 2-Pane Accessible Issue Detail Modal */}
      {selectedTask && (
        <IssueDetailModal
          key={selectedTask.id}
          task={selectedTask}
          project={projects.find((p) => p.id === selectedTask.projectId) ?? currentProject}
          projectTasks={tasks.filter((t) => t.projectId === selectedTask.projectId)}
          projectSprints={sprints.filter((s) => s.projectId === selectedTask.projectId)}
          members={members}
          activeUser={activeUser}
          stats={taskTimeStats.get(selectedTask.id)}
          auditLogs={auditLogs}
          permissions={permissions}
          isTimerActive={isTimerRunning && activeTimerTaskId === selectedTask.id}
          onClose={() => selectTaskWithHistory(null)}
          onSelectTask={selectTaskWithHistory}
          onUpdateTask={updateTask}
          onDeleteTask={handleDeleteTaskWithFeedback}
          onArchiveTask={handleArchiveTaskWithFeedback}
          onAssignMembers={assignTaskMembers}
          onAddAttachment={addTaskAttachment}
          onRemoveAttachment={removeTaskAttachment}
          onAddNote={(taskId, content) => addTaskNote(taskId, content)}
          onDeleteNote={deleteTaskNote}
          onCreateSubtask={handleCreateSubtask}
          onApproveTask={handleApproveTask}
          onLaunchTimer={onLaunchTimerForTask}
        />
      )}

      {/* Smart Delete / Archive Modal for Tasks with Logged Time (supports multi-item queue) */}
      <AccessibleModal
        open={Boolean(pendingDeletePrompt)}
        onClose={() => !deleteActionBusy && advanceDeleteQueue()}
        ariaLabelledBy={deleteModalTitleId}
        zIndexClass="z-[80]"
        panelClassName="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#14141c] shadow-2xl p-5 space-y-4 text-xs"
      >
        {pendingDeletePrompt && (
          <>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                    Logged Time Detected
                  </span>
                  {pendingDeleteQueue.length > 1 && (
                    <span className="font-mono text-[10.5px] text-zinc-500 dark:text-zinc-400">
                      1 of {pendingDeleteQueue.length} remaining
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Skip and close prompt"
                  disabled={deleteActionBusy}
                  onClick={advanceDeleteQueue}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <h3
                id={deleteModalTitleId}
                className="text-sm font-bold text-zinc-900 dark:text-white pt-1"
              >
                Archive or Force-Delete {pendingDeletePrompt.task.code}?
              </h3>
              <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {pendingDeletePrompt.task.title}
                </strong>{' '}
                has{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {pendingDeletePrompt.workSessionsCount} logged work session(s)
                </strong>
                {pendingDeletePrompt.timesheetLinesCount > 0
                  ? ` and ${pendingDeletePrompt.timesheetLinesCount} timesheet line(s)`
                  : ''}
                . Normal deletion is blocked to protect work &amp; billing records.
              </p>
            </div>

            {/* Recommended: Archive */}
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 p-3.5 space-y-2">
              <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                Recommended: Archive Issue
              </div>
              <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Hides the card from the board, backlog, and desktop timer while keeping timesheets, reports, and audit history intact. You can restore it anytime.
              </p>
              <button
                type="button"
                disabled={deleteActionBusy}
                onClick={() => void handleConfirmArchiveFromPrompt()}
                className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
              >
                {deleteActionBusy
                  ? 'Processing...'
                  : `Archive ${pendingDeletePrompt.task.code}`}
              </button>
            </div>

            {/* Danger: Force Delete (only if no approved/locked/invoiced records) */}
            {pendingDeletePrompt.canForceDelete ? (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 p-3.5 space-y-2.5">
                <div className="font-semibold text-rose-700 dark:text-rose-300">
                  Permanent Force Delete (Unbilled / Test Cleanup)
                </div>
                <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  All logged sessions on this task are unbilled drafts. Type{' '}
                  <code className="px-1 py-0.5 rounded bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200 font-mono font-bold">
                    {pendingDeletePrompt.task.code}
                  </code>{' '}
                  below to permanently delete the task and its{' '}
                  {pendingDeletePrompt.workSessionsCount} work session(s).
                </p>
                <input
                  type="text"
                  aria-label={`Type ${pendingDeletePrompt.task.code} to confirm force delete`}
                  value={forceConfirmCode}
                  onChange={(e) => setForceConfirmCode(e.target.value)}
                  placeholder={`Type ${pendingDeletePrompt.task.code} to confirm`}
                  className="w-full !py-1.5 !px-2.5 text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={
                    deleteActionBusy ||
                    forceConfirmCode.trim().toUpperCase() !==
                      pendingDeletePrompt.task.code.toUpperCase()
                  }
                  onClick={() => void handleConfirmForceDeleteFromPrompt()}
                  className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold cursor-pointer"
                >
                  {deleteActionBusy
                    ? 'Deleting...'
                    : `Force Delete ${pendingDeletePrompt.task.code} & Sessions`}
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-3 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                <strong className="text-zinc-800 dark:text-zinc-200">
                  Force-delete unavailable:
                </strong>{' '}
                This task has approved, locked, disputed, or invoiced timesheet entries. Only archiving is permitted to maintain financial audit compliance.
              </div>
            )}

            {pendingDeleteQueue.length > 1 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={deleteActionBusy}
                  onClick={advanceDeleteQueue}
                  className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] text-zinc-700 dark:text-zinc-300 font-semibold cursor-pointer"
                >
                  Skip this issue
                </button>
              </div>
            )}
          </>
        )}
      </AccessibleModal>
    </div>
  )
}
