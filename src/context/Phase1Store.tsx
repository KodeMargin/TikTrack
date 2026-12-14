/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { supabase, isSupabaseAuthConfigured } from '@/lib/supabaseClient'
import type {
  ContractBillingPolicy,
  ContractRateVersion,
  EvidenceStatus,
  RoundingRule,
  SessionLifecycleState,
  SessionProvenance,
  UserRole,
  WorkMode,
  CustomRole,
} from '@/types/domain.types'
import {
  DEFAULT_PREDEFINED_ROLES,
  DEFAULT_TENANT_OWNER_PERMISSIONS,
  GRANULAR_PERMISSIONS,
  type GranularPermissionDef,
  type PermissionModuleId,
} from '@/types/permissions.types'
import { applyTimeRounding, resolveEffectiveRate } from '@/lib/time-engine'
import {
  addTaskNoteViaPrisma,
  assignTaskMembersViaPrisma,
  createCustomRoleViaPrisma,
  createProjectViaPrisma,
  createSprintViaPrisma,
  createTaskViaPrisma,
  createTenantViaPrisma,
  deleteCustomRoleViaPrisma,
  deleteProjectViaPrisma,
  deleteSprintViaPrisma,
  archiveTaskViaPrisma,
  deleteTaskNoteViaPrisma,
  deleteTaskViaPrisma,
  fetchPrismaBootstrap,
  inviteMemberViaPrisma,
  registerPermissionViaPrisma,
  removeProjectMemberViaPrisma,
  reorderTasksViaPrisma,
  resendMemberInviteViaPrisma,
  runPermissionsSeedViaPrisma,
  lockInvoiceViaPrisma,
  markNotificationReadViaPrisma,
  partialApproveTimesheetViaPrisma,
  recordAuditViaPrisma,
  recordSessionViaPrisma,
  reviewTimesheetLineViaPrisma,
  submitTimesheetViaPrisma,
  updateCustomRoleViaPrisma,
  updateMemberRoleViaPrisma,
  updateMemberStatusViaPrisma,
  deleteMemberViaPrisma,
  updateProjectViaPrisma,
  updateSprintViaPrisma,
  updateTaskStatusViaPrisma,
  updateTaskViaPrisma,
  updateTenantOwnerPermissionsViaPrisma,
  updateTenantSettingsViaPrisma,
  upsertProjectMemberViaPrisma,
  type PrismaConnectionStatus,
  type PrismaPhase2BootstrapPayload,
  type PrismaPhase3BootstrapPayload,
  type PrismaPhase4BootstrapPayload,
  type PrismaRbacBootstrapPayload,
} from '@/lib/prismaApiClient'

export interface PolicyVersionRecord {
  id: string
  versionCode: string
  summaryMarkdown: string
  effectiveFrom: string
}

export interface TenantWorkspace {
  id: string
  name: string
  slug: string
  timezone: string
  currency: string
  planTier: 'starter' | 'team' | 'agency' | 'enterprise'
  aiEnabled?: boolean
  roundingRule: RoundingRule
  paidBreakMinutesPerDay: number
  weeklyCapMinutes: number
  brandingConfig?: Record<string, unknown>
  policyVersion: string
  policyVersions?: PolicyVersionRecord[]
}

export interface PlanEntitlementSpec {
  planTier: TenantWorkspace['planTier']
  maxSeats: number
  maxActiveProjects: number
  retentionDays: number
}

export const PLAN_ENTITLEMENTS: Record<TenantWorkspace['planTier'], PlanEntitlementSpec> = {
  starter: { planTier: 'starter', maxSeats: 5, maxActiveProjects: 3, retentionDays: 90 },
  team: { planTier: 'team', maxSeats: 25, maxActiveProjects: 25, retentionDays: 365 },
  agency: { planTier: 'agency', maxSeats: 100, maxActiveProjects: 100, retentionDays: 730 },
  enterprise: { planTier: 'enterprise', maxSeats: 10000, maxActiveProjects: 10000, retentionDays: 2555 },
}

export interface WorkspaceMember {
  id: string
  tenantId: string
  name: string
  email: string
  role: UserRole
  status: 'active' | 'invited' | 'suspended' | 'revoked'
  mfaEnabled: boolean
  consentedPolicyVersion: string | null
  assignedProjectIds: string[]
  mustChangePassword?: boolean
  temporaryPassword?: string
  customPermissions?: string[]
}

export type TaskIssueType = 'epic' | 'story' | 'task' | 'bug' | 'subtask'

export interface ProjectBoardConfig {
  wipLimits?: Partial<Record<'backlog' | 'active' | 'review' | 'done', number>>
  defaultSprintWeeks?: number
}

export interface ProjectMemberRecord {
  id: string
  tenantId: string
  projectId: string
  userId: string
  projectRole: string
  addedAt: string
}

export interface SprintRecord {
  id: string
  tenantId: string
  projectId: string
  name: string
  goal: string
  status: 'planned' | 'active' | 'completed'
  startDate: string | null
  endDate: string | null
  createdAt: string
}

export interface TaskNoteRecord {
  id: string
  taskId: string
  authorId: string
  authorName: string
  contentMarkdown: string
  attachmentPaths: string[]
  createdAt: string
}

export interface ProjectRecord {
  id: string
  tenantId: string
  code: string
  name: string
  clientName: string
  status: 'active' | 'paused' | 'archived'
  description: string
  boardConfig?: ProjectBoardConfig
  members?: ProjectMemberRecord[]
}

export interface TaskRecord {
  id: string
  tenantId: string
  projectId: string
  parentTaskId?: string
  sprintId?: string | null
  code: string
  title: string
  description?: string
  acceptanceCriteria: string
  issueType?: TaskIssueType
  status: 'backlog' | 'active' | 'review' | 'done'
  priority: 'low' | 'medium' | 'high' | 'urgent'
  labels?: string[]
  isArchived?: boolean
  storyPoints?: number | null
  boardOrder?: number
  estimateMinutes: number
  isBillable: boolean
  defaultWorkMode: WorkMode
  assignedMemberIds: string[]
  dueDate: string
  attachments: string[]
  notes?: TaskNoteRecord[]
  createdAt?: string
  updatedAt?: string
}

export interface SubRangeClarification {
  id: string
  startTime: string
  endTime: string
  durationMinutes: number
  question: string
  requestedBy: string
  requestedByRole: UserRole
  requestedAt: string
  approvedOtherTimeNow: boolean
  status: 'open' | 'answered' | 'resolved'
  resolutionOutcome?: 'approved_slice' | 'excluded_slice'
  response?: string
  respondedBy?: string
  respondedAt?: string
  resolutionNote?: string
  resolvedBy?: string
  resolvedAt?: string
}

export interface TimesheetLineItem {
  id: string
  timesheetId?: string
  timesheetStatus?: 'draft' | 'submitted' | 'needs_clarification' | 'partially_approved' | 'approved' | 'locked' | 'disputed'
  tenantId: string
  projectId: string
  taskId: string
  taskCode: string
  taskTitle: string
  developerId: string
  developerName: string
  workDate: string
  startTime: string
  endTime: string
  workMode: WorkMode
  provenance: SessionProvenance
  elapsedMinutes: number
  claimedMinutes: number
  observedMinutes: number
  supportedMinutes: number
  approvedBillableMinutes: number
  evidenceStatus: EvidenceStatus
  snapshotHourlyRate: number
  rateLabel: string
  developerNote: string
  manualReason?: string
  managerComment?: string
  disputeReason?: string
  disputeMessages: { author: string; role: string; text: string; timestamp: string }[]
  clarificationRanges?: SubRangeClarification[]
  isLocked: boolean
  offlineBatchId?: string
}

export interface InvoiceDraftRecord {
  id: string
  tenantId: string
  invoiceNumber: string
  projectId: string
  projectName: string
  clientName: string
  currency: string
  periodLabel: string
  totalApprovedMinutes: number
  subtotalAmount: number
  taxPercent: number
  taxAmount: number
  totalAmount: number
  status: 'draft' | 'finalized_locked' | 'credited_adjusted'
  referenceCreditForInvoiceId?: string
  createdAt: string
  lines: {
    lineId: string
    workDate: string
    taskCode: string
    description: string
    approvedMinutes: number
    hourlyRate: number
    amount: number
  }[]
}

export interface NotificationItem {
  id: string
  tenantId: string
  recipientUserId: string
  type:
  | 'missing_timesheet'
  | 'clarification_requested'
  | 'clarification_replied'
  | 'timesheet_approved'
  | 'timesheet_adjusted'
  | 'dispute_opened'
  | 'invoice_locked'
  title: string
  body: string
  lineId?: string
  targetSection?: 'timesheets-review' | 'disputes-appeals' | 'billing-admin'
  readAt: string | null
  createdAt: string
}

export type PaymentCalculationMode = 'user_wise' | 'task_wise' | 'hybrid'

export interface WorkspacePaymentPolicy {
  tenantId: string
  paymentMode: PaymentCalculationMode
  showTaskBreakdownToUsers: boolean
  hideClientBillingRatesFromDevelopers: boolean
  updatedAt: string
  updatedBy: string
}

export interface TaskPaymentConfig {
  id: string
  tenantId: string
  taskId: string
  payType: 'fixed_bounty' | 'hourly_rate'
  amount: number
  currency: string
  notes: string
  updatedAt: string
  updatedBy: string
}

export interface DeveloperBankDetails {
  bankName: string
  branchName?: string
  accountHolderName: string
  accountNumber: string
  swiftOrRoutingCode?: string
}

export interface DeveloperPaymentConfig {
  id: string
  tenantId: string
  memberId: string
  payModel: 'hourly' | 'monthly_retainer' | 'fixed_milestone'
  hourlyRate: number
  monthlyRetainerAmount: number
  currency: string
  payoutFrequency: 'weekly' | 'biweekly' | 'monthly'
  payoutMethod: 'bank_transfer' | 'wise' | 'payoneer' | 'stripe_connect' | 'crypto_usdc'
  accountSummary: string
  bankDetails?: DeveloperBankDetails
  taxWithholdingPercent: number
  effectiveFrom: string
  notes: string
  updatedAt: string
  updatedBy: string
}

export interface DeveloperPayoutRecord {
  id: string
  tenantId: string
  memberId: string
  memberName: string
  periodLabel: string
  approvedMinutes: number
  grossAmount: number
  taxWithheldAmount: number
  netAmount: number
  currency: string
  status: 'scheduled' | 'processing' | 'paid'
  payoutMethod: DeveloperPaymentConfig['payoutMethod']
  referenceCode: string
  paidAt?: string
  createdAt: string
  notes?: string
}

export interface AuditLogEntry {
  id: string
  tenantId: string
  actorName: string
  actorRole: UserRole
  actionType: string
  targetEntity: string
  reason: string
  timestamp: string
}

interface ActiveTimerState {
  isRunning: boolean
  lifecycle: SessionLifecycleState
  projectId: string
  taskId: string
  workMode: WorkMode
  startedAtIso: string
  elapsedSeconds: number
  breakSeconds: number
  accumulatedSeconds: number
  accumulatedBreakSeconds: number
  segmentStartedAtMs: number | null
  lastTickAtMs: number | null
  sleepGapSeconds: number
  isOfflineQueueActive: boolean
  queuedOfflineBatches: string[]
  sessionNote: string
  recoveredFromCrash: boolean
}

const TIMER_RECOVERY_STORAGE_KEY = 'devproof_active_timer_recovery_v1'
const CUSTOM_ROLES_STORAGE_KEY = 'devproof_custom_roles_v1'
const TENANT_OWNER_PERMS_STORAGE_KEY = 'devproof_tenant_owner_perms_v1'
const DEV_PAYMENT_CONFIGS_STORAGE_KEY = 'devproof_dev_payment_configs_v1'
const DEV_PAYOUTS_STORAGE_KEY = 'devproof_dev_payouts_v1'
const WORKSPACE_PAYMENT_POLICY_STORAGE_KEY = 'devproof_workspace_payment_policy_v1'
const TASK_PAYMENT_CONFIGS_STORAGE_KEY = 'devproof_task_payment_configs_v1'

export interface ProjectDeleteResult {
  ok: boolean
  message: string
  archivedOnly?: boolean
  code?: string
  canForceDelete?: boolean
  workSessionsCount?: number
  timesheetsCount?: number
  invoiceDraftsCount?: number
}

export interface TaskDeleteResult {
  ok: boolean
  message: string
  code?: string
  canForceDelete?: boolean
  workSessionsCount?: number
  timeSegmentsCount?: number
  timesheetLinesCount?: number
  lockedOrProtectedLinesCount?: number
}

interface Phase1StoreContextValue {
  tenants: TenantWorkspace[]
  accessibleTenants: TenantWorkspace[]
  activeTenant: TenantWorkspace
  activeEntitlement: PlanEntitlementSpec
  setActiveTenantId: (id: string) => void
  createTenantWorkspace: (input: {
    name: string
    slug: string
    timezone: string
    currency: string
    ownerName: string
    ownerEmail: string
    skipOwnerInvite?: boolean
  }) => Promise<{ ok: boolean; message: string }>
  provisionWorkspaceSelfService: (input: {
    name: string
    slug: string
    timezone: string
    currency: string
    ownerName: string
    ownerEmail: string
  }) => Promise<{ ok: boolean; message: string; tenantId?: string; slug?: string }>
  updateTenantSettings: (patch: Partial<TenantWorkspace>) => void
  publishPolicyVersion: (versionCode: string, summaryMarkdown: string) => void
  members: WorkspaceMember[]
  activeUser: WorkspaceMember
  isSuperAdminSession: boolean
  isSuperAdminAccount: boolean
  superAdminViewMode: 'portal' | 'workspace'
  setSuperAdminViewMode: (mode: 'portal' | 'workspace') => void
  authChecking: boolean
  sessionUserEmail: string | null
  sessionUserName: string | null
  signOut: () => Promise<void>
  setActiveUserId: (id: string) => void
  inviteMember: (
    name: string,
    email: string,
    role: UserRole,
    temporaryPassword?: string,
    customPermissions?: string[]
  ) => Promise<{ ok: boolean; message: string; emailSent?: boolean; temporaryPassword?: string }>
  completeFirstTimePasswordChange: (
    newPassword: string
  ) => Promise<{ ok: boolean; message: string }>
  resendMemberInvite: (memberId: string) => Promise<{ ok: boolean; message: string }>
  toggleMemberStatus: (memberId: string, nextStatus: WorkspaceMember['status']) => void
  deleteMember: (memberId: string) => { ok: boolean; message: string }
  acknowledgeCurrentPolicy: () => void
  roles: CustomRole[]
  permissionsCatalog: GranularPermissionDef[]
  rbacSeedStatus: PrismaRbacBootstrapPayload['seedStatus'] | null
  tenantOwnerPermissions: Record<string, string[]>
  hasPermission: (permission: string, member?: WorkspaceMember) => boolean
  getUserPermissions: (member?: WorkspaceMember) => string[]
  createCustomRole: (input: {
    name: string
    code?: string
    description: string
    permissions: string[]
  }) => { ok: boolean; message: string; role?: CustomRole }
  updateCustomRole: (
    roleId: string,
    updates: Partial<{ name: string; description: string; permissions: string[] }>
  ) => { ok: boolean; message: string }
  deleteCustomRole: (roleId: string) => { ok: boolean; message: string }
  updateMemberRole: (
    memberId: string,
    role: string,
    customPermissions?: string[]
  ) => { ok: boolean; message: string }
  updateTenantOwnerPermissions: (
    tenantId: string,
    permissions: string[]
  ) => { ok: boolean; message: string }
  registerNewPermission: (input: {
    key: string
    module: PermissionModuleId
    label: string
    description: string
    isSuperAdminOnly?: boolean
  }) => Promise<{ ok: boolean; message: string }>
  reseedPermissionsToDatabase: () => Promise<{ ok: boolean; message: string }>
  projects: ProjectRecord[]
  createProject: (code: string, name: string, clientName: string, description: string) => { ok: boolean; message: string; projectId?: string }
  updateProject: (
    projectId: string,
    patch: Partial<Pick<ProjectRecord, 'code' | 'name' | 'clientName' | 'description' | 'status' | 'boardConfig'>>
  ) => { ok: boolean; message: string }
  deleteProject: (projectId: string, options?: { force?: boolean }) => Promise<ProjectDeleteResult>
  upsertProjectMember: (projectId: string, userId: string, projectRole: string) => void
  removeProjectMember: (projectId: string, userId: string) => void
  sprints: SprintRecord[]
  createSprint: (input: {
    projectId: string
    name: string
    goal?: string
    startDate?: string | null
    endDate?: string | null
  }) => { ok: boolean; message: string; sprintId?: string }
  updateSprint: (
    sprintId: string,
    patch: Partial<Pick<SprintRecord, 'name' | 'goal' | 'status' | 'startDate' | 'endDate'>> & {
      moveIncompleteToSprintId?: string | null
    }
  ) => void
  deleteSprint: (sprintId: string) => void
  tasks: TaskRecord[]
  createTask: (input: Omit<TaskRecord, 'id' | 'tenantId' | 'attachments'>) => TaskRecord
  updateTask: (taskId: string, patch: Partial<Omit<TaskRecord, 'id' | 'tenantId'>>) => void
  reorderTasks: (
    items: {
      taskId: string
      status?: TaskRecord['status']
      boardOrder: number
      sprintId?: string | null
    }[]
  ) => void
  deleteTask: (taskId: string, options?: { force?: boolean }) => Promise<TaskDeleteResult>
  archiveTask: (taskId: string, archived: boolean) => Promise<{ ok: boolean; message: string }>
  updateTaskStatus: (taskId: string, status: TaskRecord['status']) => void
  assignTaskMembers: (taskId: string, memberIds: string[]) => void
  addTaskAttachment: (taskId: string, fileName: string) => void
  removeTaskAttachment: (taskId: string, fileName: string) => void
  addTaskNote: (taskId: string, contentMarkdown: string, attachmentPaths?: string[]) => void
  deleteTaskNote: (taskId: string, noteId: string) => void
  contractPolicy: ContractBillingPolicy
  updateContractPolicy: (next: ContractBillingPolicy) => void
  addContractRateVersion: (rate: Omit<ContractRateVersion, 'id'>) => { ok: boolean; message: string }
  timer: ActiveTimerState
  setTimerTaskAndMode: (projectId: string, taskId: string, mode: WorkMode) => void
  setTimerSessionNote: (note: string) => void
  transitionTimer: (nextState: SessionLifecycleState, note?: string) => void
  toggleOfflineMode: () => void
  resetTimerClock: () => void
  completeAndRecordSession: (
    durationMinutes: number,
    startTime: string,
    endTime: string,
    workDate: string,
    breakMinutes?: number
  ) => { ok: boolean; message: string }
  addManualTimeEntry: (input: {
    projectId: string
    taskId: string
    workDate: string
    startTime: string
    endTime: string
    durationMinutes: number
    workMode: WorkMode
    manualReason: string
    developerNote: string
  }) => { ok: boolean; message: string }
  timesheetLines: TimesheetLineItem[]
  submitTimesheetPeriod: (
    projectId?: string,
    options?: { lineIds?: string[]; ownOnly?: boolean }
  ) => { ok: boolean; message: string }
  respondToClarification: (lineId: string, explanation: string) => void
  openDisputeOnLine: (lineId: string, disputeReason: string) => void
  reviewTimesheetLine: (
    lineId: string,
    decision: 'approve' | 'ask_clarification' | 'adjust_with_reason' | 'reject',
    reason: string,
    adjustedMinutes?: number,
    lockLine?: boolean
  ) => { ok: boolean; message: string }
  approveUncontestedTimesheetLines: (
    projectId?: string,
    lineIds?: string[]
  ) => {
    ok: boolean
    approvedCount: number
    heldCount: number
    message: string
  }
  requestSubRangeClarification: (
    lineId: string,
    input: {
      startTime: string
      endTime: string
      question: string
      approveRestNow?: boolean
    }
  ) => { ok: boolean; message: string }
  respondToSubRangeClarification: (
    lineId: string,
    rangeId: string,
    response: string
  ) => { ok: boolean; message: string }
  resolveSubRangeClarification: (
    lineId: string,
    rangeId: string,
    outcome: 'approved_slice' | 'excluded_slice',
    resolutionNote?: string
  ) => { ok: boolean; message: string }
  updateDraftTimesheetLine: (
    lineId: string,
    patch: { taskId?: string; workMode?: WorkMode; developerNote?: string }
  ) => { ok: boolean; message: string }
  splitDraftTimesheetLine: (
    lineId: string,
    input: {
      splitTime: string
      secondTaskId: string
      secondWorkMode?: WorkMode
      secondNote?: string
    }
  ) => { ok: boolean; message: string }
  lockSelectedTimesheetLines: (lineIds: string[]) => { ok: boolean; message: string }
  resolveDisputeLineAdjust: (
    lineId: string,
    approvedMinutes: number,
    resolutionNote: string
  ) => { ok: boolean; createdCreditInvoiceId?: string; message: string }
  invoices: InvoiceDraftRecord[]
  generateInvoiceFromApproved: (projectId: string, taxPercent: number) => { ok: boolean; message: string }
  lockInvoice: (invoiceId: string) => void
  issueCreditAdjustmentInvoice: (
    lockedInvoiceId: string,
    creditAmount: number,
    reason: string
  ) => { ok: boolean; message: string }
  workspacePaymentPolicy: WorkspacePaymentPolicy
  updateWorkspacePaymentPolicy: (patch: {
    paymentMode?: PaymentCalculationMode
    showTaskBreakdownToUsers?: boolean
    hideClientBillingRatesFromDevelopers?: boolean
  }) => { ok: boolean; message: string }
  taskPaymentConfigs: TaskPaymentConfig[]
  saveTaskPaymentConfig: (input: {
    taskId: string
    payType: TaskPaymentConfig['payType']
    amount: number
    currency: string
    notes: string
  }) => { ok: boolean; message: string }
  deleteTaskPaymentConfig: (taskId: string) => { ok: boolean; message: string }
  developerPaymentConfigs: DeveloperPaymentConfig[]
  developerPayouts: DeveloperPayoutRecord[]
  saveDeveloperPaymentConfig: (input: {
    memberId: string
    payModel: DeveloperPaymentConfig['payModel']
    hourlyRate: number
    monthlyRetainerAmount: number
    currency: string
    payoutFrequency: DeveloperPaymentConfig['payoutFrequency']
    payoutMethod: DeveloperPaymentConfig['payoutMethod']
    accountSummary: string
    bankDetails?: DeveloperBankDetails
    taxWithholdingPercent: number
    effectiveFrom: string
    notes: string
  }) => { ok: boolean; message: string }
  recordDeveloperPayout: (input: {
    memberId: string
    periodLabel: string
    approvedMinutes: number
    grossAmount: number
    taxWithholdingPercent: number
    currency: string
    payoutMethod: DeveloperPaymentConfig['payoutMethod']
    referenceCode: string
    status: DeveloperPayoutRecord['status']
    notes?: string
  }) => { ok: boolean; message: string }
  updatePayoutStatus: (
    payoutId: string,
    status: DeveloperPayoutRecord['status']
  ) => { ok: boolean; message: string }
  notifications: NotificationItem[]
  unreadNotificationCount: number
  markNotificationRead: (notificationId: string) => void
  auditLogs: AuditLogEntry[]
  prismaStatus: PrismaConnectionStatus
  bootstrapLoaded: boolean
  hasWorkspace: boolean
  phase2Bootstrap: PrismaPhase2BootstrapPayload | null
  phase3Bootstrap: PrismaPhase3BootstrapPayload | null
  phase4Bootstrap: PrismaPhase4BootstrapPayload | null
  setTenantPlanTierState: (tenantId: string, planTier: TenantWorkspace['planTier']) => void
  setTenantBrandingState: (tenantId: string, brandingConfig: Record<string, unknown>) => void
  refreshPrismaConnection: () => Promise<void>
}

const EMPTY_CONTRACT_POLICY: ContractBillingPolicy = {
  id: '',
  tenantId: '',
  projectName: 'No active contract',
  clientName: '-',
  roundingRule: 'none',
  paidBreakAllowanceMinutesPerDay: 15,
  weeklyCapMinutes: 2400,
  deepWorkNoInputWindowMinutes: 90,
  idleClarificationThresholdMinutes: 15,
  rateVersions: [],
}

const EMPTY_TENANT_PLACEHOLDER: TenantWorkspace = {
  id: '',
  name: '',
  slug: '',
  timezone: 'UTC',
  currency: 'USD',
  planTier: 'starter',
  roundingRule: 'none',
  paidBreakMinutesPerDay: 15,
  weeklyCapMinutes: 2400,
  policyVersion: 'v1.0-2026-11',
  policyVersions: [],
}

const EMPTY_MEMBER_PLACEHOLDER: WorkspaceMember = {
  id: '',
  tenantId: '',
  name: '',
  email: '',
  role: 'tenant_owner',
  status: 'active',
  mfaEnabled: true,
  consentedPolicyVersion: null,
  assignedProjectIds: [],
}

function loadRecoveredTimerState(): ActiveTimerState {
  const defaultState: ActiveTimerState = {
    isRunning: false,
    lifecycle: 'paused',
    projectId: '',
    taskId: '',
    workMode: 'coding',
    startedAtIso: new Date().toISOString(),
    elapsedSeconds: 0,
    breakSeconds: 0,
    accumulatedSeconds: 0,
    accumulatedBreakSeconds: 0,
    segmentStartedAtMs: null,
    lastTickAtMs: null,
    sleepGapSeconds: 0,
    isOfflineQueueActive: false,
    queuedOfflineBatches: [],
    sessionNote: '',
    recoveredFromCrash: false,
  }

  try {
    const raw = localStorage.getItem(TIMER_RECOVERY_STORAGE_KEY)
    if (!raw) return defaultState
    const parsed = JSON.parse(raw) as Partial<ActiveTimerState>
    const now = Date.now()
    if (
      parsed &&
      (parsed.lifecycle === 'running' || parsed.lifecycle === 'on_break') &&
      typeof parsed.segmentStartedAtMs === 'number' &&
      parsed.segmentStartedAtMs > 0
    ) {
      const segDelta = Math.max(0, Math.floor((now - parsed.segmentStartedAtMs) / 1000))
      const baseElapsed =
        typeof parsed.accumulatedSeconds === 'number'
          ? parsed.accumulatedSeconds
          : (parsed.elapsedSeconds ?? 0)
      const baseBreak =
        typeof parsed.accumulatedBreakSeconds === 'number'
          ? parsed.accumulatedBreakSeconds
          : (parsed.breakSeconds ?? 0)
      const gapSinceLastTick =
        parsed.lifecycle === 'running' &&
        typeof parsed.lastTickAtMs === 'number' &&
        now - parsed.lastTickAtMs >= 120_000
          ? Math.floor((now - parsed.lastTickAtMs) / 1000)
          : 0
      const recovered: ActiveTimerState = {
        ...defaultState,
        ...parsed,
        isRunning: parsed.lifecycle === 'running',
        lifecycle: parsed.lifecycle,
        accumulatedSeconds: baseElapsed,
        accumulatedBreakSeconds: baseBreak,
        elapsedSeconds:
          parsed.lifecycle === 'running' ? baseElapsed + segDelta : baseElapsed,
        breakSeconds:
          parsed.lifecycle === 'on_break' ? baseBreak + segDelta : baseBreak,
        segmentStartedAtMs: parsed.segmentStartedAtMs,
        lastTickAtMs: now,
        sleepGapSeconds: (parsed.sleepGapSeconds ?? 0) + gapSinceLastTick,
        recoveredFromCrash: true,
      }
      try {
        localStorage.setItem(TIMER_RECOVERY_STORAGE_KEY, JSON.stringify(recovered))
      } catch {
        // Ignore storage errors
      }
      return recovered
    }
    if (parsed && typeof parsed.elapsedSeconds === 'number' && parsed.elapsedSeconds > 0) {
      const recovered: ActiveTimerState = {
        ...defaultState,
        ...parsed,
        accumulatedSeconds:
          typeof parsed.accumulatedSeconds === 'number'
            ? parsed.accumulatedSeconds
            : parsed.elapsedSeconds,
        accumulatedBreakSeconds:
          typeof parsed.accumulatedBreakSeconds === 'number'
            ? parsed.accumulatedBreakSeconds
            : (parsed.breakSeconds ?? 0),
        segmentStartedAtMs: null,
        lastTickAtMs: null,
        isRunning: false,
        lifecycle: 'paused',
        recoveredFromCrash: true,
      }
      try {
        localStorage.setItem(TIMER_RECOVERY_STORAGE_KEY, JSON.stringify(recovered))
      } catch {
        // Ignore storage errors
      }
      return recovered
    } else {
      // If elapsed seconds was 0 or invalid, clear out stale state
      try {
        localStorage.removeItem(TIMER_RECOVERY_STORAGE_KEY)
      } catch {
        // Ignore
      }
    }
  } catch {
    // Ignore storage parse failure
  }
  return defaultState
}

const Phase1StoreContext = createContext<Phase1StoreContextValue | null>(null)

const SUPER_ADMIN_EMAILS_SET = new Set([
  ...(
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPER_ADMIN_EMAILS) ||
    'iamartseeker@gmail.com'
  )
    .toLowerCase()
    .split(',')
    .map((e: string) => e.trim())
    .filter(Boolean),
  'iamartseeker@gmail.com',
])

export function Phase1StoreProvider({ children }: { children: ReactNode }) {
  const [tenants, setTenants] = useState<TenantWorkspace[]>([])
  const [activeTenantId, setActiveTenantIdState] = useState<string>('')
  const [members, setMembers] = useState<WorkspaceMember[]>([])
  const [activeUserId, setActiveUserId] = useState<string>('')
  const [superAdminViewMode, setSuperAdminViewMode] = useState<'portal' | 'workspace'>('portal')
  const [authChecking, setAuthChecking] = useState(isSupabaseAuthConfigured)
  const [sessionUserEmail, setSessionUserEmail] = useState<string | null>(null)
  const [sessionUserName, setSessionUserName] = useState<string | null>(null)
  const [projects, setProjects] = useState<ProjectRecord[]>([])
  const [sprints, setSprints] = useState<SprintRecord[]>([])
  const [tasks, setTasks] = useState<TaskRecord[]>([])
  const [contractPolicy, setContractPolicy] =
    useState<ContractBillingPolicy>(EMPTY_CONTRACT_POLICY)
  const [timesheetLines, setTimesheetLines] = useState<TimesheetLineItem[]>([])
  const [invoices, setInvoices] = useState<InvoiceDraftRecord[]>([])
  const [developerPaymentConfigs, setDeveloperPaymentConfigs] = useState<
    DeveloperPaymentConfig[]
  >(() => {
    if (typeof window === 'undefined') return []
    try {
      const raw = localStorage.getItem(DEV_PAYMENT_CONFIGS_STORAGE_KEY)
      if (raw) return JSON.parse(raw) as DeveloperPaymentConfig[]
    } catch {
      // ignore
    }
    return []
  })
  const [developerPayouts, setDeveloperPayouts] = useState<DeveloperPayoutRecord[]>(
    () => {
      if (typeof window === 'undefined') return []
      try {
        const raw = localStorage.getItem(DEV_PAYOUTS_STORAGE_KEY)
        if (raw) return JSON.parse(raw) as DeveloperPayoutRecord[]
      } catch {
        // ignore
      }
      return []
    }
  )
  const [workspacePaymentPolicies, setWorkspacePaymentPolicies] = useState<
    Record<string, WorkspacePaymentPolicy>
  >(() => {
    if (typeof window === 'undefined') return {}
    try {
      const raw = localStorage.getItem(WORKSPACE_PAYMENT_POLICY_STORAGE_KEY)
      if (raw) return JSON.parse(raw) as Record<string, WorkspacePaymentPolicy>
    } catch {
      // ignore
    }
    return {}
  })
  const [taskPaymentConfigs, setTaskPaymentConfigs] = useState<TaskPaymentConfig[]>(
    () => {
      if (typeof window === 'undefined') return []
      try {
        const raw = localStorage.getItem(TASK_PAYMENT_CONFIGS_STORAGE_KEY)
        if (raw) return JSON.parse(raw) as TaskPaymentConfig[]
      } catch {
        // ignore
      }
      return []
    }
  )
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])
  const [phase2Bootstrap, setPhase2Bootstrap] =
    useState<PrismaPhase2BootstrapPayload | null>(null)
  const [phase3Bootstrap, setPhase3Bootstrap] =
    useState<PrismaPhase3BootstrapPayload | null>(null)
  const [phase4Bootstrap, setPhase4Bootstrap] =
    useState<PrismaPhase4BootstrapPayload | null>(null)
  const [bootstrapLoaded, setBootstrapLoaded] = useState(false)
  const [bootstrappedEmail, setBootstrappedEmail] = useState<string | null | undefined>(undefined)
  const [prismaStatus, setPrismaStatus] = useState<PrismaConnectionStatus>({
    connected: false,
    configured: false,
    projectRef: null,
    message: 'Connecting to Supabase PostgreSQL...',
  })
  const [timer, setTimer] = useState<ActiveTimerState>(loadRecoveredTimerState)
  const [permissionsCatalog, setPermissionsCatalog] =
    useState<GranularPermissionDef[]>(GRANULAR_PERMISSIONS)
  const [rbacSeedStatus, setRbacSeedStatus] = useState<
    PrismaRbacBootstrapPayload['seedStatus'] | null
  >(null)

  const [roles, setRoles] = useState<CustomRole[]>(() => {
    if (typeof window === 'undefined') return DEFAULT_PREDEFINED_ROLES
    try {
      const stored = localStorage.getItem(CUSTOM_ROLES_STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored) as CustomRole[]
        const customOnly = parsed.filter((r) => !r.isSystemRole)
        return [...DEFAULT_PREDEFINED_ROLES, ...customOnly]
      }
    } catch {
      // ignore
    }
    return DEFAULT_PREDEFINED_ROLES
  })

  const [tenantOwnerPermissions, setTenantOwnerPermissions] = useState<Record<string, string[]>>(() => {
    if (typeof window === 'undefined') return {}
    try {
      const stored = localStorage.getItem(TENANT_OWNER_PERMS_STORAGE_KEY)
      if (stored) return JSON.parse(stored)
    } catch {
      // ignore
    }
    return {}
  })

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(CUSTOM_ROLES_STORAGE_KEY, JSON.stringify(roles))
      } catch {
        // ignore
      }
    }
  }, [roles])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          TENANT_OWNER_PERMS_STORAGE_KEY,
          JSON.stringify(tenantOwnerPermissions)
        )
      } catch {
        // ignore
      }
    }
  }, [tenantOwnerPermissions])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          DEV_PAYMENT_CONFIGS_STORAGE_KEY,
          JSON.stringify(developerPaymentConfigs)
        )
      } catch {
        // ignore
      }
    }
  }, [developerPaymentConfigs])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          DEV_PAYOUTS_STORAGE_KEY,
          JSON.stringify(developerPayouts)
        )
      } catch {
        // ignore
      }
    }
  }, [developerPayouts])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          WORKSPACE_PAYMENT_POLICY_STORAGE_KEY,
          JSON.stringify(workspacePaymentPolicies)
        )
      } catch {
        // ignore
      }
    }
  }, [workspacePaymentPolicies])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          TASK_PAYMENT_CONFIGS_STORAGE_KEY,
          JSON.stringify(taskPaymentConfigs)
        )
      } catch {
        // ignore
      }
    }
  }, [taskPaymentConfigs])

  function applyBootstrapPayload(
    payload: NonNullable<Awaited<ReturnType<typeof fetchPrismaBootstrap>>>
  ) {
    setPrismaStatus(payload.status)

    if (payload.status.connected) {
      setTenants(payload.tenants)
      setActiveTenantIdState((prev) =>
        payload.tenants.some((t) => t.id === prev)
          ? prev
          : (payload.tenants[0]?.id ?? '')
      )
      const upgradedMembers = payload.members.map((m) =>
        SUPER_ADMIN_EMAILS_SET.has(m.email.toLowerCase().trim())
          ? { ...m, role: 'super_admin' as const }
          : m
      )
      setMembers(upgradedMembers)
      setActiveUserId((prev) => {
        if (sessionUserEmail) {
          const match = payload.members.find(
            (m) => m.email.toLowerCase().trim() === sessionUserEmail
          )
          if (match) return match.id
          if (SUPER_ADMIN_EMAILS_SET.has(sessionUserEmail.toLowerCase().trim())) return 'super-admin'
          return ''
        }
        if (prev && payload.members.some((m) => m.id === prev)) return prev
        return payload.members[0]?.id ?? ''
      })
      setProjects(payload.projects)
      setSprints(payload.sprints ?? [])
      setTasks(payload.tasks)
      setTimesheetLines(payload.timesheetLines)
      setInvoices(payload.invoices)
      setNotifications(payload.notifications ?? [])
      setAuditLogs(payload.auditLogs)
      if (payload.contracts && payload.contracts.length > 0) {
        setContractPolicy(payload.contracts[0])
      } else {
        setContractPolicy(EMPTY_CONTRACT_POLICY)
      }
      setPhase2Bootstrap(payload.phase2 ?? null)
      setPhase3Bootstrap(payload.phase3 ?? null)
      setPhase4Bootstrap(payload.phase4 ?? null)
      if (payload.rbac) {
        setRbacSeedStatus(payload.rbac.seedStatus)
        if (payload.rbac.permissions.length > 0) {
          // Ensure newly shipped built-in permissions (e.g. payment:*) are always available in catalog
          const existingKeys = new Set(payload.rbac.permissions.map((p) => p.key))
          const missingBuiltins = GRANULAR_PERMISSIONS.filter(
            (p) => !existingKeys.has(p.key)
          )
          setPermissionsCatalog([...payload.rbac.permissions, ...missingBuiltins])
        }
        if (payload.rbac.roles.length > 0) {
          // Merge any newly added built-in payment permissions into matching system roles
          const mergedRoles = payload.rbac.roles.map((dbRole) => {
            if (!dbRole.isSystemRole) return dbRole
            const defaultRole = DEFAULT_PREDEFINED_ROLES.find(
              (r) => r.code === dbRole.code
            )
            if (!defaultRole) return dbRole
            const newPaymentPerms = defaultRole.permissions.filter(
              (perm) => perm.startsWith('payment:') && !dbRole.permissions.includes(perm)
            )
            if (newPaymentPerms.length === 0) return dbRole
            return {
              ...dbRole,
              permissions: [...dbRole.permissions, ...newPaymentPerms],
            }
          })
          setRoles(mergedRoles)
        }
        // Ensure tenant owner permission maps also include newly shipped payment permissions
        const mergedOwnerPerms: Record<string, string[]> = {}
        for (const [tid, perms] of Object.entries(payload.rbac.tenantOwnerPermissions)) {
          const paymentDefaults = DEFAULT_TENANT_OWNER_PERMISSIONS.filter(
            (p) => p.startsWith('payment:') && !perms.includes(p)
          )
          mergedOwnerPerms[tid] = [...perms, ...paymentDefaults]
        }
        setTenantOwnerPermissions(mergedOwnerPerms)
      }
    } else {
      setTenants([])
      setMembers([])
      setProjects([])
      setSprints([])
      setTasks([])
      setTimesheetLines([])
      setInvoices([])
      setNotifications([])
      setAuditLogs([])
      setContractPolicy(EMPTY_CONTRACT_POLICY)
      setPhase2Bootstrap(null)
      setPhase3Bootstrap(null)
      setPhase4Bootstrap(null)
    }

    setBootstrapLoaded(true)
  }

  async function refreshPrismaConnection() {
    const targetEmail = sessionUserEmail
    const payload = await fetchPrismaBootstrap()
    if (!payload) {
      setBootstrappedEmail(targetEmail)
      setBootstrapLoaded(true)
      return
    }
    applyBootstrapPayload(payload)
    setBootstrappedEmail(targetEmail)
  }

  useEffect(() => {
    if (authChecking) return
    let active = true
    const targetEmail = sessionUserEmail
    void fetchPrismaBootstrap().then((payload) => {
      if (!active) return
      if (!payload) {
        setBootstrappedEmail(targetEmail)
        setBootstrapLoaded(true)
        return
      }
      applyBootstrapPayload(payload)
      setBootstrappedEmail(targetEmail)
    })
    return () => {
      active = false
    }
  }, [authChecking, sessionUserEmail])

  // Sleep-safe wall-clock ticker + sleep-gap audit protection + crash-recovery checkpoint (F1-022, F1-024)
  useEffect(() => {
    if (timer.lifecycle !== 'running' && timer.lifecycle !== 'on_break') {
      return
    }
    const syncWallClock = () => {
      const now = Date.now()
      setTimer((prev) => {
        if (prev.lifecycle !== 'running' && prev.lifecycle !== 'on_break') {
          return prev
        }
        const segStart = prev.segmentStartedAtMs ?? now
        const segDelta = Math.max(0, Math.floor((now - segStart) / 1000))
        const sleepGapAdd =
          prev.lifecycle === 'running' &&
          prev.lastTickAtMs !== null &&
          now - prev.lastTickAtMs >= 120_000
            ? Math.floor((now - prev.lastTickAtMs) / 1000)
            : 0
        const updated: ActiveTimerState = {
          ...prev,
          segmentStartedAtMs: segStart,
          lastTickAtMs: now,
          sleepGapSeconds: prev.sleepGapSeconds + sleepGapAdd,
          elapsedSeconds:
            prev.lifecycle === 'running'
              ? prev.accumulatedSeconds + segDelta
              : prev.elapsedSeconds,
          breakSeconds:
            prev.lifecycle === 'on_break'
              ? prev.accumulatedBreakSeconds + segDelta
              : prev.breakSeconds,
        }
        try {
          localStorage.setItem(TIMER_RECOVERY_STORAGE_KEY, JSON.stringify(updated))
        } catch {
          // Ignore quota errors
        }
        return updated
      })
    }

    syncWallClock()
    const intervalId = window.setInterval(syncWallClock, 1000)
    const handleWakeOrFocus = () => syncWallClock()
    document.addEventListener('visibilitychange', handleWakeOrFocus)
    window.addEventListener('focus', handleWakeOrFocus)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleWakeOrFocus)
      window.removeEventListener('focus', handleWakeOrFocus)
    }
  }, [timer.lifecycle])

  // Sync Supabase Auth Session (F1-002) -> active session user
  useEffect(() => {
    if (!supabase || !isSupabaseAuthConfigured) {
      setAuthChecking(false)
      return
    }
    let active = true

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      const user = data.session?.user
      const email = user?.email?.toLowerCase().trim() ?? null
      const metaName = typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : null
      setSessionUserEmail(email)
      setSessionUserName(metaName || (email ? email.split('@')[0] : null))
      setAuthChecking(false)
    })

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user
      const email = user?.email?.toLowerCase().trim() ?? null
      const metaName = typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : null
      setSessionUserEmail(email)
      setSessionUserName(metaName || (email ? email.split('@')[0] : null))
      setAuthChecking(false)
    })

    return () => {
      active = false
      authSub.subscription.unsubscribe()
    }
  }, [])

  // When session user or members change, ensure active user matches the logged-in email
  useEffect(() => {
    if (!sessionUserEmail || members.length === 0) return
    const isSuper = SUPER_ADMIN_EMAILS_SET.has(sessionUserEmail.toLowerCase().trim())
    const matchingMember = members.find(
      (m) => m.email.toLowerCase().trim() === sessionUserEmail
    )
    if (matchingMember) {
      setActiveUserId(matchingMember.id)
      setActiveTenantIdState((prev) => {
        const belongsToCurrent = members.some(
          (m) => m.tenantId === prev && m.email.toLowerCase().trim() === sessionUserEmail
        )
        return belongsToCurrent ? prev : matchingMember.tenantId
      })
    } else if (isSuper) {
      setActiveUserId('super-admin')
    }
  }, [sessionUserEmail, members])

  const normalizedMembers: WorkspaceMember[] = useMemo(() => {
    return members.map((m: WorkspaceMember): WorkspaceMember =>
      SUPER_ADMIN_EMAILS_SET.has(m.email.toLowerCase().trim())
        ? { ...m, role: 'super_admin' as const }
        : m
    )
  }, [members])

  const rawSessionMember = sessionUserEmail
    ? normalizedMembers.find((m) => m.email.toLowerCase().trim() === sessionUserEmail)
    : undefined

  const sessionMember = rawSessionMember
    ? (SUPER_ADMIN_EMAILS_SET.has(rawSessionMember.email.toLowerCase().trim())
      ? { ...rawSessionMember, role: 'super_admin' as const }
      : rawSessionMember)
    : undefined

  const isSuperAdminAccount = sessionMember
    ? sessionMember.role === 'super_admin'
    : (sessionUserEmail ? SUPER_ADMIN_EMAILS_SET.has(sessionUserEmail.toLowerCase().trim()) : false)

  // Effective Super Admin privileges apply ONLY in Super Admin Portal mode.
  // In Workspace mode, the user operates strictly under that workspace's role-based permissions.
  const isSuperAdminSession = isSuperAdminAccount && superAdminViewMode === 'portal'

  const accessibleTenants = useMemo(() => {
    if (!sessionUserEmail) return tenants
    const myTenantIds = new Set(
      normalizedMembers
        .filter((m) => m.email.toLowerCase().trim() === sessionUserEmail)
        .map((m) => m.tenantId)
    )
    return tenants.filter((t) => myTenantIds.has(t.id))
  }, [tenants, normalizedMembers, sessionUserEmail])

  const hasWorkspace = sessionUserEmail
    ? accessibleTenants.length > 0 && (Boolean(sessionMember) || isSuperAdminAccount)
    : tenants.length > 0 && members.length > 0

  const activeTenant =
    accessibleTenants.find((t) => t.id === activeTenantId) ??
    accessibleTenants[0] ??
    EMPTY_TENANT_PLACEHOLDER
  const activeEntitlement = isSuperAdminSession
    ? PLAN_ENTITLEMENTS.enterprise
    : PLAN_ENTITLEMENTS[activeTenant.planTier]

  const tenantMembers = normalizedMembers.filter((m) => m.tenantId === activeTenant.id)

  const superAdminFallbackMember: WorkspaceMember | undefined =
    isSuperAdminSession && sessionUserEmail
      ? {
        id: 'super-admin',
        tenantId: activeTenant.id,
        name: sessionMember?.name || sessionUserEmail.split('@')[0] || 'Super Admin',
        email: sessionUserEmail,
        role: 'super_admin' as const,
        status: 'active' as const,
        mfaEnabled: true,
        consentedPolicyVersion: activeTenant.policyVersion,
        assignedProjectIds: [],
      }
      : undefined

  const activeUser: WorkspaceMember = useMemo(() => {
    if (isSuperAdminSession) {
      const ownTenantMember = sessionUserEmail
        ? tenantMembers.find(
          (m) => m.email.toLowerCase().trim() === sessionUserEmail
        )
        : undefined
      return (
        ownTenantMember ??
        sessionMember ??
        superAdminFallbackMember ??
        EMPTY_MEMBER_PLACEHOLDER
      )
    }

    if (isSuperAdminAccount && superAdminViewMode === 'workspace' && sessionUserEmail) {
      const rawOwnMember = members.find(
        (m) => m.tenantId === activeTenant.id && m.email.toLowerCase().trim() === sessionUserEmail
      )
      if (rawOwnMember) {
        return {
          ...rawOwnMember,
          role: rawOwnMember.role === 'super_admin' ? 'tenant_owner' : rawOwnMember.role,
        }
      }
    }

    if (sessionUserEmail) {
      const match = tenantMembers.find(
        (m) => m.email.toLowerCase().trim() === sessionUserEmail
      )
      if (match) return match
      if (sessionMember) return sessionMember
    }

    if (activeUserId) {
      const match = tenantMembers.find((m) => m.id === activeUserId)
      if (match) return match
    }

    return tenantMembers[0] ?? normalizedMembers[0] ?? EMPTY_MEMBER_PLACEHOLDER
  }, [
    isSuperAdminSession,
    isSuperAdminAccount,
    superAdminViewMode,
    activeTenant.id,
    members,
    activeUserId,
    sessionMember,
    superAdminFallbackMember,
    tenantMembers,
    sessionUserEmail,
    normalizedMembers,
  ])

  async function signOut(): Promise<void> {
    if (supabase) {
      try {
        await supabase.auth.signOut()
      } catch (err) {
        console.warn('Sign out warning:', err)
      }
    }
    setSessionUserEmail(null)
    setSessionUserName(null)
    setActiveUserId('')
    setSuperAdminViewMode('portal')
    try {
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith('sb-') || key.includes('supabase.auth')) {
          localStorage.removeItem(key)
        }
      })
    } catch {
      // ignore
    }
  }

  function appendAudit(actionType: string, targetEntity: string, reason: string) {
    setAuditLogs((prev) => [
      {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId: activeTenant.id,
        actorName: activeUser.name,
        actorRole: activeUser.role,
        actionType,
        targetEntity,
        reason,
        timestamp: new Date().toISOString(),
      },
      ...prev,
    ])
    if (prismaStatus.connected) {
      void recordAuditViaPrisma({
        tenantId: activeTenant.id,
        actorUserId: activeUser.id,
        actionType,
        targetEntity,
        reason,
      })
    }
  }

  function pushNotification(
    recipientUserId: string,
    type: NotificationItem['type'],
    title: string,
    body: string,
    meta?: {
      lineId?: string
      targetSection?: NotificationItem['targetSection']
    }
  ) {
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tenantId: activeTenant.id,
        recipientUserId,
        type,
        title,
        body,
        lineId: meta?.lineId,
        targetSection: meta?.targetSection,
        readAt: null,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ])
  }

  function setActiveTenantId(id: string) {
    if (sessionUserEmail && !accessibleTenants.some((t) => t.id === id)) {
      return
    }
    setActiveTenantIdState(id)
    if (sessionUserEmail) {
      const myMember = members.find(
        (m) => m.tenantId === id && m.email.toLowerCase().trim() === sessionUserEmail
      )
      if (myMember) {
        setActiveUserId(myMember.id)
        return
      }
      if (isSuperAdminAccount) {
        setActiveUserId('super-admin')
        return
      }
      return
    }
    const firstMember = members.find((m) => m.tenantId === id)
    if (firstMember) setActiveUserId(firstMember.id)
  }

  function buildLocalTenantAndOwner(input: {
    name: string
    slug: string
    timezone: string
    currency: string
    ownerName: string
    ownerEmail: string
  }) {
    const cleanSlug =
      input.slug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `workspace-${Date.now()}`
    const newTenantId = `tenant-${Date.now()}`
    const newOwnerId = `usr-${Date.now()}`
    const newTenant: TenantWorkspace = {
      id: newTenantId,
      name: input.name,
      slug: cleanSlug,
      timezone: input.timezone,
      currency: input.currency,
      planTier: 'starter',
      roundingRule: 'none',
      paidBreakMinutesPerDay: 15,
      weeklyCapMinutes: 2400,
      policyVersion: 'v1.0-2026-11',
      policyVersions: [
        {
          id: `pv-${Date.now()}`,
          versionCode: 'v1.0-2026-11',
          summaryMarkdown: 'Privacy-first baseline policy.',
          effectiveFrom: new Date().toISOString(),
        },
      ],
    }

    const isSuper = SUPER_ADMIN_EMAILS_SET.has(input.ownerEmail.toLowerCase().trim())
    const newOwner: WorkspaceMember = {
      id: newOwnerId,
      tenantId: newTenantId,
      name: input.ownerName,
      email: input.ownerEmail,
      role: isSuper ? 'super_admin' : 'tenant_owner',
      status: 'active',
      mfaEnabled: true,
      consentedPolicyVersion: 'v1.0-2026-11',
      assignedProjectIds: [],
    }

    return { cleanSlug, newTenantId, newOwnerId, newTenant, newOwner }
  }

  async function createTenantWorkspace(input: {
    name: string
    slug: string
    timezone: string
    currency: string
    ownerName: string
    ownerEmail: string
    skipOwnerInvite?: boolean
  }): Promise<{ ok: boolean; message: string }> {
    const cleanSlugCheck = input.slug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '')
    if (!cleanSlugCheck) {
      return { ok: false, message: 'Please enter a valid workspace slug.' }
    }
    if (tenants.some((t) => t.slug === cleanSlugCheck)) {
      return {
        ok: false,
        message: `Workspace slug "${cleanSlugCheck}" already exists. Please choose a different workspace URL slug.`,
      }
    }

    const { newTenantId, newOwnerId, newTenant, newOwner } = buildLocalTenantAndOwner({
      ...input,
      slug: cleanSlugCheck,
    })
    const isOwnWorkspace =
      !sessionUserEmail ||
      input.ownerEmail.toLowerCase().trim() === sessionUserEmail.toLowerCase().trim()

    if (prismaStatus.connected) {
      try {
        const res = await createTenantViaPrisma({ ...input, slug: cleanSlugCheck })
        if (!res?.ok || !res.tenantId || !res.ownerId) {
          return {
            ok: false,
            message:
              res?.error ||
              'Workspace could not be persisted to database. Please try again.',
          }
        }
        const realTenant: TenantWorkspace = {
          ...newTenant,
          id: res.tenantId,
          slug: res.slug || cleanSlugCheck,
        }
        const realOwner: WorkspaceMember = {
          ...newOwner,
          id: res.ownerId,
          tenantId: res.tenantId,
        }
        setTenants((prev) => [...prev, realTenant])
        setMembers((prev) => [...prev, realOwner])
        if (isOwnWorkspace) {
          setActiveTenantIdState(res.tenantId)
          setActiveUserId(res.ownerId)
        }
        void refreshPrismaConnection()
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create workspace'
        return { ok: false, message: msg }
      }
    } else {
      setTenants((prev) => [...prev, newTenant])
      setMembers((prev) => [...prev, newOwner])
      if (isOwnWorkspace) {
        setActiveTenantIdState(newTenantId)
        setActiveUserId(newOwnerId)
      }
    }

    return {
      ok: true,
      message: isOwnWorkspace
        ? `Workspace "${input.name}" provisioned and activated.`
        : `Workspace "${input.name}" provisioned for ${input.ownerEmail}.`,
    }
  }

  async function provisionWorkspaceSelfService(input: {
    name: string
    slug: string
    timezone: string
    currency: string
    ownerName: string
    ownerEmail: string
  }): Promise<{ ok: boolean; message: string; tenantId?: string; slug?: string }> {
    const baseSlug =
      input.slug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `workspace-${Date.now()}`

    if (tenants.some((t) => t.slug === baseSlug)) {
      return {
        ok: false,
        message: `Workspace slug "${baseSlug}" already exists. Please choose a different workspace URL slug.`,
      }
    }

    const { newTenantId, newOwnerId, newTenant, newOwner } = buildLocalTenantAndOwner({
      ...input,
      slug: baseSlug,
    })

    if (prismaStatus.connected) {
      try {
        const res = await createTenantViaPrisma({
          ...input,
          slug: baseSlug,
          skipOwnerInvite: true,
        })
        if (!res?.ok || !res.tenantId || !res.ownerId) {
          return {
            ok: false,
            message:
              res?.error ||
              'Workspace could not be persisted to database. Please try again.',
          }
        }
        const realTenant: TenantWorkspace = {
          ...newTenant,
          id: res.tenantId,
          slug: res.slug || baseSlug,
        }
        const realOwner: WorkspaceMember = {
          ...newOwner,
          id: res.ownerId,
          tenantId: res.tenantId,
        }
        setTenants((prev) => [...prev, realTenant])
        setMembers((prev) => [...prev, realOwner])
        setActiveTenantIdState(res.tenantId)
        setActiveUserId(res.ownerId)
        void refreshPrismaConnection()
        return {
          ok: true,
          message: `Workspace "${input.name}" is ready!`,
          tenantId: res.tenantId,
          slug: res.slug || baseSlug,
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to persist workspace'
        return { ok: false, message: msg }
      }
    }

    setTenants((prev) => [...prev, newTenant])
    setMembers((prev) => [...prev, newOwner])
    setActiveTenantIdState(newTenantId)
    setActiveUserId(newOwnerId)

    return {
      ok: true,
      message: `Workspace "${input.name}" is ready!`,
      tenantId: newTenantId,
      slug: baseSlug,
    }
  }

  function updateTenantSettings(patch: Partial<TenantWorkspace>) {
    setTenants((prev) =>
      prev.map((t) => (t.id === activeTenant.id ? { ...t, ...patch } : t))
    )
    appendAudit(
      'TENANT_SETTINGS_UPDATED',
      `tenants:${activeTenant.slug}`,
      `Updated workspace settings (${Object.keys(patch).join(', ')})`
    )
    if (prismaStatus.connected) {
      void updateTenantSettingsViaPrisma({
        tenantId: activeTenant.id,
        roundingRule: patch.roundingRule,
        paidBreakMinutesPerDay: patch.paidBreakMinutesPerDay,
        weeklyCapMinutes: patch.weeklyCapMinutes,
      })
    }
  }

  function publishPolicyVersion(versionCode: string, summaryMarkdown: string) {
    const newPolicy: PolicyVersionRecord = {
      id: `pv-${Date.now()}`,
      versionCode,
      summaryMarkdown,
      effectiveFrom: new Date().toISOString(),
    }
    setTenants((prev) =>
      prev.map((t) =>
        t.id === activeTenant.id
          ? {
            ...t,
            policyVersion: versionCode,
            policyVersions: [newPolicy, ...(t.policyVersions ?? [])],
          }
          : t
      )
    )
    appendAudit(
      'POLICY_VERSION_PUBLISHED',
      `policy_versions:${versionCode}`,
      `Published policy ${versionCode} (requires developer acknowledgment prior to next session)`
    )
  }

  async function inviteMember(
    name: string,
    email: string,
    role: UserRole,
    temporaryPassword?: string,
    customPermissions?: string[]
  ): Promise<{ ok: boolean; message: string; emailSent?: boolean; temporaryPassword?: string }> {
    const activeSeatCount = tenantMembers.filter((m) => m.status === 'active').length
    if (activeSeatCount >= activeEntitlement.maxSeats) {
      return {
        ok: false,
        message: `Plan Entitlement Limit (F1-006): ${activeTenant.planTier.toUpperCase()} plan allows up to ${activeEntitlement.maxSeats} active seats.`,
      }
    }

    const normalizedEmail = email.toLowerCase().trim()
    const existingIndex = members.findIndex(
      (m) => m.tenantId === activeTenant.id && m.email.toLowerCase().trim() === normalizedEmail
    )

    if (existingIndex >= 0) {
      setMembers((prev) =>
        prev.map((m, idx) =>
          idx === existingIndex
            ? {
              ...m,
              name: name.trim(),
              role,
              customPermissions: customPermissions || m.customPermissions,
              status: 'invited',
              mustChangePassword: true,
              temporaryPassword,
            }
            : m
        )
      )
    } else {
      const newMember: WorkspaceMember = {
        id: `usr-${Date.now()}`,
        tenantId: activeTenant.id,
        name: name.trim(),
        email: normalizedEmail,
        role,
        customPermissions: customPermissions || [],
        status: 'invited',
        mustChangePassword: true,
        temporaryPassword,
        mfaEnabled: false,
        consentedPolicyVersion: activeTenant.policyVersion,
        assignedProjectIds: projects
          .filter((p) => p.tenantId === activeTenant.id)
          .map((p) => p.id),
      }
      setMembers((prev) => [...prev, newMember])
    }

    appendAudit(
      'MEMBER_INVITED',
      `memberships:${normalizedEmail}`,
      `Invited ${name} (${normalizedEmail}) with role ${role}`
    )

    if (prismaStatus.connected) {
      const res = await inviteMemberViaPrisma({
        tenantId: activeTenant.id,
        name: name.trim(),
        email: normalizedEmail,
        role,
        temporaryPassword,
        customPermissions,
      })

      if (!res || !res.ok) {
        return {
          ok: false,
          emailSent: false,
          message: res?.error || 'Failed to save invitation or dispatch email. Check server logs.',
        }
      }

      const issuedTempPass = res.temporaryPassword || temporaryPassword
      if (res.userId) {
        setMembers((prev) =>
          prev.map((m) =>
            m.tenantId === activeTenant.id && m.email.toLowerCase().trim() === normalizedEmail
              ? {
                ...m,
                id: res.userId!,
                mustChangePassword: true,
                temporaryPassword: issuedTempPass,
              }
              : m
          )
        )
      }

      if (res.emailSent === false) {
        return {
          ok: true,
          emailSent: false,
          temporaryPassword: issuedTempPass,
          message: `Member ${name} was added, but invitation email failed: ${res.emailMessage || 'Email service error'}`,
        }
      }

      return {
        ok: true,
        emailSent: true,
        temporaryPassword: issuedTempPass,
        message: `Invited ${name} (${role}) to ${activeTenant.name}. Invitation email sent to ${normalizedEmail} via Resend!`,
      }
    }

    return {
      ok: true,
      emailSent: false,
      temporaryPassword,
      message: `Invited ${name} (${role}) locally (database offline - email not dispatched).`,
    }
  }

  async function completeFirstTimePasswordChange(
    newPassword: string
  ): Promise<{ ok: boolean; message: string }> {
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, message: 'Password must be at least 6 characters long.' }
    }

    if (supabase) {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        data: { mustChangePassword: false },
      })
      if (error) {
        return { ok: false, message: error.message }
      }
    }

    // Update member status to active
    setMembers((prev) =>
      prev.map((m) =>
        m.id === activeUser.id
          ? { ...m, status: 'active', mustChangePassword: false, temporaryPassword: undefined }
          : m
      )
    )

    if (prismaStatus.connected && activeUser.tenantId && activeUser.id) {
      void updateMemberStatusViaPrisma({
        tenantId: activeUser.tenantId,
        userId: activeUser.id,
        status: 'active',
      })
    }

    appendAudit(
      'FIRST_LOGIN_PASSWORD_CHANGED',
      `memberships:${activeUser.email}`,
      `User ${activeUser.name} (${activeUser.email}) replaced initial temporary password.`
    )

    return { ok: true, message: 'Password successfully updated! Your workspace is ready.' }
  }

  async function resendMemberInvite(memberId: string): Promise<{ ok: boolean; message: string }> {
    const member = members.find((m) => m.id === memberId)
    if (!member) return { ok: false, message: 'Member not found' }
    appendAudit(
      'INVITE_RESENT',
      `memberships:${member.email}`,
      `Resent invitation email to ${member.name} (${member.email})`
    )
    if (prismaStatus.connected) {
      const res = await resendMemberInviteViaPrisma({
        tenantId: activeTenant.id,
        userId: member.id,
        temporaryPassword: member.temporaryPassword,
      })
      if (!res || !res.ok) {
        return {
          ok: false,
          message: res?.message || res?.error || `Failed to resend invitation email to ${member.email}.`,
        }
      }
      if (res.temporaryPassword) {
        setMembers((prev) =>
          prev.map((m) =>
            m.id === member.id && m.tenantId === activeTenant.id
              ? { ...m, temporaryPassword: res.temporaryPassword }
              : m
          )
        )
      }
      return {
        ok: true,
        message: res.message || `Invitation email resent to ${member.email} via Resend.`,
      }
    }
    return {
      ok: false,
      message: `Cannot send email to ${member.email} while database/API is offline.`,
    }
  }

  function toggleMemberStatus(memberId: string, nextStatus: WorkspaceMember['status']) {
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, status: nextStatus } : m))
    )
    appendAudit(
      'MEMBERSHIP_STATUS_CHANGED',
      `memberships:${memberId}`,
      `Changed member status to ${nextStatus}`
    )
    if (prismaStatus.connected) {
      void updateMemberStatusViaPrisma({
        tenantId: activeTenant.id,
        userId: memberId,
        status: nextStatus,
      })
    }
  }

  function deleteMember(memberId: string): { ok: boolean; message: string } {
    const member = members.find((m) => m.id === memberId)
    if (!member) return { ok: false, message: 'Member not found' }
    if (member.id === activeUser.id) {
      return { ok: false, message: 'You cannot delete your own active account.' }
    }

    setMembers((prev) => prev.filter((m) => m.id !== memberId))
    setTasks((prev) =>
      prev.map((t) => ({
        ...t,
        assignedMemberIds: t.assignedMemberIds.filter((id) => id !== memberId),
      }))
    )
    setTimesheetLines((prev) => prev.filter((l) => l.developerId !== memberId))

    appendAudit(
      'MEMBER_CASCADE_DELETED',
      `memberships:${member.email}`,
      `Deleted member ${member.name} (${member.email}) and purged associated timesheet and session records.`
    )

    if (prismaStatus.connected) {
      void deleteMemberViaPrisma({ tenantId: activeTenant.id, userId: memberId })
    }

    return {
      ok: true,
      message: `Permanently deleted member ${member.name} (${member.email}) and purged all associated data.`,
    }
  }

  function acknowledgeCurrentPolicy() {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === activeUser.id
          ? { ...m, consentedPolicyVersion: activeTenant.policyVersion }
          : m
      )
    )
    appendAudit(
      'POLICY_CONSENT_ACKNOWLEDGED',
      `policy_consents:${activeUser.id}`,
      `Acknowledged tracking policy ${activeTenant.policyVersion}`
    )
  }

  function hasPermission(permission: string, member?: WorkspaceMember): boolean {
    const targetMember = member ?? activeUser
    if (!targetMember) return false

    // SUPER ADMIN PRIVILEGE:
    // If user has role super_admin or session is super admin (unless intentionally evaluating another member),
    // they get automatic master authorization for ALL current and future permissions.
    const isSuper =
      targetMember.role === 'super_admin' ||
      (!member && isSuperAdminSession && activeUser.role === 'super_admin')
    if (isSuper) {
      return true
    }

    // Tenant owner permissions (can be customized by super admin per tenant)
    if (targetMember.role === 'tenant_owner') {
      const allowed =
        tenantOwnerPermissions[activeTenant.id] ?? DEFAULT_TENANT_OWNER_PERMISSIONS
      const direct = targetMember.customPermissions ?? []
      return allowed.includes(permission) || direct.includes(permission)
    }

    // System or custom role resolution
    const matchedRole = roles.find(
      (r) =>
        (r.tenantId === 'system' || r.tenantId === activeTenant.id) &&
        (r.code === targetMember.role || r.id === targetMember.role)
    )

    const rolePerms = matchedRole ? matchedRole.permissions : []
    const directPerms = targetMember.customPermissions ?? []
    return rolePerms.includes(permission) || directPerms.includes(permission)
  }

  function getUserPermissions(member?: WorkspaceMember): string[] {
    const targetMember = member ?? activeUser
    if (!targetMember) return []

    const isSuper =
      targetMember.role === 'super_admin' ||
      (!member && isSuperAdminSession && activeUser.role === 'super_admin')
    if (isSuper) {
      return permissionsCatalog.map((p) => p.key)
    }

    if (targetMember.role === 'tenant_owner') {
      const base =
        tenantOwnerPermissions[activeTenant.id] ?? DEFAULT_TENANT_OWNER_PERMISSIONS
      const direct = targetMember.customPermissions ?? []
      return Array.from(new Set([...base, ...direct]))
    }

    const matchedRole = roles.find(
      (r) =>
        (r.tenantId === 'system' || r.tenantId === activeTenant.id) &&
        (r.code === targetMember.role || r.id === targetMember.role)
    )
    const rolePerms = matchedRole ? matchedRole.permissions : []
    const directPerms = targetMember.customPermissions ?? []
    return Array.from(new Set([...rolePerms, ...directPerms]))
  }

  function createCustomRole(input: {
    name: string
    code?: string
    description: string
    permissions: string[]
  }): { ok: boolean; message: string; role?: CustomRole } {
    if (!input.name.trim()) {
      return { ok: false, message: 'Role name cannot be empty.' }
    }
    const cleanCode = (
      input.code?.trim() ||
      input.name.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')
    ).slice(0, 32)

    const exists = roles.some(
      (r) =>
        (r.tenantId === 'system' || r.tenantId === activeTenant.id) &&
        r.code.toLowerCase() === cleanCode.toLowerCase()
    )
    if (exists) {
      return { ok: false, message: `A role with identifier "${cleanCode}" already exists.` }
    }

    const tempId = `role-${Date.now()}`
    const newRole: CustomRole = {
      id: tempId,
      tenantId: activeTenant.id,
      name: input.name.trim(),
      code: cleanCode,
      description:
        input.description.trim() || 'Custom tenant role with granular permissions',
      isSystemRole: false,
      permissions: input.permissions,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    setRoles((prev) => [...prev, newRole])
    appendAudit(
      'ROLE_CREATED',
      `roles:${cleanCode}`,
      `Created custom role "${newRole.name}" with ${newRole.permissions.length} granular action(s)`
    )

    if (prismaStatus.connected) {
      void createCustomRoleViaPrisma({
        tenantId: activeTenant.id,
        name: newRole.name,
        code: cleanCode,
        description: newRole.description,
        permissions: newRole.permissions,
        createdBy: activeUser.id,
      }).then((res) => {
        if (res?.ok && res.role) {
          setRoles((prev) => prev.map((r) => (r.id === tempId ? res.role! : r)))
        }
      })
    }

    return { ok: true, message: `Role "${newRole.name}" saved to database.`, role: newRole }
  }

  function updateCustomRole(
    roleId: string,
    updates: Partial<{ name: string; description: string; permissions: string[] }>
  ): { ok: boolean; message: string } {
    const target = roles.find((r) => r.id === roleId)
    if (!target) return { ok: false, message: 'Role not found.' }

    setRoles((prev) =>
      prev.map((r) => {
        if (r.id !== roleId) return r
        return {
          ...r,
          name: updates.name?.trim() || r.name,
          description:
            updates.description !== undefined
              ? updates.description.trim()
              : r.description,
          permissions: updates.permissions ? updates.permissions : r.permissions,
          updatedAt: new Date().toISOString(),
        }
      })
    )
    appendAudit('ROLE_UPDATED', `roles:${target.code}`, `Updated role "${target.name}" permissions`)

    if (prismaStatus.connected) {
      void updateCustomRoleViaPrisma({
        roleId,
        tenantId: activeTenant.id,
        name: updates.name,
        description: updates.description,
        permissions: updates.permissions,
      })
    }

    return { ok: true, message: `Role "${target.name}" updated in database.` }
  }

  function deleteCustomRole(roleId: string): { ok: boolean; message: string } {
    const target = roles.find((r) => r.id === roleId)
    if (!target) return { ok: false, message: 'Role not found.' }
    if (target.isSystemRole) {
      return { ok: false, message: 'Pre-defined system roles cannot be deleted.' }
    }

    const assignedCount = members.filter(
      (m) =>
        m.tenantId === activeTenant.id &&
        (m.role === target.code || m.role === target.id)
    ).length
    if (assignedCount > 0) {
      return {
        ok: false,
        message: `Cannot delete role "${target.name}" because it is currently assigned to ${assignedCount} member(s). Reassign them first.`,
      }
    }

    setRoles((prev) => prev.filter((r) => r.id !== roleId))
    appendAudit('ROLE_DELETED', `roles:${target.code}`, `Deleted custom role "${target.name}"`)

    if (prismaStatus.connected) {
      void deleteCustomRoleViaPrisma({ roleId, tenantId: activeTenant.id })
    }

    return { ok: true, message: `Role "${target.name}" removed from database.` }
  }

  function updateMemberRole(
    memberId: string,
    role: string,
    customPermissions?: string[]
  ): { ok: boolean; message: string } {
    const member = members.find((m) => m.id === memberId)
    if (!member) return { ok: false, message: 'Member not found.' }

    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
            ...m,
            role: role as UserRole,
            customPermissions:
              customPermissions !== undefined
                ? customPermissions
                : m.customPermissions,
          }
          : m
      )
    )

    appendAudit(
      'MEMBER_ROLE_UPDATED',
      `memberships:${member.email}`,
      `Updated member ${member.name} role to "${role}" with ${customPermissions?.length ?? 0} permission override(s)`
    )

    if (prismaStatus.connected) {
      void updateMemberRoleViaPrisma({
        tenantId: activeTenant.id,
        userId: memberId,
        role,
        customPermissions,
        grantedBy: activeUser.id,
      })
    }

    return { ok: true, message: `Permissions for ${member.name} saved to database.` }
  }

  function updateTenantOwnerPermissions(
    tenantId: string,
    permissions: string[]
  ): { ok: boolean; message: string } {
    setTenantOwnerPermissions((prev) => ({
      ...prev,
      [tenantId]: permissions,
    }))
    appendAudit(
      'TENANT_OWNER_PERMS_UPDATED',
      `tenants:${tenantId}`,
      `Super Admin updated Tenant Owner base permissions (${permissions.length} actions allowed)`
    )

    if (prismaStatus.connected) {
      void updateTenantOwnerPermissionsViaPrisma({
        tenantId,
        permissions,
        updatedBy: activeUser.id,
      })
    }

    return { ok: true, message: `Tenant Owner permissions saved to database.` }
  }

  async function registerNewPermission(input: {
    key: string
    module: PermissionModuleId
    label: string
    description: string
    isSuperAdminOnly?: boolean
  }): Promise<{ ok: boolean; message: string }> {
    const cleanKey = input.key.trim().toLowerCase()
    const cleanLabel = input.label.trim()
    if (!cleanKey || !cleanKey.includes(':') || !cleanLabel) {
      return {
        ok: false,
        message: 'Permission key (format module:action) and label are required.',
      }
    }

    const newPerm: GranularPermissionDef = {
      key: cleanKey,
      module: input.module,
      label: cleanLabel,
      description: input.description.trim(),
      isSuperAdminOnly: input.isSuperAdminOnly || undefined,
    }

    setPermissionsCatalog((prev) => {
      const filtered = prev.filter((p) => p.key !== cleanKey)
      return [...filtered, newPerm]
    })

    // Automatically add to super_admin (and tenant_owner if not superadmin-only) in state
    setRoles((prev) =>
      prev.map((r) => {
        if (r.code === 'super_admin') {
          return {
            ...r,
            permissions: Array.from(new Set([...r.permissions, cleanKey])),
          }
        }
        if (r.code === 'tenant_owner' && !input.isSuperAdminOnly) {
          return {
            ...r,
            permissions: Array.from(new Set([...r.permissions, cleanKey])),
          }
        }
        return r
      })
    )

    if (prismaStatus.connected) {
      const res = await registerPermissionViaPrisma(input)
      if (!res?.ok) {
        return {
          ok: false,
          message: res?.error ?? 'Failed to save permission to database.',
        }
      }
    }

    appendAudit(
      'PERMISSION_REGISTERED',
      `permissions:${cleanKey}`,
      `Registered new granular permission "${cleanKey}" (${cleanLabel}) - auto-applied to Super Admin`
    )
    return {
      ok: true,
      message: `Permission "${cleanKey}" saved to database and automatically granted to Super Admin.`,
    }
  }

  async function reseedPermissionsToDatabase(): Promise<{
    ok: boolean
    message: string
  }> {
    if (!prismaStatus.connected) {
      return { ok: false, message: 'PostgreSQL is not connected.' }
    }
    const res = await runPermissionsSeedViaPrisma()
    if (!res?.ok) {
      return { ok: false, message: 'Failed to execute permissions seed.' }
    }
    setRbacSeedStatus({
      seeded: res.seeded,
      firstTime: res.firstTime,
      checksum: res.checksum,
      moduleCount: res.moduleCount,
      permissionCount: res.permissionCount,
      systemRoleCount: res.systemRoleCount,
    })
    return {
      ok: true,
      message: `Seeded ${res.permissionCount} permissions across ${res.moduleCount} modules and ${res.systemRoleCount} system roles into PostgreSQL.`,
    }
  }

  function createProject(
    code: string,
    name: string,
    clientName: string,
    description: string
  ): { ok: boolean; message: string; projectId?: string } {
    const tenantProjects = projects.filter((p) => p.tenantId === activeTenant.id)
    if (tenantProjects.length >= activeEntitlement.maxActiveProjects) {
      return {
        ok: false,
        message: `Plan Entitlement Limit (F1-006): ${activeTenant.planTier.toUpperCase()} plan allows up to ${activeEntitlement.maxActiveProjects} active projects.`,
      }
    }

    const newProj: ProjectRecord = {
      id: `proj-${Date.now()}`,
      tenantId: activeTenant.id,
      code: code.toUpperCase(),
      name,
      clientName,
      status: 'active',
      description,
      members: [],
    }
    setProjects((prev) => [...prev, newProj])
    appendAudit('PROJECT_CREATED', `projects:${newProj.code}`, `Created project ${name}`)

    if (prismaStatus.connected) {
      void createProjectViaPrisma({
        tenantId: activeTenant.id,
        code,
        name,
        clientName,
        description,
        actorUserId: activeUser.id,
      }).then((res) => {
        if (res?.ok && res.project) {
          setProjects((prev) =>
            prev.map((p) => (p.id === newProj.id ? res.project! : p))
          )
        }
      })
    }
    return { ok: true, message: `Project ${newProj.code} created.`, projectId: newProj.id }
  }

  function updateProject(
    projectId: string,
    patch: Partial<Pick<ProjectRecord, 'code' | 'name' | 'clientName' | 'description' | 'status' | 'boardConfig'>>
  ): { ok: boolean; message: string } {
    const target = projects.find((p) => p.id === projectId)
    if (!target) return { ok: false, message: 'Project not found.' }
    const normalizedPatch = {
      ...patch,
      ...(patch.code !== undefined ? { code: patch.code.toUpperCase() } : {}),
    }
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, ...normalizedPatch } : p))
    )
    appendAudit(
      'PROJECT_UPDATED',
      `projects:${normalizedPatch.code ?? target.code}`,
      `Updated project ${normalizedPatch.name ?? target.name}`
    )
    if (prismaStatus.connected) {
      void updateProjectViaPrisma({
        projectId,
        tenantId: activeTenant.id,
        actorUserId: activeUser.id,
        ...normalizedPatch,
      })
    }
    return { ok: true, message: `Project ${normalizedPatch.name ?? target.name} updated.` }
  }

  async function deleteProject(
    projectId: string,
    options?: { force?: boolean }
  ): Promise<ProjectDeleteResult> {
    const target = projects.find((p) => p.id === projectId)
    if (!target) return { ok: false, message: 'Project not found.' }

    if (prismaStatus.connected) {
      const res = await deleteProjectViaPrisma({
        projectId,
        tenantId: activeTenant.id,
        actorUserId: activeUser.id,
        force: options?.force,
      })
      if (res?.ok) {
        if (res.archivedOnly) {
          setProjects((prev) =>
            prev.map((p) => (p.id === projectId ? { ...p, status: 'archived' } : p))
          )
          return {
            ok: true,
            archivedOnly: true,
            canForceDelete: res.canForceDelete,
            workSessionsCount: res.workSessionsCount,
            timesheetsCount: res.timesheetsCount,
            invoiceDraftsCount: res.invoiceDraftsCount,
            message: res.message ?? `Project ${target.code} archived.`,
          }
        }
        setProjects((prev) => prev.filter((p) => p.id !== projectId))
        setTasks((prev) => prev.filter((t) => t.projectId !== projectId))
        setSprints((prev) => prev.filter((s) => s.projectId !== projectId))
        if (options?.force) {
          setTimesheetLines((prev) => prev.filter((l) => l.projectId !== projectId))
        }
        return { ok: true, message: res.message ?? `Project ${target.code} deleted.` }
      }
      return {
        ok: false,
        code: res?.code,
        message: res?.error ?? 'Failed to delete project.',
      }
    }

    setProjects((prev) => prev.filter((p) => p.id !== projectId))
    setTasks((prev) => prev.filter((t) => t.projectId !== projectId))
    setSprints((prev) => prev.filter((s) => s.projectId !== projectId))
    appendAudit('PROJECT_DELETED', `projects:${target.code}`, `Deleted project ${target.name}`)
    return { ok: true, message: `Project ${target.code} deleted.` }
  }

  function upsertProjectMember(projectId: string, userId: string, projectRole: string) {
    const tempId = `pm-${Date.now()}`
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p
        const existing = p.members ?? []
        const found = existing.some((m) => m.userId === userId)
        const nextMembers = found
          ? existing.map((m) => (m.userId === userId ? { ...m, projectRole } : m))
          : [
              ...existing,
              {
                id: tempId,
                tenantId: activeTenant.id,
                projectId,
                userId,
                projectRole,
                addedAt: new Date().toISOString(),
              },
            ]
        return { ...p, members: nextMembers }
      })
    )
    if (prismaStatus.connected) {
      void upsertProjectMemberViaPrisma({
        tenantId: activeTenant.id,
        projectId,
        userId,
        projectRole,
      }).then((res) => {
        if (res?.ok && res.member) {
          setProjects((prev) =>
            prev.map((p) => {
              if (p.id !== projectId) return p
              const existing = p.members ?? []
              return {
                ...p,
                members: existing.map((m) =>
                  m.userId === userId ? res.member! : m
                ),
              }
            })
          )
        }
      })
    }
  }

  function removeProjectMember(projectId: string, userId: string) {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? { ...p, members: (p.members ?? []).filter((m) => m.userId !== userId) }
          : p
      )
    )
    if (prismaStatus.connected) {
      void removeProjectMemberViaPrisma({
        tenantId: activeTenant.id,
        projectId,
        userId,
      })
    }
  }

  function createSprint(input: {
    projectId: string
    name: string
    goal?: string
    startDate?: string | null
    endDate?: string | null
  }): { ok: boolean; message: string; sprintId?: string } {
    const newSprint: SprintRecord = {
      id: `spr-${Date.now()}`,
      tenantId: activeTenant.id,
      projectId: input.projectId,
      name: input.name.trim(),
      goal: (input.goal ?? '').trim(),
      status: 'planned',
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      createdAt: new Date().toISOString(),
    }
    setSprints((prev) => [...prev, newSprint])
    appendAudit('SPRINT_CREATED', `sprints:${newSprint.name}`, `Created sprint ${newSprint.name}`)
    if (prismaStatus.connected) {
      void createSprintViaPrisma({
        tenantId: activeTenant.id,
        projectId: input.projectId,
        name: newSprint.name,
        goal: newSprint.goal,
        status: 'planned',
        startDate: newSprint.startDate,
        endDate: newSprint.endDate,
      }).then((res) => {
        if (res?.ok && res.sprint) {
          const saved = res.sprint
          setSprints((prev) => prev.map((s) => (s.id === newSprint.id ? saved : s)))
          setTasks((prev) =>
            prev.map((t) => (t.sprintId === newSprint.id ? { ...t, sprintId: saved.id } : t))
          )
        }
      })
    }
    return { ok: true, message: `Sprint "${newSprint.name}" created.`, sprintId: newSprint.id }
  }

  function updateSprint(
    sprintId: string,
    patch: Partial<Pick<SprintRecord, 'name' | 'goal' | 'status' | 'startDate' | 'endDate'>> & {
      moveIncompleteToSprintId?: string | null
    }
  ) {
    const { moveIncompleteToSprintId, ...sprintPatch } = patch
    setSprints((prev) =>
      prev.map((s) => (s.id === sprintId ? { ...s, ...sprintPatch } : s))
    )
    if (patch.status === 'completed' && moveIncompleteToSprintId !== undefined) {
      setTasks((prev) =>
        prev.map((t) =>
          t.sprintId === sprintId && t.status !== 'done'
            ? { ...t, sprintId: moveIncompleteToSprintId }
            : t
        )
      )
    }
    if (prismaStatus.connected) {
      void updateSprintViaPrisma({
        sprintId,
        ...sprintPatch,
        ...(moveIncompleteToSprintId !== undefined ? { moveIncompleteToSprintId } : {}),
      })
    }
  }

  function deleteSprint(sprintId: string) {
    setSprints((prev) => prev.filter((s) => s.id !== sprintId))
    setTasks((prev) =>
      prev.map((t) => (t.sprintId === sprintId ? { ...t, sprintId: null } : t))
    )
    if (prismaStatus.connected) {
      void deleteSprintViaPrisma({ sprintId })
    }
  }

  function createTask(input: Omit<TaskRecord, 'id' | 'tenantId' | 'attachments'>): TaskRecord {
    const activeMemberIds = new Set(
      members
        .filter((m) => m.tenantId === activeTenant.id && m.status === 'active' && !m.mustChangePassword)
        .map((m) => m.id)
    )
    const eligibleAssignees = (input.assignedMemberIds ?? []).filter((id) => activeMemberIds.has(id))
    const colTasks = tasks.filter(
      (t) => t.projectId === input.projectId && t.status === input.status
    )
    const nextOrder =
      input.boardOrder ??
      (colTasks.reduce((max, t) => Math.max(max, t.boardOrder ?? 0), -1) + 1)

    const nowIso = new Date().toISOString()
    const newTask: TaskRecord = {
      ...input,
      description: input.description ?? '',
      issueType: input.issueType ?? (input.parentTaskId ? 'subtask' : 'task'),
      labels: input.labels ?? [],
      storyPoints: input.storyPoints ?? null,
      boardOrder: nextOrder,
      sprintId: input.sprintId ?? null,
      assignedMemberIds: eligibleAssignees,
      id: `tsk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: activeTenant.id,
      attachments: [],
      notes: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    setTasks((prev) => [...prev, newTask])
    appendAudit('TASK_CREATED', `tasks:${newTask.code}`, `Created task ${newTask.title}`)

    if (prismaStatus.connected) {
      void createTaskViaPrisma({
        ...input,
        description: newTask.description,
        issueType: newTask.issueType,
        labels: newTask.labels,
        storyPoints: newTask.storyPoints,
        boardOrder: newTask.boardOrder,
        sprintId: newTask.sprintId,
        assignedMemberIds: eligibleAssignees,
        tenantId: activeTenant.id,
      }).then((res) => {
        if (res?.ok && res.task) {
          setTasks((prev) => prev.map((t) => (t.id === newTask.id ? res.task! : t)))
        }
      })
    }
    return newTask
  }

  function updateTask(
    taskId: string,
    patch: Partial<Omit<TaskRecord, 'id' | 'tenantId'>>
  ) {
    const nowIso = new Date().toISOString()
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, ...patch, updatedAt: nowIso } : t))
    )
    appendAudit('TASK_UPDATED', `tasks:${taskId}`, `Updated task specifications`)
    if (prismaStatus.connected) {
      void updateTaskViaPrisma({
        taskId,
        title: patch.title,
        description: patch.description,
        acceptanceCriteria: patch.acceptanceCriteria,
        issueType: patch.issueType,
        status: patch.status,
        priority: patch.priority,
        labels: patch.labels,
        storyPoints: patch.storyPoints,
        boardOrder: patch.boardOrder,
        estimateMinutes: patch.estimateMinutes,
        isBillable: patch.isBillable,
        defaultWorkMode: patch.defaultWorkMode,
        dueDate: patch.dueDate !== undefined ? patch.dueDate || null : undefined,
        parentTaskId: patch.parentTaskId !== undefined ? patch.parentTaskId || null : undefined,
        sprintId: patch.sprintId,
      })
    }
  }

  function reorderTasks(
    items: {
      taskId: string
      status?: TaskRecord['status']
      boardOrder: number
      sprintId?: string | null
    }[]
  ) {
    if (items.length === 0) return
    const map = new Map(items.map((it) => [it.taskId, it]))
    const nowIso = new Date().toISOString()
    setTasks((prev) =>
      prev.map((t) => {
        const upd = map.get(t.id)
        if (!upd) return t
        return {
          ...t,
          boardOrder: upd.boardOrder,
          ...(upd.status !== undefined ? { status: upd.status } : {}),
          ...(upd.sprintId !== undefined ? { sprintId: upd.sprintId } : {}),
          updatedAt: nowIso,
        }
      })
    )
    if (prismaStatus.connected) {
      void reorderTasksViaPrisma({ items })
    }
  }

  async function deleteTask(
    taskId: string,
    options?: { force?: boolean }
  ): Promise<TaskDeleteResult> {
    const target = tasks.find((t) => t.id === taskId)
    if (!target) return { ok: false, message: 'Task not found' }

    if (prismaStatus.connected) {
      const res = await deleteTaskViaPrisma({
        taskId,
        force: options?.force,
        tenantId: activeTenant.id,
        actorUserId: activeUser.id,
      })
      if (!res?.ok) {
        return {
          ok: false,
          code: res?.code,
          canForceDelete: res?.canForceDelete,
          workSessionsCount: res?.workSessionsCount,
          timeSegmentsCount: res?.timeSegmentsCount,
          timesheetLinesCount: res?.timesheetLinesCount,
          lockedOrProtectedLinesCount: res?.lockedOrProtectedLinesCount,
          message:
            res?.error ??
            `Failed to delete task ${target.code}. Please try again.`,
        }
      }
    }

    setTasks((prev) =>
      prev
        .filter((t) => t.id !== taskId)
        .map((t) => (t.parentTaskId === taskId ? { ...t, parentTaskId: undefined } : t))
    )
    if (options?.force) {
      setTimesheetLines((prev) => prev.filter((l) => l.taskId !== taskId))
    }
    appendAudit(
      options?.force ? 'TASK_FORCE_DELETED' : 'TASK_DELETED',
      `tasks:${target.code}`,
      options?.force
        ? `Force-deleted task ${target.title} and associated unbilled sessions`
        : `Deleted task ${target.title}`
    )
    return {
      ok: true,
      message: options?.force
        ? `Task ${target.code} and unbilled sessions permanently deleted.`
        : `Task ${target.code} deleted successfully.`,
    }
  }

  async function archiveTask(
    taskId: string,
    archived: boolean
  ): Promise<{ ok: boolean; message: string }> {
    const target = tasks.find((t) => t.id === taskId)
    if (!target) return { ok: false, message: 'Task not found' }

    if (prismaStatus.connected) {
      const res = await archiveTaskViaPrisma({
        taskId,
        archived,
        tenantId: activeTenant.id,
        actorUserId: activeUser.id,
      })
      if (!res?.ok) {
        return {
          ok: false,
          message: res?.error ?? `Failed to ${archived ? 'archive' : 'restore'} task ${target.code}.`,
        }
      }
    }

    const nowIso = new Date().toISOString()
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, isArchived: archived, updatedAt: nowIso } : t))
    )
    appendAudit(
      archived ? 'TASK_ARCHIVED' : 'TASK_RESTORED',
      `tasks:${target.code}`,
      archived ? `Archived task ${target.title}` : `Restored archived task ${target.title}`
    )
    return {
      ok: true,
      message: archived
        ? `Task ${target.code} archived. Logged time & billing history preserved.`
        : `Task ${target.code} restored to board.`,
    }
  }

  function updateTaskStatus(taskId: string, status: TaskRecord['status']) {
    const nowIso = new Date().toISOString()
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status, updatedAt: nowIso } : t))
    )
    if (prismaStatus.connected) {
      void updateTaskStatusViaPrisma({ taskId, status })
    }
  }

  function assignTaskMembers(taskId: string, memberIds: string[]) {
    const target = tasks.find((t) => t.id === taskId)
    const activeMemberIds = new Set(
      members
        .filter((m) => m.tenantId === activeTenant.id && m.status === 'active' && !m.mustChangePassword)
        .map((m) => m.id)
    )
    const eligibleMemberIds = memberIds.filter((id) => activeMemberIds.has(id))
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, assignedMemberIds: eligibleMemberIds } : t
      )
    )
    appendAudit(
      'TASK_ASSIGNMENTS_UPDATED',
      `tasks:${target?.code ?? taskId}`,
      `Assigned ${eligibleMemberIds.length} active contributor(s) to task`
    )
    if (prismaStatus.connected && target) {
      void assignTaskMembersViaPrisma({
        tenantId: activeTenant.id,
        projectId: target.projectId,
        taskId,
        assignedMemberIds: eligibleMemberIds,
      })
    }
  }

  function addTaskNote(taskId: string, contentMarkdown: string, attachmentPaths: string[] = []) {
    const target = tasks.find((t) => t.id === taskId)
    if (!target) return
    const tempNote: TaskNoteRecord = {
      id: `note-${Date.now()}`,
      taskId,
      authorId: activeUser.id,
      authorName: activeUser.name,
      contentMarkdown,
      attachmentPaths,
      createdAt: new Date().toISOString(),
    }
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              notes: [...(t.notes ?? []), tempNote],
              attachments: Array.from(new Set([...t.attachments, ...attachmentPaths])),
            }
          : t
      )
    )
    if (prismaStatus.connected) {
      void addTaskNoteViaPrisma({
        tenantId: activeTenant.id,
        projectId: target.projectId,
        taskId,
        authorId: activeUser.id,
        contentMarkdown,
        attachmentPaths,
      }).then((res) => {
        if (res?.ok && res.note) {
          setTasks((prev) =>
            prev.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    notes: (t.notes ?? []).map((n) => (n.id === tempNote.id ? res.note! : n)),
                  }
                : t
            )
          )
        }
      })
    }
  }

  function deleteTaskNote(taskId: string, noteId: string) {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, notes: (t.notes ?? []).filter((n) => n.id !== noteId) }
          : t
      )
    )
    if (prismaStatus.connected) {
      void deleteTaskNoteViaPrisma({ noteId })
    }
  }

  function addTaskAttachment(taskId: string, fileName: string) {
    addTaskNote(taskId, `Attached link: ${fileName}`, [fileName])
    appendAudit(
      'TASK_ATTACHMENT_LINKED',
      `storage:task-attachments/${activeTenant.id}/${fileName}`,
      `Attached ${fileName} to task`
    )
  }

  function removeTaskAttachment(taskId: string, fileName: string) {
    const target = tasks.find((t) => t.id === taskId)
    const notesToDelete = (target?.notes ?? []).filter(
      (n) =>
        n.attachmentPaths.includes(fileName) &&
        n.contentMarkdown.trim() === `Attached link: ${fileName}`
    )
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              attachments: t.attachments.filter((a) => a !== fileName),
              notes: (t.notes ?? []).filter(
                (n) => !notesToDelete.some((dn) => dn.id === n.id)
              ),
            }
          : t
      )
    )
    if (prismaStatus.connected) {
      for (const note of notesToDelete) {
        void deleteTaskNoteViaPrisma({ noteId: note.id })
      }
    }
    appendAudit(
      'TASK_ATTACHMENT_REMOVED',
      `storage:task-attachments/${activeTenant.id}/${fileName}`,
      `Removed attachment ${fileName} from task`
    )
  }

  function updateContractPolicy(next: ContractBillingPolicy) {
    setContractPolicy(next)
    appendAudit(
      'CONTRACT_POLICY_UPDATED',
      `contracts:${next.id}`,
      `Updated rounding (${next.roundingRule}) and effective-dated rate cards`
    )
  }

  function addContractRateVersion(
    rate: Omit<ContractRateVersion, 'id'>
  ): { ok: boolean; message: string } {
    const hasOverlap = contractPolicy.rateVersions.some((rv) => {
      const rvEnd = rv.effectiveTo ?? '9999-12-31'
      const newEnd = rate.effectiveTo ?? '9999-12-31'
      return rate.effectiveFrom <= rvEnd && newEnd >= rv.effectiveFrom
    })

    if (hasOverlap) {
      return {
        ok: false,
        message:
          'Effective-Dated Rate Overlap Rejected (F1-044): New rate period overlaps an existing rate card.',
      }
    }

    const newRate: ContractRateVersion = { ...rate, id: `rv-${Date.now()}` }
    setContractPolicy((prev) => ({
      ...prev,
      rateVersions: [...prev.rateVersions, newRate].sort((a, b) =>
        a.effectiveFrom.localeCompare(b.effectiveFrom)
      ),
    }))
    appendAudit(
      'CONTRACT_RATE_VERSION_ADDED',
      `contract_rate_versions:${newRate.label}`,
      `Added $${rate.hourlyRate}/hr effective ${rate.effectiveFrom}`
    )
    return { ok: true, message: `Added rate version "${rate.label}".` }
  }

  function setTimerTaskAndMode(projectId: string, taskId: string, workMode: WorkMode) {
    setTimer((prev) => ({
      ...prev,
      projectId,
      taskId,
      workMode,
    }))
  }

  function setTimerSessionNote(note: string) {
    setTimer((prev) => {
      const next: ActiveTimerState = {
        ...prev,
        sessionNote: note,
      }
      try {
        localStorage.setItem(TIMER_RECOVERY_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

  function transitionTimer(nextState: SessionLifecycleState, note?: string) {
    const now = Date.now()
    setTimer((prev) => {
      let nextAccElapsed = prev.accumulatedSeconds
      let nextAccBreak = prev.accumulatedBreakSeconds
      let nextSleepGap = prev.sleepGapSeconds

      if (prev.lifecycle === 'running' && prev.segmentStartedAtMs !== null) {
        const delta = Math.max(0, Math.floor((now - prev.segmentStartedAtMs) / 1000))
        nextAccElapsed = prev.accumulatedSeconds + delta
        if (prev.lastTickAtMs !== null && now - prev.lastTickAtMs >= 120_000) {
          nextSleepGap += Math.floor((now - prev.lastTickAtMs) / 1000)
        }
      } else if (prev.lifecycle === 'on_break' && prev.segmentStartedAtMs !== null) {
        const delta = Math.max(0, Math.floor((now - prev.segmentStartedAtMs) / 1000))
        nextAccBreak = prev.accumulatedBreakSeconds + delta
      }

      const startsFresh =
        nextState === 'running' &&
        nextAccElapsed === 0 &&
        nextAccBreak === 0 &&
        prev.lifecycle !== 'running'
      const entersTimedSegment = nextState === 'running' || nextState === 'on_break'

      const next: ActiveTimerState = {
        ...prev,
        lifecycle: nextState,
        isRunning: nextState === 'running',
        startedAtIso: startsFresh ? new Date(now).toISOString() : prev.startedAtIso,
        accumulatedSeconds: nextAccElapsed,
        accumulatedBreakSeconds: nextAccBreak,
        elapsedSeconds: nextAccElapsed,
        breakSeconds: nextAccBreak,
        segmentStartedAtMs: entersTimedSegment ? now : null,
        lastTickAtMs: entersTimedSegment ? now : null,
        sleepGapSeconds: nextSleepGap,
        sessionNote: note ?? prev.sessionNote,
        recoveredFromCrash: false,
      }
      try {
        localStorage.setItem(TIMER_RECOVERY_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Ignore
      }
      return next
    })
  }

  function resetTimerClock() {
    setTimer((prev) => {
      const next: ActiveTimerState = {
        ...prev,
        lifecycle: 'paused',
        isRunning: false,
        elapsedSeconds: 0,
        breakSeconds: 0,
        accumulatedSeconds: 0,
        accumulatedBreakSeconds: 0,
        segmentStartedAtMs: null,
        lastTickAtMs: null,
        sleepGapSeconds: 0,
        sessionNote: '',
        startedAtIso: new Date().toISOString(),
        recoveredFromCrash: false,
      }
      try {
        localStorage.setItem(TIMER_RECOVERY_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Ignore
      }
      return next
    })
  }

  function toggleOfflineMode() {
    setTimer((prev) => {
      const nextOffline = !prev.isOfflineQueueActive
      return {
        ...prev,
        isOfflineQueueActive: nextOffline,
        queuedOfflineBatches: nextOffline ? [`offline-batch-${Date.now()}`] : [],
      }
    })
  }

  function hasTimeOverlap(workDate: string, startTime: string, endTime: string): boolean {
    return timesheetLines.some(
      (line) =>
        line.tenantId === activeTenant.id &&
        line.developerId === activeUser.id &&
        line.workDate === workDate &&
        startTime < line.endTime &&
        endTime > line.startTime
    )
  }

  function completeAndRecordSession(
    durationMinutes: number,
    startTime: string,
    endTime: string,
    workDate: string,
    breakMinutes = 0
  ): { ok: boolean; message: string } {
    if (activeUser.consentedPolicyVersion !== activeTenant.policyVersion) {
      return {
        ok: false,
        message: `Please acknowledge tracking policy ${activeTenant.policyVersion} at the top of the page before logging a session.`,
      }
    }

    if (!startTime || !endTime || endTime <= startTime) {
      return {
        ok: false,
        message: 'End time must be later than start time.',
      }
    }

    const netClaimedMinutes = Math.max(0, Math.round(durationMinutes) - Math.max(0, Math.round(breakMinutes)))
    if (netClaimedMinutes <= 0) {
      return {
        ok: false,
        message: 'Net claimed duration must be at least 1 minute (Elapsed must exceed Break).',
      }
    }

    if (hasTimeOverlap(workDate, startTime, endTime)) {
      return {
        ok: false,
        message: `Time overlap detected: you already have a logged session overlapping ${startTime}–${endTime} on ${workDate}. Adjust the start/end time to continue.`,
      }
    }

    const task = tasks.find((t) => t.id === timer.taskId) ?? tasks.find((t) => !t.isArchived) ?? tasks[0]
    if (!task) {
      return {
        ok: false,
        message: 'Create a project and task before recording a work session.',
      }
    }
    const targetProjectId = timer.projectId || task.projectId
    const rate = resolveEffectiveRate(workDate, contractPolicy.rateVersions)
    const isDeepWork =
      timer.workMode === 'thinking' ||
      timer.workMode === 'design' ||
      timer.workMode === 'research' ||
      timer.workMode === 'meeting'

    const sleepAuditSuffix =
      timer.sleepGapSeconds >= 120
        ? ` [Audit: Device slept/unobserved for ${Math.round(timer.sleepGapSeconds / 60)}m during active timer]`
        : ''
    const baseNote =
      timer.sessionNote ||
      `Completed ${netClaimedMinutes}m net (${breakMinutes}m break excluded) in ${timer.workMode} mode.`

    const newLine: TimesheetLineItem = {
      id: `tsl-${Date.now()}`,
      timesheetId: `ts-week-${activeTenant.id}`,
      timesheetStatus: 'draft',
      tenantId: activeTenant.id,
      projectId: targetProjectId,
      taskId: task.id,
      taskCode: task.code,
      taskTitle: task.title,
      developerId: activeUser.id,
      developerName: activeUser.name,
      workDate,
      startTime,
      endTime,
      workMode: timer.workMode,
      provenance: 'desktop_timer',
      elapsedMinutes: durationMinutes,
      claimedMinutes: netClaimedMinutes,
      observedMinutes: isDeepWork ? 0 : netClaimedMinutes,
      supportedMinutes: netClaimedMinutes,
      approvedBillableMinutes: 0,
      evidenceStatus: isDeepWork ? 'context_added' : 'observed',
      snapshotHourlyRate: rate.hourlyRate,
      rateLabel: rate.label,
      developerNote: `${baseNote}${sleepAuditSuffix}`,
      disputeMessages: [],
      isLocked: false,
    }

    const recordedSleepGapSeconds = timer.sleepGapSeconds
    setTimesheetLines((prev) => [newLine, ...prev])
    resetTimerClock()
    appendAudit(
      'WORK_SESSION_RECORDED',
      `timesheet_lines:${newLine.id}`,
      `Recorded ${netClaimedMinutes}m net (${breakMinutes}m break excluded) in mode "${timer.workMode}" at $${rate.hourlyRate}/hr${sleepAuditSuffix}`
    )

    if (prismaStatus.connected) {
      void recordSessionViaPrisma({
        tenantId: activeTenant.id,
        userId: activeUser.id,
        projectId: targetProjectId,
        taskId: task.id,
        workDate,
        startTime,
        endTime,
        durationMinutes,
        breakMinutes,
        workMode: timer.workMode,
        provenance: 'desktop_timer',
        developerNote: newLine.developerNote,
        hourlyRate: rate.hourlyRate,
        clockDriftSeconds: recordedSleepGapSeconds,
      })
    }

    const totalWeeklyClaimed =
      timesheetLines
        .filter((l) => l.tenantId === activeTenant.id && l.developerId === activeUser.id)
        .reduce((sum, l) => sum + l.claimedMinutes, 0) + netClaimedMinutes

    const capNotice =
      totalWeeklyClaimed > activeTenant.weeklyCapMinutes
        ? ` Warning: Weekly claimed time (${totalWeeklyClaimed}m) exceeds contract cap (${activeTenant.weeklyCapMinutes}m).`
        : ''

    return {
      ok: true,
      message: `Session recorded (${netClaimedMinutes}m net, ${breakMinutes}m break excluded) at $${rate.hourlyRate}/hr.${capNotice}`,
    }
  }

  function addManualTimeEntry(input: {
    projectId: string
    taskId: string
    workDate: string
    startTime: string
    endTime: string
    durationMinutes: number
    workMode: WorkMode
    manualReason: string
    developerNote: string
  }): { ok: boolean; message: string } {
    if (activeUser.consentedPolicyVersion !== activeTenant.policyVersion) {
      return {
        ok: false,
        message: `Please acknowledge tracking policy ${activeTenant.policyVersion} before submitting manual time.`,
      }
    }

    if (input.manualReason.trim().length < 10) {
      return {
        ok: false,
        message: 'Please provide an audit reason of at least 10 characters for manual time entries.',
      }
    }

    if (!input.startTime || !input.endTime || input.endTime <= input.startTime) {
      return {
        ok: false,
        message: 'End time must be later than start time.',
      }
    }

    if (!Number.isFinite(input.durationMinutes) || input.durationMinutes <= 0) {
      return {
        ok: false,
        message: 'Claimed duration must be at least 1 minute.',
      }
    }

    if (hasTimeOverlap(input.workDate, input.startTime, input.endTime)) {
      return {
        ok: false,
        message: `Time overlap detected: manual entry (${input.startTime}–${input.endTime}) overlaps an existing session on ${input.workDate}.`,
      }
    }

    const task = tasks.find((t) => t.id === input.taskId) ?? tasks[0]
    if (!task) {
      return {
        ok: false,
        message: 'Create a project and task before submitting manual time.',
      }
    }
    const rate = resolveEffectiveRate(input.workDate, contractPolicy.rateVersions)

    const newLine: TimesheetLineItem = {
      id: `tsl-manual-${Date.now()}`,
      timesheetId: `ts-week-${activeTenant.id}`,
      timesheetStatus: 'draft',
      tenantId: activeTenant.id,
      projectId: input.projectId,
      taskId: task.id,
      taskCode: task.code,
      taskTitle: task.title,
      developerId: activeUser.id,
      developerName: activeUser.name,
      workDate: input.workDate,
      startTime: input.startTime,
      endTime: input.endTime,
      workMode: input.workMode,
      provenance: 'manual_entry',
      elapsedMinutes: input.durationMinutes,
      claimedMinutes: input.durationMinutes,
      observedMinutes: 0,
      supportedMinutes: input.durationMinutes,
      approvedBillableMinutes: 0,
      evidenceStatus: 'needs_clarification',
      snapshotHourlyRate: rate.hourlyRate,
      rateLabel: rate.label,
      developerNote: input.developerNote,
      manualReason: input.manualReason,
      managerComment: 'Manual entry queued for manager verification (Rule R-07).',
      disputeMessages: [],
      isLocked: false,
    }

    setTimesheetLines((prev) => [newLine, ...prev])
    appendAudit(
      'MANUAL_TIME_ENTRY_ADDED',
      `timesheet_lines:${newLine.id}`,
      `Manual entry (${input.durationMinutes}m) added with reason: ${input.manualReason}`
    )

    if (prismaStatus.connected) {
      void recordSessionViaPrisma({
        tenantId: activeTenant.id,
        userId: activeUser.id,
        projectId: input.projectId,
        taskId: task.id,
        workDate: input.workDate,
        startTime: input.startTime,
        endTime: input.endTime,
        durationMinutes: input.durationMinutes,
        breakMinutes: 0,
        workMode: input.workMode,
        provenance: 'manual_entry',
        developerNote: input.developerNote,
        manualReason: input.manualReason,
        hourlyRate: rate.hourlyRate,
      })
    }

    return {
      ok: true,
      message: 'Manual time entry recorded with provenance "manual_entry" and routed for manager review.',
    }
  }

  function submitTimesheetPeriod(
    projectId?: string,
    options?: { lineIds?: string[]; ownOnly?: boolean }
  ): { ok: boolean; message: string } {
    const lineIdFilter = options?.lineIds ? new Set(options.lineIds) : null
    const enforceOwnOnly =
      options?.ownOnly ??
      !(
        activeUser.role === 'super_admin' ||
        activeUser.role === 'tenant_owner' ||
        hasPermission('timesheet:approve')
      )

    const draftLines = timesheetLines.filter(
      (l) =>
        l.tenantId === activeTenant.id &&
        (!projectId || projectId === 'all' || l.projectId === projectId) &&
        (!enforceOwnOnly || l.developerId === activeUser.id) &&
        (!lineIdFilter || lineIdFilter.has(l.id)) &&
        (l.timesheetStatus === 'draft' || !l.timesheetStatus)
    )
    if (draftLines.length === 0) {
      return {
        ok: false,
        message: 'No draft entries awaiting submission in the current selection.',
      }
    }

    const submitIds = new Set(draftLines.map((d) => d.id))
    setTimesheetLines((prev) =>
      prev.map((l) =>
        submitIds.has(l.id) ? { ...l, timesheetStatus: 'submitted' } : l
      )
    )
    appendAudit(
      'TIMESHEET_SUBMITTED',
      projectId && projectId !== 'all' ? `projects:${projectId}` : `tenants:${activeTenant.id}`,
      `Submitted ${draftLines.length} timesheet segment(s) for manager review`
    )

    const manager = tenantMembers.find((m) => m.role === 'project_manager')
    if (manager) {
      pushNotification(
        manager.id,
        'missing_timesheet',
        `Timesheet Submitted by ${activeUser.name}`,
        `${draftLines.length} segments ready for review.`
      )
    }

    if (prismaStatus.connected && draftLines[0]?.timesheetId) {
      void submitTimesheetViaPrisma({ timesheetId: draftLines[0].timesheetId })
    }

    return {
      ok: true,
      message: `Submitted ${draftLines.length} draft entry${draftLines.length === 1 ? '' : 's'} for review.`,
    }
  }

  function respondToClarification(lineId: string, explanation: string) {
    setTimesheetLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
            ...line,
            developerNote: `${line.developerNote} | Clarification: ${explanation}`,
            supportedMinutes: line.claimedMinutes,
            evidenceStatus: 'context_added',
            disputeMessages: [
              ...line.disputeMessages,
              {
                author: activeUser.name,
                role: activeUser.role,
                text: explanation,
                timestamp: new Date().toLocaleTimeString(),
              },
            ],
          }
          : line
      )
    )
    appendAudit('DEVELOPER_CLARIFICATION_PROVIDED', `timesheet_lines:${lineId}`, explanation)

    const manager = tenantMembers.find((m) => m.role === 'project_manager')
    if (manager) {
      pushNotification(
        manager.id,
        'clarification_replied',
        `Clarification Replied by ${activeUser.name}`,
        explanation,
        { lineId, targetSection: 'timesheets-review' }
      )
    }
  }

  function openDisputeOnLine(lineId: string, disputeReason: string) {
    setTimesheetLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
            ...line,
            evidenceStatus: 'disputed',
            disputeReason,
            disputeMessages: [
              ...line.disputeMessages,
              {
                author: activeUser.name,
                role: activeUser.role,
                text: `DISPUTE OPENED: ${disputeReason}`,
                timestamp: new Date().toLocaleTimeString(),
              },
            ],
          }
          : line
      )
    )
    appendAudit('DISPUTE_OPENED', `timesheet_lines:${lineId}`, disputeReason)
    const manager = tenantMembers.find((m) => m.role === 'project_manager')
    if (manager) {
      pushNotification(
        manager.id,
        'dispute_opened',
        `Dispute Opened by ${activeUser.name}`,
        disputeReason,
        { lineId, targetSection: 'timesheets-review' }
      )
    }
  }

  function reviewTimesheetLine(
    lineId: string,
    decision: 'approve' | 'ask_clarification' | 'adjust_with_reason' | 'reject',
    reason: string,
    adjustedMinutes?: number,
    lockLine?: boolean
  ): { ok: boolean; message: string } {
    if (reason.trim().length < 5) {
      return {
        ok: false,
        message: 'Manager review decision requires a traceable reason (>= 5 characters).',
      }
    }

    const target = timesheetLines.find((l) => l.id === lineId)
    if (!target) return { ok: false, message: 'Timesheet line not found.' }
    if (target.isLocked) {
      return {
        ok: false,
        message:
          'This entry is locked for a closed billing period and cannot be edited. Issue a credit or adjustment entry instead.',
      }
    }

    const rawApproved =
      decision === 'approve'
        ? target.claimedMinutes
        : decision === 'adjust_with_reason'
          ? (adjustedMinutes ?? target.claimedMinutes)
          : 0
    const roundedApproved = applyTimeRounding(rawApproved, activeTenant.roundingRule)
    const nextStatus: EvidenceStatus =
      decision === 'approve' || decision === 'adjust_with_reason'
        ? 'approved'
        : decision === 'ask_clarification'
          ? 'needs_clarification'
          : 'disputed'

    setTimesheetLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
            ...line,
            approvedBillableMinutes: roundedApproved,
            evidenceStatus: nextStatus,
            managerComment: `${decision.toUpperCase()} by ${activeUser.name}: ${reason}`,
            isLocked: Boolean(lockLine && nextStatus === 'approved'),
            disputeMessages: [
              ...line.disputeMessages,
              {
                author: activeUser.name,
                role: activeUser.role,
                text: `[${decision.toUpperCase()}] ${reason}`,
                timestamp: new Date().toLocaleTimeString(),
              },
            ],
          }
          : line
      )
    )

    appendAudit(`MANAGER_REVIEW_${decision.toUpperCase()}`, `timesheet_lines:${lineId}`, reason)
    pushNotification(
      target.developerId,
      decision === 'ask_clarification'
        ? 'clarification_requested'
        : decision === 'adjust_with_reason'
          ? 'timesheet_adjusted'
          : 'timesheet_approved',
      `${target.taskCode} Review: ${decision.replace('_', ' ').toUpperCase()}`,
      reason,
      { lineId, targetSection: 'timesheets-review' }
    )

    if (prismaStatus.connected && target.timesheetId) {
      void reviewTimesheetLineViaPrisma({
        tenantId: activeTenant.id,
        timesheetId: target.timesheetId,
        lineId,
        reviewerUserId: activeUser.id,
        decision,
        reason,
        approvedMinutes: roundedApproved,
        lockLine: Boolean(lockLine),
      })
    }

    return { ok: true, message: `Decision (${decision}) recorded with audit trail.` }
  }

  function approveUncontestedTimesheetLines(projectId?: string, lineIds?: string[]) {
    const lineIdFilter = lineIds ? new Set(lineIds) : null
    const tenantLines = timesheetLines.filter(
      (l) =>
        l.tenantId === activeTenant.id &&
        (!projectId || projectId === 'all' || l.projectId === projectId) &&
        (!lineIdFilter || lineIdFilter.has(l.id))
    )
    const uncontested = tenantLines.filter(
      (l) =>
        !l.isLocked &&
        l.evidenceStatus !== 'approved' &&
        l.evidenceStatus !== 'disputed' &&
        l.evidenceStatus !== 'needs_clarification'
    )
    const contested = tenantLines.filter(
      (l) => l.evidenceStatus === 'disputed' || l.evidenceStatus === 'needs_clarification'
    )

    if (uncontested.length === 0) {
      return {
        ok: false,
        approvedCount: 0,
        heldCount: contested.length,
        message: 'No uncontested entries awaiting approval in the current selection.',
      }
    }

    const uncontestedIds = new Set(uncontested.map((l) => l.id))
    const scopedAllIds = new Set(tenantLines.map((l) => l.id))
    const nextTimesheetStatus = contested.length > 0 ? 'partially_approved' : 'approved'

    setTimesheetLines((prev) =>
      prev.map((l) => {
        if (uncontestedIds.has(l.id)) {
          const rounded = applyTimeRounding(l.claimedMinutes, activeTenant.roundingRule)
          return {
            ...l,
            approvedBillableMinutes: rounded,
            evidenceStatus: 'approved',
            timesheetStatus: nextTimesheetStatus,
            managerComment: `Approved by ${activeUser.name}: uncontested entry approved${
              contested.length > 0
                ? ` (${contested.length} contested entry${contested.length === 1 ? '' : 's'} held for review)`
                : ''
            }.`,
          }
        }
        if (scopedAllIds.has(l.id)) {
          return { ...l, timesheetStatus: nextTimesheetStatus }
        }
        return l
      })
    )

    appendAudit(
      'PARTIAL_APPROVAL_EXECUTED',
      `timesheets:${projectId && projectId !== 'all' ? projectId : activeTenant.id}`,
      `Approved ${uncontested.length} uncontested line(s); held ${contested.length} contested/disputed line(s)`
    )

    if (prismaStatus.connected && uncontested[0]?.timesheetId) {
      void partialApproveTimesheetViaPrisma({
        tenantId: activeTenant.id,
        timesheetId: uncontested[0].timesheetId,
        reviewerUserId: activeUser.id,
        uncontestedLineIds: Array.from(uncontestedIds),
        reason: 'Partial approval: uncontested hours approved while disputed entries remain open.',
      })
    }

    return {
      ok: true,
      approvedCount: uncontested.length,
      heldCount: contested.length,
      message: `Approved ${uncontested.length} uncontested entry${uncontested.length === 1 ? '' : 's'}${
        contested.length > 0
          ? `; ${contested.length} contested entry${contested.length === 1 ? '' : 's'} held for resolution.`
          : '.'
      }`,
    }
  }

  function parseHmMinutesLocal(hm: string): number | null {
    const match = hm.match(/^(\d{2}):(\d{2})$/)
    if (!match) return null
    const h = Number(match[1])
    const m = Number(match[2])
    if (h < 0 || h > 23 || m < 0 || m > 59) return null
    return h * 60 + m
  }

  function requestSubRangeClarification(
    lineId: string,
    input: {
      startTime: string
      endTime: string
      question: string
      approveRestNow?: boolean
    }
  ): { ok: boolean; message: string } {
    const target = timesheetLines.find((l) => l.id === lineId)
    if (!target) return { ok: false, message: 'Timesheet entry not found.' }
    if (target.isLocked) {
      return { ok: false, message: 'Locked billing entries cannot be modified.' }
    }
    const q = input.question.trim()
    if (q.length < 5) {
      return { ok: false, message: 'Please enter a clarification question (at least 5 characters).' }
    }

    const lineStart = parseHmMinutesLocal(target.startTime)
    const lineEnd = parseHmMinutesLocal(target.endTime)
    const sliceStart = parseHmMinutesLocal(input.startTime)
    const sliceEnd = parseHmMinutesLocal(input.endTime)
    if (
      lineStart === null ||
      lineEnd === null ||
      sliceStart === null ||
      sliceEnd === null ||
      sliceEnd <= sliceStart ||
      sliceStart < lineStart ||
      sliceEnd > lineEnd
    ) {
      return {
        ok: false,
        message: `Selected range must fall within ${target.startTime}–${target.endTime} with end after start.`,
      }
    }

    const sliceMins = Math.min(target.claimedMinutes, sliceEnd - sliceStart)
    const approveRest = Boolean(input.approveRestNow)
    const existingRanges = target.clarificationRanges ?? []
    const heldAlready = existingRanges
      .filter((r) => r.status !== 'resolved')
      .reduce((sum, r) => sum + r.durationMinutes, 0)
    const totalHeld = Math.min(target.claimedMinutes, heldAlready + sliceMins)
    const nextApproved = approveRest
      ? applyTimeRounding(
          Math.max(0, target.claimedMinutes - totalHeld),
          activeTenant.roundingRule
        )
      : target.approvedBillableMinutes

    const newRange: SubRangeClarification = {
      id: `clar-${Date.now()}`,
      startTime: input.startTime,
      endTime: input.endTime,
      durationMinutes: sliceMins,
      question: q,
      requestedBy: activeUser.name,
      requestedByRole: activeUser.role,
      requestedAt: new Date().toLocaleTimeString(),
      approvedOtherTimeNow: approveRest,
      status: 'open',
    }

    setTimesheetLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
              ...line,
              evidenceStatus: 'needs_clarification',
              timesheetStatus: approveRest ? 'partially_approved' : line.timesheetStatus,
              approvedBillableMinutes: nextApproved,
              managerComment: `Clarify ${input.startTime}–${input.endTime} (${sliceMins}m) by ${activeUser.name}: ${q}`,
              clarificationRanges: [...(line.clarificationRanges ?? []), newRange],
              disputeMessages: [
                ...line.disputeMessages,
                {
                  author: activeUser.name,
                  role: activeUser.role,
                  text: `[CLARIFY ${input.startTime}–${input.endTime} · ${sliceMins}m] ${q}${
                    approveRest ? ` (Approved remaining ${nextApproved}m)` : ''
                  }`,
                  timestamp: new Date().toLocaleTimeString(),
                },
              ],
            }
          : line
      )
    )

    appendAudit(
      'SUBRANGE_CLARIFICATION_REQUESTED',
      `timesheet_lines:${lineId}`,
      `Requested clarification for ${input.startTime}–${input.endTime} (${sliceMins}m): ${q}`
    )

    pushNotification(
      target.developerId,
      'clarification_requested',
      `${target.taskCode}: Clarify ${input.startTime}–${input.endTime} (${sliceMins}m)`,
      q,
      { lineId, targetSection: 'timesheets-review' }
    )

    return {
      ok: true,
      message: approveRest
        ? `Clarification requested for ${input.startTime}–${input.endTime} (${sliceMins}m). Remaining ${nextApproved}m approved.`
        : `Clarification requested for ${input.startTime}–${input.endTime} (${sliceMins}m).`,
    }
  }

  function respondToSubRangeClarification(
    lineId: string,
    rangeId: string,
    response: string
  ): { ok: boolean; message: string } {
    const clean = response.trim()
    if (clean.length < 5) {
      return { ok: false, message: 'Please provide an explanation (at least 5 characters).' }
    }
    const target = timesheetLines.find((l) => l.id === lineId)
    if (!target) return { ok: false, message: 'Timesheet entry not found.' }
    const range = (target.clarificationRanges ?? []).find((r) => r.id === rangeId)
    if (!range) return { ok: false, message: 'Clarification slice not found.' }

    const updatedRanges: SubRangeClarification[] = (target.clarificationRanges ?? []).map((r) =>
      r.id === rangeId
        ? {
            ...r,
            status: 'answered',
            response: clean,
            respondedBy: activeUser.name,
            respondedAt: new Date().toLocaleTimeString(),
          }
        : r
    )
    const anyStillOpen = updatedRanges.some((r) => r.status === 'open')

    setTimesheetLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
              ...line,
              evidenceStatus: anyStillOpen ? 'needs_clarification' : 'context_added',
              supportedMinutes: Math.min(
                line.claimedMinutes,
                Math.max(line.supportedMinutes, line.approvedBillableMinutes + range.durationMinutes)
              ),
              clarificationRanges: updatedRanges,
              disputeMessages: [
                ...line.disputeMessages,
                {
                  author: activeUser.name,
                  role: activeUser.role,
                  text: `[REPLY ${range.startTime}–${range.endTime}] ${clean}`,
                  timestamp: new Date().toLocaleTimeString(),
                },
              ],
            }
          : line
      )
    )

    appendAudit(
      'SUBRANGE_CLARIFICATION_REPLIED',
      `timesheet_lines:${lineId}`,
      `Replied to ${range.startTime}–${range.endTime}: ${clean}`
    )

    const manager = tenantMembers.find((m) => m.role === 'project_manager')
    if (manager) {
      pushNotification(
        manager.id,
        'clarification_replied',
        `${target.taskCode}: Reply for ${range.startTime}–${range.endTime}`,
        clean,
        { lineId, targetSection: 'timesheets-review' }
      )
    }

    return {
      ok: true,
      message: `Explanation sent for ${range.startTime}–${range.endTime}.`,
    }
  }

  function resolveSubRangeClarification(
    lineId: string,
    rangeId: string,
    outcome: 'approved_slice' | 'excluded_slice',
    resolutionNote?: string
  ): { ok: boolean; message: string } {
    const target = timesheetLines.find((l) => l.id === lineId)
    if (!target) return { ok: false, message: 'Timesheet entry not found.' }
    if (target.isLocked) {
      return { ok: false, message: 'Locked billing entries cannot be modified.' }
    }
    const range = (target.clarificationRanges ?? []).find((r) => r.id === rangeId)
    if (!range) return { ok: false, message: 'Clarification slice not found.' }

    const updatedRanges: SubRangeClarification[] = (target.clarificationRanges ?? []).map((r) =>
      r.id === rangeId
        ? {
            ...r,
            status: 'resolved',
            resolutionOutcome: outcome,
            resolutionNote: resolutionNote?.trim() || undefined,
            resolvedBy: activeUser.name,
            resolvedAt: new Date().toLocaleTimeString(),
          }
        : r
    )

    const remainingUnresolvedMins = updatedRanges
      .filter((r) => r.status !== 'resolved')
      .reduce((sum, r) => sum + r.durationMinutes, 0)
    const excludedResolvedMins = updatedRanges
      .filter((r) => r.status === 'resolved' && r.resolutionOutcome === 'excluded_slice')
      .reduce((sum, r) => sum + r.durationMinutes, 0)

    const nextApprovedRaw = Math.max(
      0,
      target.claimedMinutes - remainingUnresolvedMins - excludedResolvedMins
    )
    const nextApproved = applyTimeRounding(nextApprovedRaw, activeTenant.roundingRule)
    const allResolved = updatedRanges.every((r) => r.status === 'resolved')

    setTimesheetLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
              ...line,
              approvedBillableMinutes: nextApproved,
              evidenceStatus: allResolved ? 'approved' : line.evidenceStatus,
              timesheetStatus: allResolved ? 'approved' : 'partially_approved',
              managerComment: `${
                outcome === 'approved_slice' ? 'Approved' : 'Excluded'
              } ${range.startTime}–${range.endTime} (${range.durationMinutes}m) by ${activeUser.name}${
                resolutionNote?.trim() ? `: ${resolutionNote.trim()}` : ''
              }`,
              clarificationRanges: updatedRanges,
              disputeMessages: [
                ...line.disputeMessages,
                {
                  author: activeUser.name,
                  role: activeUser.role,
                  text: `[${
                    outcome === 'approved_slice' ? 'APPROVED SLICE' : 'EXCLUDED SLICE'
                  } ${range.startTime}–${range.endTime} · ${range.durationMinutes}m]${
                    resolutionNote?.trim() ? ` ${resolutionNote.trim()}` : ''
                  }`,
                  timestamp: new Date().toLocaleTimeString(),
                },
              ],
            }
          : line
      )
    )

    appendAudit(
      'SUBRANGE_CLARIFICATION_RESOLVED',
      `timesheet_lines:${lineId}`,
      `${outcome === 'approved_slice' ? 'Approved' : 'Excluded'} ${range.startTime}–${range.endTime} (${range.durationMinutes}m)`
    )

    pushNotification(
      target.developerId,
      outcome === 'approved_slice' ? 'timesheet_approved' : 'timesheet_adjusted',
      `${target.taskCode}: ${range.startTime}–${range.endTime} ${
        outcome === 'approved_slice' ? 'Approved' : 'Excluded'
      }`,
      resolutionNote?.trim() ||
        (outcome === 'approved_slice'
          ? `${activeUser.name} approved your ${range.durationMinutes}m slice.`
          : `${activeUser.name} excluded the ${range.durationMinutes}m slice.`),
      { lineId, targetSection: 'timesheets-review' }
    )

    return {
      ok: true,
      message:
        outcome === 'approved_slice'
          ? `Approved ${range.startTime}–${range.endTime} (+${range.durationMinutes}m). Total approved: ${nextApproved}m.`
          : `Excluded ${range.startTime}–${range.endTime} (${range.durationMinutes}m). Total approved: ${nextApproved}m.`,
    }
  }

  function updateDraftTimesheetLine(
    lineId: string,
    patch: { taskId?: string; workMode?: WorkMode; developerNote?: string }
  ): { ok: boolean; message: string } {
    const target = timesheetLines.find((l) => l.id === lineId)
    if (!target) return { ok: false, message: 'Timesheet entry not found.' }
    if (target.isLocked || (target.timesheetStatus && target.timesheetStatus !== 'draft')) {
      return { ok: false, message: 'Only unlocked draft entries can be edited directly.' }
    }
    const nextTask = patch.taskId ? tasks.find((t) => t.id === patch.taskId) : null
    if (patch.taskId && !nextTask) {
      return { ok: false, message: 'Selected task not found.' }
    }

    setTimesheetLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
              ...line,
              ...(nextTask
                ? {
                    projectId: nextTask.projectId,
                    taskId: nextTask.id,
                    taskCode: nextTask.code,
                    taskTitle: nextTask.title,
                  }
                : {}),
              ...(patch.workMode ? { workMode: patch.workMode } : {}),
              ...(patch.developerNote !== undefined
                ? { developerNote: patch.developerNote.trim() }
                : {}),
            }
          : line
      )
    )

    appendAudit('DRAFT_TIMESHEET_UPDATED', `timesheet_lines:${lineId}`, 'Updated draft timesheet details')
    return { ok: true, message: 'Draft entry updated.' }
  }

  function splitDraftTimesheetLine(
    lineId: string,
    input: {
      splitTime: string
      secondTaskId: string
      secondWorkMode?: WorkMode
      secondNote?: string
    }
  ): { ok: boolean; message: string } {
    const target = timesheetLines.find((l) => l.id === lineId)
    if (!target) return { ok: false, message: 'Timesheet entry not found.' }
    if (target.isLocked || (target.timesheetStatus && target.timesheetStatus !== 'draft')) {
      return { ok: false, message: 'Only unlocked draft entries can be split.' }
    }
    const startMins = parseHmMinutesLocal(target.startTime)
    const endMins = parseHmMinutesLocal(target.endTime)
    const splitMins = parseHmMinutesLocal(input.splitTime)
    if (
      startMins === null ||
      endMins === null ||
      splitMins === null ||
      splitMins <= startMins ||
      splitMins >= endMins
    ) {
      return {
        ok: false,
        message: `Split time must be strictly between ${target.startTime} and ${target.endTime}.`,
      }
    }

    const secondTask = tasks.find((t) => t.id === input.secondTaskId)
    if (!secondTask) return { ok: false, message: 'Please choose a valid task for the second half.' }

    const totalWall = Math.max(1, endMins - startMins)
    const ratioFirst = (splitMins - startMins) / totalWall
    const firstClaimed = Math.max(1, Math.round(target.claimedMinutes * ratioFirst))
    const secondClaimed = Math.max(1, target.claimedMinutes - firstClaimed)
    const firstElapsed = Math.max(firstClaimed, Math.round(target.elapsedMinutes * ratioFirst))
    const secondElapsed = Math.max(secondClaimed, target.elapsedMinutes - firstElapsed)
    const firstObserved = Math.round(target.observedMinutes * ratioFirst)
    const secondObserved = Math.max(0, target.observedMinutes - firstObserved)
    const firstSupported = Math.round(target.supportedMinutes * ratioFirst)
    const secondSupported = Math.max(0, target.supportedMinutes - firstSupported)

    const secondLine: TimesheetLineItem = {
      ...target,
      id: `tsl-split-${Date.now()}`,
      projectId: secondTask.projectId,
      taskId: secondTask.id,
      taskCode: secondTask.code,
      taskTitle: secondTask.title,
      startTime: input.splitTime,
      endTime: target.endTime,
      workMode: input.secondWorkMode ?? target.workMode,
      elapsedMinutes: secondElapsed,
      claimedMinutes: secondClaimed,
      observedMinutes: secondObserved,
      supportedMinutes: secondSupported,
      approvedBillableMinutes: 0,
      developerNote:
        input.secondNote?.trim() ||
        `Split from ${target.taskCode} (${target.startTime}–${target.endTime})`,
      disputeMessages: [],
      clarificationRanges: [],
    }

    setTimesheetLines((prev) =>
      prev.flatMap((line) =>
        line.id === lineId
          ? [
              {
                ...line,
                endTime: input.splitTime,
                elapsedMinutes: firstElapsed,
                claimedMinutes: firstClaimed,
                observedMinutes: firstObserved,
                supportedMinutes: firstSupported,
              },
              secondLine,
            ]
          : [line]
      )
    )

    appendAudit(
      'DRAFT_TIMESHEET_SPLIT',
      `timesheet_lines:${lineId}`,
      `Split ${target.startTime}–${target.endTime} at ${input.splitTime} into ${target.taskCode} (${firstClaimed}m) and ${secondTask.code} (${secondClaimed}m)`
    )

    return {
      ok: true,
      message: `Split into ${target.taskCode} (${target.startTime}–${input.splitTime}) and ${secondTask.code} (${input.splitTime}–${target.endTime}).`,
    }
  }

  function lockSelectedTimesheetLines(lineIds: string[]): { ok: boolean; message: string } {
    const idSet = new Set(lineIds)
    const eligible = timesheetLines.filter(
      (l) =>
        l.tenantId === activeTenant.id &&
        idSet.has(l.id) &&
        !l.isLocked &&
        l.evidenceStatus === 'approved'
    )
    if (eligible.length === 0) {
      return {
        ok: false,
        message: 'No unlocked approved entries selected to lock.',
      }
    }
    const eligibleIds = new Set(eligible.map((l) => l.id))
    setTimesheetLines((prev) =>
      prev.map((l) =>
        eligibleIds.has(l.id) ? { ...l, isLocked: true, timesheetStatus: 'locked' } : l
      )
    )
    appendAudit(
      'TIMESHEET_LINES_LOCKED',
      `tenants:${activeTenant.id}`,
      `Locked ${eligible.length} approved timesheet entry(s) for billing close`
    )
    return {
      ok: true,
      message: `Locked ${eligible.length} approved entry${eligible.length === 1 ? '' : 's'} for billing.`,
    }
  }

  function resolveDisputeLineAdjust(
    lineId: string,
    approvedMinutes: number,
    resolutionNote: string
  ): { ok: boolean; createdCreditInvoiceId?: string; message: string } {
    const target = timesheetLines.find((l) => l.id === lineId)
    if (!target) return { ok: false, message: 'Timesheet line not found.' }

    const rounded = applyTimeRounding(approvedMinutes, activeTenant.roundingRule)

    if (target.isLocked) {
      // F1-047 & F3-032: Locked period cannot be mutated in place; issue an immutable
      // Credit / Adjustment Invoice Line in the open billing period.
      const deltaMinutes = rounded - target.approvedBillableMinutes
      const deltaAmount = Math.round(((deltaMinutes / 60) * target.snapshotHourlyRate) * 100) / 100
      const project = projects.find((p) => p.id === target.projectId)
      const creditId = `inv-adj-${Date.now()}`
      const adjInvoice: InvoiceDraftRecord = {
        id: creditId,
        tenantId: activeTenant.id,
        invoiceNumber: `ADJ-${String(invoices.length + 201)}`,
        projectId: target.projectId,
        projectName: project?.name ?? 'Project',
        clientName: project?.clientName ?? 'Client',
        currency: activeTenant.currency,
        periodLabel: `Post-Lock Dispute Adjustment (${target.taskCode})`,
        totalApprovedMinutes: deltaMinutes,
        subtotalAmount: deltaAmount,
        taxPercent: 0,
        taxAmount: 0,
        totalAmount: deltaAmount,
        status: 'credited_adjusted',
        createdAt: new Date().toISOString(),
        lines: [
          {
            lineId: target.id,
            workDate: new Date().toISOString().slice(0, 10),
            taskCode: target.taskCode,
            description: `Dispute Resolution Adjustment (${deltaMinutes >= 0 ? '+' : ''}${deltaMinutes}m): ${resolutionNote}`,
            approvedMinutes: deltaMinutes,
            hourlyRate: target.snapshotHourlyRate,
            amount: deltaAmount,
          },
        ],
      }

      setInvoices((prev) => [adjInvoice, ...prev])
      appendAudit(
        'POST_LOCK_DISPUTE_ADJUSTMENT_INVOICED',
        `invoice_drafts:${adjInvoice.invoiceNumber}`,
        `Issued post-lock dispute adjustment ${adjInvoice.invoiceNumber} (${deltaMinutes}m, ${deltaAmount.toFixed(2)}) for locked line ${target.taskCode}.`
      )
      return {
        ok: true,
        createdCreditInvoiceId: creditId,
        message: `Line was locked (F1-047); issued immutable adjustment memo ${adjInvoice.invoiceNumber} ($${deltaAmount.toFixed(2)}).`,
      }
    }

    setTimesheetLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? {
            ...l,
            approvedBillableMinutes: rounded,
            evidenceStatus: rounded > 0 ? 'approved' : 'disputed',
            managerComment: `Dispute resolved by ${activeUser.name}: ${resolutionNote}`,
          }
          : l
      )
    )
    appendAudit('DISPUTE_LINE_UPDATED', `timesheet_lines:${lineId}`, resolutionNote)
    return { ok: true, message: `Updated timesheet line to ${rounded}m approved.` }
  }

  function generateInvoiceFromApproved(
    projectId: string,
    taxPercent: number
  ): { ok: boolean; message: string } {
    const project = projects.find((p) => p.id === projectId)
    if (!project) return { ok: false, message: 'Project not found.' }

    const eligibleLines = timesheetLines.filter(
      (l) =>
        l.tenantId === activeTenant.id &&
        l.projectId === projectId &&
        l.evidenceStatus === 'approved' &&
        l.approvedBillableMinutes > 0
    )

    if (eligibleLines.length === 0) {
      return { ok: false, message: 'No approved timesheet lines found for this project.' }
    }

    const invoiceLines = eligibleLines.map((l) => {
      const amount =
        Math.round(((l.approvedBillableMinutes / 60) * l.snapshotHourlyRate) * 100) / 100
      return {
        lineId: l.id,
        workDate: l.workDate,
        taskCode: l.taskCode,
        description: `${l.taskTitle} (${l.workMode})`,
        approvedMinutes: l.approvedBillableMinutes,
        hourlyRate: l.snapshotHourlyRate,
        amount,
      }
    })

    const subtotal = Math.round(invoiceLines.reduce((s, i) => s + i.amount, 0) * 100) / 100
    const taxAmount = Math.round(subtotal * (taxPercent / 100) * 100) / 100
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100
    const totalApprovedMinutes = invoiceLines.reduce((s, i) => s + i.approvedMinutes, 0)

    const newInvoice: InvoiceDraftRecord = {
      id: `inv-${Date.now()}`,
      tenantId: activeTenant.id,
      invoiceNumber: `INV-2026-${String(invoices.length + 101)}`,
      projectId: project.id,
      projectName: project.name,
      clientName: project.clientName,
      currency: activeTenant.currency,
      periodLabel: 'Nov 10 – Nov 16, 2026',
      totalApprovedMinutes,
      subtotalAmount: subtotal,
      taxPercent,
      taxAmount,
      totalAmount,
      status: 'draft',
      createdAt: new Date().toISOString(),
      lines: invoiceLines,
    }

    setInvoices((prev) => [newInvoice, ...prev])
    appendAudit(
      'INVOICE_DRAFT_GENERATED',
      `invoice_drafts:${newInvoice.invoiceNumber}`,
      `Generated invoice draft for ${project.clientName} (${totalApprovedMinutes}m approved, $${totalAmount.toFixed(2)})`
    )

    return {
      ok: true,
      message: `Generated Invoice Draft ${newInvoice.invoiceNumber} ($${totalAmount.toFixed(2)}).`,
    }
  }

  function lockInvoice(invoiceId: string) {
    const targetInv = invoices.find((i) => i.id === invoiceId)
    if (!targetInv) return

    const lineIds = targetInv.lines.map((l) => l.lineId)
    const lineIdSet = new Set(lineIds)

    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invoiceId ? { ...inv, status: 'finalized_locked' } : inv
      )
    )
    setTimesheetLines((prev) =>
      prev.map((l) => (lineIdSet.has(l.id) ? { ...l, isLocked: true } : l))
    )
    appendAudit(
      'INVOICE_FINALIZED_AND_PERIOD_LOCKED',
      `invoice_drafts:${targetInv.invoiceNumber}`,
      `Locked invoice ${targetInv.invoiceNumber} and associated timesheet lines (F1-047)`
    )

    if (prismaStatus.connected) {
      void lockInvoiceViaPrisma({ invoiceId, lineIds })
    }
  }

  function issueCreditAdjustmentInvoice(
    lockedInvoiceId: string,
    creditAmount: number,
    reason: string
  ): { ok: boolean; message: string } {
    const orig = invoices.find((i) => i.id === lockedInvoiceId)
    if (!orig || orig.status !== 'finalized_locked') {
      return { ok: false, message: 'Credit adjustments apply only to finalized locked invoices.' }
    }
    if (creditAmount <= 0 || reason.trim().length < 5) {
      return { ok: false, message: 'Enter a positive credit amount and traceable audit reason.' }
    }

    const signedAmount = -Math.abs(Math.round(creditAmount * 100) / 100)
    const creditInv: InvoiceDraftRecord = {
      id: `inv-cr-${Date.now()}`,
      tenantId: activeTenant.id,
      invoiceNumber: `CR-${orig.invoiceNumber}`,
      projectId: orig.projectId,
      projectName: orig.projectName,
      clientName: orig.clientName,
      currency: orig.currency,
      periodLabel: `Credit Adjustment for ${orig.invoiceNumber}`,
      totalApprovedMinutes: 0,
      subtotalAmount: signedAmount,
      taxPercent: 0,
      taxAmount: 0,
      totalAmount: signedAmount,
      status: 'credited_adjusted',
      referenceCreditForInvoiceId: orig.id,
      createdAt: new Date().toISOString(),
      lines: [
        {
          lineId: `cr-line-${Date.now()}`,
          workDate: new Date().toISOString().slice(0, 10),
          taskCode: 'CREDIT',
          description: `Credit/Rebill Adjustment (${orig.invoiceNumber}): ${reason}`,
          approvedMinutes: 0,
          hourlyRate: 0,
          amount: signedAmount,
        },
      ],
    }

    setInvoices((prev) => [creditInv, ...prev])
    appendAudit(
      'CREDIT_ADJUSTMENT_ISSUED',
      `invoice_drafts:${creditInv.invoiceNumber}`,
      `Issued ${creditInv.invoiceNumber} (${signedAmount.toFixed(2)}) referencing ${orig.invoiceNumber}: ${reason}`
    )

    return {
      ok: true,
      message: `Issued immutable credit memo ${creditInv.invoiceNumber} (${signedAmount.toFixed(2)}).`,
    }
  }

  function saveDeveloperPaymentConfig(input: {
    memberId: string
    payModel: DeveloperPaymentConfig['payModel']
    hourlyRate: number
    monthlyRetainerAmount: number
    currency: string
    payoutFrequency: DeveloperPaymentConfig['payoutFrequency']
    payoutMethod: DeveloperPaymentConfig['payoutMethod']
    accountSummary: string
    bankDetails?: DeveloperBankDetails
    taxWithholdingPercent: number
    effectiveFrom: string
    notes: string
  }): { ok: boolean; message: string } {
    if (
      activeUser.role !== 'super_admin' &&
      activeUser.role !== 'tenant_owner' &&
      !hasPermission('payment:configure')
    ) {
      return {
        ok: false,
        message: 'Access denied: Only Tenant Owners or users with payment:configure can edit developer payment settings.',
      }
    }

    const member = members.find(
      (m) => m.id === input.memberId && m.tenantId === activeTenant.id
    )
    if (!member) {
      return { ok: false, message: 'Workspace member not found.' }
    }
    if (input.payModel === 'hourly' && input.hourlyRate <= 0) {
      return { ok: false, message: 'Hourly rate must be greater than 0.' }
    }
    if (input.payModel === 'monthly_retainer' && input.monthlyRetainerAmount <= 0) {
      return { ok: false, message: 'Monthly retainer amount must be greater than 0.' }
    }

    const cleanedBank: DeveloperBankDetails | undefined =
      input.payoutMethod === 'bank_transfer' && input.bankDetails
        ? {
          bankName: input.bankDetails.bankName.trim(),
          branchName: input.bankDetails.branchName?.trim() || undefined,
          accountHolderName: input.bankDetails.accountHolderName.trim(),
          accountNumber: input.bankDetails.accountNumber.trim(),
          swiftOrRoutingCode: input.bankDetails.swiftOrRoutingCode?.trim() || undefined,
        }
        : undefined

    const derivedSummary = cleanedBank
      ? [
        cleanedBank.bankName,
        cleanedBank.branchName,
        cleanedBank.accountNumber
          ? `****${cleanedBank.accountNumber.slice(-4)}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
      : input.accountSummary.trim()

    const nowIso = new Date().toISOString()
    const nextConfig: DeveloperPaymentConfig = {
      id: `paycfg-${activeTenant.id}-${member.id}`,
      tenantId: activeTenant.id,
      memberId: member.id,
      payModel: input.payModel,
      hourlyRate: Math.max(0, Number(input.hourlyRate) || 0),
      monthlyRetainerAmount: Math.max(0, Number(input.monthlyRetainerAmount) || 0),
      currency: (input.currency || activeTenant.currency || 'USD').toUpperCase(),
      payoutFrequency: input.payoutFrequency,
      payoutMethod: input.payoutMethod,
      accountSummary: derivedSummary || 'Pending payout details',
      bankDetails: cleanedBank,
      taxWithholdingPercent: Math.min(60, Math.max(0, Number(input.taxWithholdingPercent) || 0)),
      effectiveFrom: input.effectiveFrom || nowIso.slice(0, 10),
      notes: input.notes.trim(),
      updatedAt: nowIso,
      updatedBy: activeUser.name,
    }

    setDeveloperPaymentConfigs((prev) => {
      const exists = prev.some(
        (c) => c.tenantId === activeTenant.id && c.memberId === member.id
      )
      if (exists) {
        return prev.map((c) =>
          c.tenantId === activeTenant.id && c.memberId === member.id ? nextConfig : c
        )
      }
      return [nextConfig, ...prev]
    })

    const rateSummary =
      nextConfig.payModel === 'hourly'
        ? `${nextConfig.currency} ${nextConfig.hourlyRate}/hr`
        : nextConfig.payModel === 'monthly_retainer'
          ? `${nextConfig.currency} ${nextConfig.monthlyRetainerAmount}/mo`
          : `Fixed milestone (${nextConfig.currency})`

    appendAudit(
      'DEVELOPER_PAYMENT_CONFIGURED',
      `developer_payment_config:${member.id}`,
      `Updated payment config for ${member.name}: ${rateSummary}, ${nextConfig.payoutFrequency} via ${nextConfig.payoutMethod}`
    )
    pushNotification(
      member.id,
      'timesheet_approved',
      'Payment Configuration Updated',
      `${activeUser.name} updated your payment terms (${rateSummary} · ${nextConfig.payoutFrequency}).`
    )

    return {
      ok: true,
      message: `Saved payment configuration for ${member.name} (${rateSummary}).`,
    }
  }

  function recordDeveloperPayout(input: {
    memberId: string
    periodLabel: string
    approvedMinutes: number
    grossAmount: number
    taxWithholdingPercent: number
    currency: string
    payoutMethod: DeveloperPaymentConfig['payoutMethod']
    referenceCode: string
    status: DeveloperPayoutRecord['status']
    notes?: string
  }): { ok: boolean; message: string } {
    if (
      activeUser.role !== 'super_admin' &&
      activeUser.role !== 'tenant_owner' &&
      !hasPermission('payment:record_payout') &&
      !hasPermission('payment:configure')
    ) {
      return {
        ok: false,
        message: 'Access denied: Missing payment:record_payout permission.',
      }
    }

    const member = members.find(
      (m) => m.id === input.memberId && m.tenantId === activeTenant.id
    )
    if (!member) return { ok: false, message: 'Workspace member not found.' }
    if (input.grossAmount <= 0) {
      return { ok: false, message: 'Gross payout amount must be greater than 0.' }
    }

    const gross = Math.round(input.grossAmount * 100) / 100
    const taxWithheld =
      Math.round(gross * (Math.max(0, input.taxWithholdingPercent) / 100) * 100) / 100
    const net = Math.round((gross - taxWithheld) * 100) / 100
    const nowIso = new Date().toISOString()

    const newPayout: DeveloperPayoutRecord = {
      id: `payout-${Date.now()}`,
      tenantId: activeTenant.id,
      memberId: member.id,
      memberName: member.name,
      periodLabel: input.periodLabel.trim() || `Period ${nowIso.slice(0, 10)}`,
      approvedMinutes: Math.max(0, Math.round(input.approvedMinutes)),
      grossAmount: gross,
      taxWithheldAmount: taxWithheld,
      netAmount: net,
      currency: (input.currency || activeTenant.currency || 'USD').toUpperCase(),
      status: input.status,
      payoutMethod: input.payoutMethod,
      referenceCode:
        input.referenceCode.trim() ||
        `PAY-${new Date().getFullYear()}-${String(developerPayouts.length + 101)}`,
      paidAt: input.status === 'paid' ? nowIso : undefined,
      createdAt: nowIso,
      notes: input.notes?.trim() || undefined,
    }

    setDeveloperPayouts((prev) => [newPayout, ...prev])
    appendAudit(
      'DEVELOPER_PAYOUT_RECORDED',
      `developer_payouts:${newPayout.referenceCode}`,
      `Recorded ${newPayout.status} payout ${newPayout.referenceCode} for ${member.name} (${newPayout.currency} ${newPayout.netAmount.toFixed(2)} net)`
    )
    pushNotification(
      member.id,
      'invoice_locked',
      `Payout ${newPayout.status === 'paid' ? 'Paid' : 'Scheduled'}: ${newPayout.referenceCode}`,
      `${newPayout.currency} ${newPayout.netAmount.toFixed(2)} net for ${newPayout.periodLabel}.`
    )

    return {
      ok: true,
      message: `Recorded payout ${newPayout.referenceCode} for ${member.name} (${newPayout.currency} ${newPayout.netAmount.toFixed(2)} net).`,
    }
  }

  function updatePayoutStatus(
    payoutId: string,
    status: DeveloperPayoutRecord['status']
  ): { ok: boolean; message: string } {
    if (
      activeUser.role !== 'super_admin' &&
      activeUser.role !== 'tenant_owner' &&
      !hasPermission('payment:record_payout') &&
      !hasPermission('payment:configure')
    ) {
      return {
        ok: false,
        message: 'Access denied: Missing payment:record_payout permission.',
      }
    }

    const target = developerPayouts.find(
      (p) => p.id === payoutId && p.tenantId === activeTenant.id
    )
    if (!target) return { ok: false, message: 'Payout record not found.' }

    const nowIso = new Date().toISOString()
    setDeveloperPayouts((prev) =>
      prev.map((p) =>
        p.id === payoutId
          ? {
            ...p,
            status,
            paidAt: status === 'paid' ? nowIso : p.paidAt,
          }
          : p
      )
    )
    appendAudit(
      'DEVELOPER_PAYOUT_STATUS_UPDATED',
      `developer_payouts:${target.referenceCode}`,
      `Updated payout ${target.referenceCode} for ${target.memberName} to "${status}"`
    )
    if (status === 'paid') {
      pushNotification(
        target.memberId,
        'invoice_locked',
        `Payout Disbursed: ${target.referenceCode}`,
        `${target.currency} ${target.netAmount.toFixed(2)} has been marked as paid.`
      )
    }

    return {
      ok: true,
      message: `Payout ${target.referenceCode} marked as ${status}.`,
    }
  }

  const activeWorkspacePaymentPolicy: WorkspacePaymentPolicy = useMemo(() => {
    const existing = workspacePaymentPolicies[activeTenant.id]
    if (existing) return existing
    return {
      tenantId: activeTenant.id,
      paymentMode: 'user_wise',
      showTaskBreakdownToUsers: true,
      hideClientBillingRatesFromDevelopers: true,
      updatedAt: new Date().toISOString(),
      updatedBy: 'System Default',
    }
  }, [workspacePaymentPolicies, activeTenant.id])

  function updateWorkspacePaymentPolicy(patch: {
    paymentMode?: PaymentCalculationMode
    showTaskBreakdownToUsers?: boolean
    hideClientBillingRatesFromDevelopers?: boolean
  }): { ok: boolean; message: string } {
    if (
      activeUser.role !== 'super_admin' &&
      activeUser.role !== 'tenant_owner' &&
      !hasPermission('payment:configure')
    ) {
      return {
        ok: false,
        message: 'Access denied: Only Tenant Owners or admins with payment:configure can change payment mode settings.',
      }
    }

    const next: WorkspacePaymentPolicy = {
      ...activeWorkspacePaymentPolicy,
      tenantId: activeTenant.id,
      paymentMode: patch.paymentMode ?? activeWorkspacePaymentPolicy.paymentMode,
      showTaskBreakdownToUsers:
        patch.showTaskBreakdownToUsers ??
        activeWorkspacePaymentPolicy.showTaskBreakdownToUsers,
      hideClientBillingRatesFromDevelopers:
        patch.hideClientBillingRatesFromDevelopers ??
        activeWorkspacePaymentPolicy.hideClientBillingRatesFromDevelopers,
      updatedAt: new Date().toISOString(),
      updatedBy: activeUser.name,
    }

    setWorkspacePaymentPolicies((prev) => ({
      ...prev,
      [activeTenant.id]: next,
    }))

    const modeLabel =
      next.paymentMode === 'user_wise'
        ? 'User-Wise'
        : next.paymentMode === 'task_wise'
          ? 'Task-Wise'
          : 'Hybrid (User + Task)'

    appendAudit(
      'WORKSPACE_PAYMENT_POLICY_UPDATED',
      `tenant:${activeTenant.id}`,
      `Payment mode set to "${modeLabel}" (task breakdown: ${next.showTaskBreakdownToUsers ? 'on' : 'off'}, hide client billing rates: ${next.hideClientBillingRatesFromDevelopers ? 'on' : 'off'})`
    )

    return {
      ok: true,
      message: `Workspace payment configuration updated (${modeLabel}).`,
    }
  }

  function saveTaskPaymentConfig(input: {
    taskId: string
    payType: TaskPaymentConfig['payType']
    amount: number
    currency: string
    notes: string
  }): { ok: boolean; message: string } {
    if (
      activeUser.role !== 'super_admin' &&
      activeUser.role !== 'tenant_owner' &&
      !hasPermission('payment:configure')
    ) {
      return {
        ok: false,
        message: 'Access denied: Only Tenant Owners or admins with payment:configure can configure task payments.',
      }
    }

    const task = tasks.find(
      (t) => t.id === input.taskId && t.tenantId === activeTenant.id
    )
    if (!task) return { ok: false, message: 'Task not found.' }
    if (input.amount <= 0) {
      return { ok: false, message: 'Payment amount must be greater than 0.' }
    }

    const nowIso = new Date().toISOString()
    const nextCfg: TaskPaymentConfig = {
      id: `taskpay-${activeTenant.id}-${task.id}`,
      tenantId: activeTenant.id,
      taskId: task.id,
      payType: input.payType,
      amount: Math.round(Number(input.amount) * 100) / 100,
      currency: (input.currency || activeTenant.currency || 'USD').toUpperCase(),
      notes: input.notes.trim(),
      updatedAt: nowIso,
      updatedBy: activeUser.name,
    }

    setTaskPaymentConfigs((prev) => {
      const exists = prev.some(
        (c) => c.tenantId === activeTenant.id && c.taskId === task.id
      )
      if (exists) {
        return prev.map((c) =>
          c.tenantId === activeTenant.id && c.taskId === task.id ? nextCfg : c
        )
      }
      return [nextCfg, ...prev]
    })

    const summary =
      nextCfg.payType === 'fixed_bounty'
        ? `${nextCfg.currency} ${nextCfg.amount} fixed bounty`
        : `${nextCfg.currency} ${nextCfg.amount}/hr`

    appendAudit(
      'TASK_PAYMENT_CONFIGURED',
      `task_payment_config:${task.code}`,
      `Configured payment for task ${task.code}: ${summary}`
    )

    return {
      ok: true,
      message: `Saved task payment for ${task.code} (${summary}).`,
    }
  }

  function deleteTaskPaymentConfig(taskId: string): { ok: boolean; message: string } {
    if (
      activeUser.role !== 'super_admin' &&
      activeUser.role !== 'tenant_owner' &&
      !hasPermission('payment:configure')
    ) {
      return {
        ok: false,
        message: 'Access denied: Missing payment:configure permission.',
      }
    }
    setTaskPaymentConfigs((prev) =>
      prev.filter((c) => !(c.tenantId === activeTenant.id && c.taskId === taskId))
    )
    return { ok: true, message: 'Removed task-specific payment override.' }
  }

  function markNotificationRead(notificationId: string) {
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === notificationId ? { ...n, readAt: new Date().toISOString() } : n
      )
    )
    if (prismaStatus.connected) {
      void markNotificationReadViaPrisma({ notificationId })
    }
  }

  const tenantNotifications = notifications.filter(
    (n) => n.tenantId === activeTenant.id
  )
  const unreadNotificationCount = tenantNotifications.filter(
    (n) => !n.readAt && n.recipientUserId === activeUser.id
  ).length

  return (
    <Phase1StoreContext.Provider
      value={{
        tenants,
        accessibleTenants,
        activeTenant,
        activeEntitlement,
        setActiveTenantId,
        createTenantWorkspace,
        provisionWorkspaceSelfService,
        updateTenantSettings,
        publishPolicyVersion,
        members: tenantMembers,
        activeUser,
        isSuperAdminSession,
        isSuperAdminAccount,
        superAdminViewMode,
        setSuperAdminViewMode,
        authChecking,
        sessionUserEmail,
        sessionUserName,
        signOut,
        setActiveUserId,
        inviteMember,
        completeFirstTimePasswordChange,
        resendMemberInvite,
        toggleMemberStatus,
        deleteMember,
        acknowledgeCurrentPolicy,
        roles: roles.filter(
          (r) => r.tenantId === 'system' || r.tenantId === activeTenant.id
        ),
        permissionsCatalog,
        rbacSeedStatus,
        tenantOwnerPermissions,
        hasPermission,
        getUserPermissions,
        createCustomRole,
        updateCustomRole,
        deleteCustomRole,
        updateMemberRole,
        updateTenantOwnerPermissions,
        registerNewPermission,
        reseedPermissionsToDatabase,
        projects: projects.filter((p) => p.tenantId === activeTenant.id),
        createProject,
        updateProject,
        deleteProject,
        upsertProjectMember,
        removeProjectMember,
        sprints: sprints.filter((s) => s.tenantId === activeTenant.id),
        createSprint,
        updateSprint,
        deleteSprint,
        tasks: tasks.filter((t) => t.tenantId === activeTenant.id),
        createTask,
        updateTask,
        reorderTasks,
        deleteTask,
        archiveTask,
        updateTaskStatus,
        assignTaskMembers,
        addTaskAttachment,
        removeTaskAttachment,
        addTaskNote,
        deleteTaskNote,
        contractPolicy,
        updateContractPolicy,
        addContractRateVersion,
        timer,
        setTimerTaskAndMode,
        setTimerSessionNote,
        transitionTimer,
        toggleOfflineMode,
        resetTimerClock,
        completeAndRecordSession,
        addManualTimeEntry,
        timesheetLines: timesheetLines.filter((l) => l.tenantId === activeTenant.id),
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
        resolveDisputeLineAdjust,
        invoices: invoices.filter((i) => i.tenantId === activeTenant.id),
        generateInvoiceFromApproved,
        lockInvoice,
        issueCreditAdjustmentInvoice,
        workspacePaymentPolicy: activeWorkspacePaymentPolicy,
        updateWorkspacePaymentPolicy,
        taskPaymentConfigs: taskPaymentConfigs.filter(
          (c) => c.tenantId === activeTenant.id
        ),
        saveTaskPaymentConfig,
        deleteTaskPaymentConfig,
        developerPaymentConfigs: developerPaymentConfigs.filter(
          (c) => c.tenantId === activeTenant.id
        ),
        developerPayouts: developerPayouts.filter(
          (p) => p.tenantId === activeTenant.id
        ),
        saveDeveloperPaymentConfig,
        recordDeveloperPayout,
        updatePayoutStatus,
        notifications: tenantNotifications,
        unreadNotificationCount,
        markNotificationRead,
        auditLogs: auditLogs.filter((a) => a.tenantId === activeTenant.id),
        prismaStatus,
        bootstrapLoaded: bootstrapLoaded && bootstrappedEmail === sessionUserEmail,
        hasWorkspace,
        phase2Bootstrap,
        phase3Bootstrap,
        phase4Bootstrap,
        setTenantPlanTierState: (tenantId, planTier) => {
          setTenants((prev) =>
            prev.map((t) => (t.id === tenantId ? { ...t, planTier } : t))
          )
        },
        setTenantBrandingState: (tenantId, brandingConfig) => {
          setTenants((prev) =>
            prev.map((t) => (t.id === tenantId ? { ...t, brandingConfig } : t))
          )
        },
        refreshPrismaConnection,
      }}
    >
      {children}
    </Phase1StoreContext.Provider>
  )
}

export function usePhase1Store() {
  const ctx = useContext(Phase1StoreContext)
  if (!ctx) {
    throw new Error('usePhase1Store must be used inside Phase1StoreProvider')
  }
  return ctx
}
