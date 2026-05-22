import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { WorkflowRepositoryV2 } from './workflow.repository.v2';
import { WorkflowResolverV2 } from './workflow.resolver.v2';
import { ApprovalInstanceDocumentV2, ApprovalStepV2 } from './schemas/approval-instance.schema.v2';
import { WorkflowDefinitionDocumentV2 } from './schemas/workflow-definition.schema.v2';
import {
  ApprovalGroupType,
  pendingStatusForSequence,
  statusLabelFor,
  WORKFLOW_STATUS_LABELS,
  WorkflowDecision,
  WorkflowStatus,
} from '../common/constants/workflow.constants';
import {
  CanUserActResult,
  InitializeWorkflowParams,
  PerformActionParams,
  WorkflowStatusInfo,
  WorkflowStepAssignment,
  WorkflowTransitionResult,
} from './interfaces/workflow.types.v2';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { ApprovalGroupRepositoryV2 } from './approval-group.repository.v2';
import { PermissionRepositoryV2 } from '../rbac/repositories/permission.repository.v2';
import { PermissionCheckServiceV2 } from '../rbac/services/permission-check.service.v2';
import { RoleType } from '../rbac';

/**
 * WorkflowServiceV2
 *
 * Core service for dynamic group-based approval workflow management.
 * Handles workflow initialization, action processing, and state transitions.
 * Uses moduleId from PermissionV2 and approval groups instead of hardcoded roles.
 */
@Injectable()
export class WorkflowServiceV2 {
  constructor(
    private readonly workflowRepository: WorkflowRepositoryV2,
    private readonly workflowResolver: WorkflowResolverV2,
    @Inject(forwardRef(() => UsersRepositoryV2))
    private readonly usersRepository: UsersRepositoryV2,
    private readonly approvalGroupRepository: ApprovalGroupRepositoryV2,
    private readonly permissionRepository: PermissionRepositoryV2,
    private readonly permissionCheckService: PermissionCheckServiceV2,
  ) {}

  // ============================================================
  // PUBLIC API METHODS
  // ============================================================

  /**
   * Initialize a new workflow instance for a request
   */
  async initializeWorkflow(params: InitializeWorkflowParams): Promise<ApprovalInstanceDocumentV2> {
    const requesterId =
      typeof params.requesterId === 'string'
        ? new Types.ObjectId(params.requesterId)
        : params.requesterId;

    const requestId =
      typeof params.requestId === 'string'
        ? new Types.ObjectId(params.requestId)
        : params.requestId;

    const moduleId =
      typeof params.moduleId === 'string' ? new Types.ObjectId(params.moduleId) : params.moduleId;

    const organizationIdObj =
      params.organizationId && Types.ObjectId.isValid(params.organizationId)
        ? new Types.ObjectId(params.organizationId)
        : null;

    // Find workflow definition for this module
    const definition = await this.workflowRepository.findDefinitionByModuleId(
      moduleId,
      organizationIdObj,
    );

    if (!definition) {
      const approvedByUserName = (await this.resolveUserName(requesterId)) || 'Requester';
      return this.workflowRepository.createAutoApprovedInstance({
        moduleId,
        requestId,
        requesterId,
        approvedByUserId: requesterId,
        approvedByUserName,
        groupName: 'No workflow definition',
        metadata: params.metadata ?? {},
      });
    }

    if (!definition.steps || !definition.steps.length) {
      throw new BadRequestException(`Workflow definition for module has no steps configured`);
    }

    // Resolve steps — look up group members (dynamic groups use requesterId)
    const resolvedSteps = await this.workflowResolver.resolveSteps(
      definition,
      organizationIdObj?.toString() ?? null,
      requesterId,
    );

    if (!resolvedSteps.length) {
      throw new BadRequestException(`No workflow steps resolved for module ${moduleId}`);
    }

    // Compute initial state
    const initialState = this.computeInitialState(resolvedSteps);

    // Build runtime steps
    const runtimeSteps = resolvedSteps.map((step) => this.buildRuntimeStep(step));

    // Create approval instance
    const instance = await this.workflowRepository.createInstance({
      workflowDefinitionId: definition._id as Types.ObjectId,
      moduleId,
      requestId,
      requesterId,
      steps: runtimeSteps,
      status: initialState.status,
      statusLabel: initialState.statusLabel,
      currentSequence: initialState.currentSequence,
      currentActorIds: initialState.currentActorIds,
      canAdminApproveMidFlow: definition.canAdminApproveMidFlow ?? false,
      metadata: params.metadata ?? {},
    });

    return instance;
  }

  /**
   * Initialize an auto-approved workflow instance (e.g. when requester is Admin).
   * Creates an instance that is already in APPROVED state.
   */
  async initializeAutoApprovedWorkflow(params: {
    organizationId: string | null;
    moduleId: string | Types.ObjectId;
    requestId: Types.ObjectId;
    requesterId: Types.ObjectId;
    approvedByUserId: Types.ObjectId;
    metadata?: Record<string, unknown>;
  }): Promise<ApprovalInstanceDocumentV2> {
    const moduleId =
      typeof params.moduleId === 'string' ? new Types.ObjectId(params.moduleId) : params.moduleId;

    const organizationIdObj =
      params.organizationId && Types.ObjectId.isValid(params.organizationId)
        ? new Types.ObjectId(params.organizationId)
        : null;

    // Find or use a placeholder definition
    const definition = await this.workflowRepository.findDefinitionByModuleId(
      moduleId,
      organizationIdObj,
    );

    if (!definition) {
      throw new NotFoundException(`No workflow definition found for module ${moduleId}`);
    }

    const approvedByUserName = (await this.resolveUserName(params.approvedByUserId)) || 'Admin';

    // Use first step's group for the auto-approved entry
    const firstStep = definition.steps[0];
    const firstGroupId = firstStep?.groupId ?? moduleId;
    const firstGroup = firstStep
      ? await this.approvalGroupRepository.findById(firstStep.groupId)
      : null;
    const firstGroupName = firstGroup?.name ?? 'Auto Approved';

    return this.workflowRepository.createAutoApprovedInstance({
      workflowDefinitionId: definition._id as Types.ObjectId,
      moduleId,
      requestId: params.requestId,
      requesterId: params.requesterId,
      approvedByUserId: params.approvedByUserId,
      approvedByUserName,
      groupId: firstGroupId,
      groupName: firstGroupName,
      metadata: params.metadata,
    });
  }

  /**
   * Perform an action (approve/reject/cancel) on a workflow
   */
  async performAction(params: PerformActionParams): Promise<ApprovalInstanceDocumentV2> {
    const actorId =
      typeof params.actorId === 'string' ? new Types.ObjectId(params.actorId) : params.actorId;

    // Look up the instance: prefer instanceId, then requestId only, then moduleId+requestId
    let instance: ApprovalInstanceDocumentV2 | null = null;
    if (params.instanceId) {
      const id =
        typeof params.instanceId === 'string'
          ? new Types.ObjectId(params.instanceId)
          : params.instanceId;
      instance = await this.workflowRepository.findInstanceById(id);
    } else if (params.requestId) {
      const requestId =
        typeof params.requestId === 'string'
          ? new Types.ObjectId(params.requestId)
          : params.requestId;
      instance = params.moduleId
        ? await this.workflowRepository.findInstanceByRequest(params.moduleId, requestId)
        : await this.workflowRepository.findInstanceByRequestId(requestId);
    } else {
      throw new BadRequestException('Must provide instanceId or requestId (or moduleId+requestId)');
    }
    if (!instance) {
      throw new NotFoundException('Workflow instance not found');
    }

    if (!instance) {
      throw new NotFoundException('Workflow instance not found');
    }

    if (instance.isCompleted) {
      throw new BadRequestException('Approval flow already completed');
    }

    const currentStep = instance.steps.find((step) => step.sequence === instance.currentSequence);

    if (!currentStep) {
      throw new BadRequestException('Current workflow step could not be found');
    }

    // Check authorization:
    // 1. actor is in currentActorIds (group member for current or skippable step)
    // 2. actor is admin AND canAdminApproveMidFlow is true
    // 3. actor is requester cancelling their own request
    const isInCurrentActors = instance.currentActorIds?.some((id) => id.equals(actorId));
    const isAdminMidFlow = await this.isAdminMidFlowApproval(actorId, instance);
    const isRequesterCancelling =
      params.decision === WorkflowDecision.CANCELLED && instance.requesterId?.equals(actorId);

    if (!isInCurrentActors && !isAdminMidFlow && !isRequesterCancelling) {
      throw new BadRequestException('You are not authorized to act on this request');
    }

    const actorName = (await this.resolveUserName(actorId)) || 'Unknown';

    // Determine which step the actor is acting on
    let actingStep = currentStep;

    // If actor is not in current step's group but in a skippable-next group,
    // find the correct step they belong to
    if (!isAdminMidFlow && !isRequesterCancelling) {
      const actingStepResult = await this.findActorStep(instance, actorId);
      if (actingStepResult) {
        actingStep = actingStepResult;
      }
    }

    // Apply the decision
    const transition = await this.applyDecision(
      instance,
      actingStep,
      params.decision,
      actorName,
      actorId,
      isAdminMidFlow,
      params.remarks,
    );

    // Update the instance
    const updatedInstance = await this.workflowRepository.updateInstance(
      instance._id as Types.ObjectId,
      {
        steps: instance.steps,
        status: transition.status,
        statusLabel: transition.statusLabel,
        currentSequence: transition.currentSequence,
        currentActorIds: transition.currentActorIds,
        isCompleted: transition.isCompleted,
        isRejected: transition.isRejected,
        ...(transition.isCancelled !== undefined && {
          isCancelled: transition.isCancelled,
        }),
        ...(transition.isCompleted ? { completedAt: new Date() } : {}),
      },
    );

    if (!updatedInstance) {
      throw new BadRequestException('Failed to update workflow instance');
    }

    return updatedInstance;
  }

  /**
   * Find a workflow instance by request ID only.
   * requestId is globally unique (domain entity _id).
   */
  async findByRequestId(requestId: string): Promise<ApprovalInstanceDocumentV2 | null> {
    return this.workflowRepository.findInstanceByRequestId(requestId);
  }

  /**
   * Find a workflow instance by module ID and request ID (legacy, internal use)
   */
  async findByRequest(
    moduleId: string,
    requestId: string,
  ): Promise<ApprovalInstanceDocumentV2 | null> {
    return this.workflowRepository.findInstanceByRequest(moduleId, requestId);
  }

  /**
   * Find pending approvals for an actor
   */
  async findPendingForActor(
    actorId: string,
    moduleId?: string,
  ): Promise<ApprovalInstanceDocumentV2[]> {
    return this.workflowRepository.findPendingForActor(actorId, moduleId);
  }

  /**
   * Get action history for a request (by requestId only)
   */
  async getActionHistory(requestId: string): Promise<
    Array<{
      stepSequence: number;
      groupId: string | undefined;
      groupName: string;
      actorId: string;
      actorName: string;
      decision: WorkflowDecision;
      remarks: string | undefined;
      decidedAt: Date | undefined;
      statusAfter: string;
    }>
  > {
    const instance = await this.workflowRepository.findInstanceByRequestId(requestId);

    if (!instance) {
      return [];
    }

    // Return steps that have been decided (not pending)
    return instance.steps
      .filter((step) => step.decision !== WorkflowDecision.PENDING)
      .map((step) => ({
        stepSequence: step.sequence,
        groupId: step.groupId?.toString(),
        groupName: step.groupName ?? '',
        actorId: step.actorId?.toString() ?? '',
        actorName: step.actorName ?? '',
        decision: step.decision,
        remarks: step.remarks,
        decidedAt: step.decidedAt,
        statusAfter: instance.status,
      }))
      .sort((a, b) => a.stepSequence - b.stepSequence);
  }

  /**
   * Check if a user can act on a request (by requestId only)
   */
  async canUserAct(
    requestId: string,
    userId: string,
    moduleId?: string,
  ): Promise<CanUserActResult> {
    const instance = moduleId
      ? await this.workflowRepository.findInstanceByRequest(moduleId, requestId)
      : await this.workflowRepository.findInstanceByRequestId(requestId);

    if (!instance || instance.isCompleted) {
      return { canAct: false, groupId: null, groupName: null };
    }

    const userIdObj = new Types.ObjectId(userId);

    // Check if user is in currentActorIds
    if (instance.currentActorIds?.some((id) => id.equals(userIdObj))) {
      const currentStep = instance.steps.find((step) => step.sequence === instance.currentSequence);
      return {
        canAct: true,
        groupId: currentStep?.groupId ?? null,
        groupName: currentStep?.groupName ?? null,
      };
    }

    // Check if user is admin and canAdminApproveMidFlow
    const isAdmin = await this.isAdminMidFlowApproval(userIdObj, instance);
    if (isAdmin) {
      return { canAct: true, groupId: null, groupName: 'Admin (Mid-Flow)' };
    }

    // Check if user is the requester (can cancel)
    if (instance.requesterId.equals(userIdObj)) {
      return { canAct: true, groupId: null, groupName: 'Requester' };
    }

    return { canAct: false, groupId: null, groupName: null };
  }

  /**
   * Get workflow status by instance ID.
   */
  async getStatusByInstanceId(
    instanceId: string | Types.ObjectId,
  ): Promise<WorkflowStatusInfo | null> {
    const id = typeof instanceId === 'string' ? new Types.ObjectId(instanceId) : instanceId;
    const instance = await this.workflowRepository.findInstanceById(id);

    if (!instance) {
      return null;
    }

    return {
      status: instance.status,
      statusLabel: instance.statusLabel,
      currentActorIds: (instance.currentActorIds ?? []).map((id) => id.toString()),
      isCompleted: instance.isCompleted,
      isRejected: instance.isRejected,
    };
  }

  /**
   * Get current workflow status (minimal info for domain modules)
   * Uses requestId only - requestId is globally unique.
   * NOTE: For entities with multiple workflows over time, use getStatusByInstanceId.
   */
  async getStatus(requestId: string): Promise<WorkflowStatusInfo | null> {
    const instance = await this.workflowRepository.findInstanceByRequestId(requestId);

    if (!instance) {
      return null;
    }

    return {
      status: instance.status,
      statusLabel: instance.statusLabel,
      currentActorIds: (instance.currentActorIds ?? []).map((id) => id.toString()),
      isCompleted: instance.isCompleted,
      isRejected: instance.isRejected,
    };
  }

  /**
   * Get all workflow definitions, optionally filtered by moduleId
   */
  async getAllDefinitions(
    organizationId?: string,
    moduleId?: string,
  ): Promise<WorkflowDefinitionDocumentV2[]> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;

    if (moduleId && Types.ObjectId.isValid(moduleId)) {
      return this.workflowRepository.findDefinitionsByModuleId(
        new Types.ObjectId(moduleId),
        organizationIdObj,
      );
    }
    return this.workflowRepository.findAllDefinitions(organizationIdObj);
  }

  /**
   * Create a workflow definition.
   * When isActive=true: ensures only one active per module; blocks if current active has in-progress instances.
   */
  async createDefinition(data: {
    name: string;
    description?: string;
    permissionCode: string;
    organizationId?: string;
    isActive: boolean;
    canAdminApproveMidFlow?: boolean;
    steps: Array<{
      groupId: string;
      sequence: number;
      canBeSkipped?: boolean;
    }>;
  }): Promise<WorkflowDefinitionDocumentV2> {
    const organizationIdObj =
      data.organizationId && Types.ObjectId.isValid(data.organizationId)
        ? new Types.ObjectId(data.organizationId)
        : null;
    const moduleIdObj = await this.resolveModuleIdFromPermissionCode(data.permissionCode);

    // Check for duplicate workflow name within organization
    const existing = await this.workflowRepository.findDefinitionByNameAndOrg(
      data.name.trim(),
      organizationIdObj,
    );
    if (existing) {
      throw new BadRequestException(
        `A workflow definition with name "${data.name}" already exists in this organization`,
      );
    }

    if (data.isActive) {
      await this.assertCanActivateWorkflowForModule(moduleIdObj, organizationIdObj, null);
      await this.workflowRepository.deactivateOtherDefinitionsForModule(
        moduleIdObj,
        organizationIdObj,
        undefined,
      );
    }

    const steps = this.normalizeStepsWithLastUnskippable(data.steps);

    return this.workflowRepository.createDefinition({
      name: data.name.trim(),
      description: data.description,
      moduleId: moduleIdObj,
      organizationId: organizationIdObj,
      isActive: data.isActive,
      canAdminApproveMidFlow: data.canAdminApproveMidFlow ?? false,
      steps,
    });
  }

  /**
   * Update a workflow definition.
   * Activating (isActive=true): blocks if current active has in-progress instances; deactivates others.
   * Deactivating (isActive=false): blocks if this definition has in-progress instances.
   */
  async updateDefinition(
    definitionId: string,
    data: {
      name?: string;
      description?: string;
      permissionCode?: string;
      isActive?: boolean;
      canAdminApproveMidFlow?: boolean;
      steps?: Array<{
        groupId: string;
        sequence: number;
        canBeSkipped?: boolean;
      }>;
    },
    organizationId?: string,
  ): Promise<WorkflowDefinitionDocumentV2 | null> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;
    const defIdObj = new Types.ObjectId(definitionId);
    const updateData: Record<string, unknown> = {};

    const existingDef = await this.workflowRepository.findDefinitionById(
      defIdObj,
      organizationIdObj,
    );
    if (!existingDef) {
      throw new NotFoundException('Workflow definition not found');
    }

    if (data.permissionCode !== undefined) {
      updateData.moduleId = await this.resolveModuleIdFromPermissionCode(data.permissionCode);
    }

    const effectiveModuleId =
      (updateData.moduleId as Types.ObjectId) ?? (existingDef.moduleId as Types.ObjectId);
    const effectiveOrgId =
      organizationIdObj ?? (existingDef.organizationId as Types.ObjectId | null);

    if (data.isActive === true) {
      await this.assertCanActivateWorkflowForModule(effectiveModuleId, effectiveOrgId, defIdObj);
      await this.workflowRepository.deactivateOtherDefinitionsForModule(
        effectiveModuleId,
        effectiveOrgId,
        defIdObj,
      );
      updateData.isActive = true;
    } else if (data.isActive === false) {
      const inProgress =
        await this.workflowRepository.countInProgressInstancesByDefinitionId(defIdObj);
      if (inProgress > 0) {
        throw new BadRequestException(
          `Cannot deactivate workflow: ${inProgress} approval request(s) are currently in progress. ` +
            'Complete or cancel all pending requests before switching workflows.',
        );
      }
      updateData.isActive = false;
    }

    if (data.name !== undefined) {
      const trimmedName = data.name.trim();
      const existing = await this.workflowRepository.findDefinitionByNameAndOrg(
        trimmedName,
        organizationIdObj,
      );
      const existingId = existing && '_id' in existing ? String(existing._id) : null;
      if (existingId && existingId !== definitionId) {
        throw new BadRequestException(
          `A workflow definition with name "${trimmedName}" already exists in this organization`,
        );
      }
      updateData.name = trimmedName;
    }
    if (data.description !== undefined) updateData.description = data.description;
    if (data.canAdminApproveMidFlow !== undefined)
      updateData.canAdminApproveMidFlow = data.canAdminApproveMidFlow;
    if (data.steps !== undefined) {
      updateData.steps = this.normalizeStepsWithLastUnskippable(
        data.steps.map((s) => ({
          groupId: s.groupId,
          sequence: s.sequence,
          canBeSkipped: s.canBeSkipped ?? false,
        })),
      );
    }

    return this.workflowRepository.updateDefinitionById(defIdObj, updateData, organizationIdObj);
  }

  /**
   * Throws if the current active workflow for this module has in-progress instances.
   * Used before activating a (possibly different) workflow.
   * @param activatingDefinitionId - The definition being activated; current active is ignored if it's the same
   */
  private async assertCanActivateWorkflowForModule(
    moduleId: Types.ObjectId,
    organizationId: Types.ObjectId | null,
    activatingDefinitionId: Types.ObjectId | null,
  ): Promise<void> {
    const currentActive = await this.workflowRepository.findDefinitionByModuleId(
      moduleId,
      organizationId,
    );
    if (!currentActive) return;
    if (
      activatingDefinitionId &&
      (currentActive._id as Types.ObjectId).equals(activatingDefinitionId)
    ) {
      return; // Same definition, no switch
    }
    const inProgress = await this.workflowRepository.countInProgressInstancesByDefinitionId(
      currentActive._id as Types.ObjectId,
    );
    if (inProgress > 0) {
      throw new BadRequestException(
        `Cannot switch workflow: ${inProgress} approval request(s) are currently in progress. ` +
          'Complete or cancel all pending requests before activating a different workflow.',
      );
    }
  }

  /**
   * Soft delete a workflow definition (sets isDeleted: true).
   * Scoped to organization. Fails if any approval instances are in progress.
   */
  async deleteDefinition(
    definitionId: string,
    organizationId?: string,
  ): Promise<WorkflowDefinitionDocumentV2 | null> {
    const organizationIdObj =
      organizationId && Types.ObjectId.isValid(organizationId)
        ? new Types.ObjectId(organizationId)
        : null;

    // Ensure definition exists and belongs to the organization
    const definition = await this.workflowRepository.findDefinitionById(
      new Types.ObjectId(definitionId),
      organizationIdObj,
    );

    if (!definition) {
      throw new NotFoundException('Workflow definition not found');
    }

    // Check for in-progress instances (isCompleted: false)
    const inProgressCount = await this.workflowRepository.countInProgressInstancesByDefinitionId(
      definition._id as Types.ObjectId,
    );

    if (inProgressCount > 0) {
      throw new BadRequestException(
        `Cannot delete workflow: ${inProgressCount} approval request(s) are currently in progress. ` +
          'Complete or cancel all pending requests before deleting this workflow.',
      );
    }

    return this.workflowRepository.softDeleteDefinitionById(
      new Types.ObjectId(definitionId),
      organizationIdObj,
    );
  }

  // ============================================================
  // PRIVATE HELPER METHODS
  // ============================================================

  /**
   * Compute the initial state for a workflow
   */
  private computeInitialState(steps: WorkflowStepAssignment[]): WorkflowTransitionResult {
    const firstStep = steps[0]!;
    const status = pendingStatusForSequence(firstStep.sequence);

    // Collect current actor IDs: all members of first step
    let currentActorIds = [...firstStep.memberIds];

    // If first step canBeSkipped, also include next step's members
    if (firstStep.canBeSkipped && steps.length > 1) {
      const nextStep = steps[1]!;
      currentActorIds = [...currentActorIds, ...nextStep.memberIds];
    }

    return {
      status,
      statusLabel: statusLabelFor(status, firstStep.groupName),
      currentActorIds,
      currentSequence: firstStep.sequence,
      isCompleted: false,
      isRejected: false,
    };
  }

  /**
   * Build a runtime step from a step assignment
   */
  private buildRuntimeStep(assignment: WorkflowStepAssignment): ApprovalStepV2 {
    return {
      sequence: assignment.sequence,
      groupId: assignment.groupId,
      groupName: assignment.groupName,
      groupType: assignment.groupType ?? ApprovalGroupType.STANDARD,
      decision: WorkflowDecision.PENDING,
      canBeSkipped: assignment.canBeSkipped,
      decidedAt: undefined,
      remarks: undefined,
    };
  }

  /**
   * Apply a decision to the workflow and compute the next state
   */
  private async applyDecision(
    instance: ApprovalInstanceDocumentV2,
    actingStep: ApprovalStepV2,
    decision: WorkflowDecision,
    actorName: string,
    actorId: Types.ObjectId,
    isAdminMidFlow: boolean,
    remarks?: string,
  ): Promise<WorkflowTransitionResult> {
    // Update the acting step
    actingStep.decision = decision;
    actingStep.decidedAt = new Date();
    actingStep.remarks = remarks;
    actingStep.actorId = actorId;
    actingStep.actorName = actorName;

    // Handle cancellation
    if (decision === WorkflowDecision.CANCELLED) {
      // Mark all remaining pending steps as skipped
      this.markRemainingStepsSkipped(instance, actingStep.sequence);

      return {
        status: WorkflowStatus.PULLED_BACK,
        statusLabel: WORKFLOW_STATUS_LABELS[WorkflowStatus.PULLED_BACK]!,
        currentActorIds: [],
        currentSequence: actingStep.sequence,
        isCompleted: true,
        isRejected: false,
        isCancelled: true,
      };
    }

    // Handle rejection
    if (decision === WorkflowDecision.REJECTED) {
      this.markRemainingStepsSkipped(instance, actingStep.sequence);

      return {
        status: WorkflowStatus.REJECTED,
        statusLabel: actorName
          ? `Rejected by ${actorName}`
          : WORKFLOW_STATUS_LABELS[WorkflowStatus.REJECTED]!,
        currentActorIds: [],
        currentSequence: actingStep.sequence,
        isCompleted: true,
        isRejected: true,
      };
    }

    // Handle admin mid-flow approval → skip all remaining steps
    if (isAdminMidFlow && decision === WorkflowDecision.APPROVED) {
      this.markRemainingStepsSkipped(instance, actingStep.sequence);

      return {
        status: WorkflowStatus.APPROVED,
        statusLabel: `Approved by Admin - ${actorName}`,
        currentActorIds: [],
        currentSequence: actingStep.sequence,
        isCompleted: true,
        isRejected: false,
      };
    }

    // Handle approval — advance to next step
    const stepsSorted = [...instance.steps].sort((a, b) => a.sequence - b.sequence);
    const currentIndex = stepsSorted.findIndex((step) => step.sequence === actingStep.sequence);

    // If the acting step was a skippable step that was approved,
    // mark any prior skippable steps that are still pending as SKIPPED
    for (let i = 0; i < currentIndex; i++) {
      const priorStep = stepsSorted[i]!;
      if (priorStep.decision === WorkflowDecision.PENDING && priorStep.canBeSkipped) {
        priorStep.decision = WorkflowDecision.SKIPPED;
        priorStep.decidedAt = new Date();
      }
    }

    // Find next pending step
    let nextStep: ApprovalStepV2 | undefined;
    for (let i = currentIndex + 1; i < stepsSorted.length; i++) {
      if (stepsSorted[i]!.decision === WorkflowDecision.PENDING) {
        nextStep = stepsSorted[i];
        break;
      }
    }

    if (!nextStep) {
      // No more steps — workflow is complete
      return {
        status: WorkflowStatus.APPROVED,
        statusLabel: WORKFLOW_STATUS_LABELS[WorkflowStatus.APPROVED]!,
        currentActorIds: [],
        currentSequence: actingStep.sequence,
        isCompleted: true,
        isRejected: false,
      };
    }

    // Move to next step — resolve its group members (supports dynamic groups)
    let nextActorIds = await this.resolveStepActors(nextStep, instance.requesterId);

    // If the next step canBeSkipped, also include the step after that
    if (nextStep.canBeSkipped) {
      const nextNextIndex = stepsSorted.findIndex((s) => s.sequence === nextStep!.sequence) + 1;
      if (nextNextIndex < stepsSorted.length) {
        const nextNextStep = stepsSorted[nextNextIndex]!;
        if (nextNextStep.decision === WorkflowDecision.PENDING) {
          const nextNextActorIds = await this.resolveStepActors(nextNextStep, instance.requesterId);
          nextActorIds = [...nextActorIds, ...nextNextActorIds];
        }
      }
    }

    const nextStatus = pendingStatusForSequence(nextStep.sequence);

    return {
      status: nextStatus,
      statusLabel: statusLabelFor(nextStatus, nextStep.groupName),
      currentActorIds: nextActorIds,
      currentSequence: nextStep.sequence,
      isCompleted: false,
      isRejected: false,
    };
  }

  /**
   * Mark all remaining pending steps as SKIPPED
   */
  private markRemainingStepsSkipped(
    instance: ApprovalInstanceDocumentV2,
    currentSequence: number,
  ): void {
    for (const step of instance.steps) {
      if (step.sequence > currentSequence && step.decision === WorkflowDecision.PENDING) {
        step.decision = WorkflowDecision.SKIPPED;
        step.decidedAt = new Date();
      }
    }
  }

  /**
   * Resolve the actor IDs for a step, handling both standard and dynamic groups.
   * For dynamic groups (reporting_authority / functional_authority), delegates
   * to the resolver which looks up the requester's manager.
   */
  private async resolveStepActors(
    step: ApprovalStepV2,
    requesterId: Types.ObjectId,
  ): Promise<Types.ObjectId[]> {
    if (!step.groupId) {
      return [];
    }

    const groupType = step.groupType ?? ApprovalGroupType.STANDARD;

    if (groupType !== ApprovalGroupType.STANDARD) {
      const group = await this.approvalGroupRepository.findById(step.groupId);
      if (!group) return [];
      return this.workflowResolver.resolveGroupMembers(group, requesterId);
    }

    const group = await this.approvalGroupRepository.findById(step.groupId);
    return group?.memberIds ?? [];
  }

  /**
   * Check if the actor is an admin performing a mid-flow approval.
   */
  private async isAdminMidFlowApproval(
    actorId: Types.ObjectId,
    instance: ApprovalInstanceDocumentV2,
  ): Promise<boolean> {
    const userId = actorId.toString();

    let canAdminApprove = instance.canAdminApproveMidFlow;
    if (!canAdminApprove && instance.workflowDefinitionId) {
      const definition = await this.workflowRepository.findDefinitionById(
        instance.workflowDefinitionId.toString(),
      );
      canAdminApprove = definition?.canAdminApproveMidFlow ?? false;
    }
    if (!canAdminApprove) {
      return false;
    }

    if (await this.permissionCheckService.isAdminRole(userId)) {
      return true;
    }
    const user = await this.usersRepository.findById(userId);
    return user?.role === RoleType.ADMIN;
  }

  /**
   * Find which step an actor belongs to (for skippable step scenarios).
   * Handles both standard groups (DB membership check) and dynamic groups
   * (resolved from the requester's manager hierarchy).
   */
  private async findActorStep(
    instance: ApprovalInstanceDocumentV2,
    actorId: Types.ObjectId,
  ): Promise<ApprovalStepV2 | null> {
    const pendingSteps = instance.steps
      .filter((step) => step.decision === WorkflowDecision.PENDING)
      .sort((a, b) => a.sequence - b.sequence);

    for (const step of pendingSteps) {
      const groupType = step.groupType ?? ApprovalGroupType.STANDARD;

      if (groupType !== ApprovalGroupType.STANDARD) {
        const resolvedIds = await this.resolveStepActors(step, instance.requesterId);
        if (resolvedIds.some((id) => id.equals(actorId))) {
          return step;
        }
      } else if (step.groupId) {
        const isMember = await this.approvalGroupRepository.isUserMember(step.groupId, actorId);
        if (isMember) {
          return step;
        }
      }
    }

    return null;
  }

  /**
   * Resolve permission code to moduleId (PermissionV2 _id).
   */
  private async resolveModuleIdFromPermissionCode(permissionCode: string): Promise<Types.ObjectId> {
    const permission = await this.permissionRepository.findByCode(permissionCode.trim());
    if (!permission?._id) {
      throw new NotFoundException(
        `Permission with code "${permissionCode}" not found. Ensure the permission exists in PermissionV2.`,
      );
    }
    return permission._id as Types.ObjectId;
  }

  /**
   * Get permission codes for workflow definition module IDs.
   * Returns a map keyed by moduleId string for use when mapping definitions to response.
   */
  async getPermissionCodeByModuleIds(
    moduleIds: (Types.ObjectId | string)[],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const uniqueIds = [
      ...new Set(moduleIds.map((id) => (typeof id === 'string' ? id : id.toString()))),
    ];
    for (const id of uniqueIds) {
      if (!Types.ObjectId.isValid(id)) continue;
      const code = await this.permissionRepository.getCodeById(id);
      map.set(id, code ?? '');
    }
    return map;
  }

  /**
   * Normalize workflow steps: last step (by sequence) always has canBeSkipped=false
   * since it cannot be skipped (there is no next step to skip to).
   */
  private normalizeStepsWithLastUnskippable(
    steps: Array<{
      groupId: string | Types.ObjectId;
      sequence: number;
      canBeSkipped?: boolean;
    }>,
  ): Array<{
    groupId: Types.ObjectId;
    sequence: number;
    canBeSkipped: boolean;
  }> {
    if (!steps.length) return [];
    const maxSeq = Math.max(...steps.map((s) => s.sequence));
    return steps.map((step) => ({
      groupId: typeof step.groupId === 'string' ? new Types.ObjectId(step.groupId) : step.groupId,
      sequence: step.sequence,
      canBeSkipped: step.sequence === maxSeq ? false : (step.canBeSkipped ?? false),
    }));
  }

  /**
   * Resolve a user's display name
   */
  private async resolveUserName(userId: Types.ObjectId): Promise<string | null> {
    try {
      const user = await this.usersRepository.findById(userId.toString());
      if (!user) return null;

      // Try to get profile with name
      const profiles = await this.usersRepository.findProfilesByUserIds([userId]);
      if (profiles && profiles.length > 0) {
        const profile = profiles[0] as unknown as Record<string, unknown>;
        const firstName = profile.firstName as string;
        const lastName = profile.lastName as string;
        if (firstName || lastName) {
          return [firstName, lastName].filter(Boolean).join(' ');
        }
      }

      return user.workEmail || null;
    } catch {
      return null;
    }
  }
}
