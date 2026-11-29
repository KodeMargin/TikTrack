import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { notifyFeedback } from '@/lib/notify'
import {
  usePhase1Store,
  type TaskIssueType,
  type TaskRecord,
} from '@/context/Phase1Store'
import type { WorkMode } from '@/types/domain.types'
import {
  applyBoardFilters,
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
import { KanbanBoardView } from './views/KanbanBoardView'
import { BacklogSprintView } from './views/BacklogSprintView'
import { IssueListView } from './views/IssueListView'
import { ProjectSummaryView } from './views/ProjectSummaryView'
import { ProjectTimelineView } from './views/ProjectTimelineView'
import { ProjectSettingsView } from './views/ProjectSettingsView'

export function ProjectsTasksView({
  onLaunchTimerForTask,
}: {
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
    addTaskNote,
    deleteTaskNote,
    timesheetLines,
    auditLogs,
    hasPermission,
  } = usePhase1Store()

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    () => projects[0]?.id ?? ''
  )
  const [activeTab, setActiveTab] = useState<ProjectTab>('board')
  const [swimlaneMode, setSwimlaneMode] = useState<SwimlaneMode>('none')
  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_BOARD_FILTERS)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [showNewProjectModal, setShowNewProjectModal] = useState(false)
  const [showNewIssueModal, setShowNewIssueModal] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [pendingDeletePrompt, setPendingDeletePrompt] = useState<{
    task: TaskRecord
    canForceDelete: boolean
    workSessionsCount: number
    timeSegmentsCount: number
    timesheetLinesCount: number
    lockedOrProtectedLinesCount: number
  } | null>(null)
  const [forceConfirmCode, setForceConfirmCode] = useState('')
  const [deleteActionBusy, setDeleteActionBusy] = useState(false)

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

  const currentProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? projects[0],
    [projects, selectedProjectId]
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

  const backlogCount = useMemo(() => {
    const activeIds = new Set(
      projectSprints.filter((s) => s.status !== 'completed').map((s) => s.id)
    )
    return projectTasks.filter((t) => !t.sprintId || !activeIds.has(t.sprintId)).length
  }, [projectTasks, projectSprints])

  const selectedTask = selectedTaskId
    ? tasks.find((t) => t.id === selectedTaskId) ?? null
    : null

  function handleSelectProject(projectId: string) {
    setSelectedProjectId(projectId)
    setShowArchived(false)
    setFilters((prev) => ({ ...prev, sprintFilter: 'all' }))
  }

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

    createTask({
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
      dueDate: getDefaultDueDate(7),
    })
  }

  function handleQuickCreateInBacklog(
    sprintId: string | null,
    title: string,
    issueType: TaskIssueType
  ) {
    if (!currentProject) return
    const nextCode = generateNextTaskCode(currentProject, tasks)
    createTask({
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
      dueDate: getDefaultDueDate(10),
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
        setPendingDeletePrompt({
          task: target,
          canForceDelete: Boolean(res.canForceDelete),
          workSessionsCount: res.workSessionsCount ?? 0,
          timeSegmentsCount: res.timeSegmentsCount ?? 0,
          timesheetLinesCount: res.timesheetLinesCount ?? 0,
          lockedOrProtectedLinesCount: res.lockedOrProtectedLinesCount ?? 0,
        })
        return false
      }
    }
    notifyFeedback(res)
    return res.ok
  }

  async function handleArchiveTaskWithFeedback(taskId: string, archived: boolean): Promise<boolean> {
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
          setSelectedTaskId(null)
        }
        setPendingDeletePrompt(null)
      }
    } finally {
      setDeleteActionBusy(false)
    }
  }

  async function handleConfirmForceDeleteFromPrompt() {
    if (!pendingDeletePrompt || deleteActionBusy) return
    if (forceConfirmCode.trim().toUpperCase() !== pendingDeletePrompt.task.code.toUpperCase()) return
    setDeleteActionBusy(true)
    try {
      const res = await deleteTask(pendingDeletePrompt.task.id, { force: true })
      notifyFeedback(res)
      if (res.ok) {
        if (selectedTaskId === pendingDeletePrompt.task.id) {
          setSelectedTaskId(null)
        }
        setPendingDeletePrompt(null)
      }
    } finally {
      setDeleteActionBusy(false)
    }
  }

  const showFilterBar =
    Boolean(currentProject) &&
    (activeTab === 'board' || activeTab === 'backlog' || activeTab === 'list')

  return (
    <div className="space-y-4">
      {/* Jira-Style Project Header & Tab Navigation */}
      <ProjectHeaderBar
        tenantName={activeTenant.name}
        projects={projects}
        currentProject={currentProject}
        activeSprint={activeSprint}
        taskCountByProject={taskCountByProject}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onSelectProject={handleSelectProject}
        onOpenNewProject={() => setShowNewProjectModal(true)}
        onOpenNewIssue={() => setShowNewIssueModal(true)}
        permissions={permissions}
        projectTaskCount={projectTasks.length}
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
          {/* Rich Filter & Swimlane Toolbar */}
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
              onSelectTask={setSelectedTaskId}
              onReorderTasks={reorderTasks}
              onQuickCreate={handleQuickCreateOnBoard}
              onLaunchTimer={onLaunchTimerForTask}
            />
          )}

          {activeTab === 'backlog' && (
            <BacklogSprintView
              project={currentProject}
              tasks={filteredTasks}
              sprints={projectSprints}
              activeMembers={activeMembers}
              taskTimeStats={taskTimeStats}
              permissions={permissions}
              onOpenTaskModal={setSelectedTaskId}
              onUpdateTask={updateTask}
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
              onSelectTask={setSelectedTaskId}
              onUpdateTask={updateTask}
              onDeleteTask={handleDeleteTaskWithFeedback}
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
              onSelectTask={setSelectedTaskId}
            />
          )}

          {activeTab === 'timeline' && (
            <ProjectTimelineView
              tasks={projectTasks}
              sprints={projectSprints}
              taskTimeStats={taskTimeStats}
              onSelectTask={setSelectedTaskId}
            />
          )}

          {activeTab === 'settings' && (
            <ProjectSettingsView
              key={currentProject.id}
              project={currentProject}
              activeMembers={activeMembers}
              permissions={permissions}
              onUpdateProject={updateProject}
              onDeleteProject={async (projectId) => {
                const res = await deleteProject(projectId)
                if (res.ok && !res.archivedOnly) {
                  setActiveTab('board')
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
            setSelectedProjectId(res.projectId)
          }
          return res
        }}
      />

      {/* Create Issue Portal Modal */}
      {showNewIssueModal && currentProject && (
        <CreateIssueModal
          key={`${currentProject.id}-${tasks.length}`}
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

      {/* Wide 2-Pane Jira Issue Detail Modal */}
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
          onClose={() => setSelectedTaskId(null)}
          onSelectTask={setSelectedTaskId}
          onUpdateTask={updateTask}
          onDeleteTask={handleDeleteTaskWithFeedback}
          onArchiveTask={handleArchiveTaskWithFeedback}
          onAssignMembers={assignTaskMembers}
          onAddAttachment={addTaskAttachment}
          onAddNote={(taskId, content) => addTaskNote(taskId, content)}
          onDeleteNote={deleteTaskNote}
          onCreateSubtask={handleCreateSubtask}
          onApproveTask={handleApproveTask}
          onLaunchTimer={onLaunchTimerForTask}
        />
      )}

      {/* Smart Delete / Archive Modal for Tasks with Logged Time */}
      {pendingDeletePrompt &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
            onClick={() => !deleteActionBusy && setPendingDeletePrompt(null)}
          >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#14141c] shadow-2xl p-5 space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                  Logged Time Detected
                </span>
                <button
                  type="button"
                  disabled={deleteActionBusy}
                  onClick={() => setPendingDeletePrompt(null)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white pt-1">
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
                . Normal deletion is blocked to protect work & billing records.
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
                {deleteActionBusy ? 'Processing...' : `Archive ${pendingDeletePrompt.task.code}`}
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
                  below to permanently delete the task and its {pendingDeletePrompt.workSessionsCount} work session(s).
                </p>
                <input
                  type="text"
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
          </div>
        </div>,
          document.body
        )}
    </div>
  )
}
