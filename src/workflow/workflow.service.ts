import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { FilterQuery, Model, Types } from "mongoose";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from "../common/enum/workflow.enum";
import {
  WorkflowDefinition,
  WorkflowDefinitionDocument,
} from "./schemas/workflow-definition.schema";
import {
  ApprovalInstance,
  ApprovalInstanceDocument,
  ApprovalInstanceStep,
} from "./schemas/approval-instance.schema";
import {
  ApprovalAction,
  ApprovalActionDocument,
} from "./schemas/approval-action.schema";
import { WorkflowResolver } from "./workflow.resolver";
import {
  InitializeWorkflowParams,
  PerformWorkflowActionParams,
  WorkflowStepAssignment,
  WorkflowTransitionResult,
} from "./interfaces/workflow.types";
import { DEFAULT_WORKFLOW_DEFINITIONS } from "./workflow.constants";
import { WorkflowStatusMapper } from "./workflow-status.mapper";
import { User, UserDocument } from "../users/schemas/user.schema";

@Injectable()
export class WorkflowService {
  constructor(
    @InjectModel(WorkflowDefinition.name)
    private readonly definitionModel: Model<WorkflowDefinitionDocument>,
    @InjectModel(ApprovalInstance.name)
    private readonly instanceModel: Model<ApprovalInstanceDocument>,
    @InjectModel(ApprovalAction.name)
    private readonly actionModel: Model<ApprovalActionDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly workflowResolver: WorkflowResolver,
  ) {}

  async initializeInstance(
    params: InitializeWorkflowParams,
  ): Promise<ApprovalInstanceDocument> {
    const definition = await this.ensureWorkflowDefinition(params.requestType);
    const resolvedSteps = await this.workflowResolver.resolveStepsForEmployee(
      definition,
      params.employeeId,
    );

    if (!resolvedSteps.length) {
      throw new BadRequestException(
        `No workflow steps resolved for ${params.requestType}`,
      );
    }

    const { statusCode, statusLabel, currentApproverIds, currentSequence } =
      this.computeInitialState(resolvedSteps);

    const requestIdObj =
      typeof params.requestId === "string"
        ? new Types.ObjectId(params.requestId)
        : params.requestId;

    const instance = new this.instanceModel({
      workflowDefinitionId: definition._id,
      requestType: params.requestType,
      requestId: requestIdObj,
      employeeId: params.employeeId,
      steps: resolvedSteps.map((step) => this.buildRuntimeStep(step)),
      currentStatus: statusCode,
      currentStatusLabel: statusLabel,
      currentSequence,
      currentApproverIds,
      metadata: params.metadata ?? {},
      isCompleted: false,
      isRejected: false,
    });

    await instance.save();

    await this.actionModel.create({
      approvalInstanceId: instance._id,
      requestId: requestIdObj,
      requestType: params.requestType,
      stepSequence: 0,
      actorRole: WorkflowRole.REQUESTER,
      actorId: params.requestedBy,
      actorName: await this.resolveUserName(params.requestedBy),
      decision: WorkflowDecision.PENDING,
      statusAfter: statusCode,
      remarks: params.summary ?? null,
      overridden: false,
    });

    return instance;
  }

  async performAction(
    params: PerformWorkflowActionParams,
  ): Promise<ApprovalInstanceDocument> {
    const requestIdStr =
      typeof params.requestId === "string"
        ? params.requestId
        : params.requestId.toString();

    // Handle both string and ObjectId requestId formats (for backward compatibility with existing data)
    let requestIdObj: Types.ObjectId;
    try {
      requestIdObj = new Types.ObjectId(requestIdStr);
    } catch (e) {
      requestIdObj = new Types.ObjectId("000000000000000000000000"); // Invalid ObjectId
    }

    const instance = await this.instanceModel
      .findOne({
        $or: [
          { requestId: requestIdObj, requestType: params.requestType },
          { requestId: requestIdStr, requestType: params.requestType }, // Support legacy string format
        ],
      })
      .exec();

    if (!instance) {
      throw new NotFoundException(
        `Workflow instance not found for ${params.requestType}:${params.requestId}`,
      );
    }

    if (instance.isCompleted) {
      throw new BadRequestException("Approval flow already completed");
    }

    const currentStep = instance.steps.find(
      (step) => step.sequence === instance.currentSequence,
    );

    if (!currentStep) {
      throw new BadRequestException("Current workflow step could not be found");
    }

    const actorMatches = this.verifyActorAssignment(
      currentStep,
      params.actorId,
      params.actorRole,
    );

    if (
      !actorMatches &&
      !this.canBypassAssignment(params.actorRole, params.decision)
    ) {
      throw new BadRequestException(
        "Actor is not authorized to perform action on this step",
      );
    }

    let actorName = await this.resolveUserName(params.actorId);
    if (!actorName) {
      actorName =
        params.actorRole === WorkflowRole.ADMIN_POOL ? "Admin" : "Unknown";
    }
    const transition = await this.applyDecision(
      instance,
      currentStep,
      params.decision,
      actorName,
      params.actorRole,
      params.actorId,
    );

    await this.actionModel.create({
      approvalInstanceId: instance._id,
      requestId: instance.requestId as Types.ObjectId,
      requestType: instance.requestType,
      stepSequence: currentStep.sequence,
      actorRole: params.actorRole,
      actorId: params.actorId,
      actorName,
      decision: params.decision,
      statusAfter: transition.statusCode,
      remarks: params.remarks ?? null,
      overridden: false,
    });

    instance.currentStatus = transition.statusCode;
    instance.currentStatusLabel = transition.statusLabel;
    instance.currentSequence = transition.currentSequence;
    instance.currentApproverIds = transition.currentApproverIds;
    instance.isCompleted = transition.completed;
    instance.isRejected = transition.rejected;
    instance.lastActionAt = new Date();
    if (transition.completed) {
      instance.completedAt = new Date();
    }
    await instance.save();

    return instance;
  }

  private canBypassAssignment(
    role: WorkflowRole,
    decision: WorkflowDecision,
  ): boolean {
    if (role === WorkflowRole.ADMIN_POOL) {
      return true;
    }
    if (
      role === WorkflowRole.REQUESTER &&
      decision === WorkflowDecision.CANCELLED
    ) {
      return true;
    }
    return false;
  }

  async findInstance(
    requestType: ApprovalRequestType,
    requestId: string | Types.ObjectId,
  ): Promise<ApprovalInstanceDocument | null> {
    const requestIdStr =
      typeof requestId === "string" ? requestId : requestId.toString();

    // Handle both string and ObjectId requestId formats (for backward compatibility)
    let requestIdObj: Types.ObjectId;
    try {
      requestIdObj = new Types.ObjectId(requestIdStr);
    } catch (e) {
      requestIdObj = new Types.ObjectId("000000000000000000000000");
    }

    return this.instanceModel
      .findOne({
        requestType,
        $or: [
          { requestId: requestIdObj },
          { requestId: requestIdStr }, // Support legacy string format
        ],
      })
      .populate("steps.approverId", "firstName lastName email")
      .exec();
  }

  async findPendingApprovals(
    userId: Types.ObjectId,
    requestType?: ApprovalRequestType,
  ): Promise<ApprovalInstanceDocument[]> {
    const criteria: Record<string, unknown> = {
      isCompleted: false,
      currentApproverIds: { $in: [userId] },
    };
    if (requestType) {
      criteria.requestType = requestType;
    }

    return this.instanceModel.find(criteria).sort({ updatedAt: -1 }).exec();
  }

  async findApprovalHistory(
    userId: Types.ObjectId,
    requestType?: ApprovalRequestType,
    limit?: number,
  ): Promise<ApprovalActionDocument[]> {
    const criteria: FilterQuery<ApprovalActionDocument> = {
      actorId: userId,
    };

    if (requestType) {
      criteria.requestType = requestType;
    }

    let query = this.actionModel.find(criteria).sort({ createdAt: -1 });

    if (limit && limit > 0) {
      query = query.limit(limit);
    }

    return query.exec();
  }

  async getActionHistory(
    requestType: ApprovalRequestType,
    requestId: string | Types.ObjectId,
  ): Promise<ApprovalActionDocument[]> {
    const requestIdStr =
      typeof requestId === "string" ? requestId : requestId.toString();

    // Handle both string and ObjectId requestId formats (for backward compatibility)
    let requestIdObj: Types.ObjectId;
    try {
      requestIdObj = new Types.ObjectId(requestIdStr);
    } catch (e) {
      requestIdObj = new Types.ObjectId("000000000000000000000000");
    }

    return this.actionModel
      .find({
        requestType,
        $or: [
          { requestId: requestIdObj },
          { requestId: requestIdStr }, // Support legacy string format
        ],
      })
      .sort({ createdAt: 1 })
      .exec();
  }

  private async ensureWorkflowDefinition(
    requestType: ApprovalRequestType,
  ): Promise<WorkflowDefinitionDocument> {
    let definition = await this.definitionModel.findOne({ requestType }).exec();

    if (!definition) {
      const defaultConfig = DEFAULT_WORKFLOW_DEFINITIONS.find(
        (config) => config.requestType === requestType,
      );
      if (!defaultConfig) {
        throw new NotFoundException(
          `No workflow definition configured for request type ${requestType}`,
        );
      }
      definition = new this.definitionModel(defaultConfig);
      await definition.save();
    }

    if (requestType === ApprovalRequestType.ATTENDANCE_REGULARIZATION) {
      const sortedSteps = [...definition.steps].sort(
        (a, b) => a.sequence - b.sequence,
      );
      const isLegacySingleAdminStep =
        sortedSteps.length === 1 &&
        sortedSteps[0].role === WorkflowRole.ADMIN_POOL &&
        sortedSteps[0].sequence === 1 &&
        sortedSteps[0].isOptional === false &&
        !sortedSteps[0].fallbackRole;

      if (isLegacySingleAdminStep) {
        const defaultConfig = DEFAULT_WORKFLOW_DEFINITIONS.find(
          (config) =>
            config.requestType ===
            ApprovalRequestType.ATTENDANCE_REGULARIZATION,
        );

        if (defaultConfig) {
          definition.steps = defaultConfig.steps as any;
          await definition.save();
        }
      }
    }

    if (!definition.steps.length) {
      throw new BadRequestException(
        `Workflow definition for ${requestType} has no steps configured`,
      );
    }

    return definition;
  }

  private computeInitialState(
    steps: WorkflowStepAssignment[],
  ): WorkflowTransitionResult {
    const firstStep = steps[0];
    const statusDescriptor = WorkflowStatusMapper.pendingForRole(
      firstStep.role,
      firstStep.approverName ?? undefined,
    );

    const approverIds = firstStep.approverId
      ? [firstStep.approverId]
      : ([] as Types.ObjectId[]);

    return {
      statusCode: statusDescriptor.code,
      statusLabel: statusDescriptor.label,
      currentApproverIds: approverIds,
      currentSequence: firstStep.sequence,
      completed: false,
      rejected: false,
      nextRole: firstStep.role,
    };
  }

  private buildRuntimeStep(
    assignment: WorkflowStepAssignment,
  ): ApprovalInstanceStep {
    const statusDescriptor = WorkflowStatusMapper.pendingForRole(
      assignment.role,
      assignment.approverName ?? undefined,
    );
    return {
      sequence: assignment.sequence,
      role: assignment.role,
      approverId: assignment.approverId ?? undefined,
      approverName: assignment.approverName ?? undefined,
      decision: WorkflowDecision.PENDING,
      decidedAt: null,
      decidedBy: null,
      statusCode: statusDescriptor.code,
    };
  }

  private verifyActorAssignment(
    step: ApprovalInstanceStep,
    actorId: Types.ObjectId,
    actorRole: WorkflowRole,
  ): boolean {
    if (actorRole === WorkflowRole.ADMIN_POOL) {
      return true;
    }
    if (!step.approverId) {
      return false;
    }
    return step.approverId.equals(actorId);
  }

  private async applyDecision(
    instance: ApprovalInstanceDocument,
    currentStep: ApprovalInstanceStep,
    decision: WorkflowDecision,
    actorName: string,
    actorRole: WorkflowRole,
    actorId: Types.ObjectId,
  ): Promise<WorkflowTransitionResult> {
    currentStep.decision = decision;
    currentStep.decidedAt = new Date();
    currentStep.decidedBy = actorId;
    currentStep.statusCode = WorkflowStatusMapper.decisionForRole(
      actorRole,
      decision,
      actorName,
    ).code;

    if (decision === WorkflowDecision.CANCELLED) {
      const descriptor = WorkflowStatusMapper.decisionForRole(
        actorRole,
        WorkflowDecision.CANCELLED,
        actorName,
      );
      return {
        statusCode: descriptor.code,
        statusLabel: descriptor.label,
        currentApproverIds: [],
        currentSequence: currentStep.sequence,
        completed: true,
        rejected: false,
      };
    }

    if (decision === WorkflowDecision.REJECTED) {
      const descriptor = WorkflowStatusMapper.decisionForRole(
        actorRole,
        WorkflowDecision.REJECTED,
        actorName,
      );
      return {
        statusCode: descriptor.code,
        statusLabel: descriptor.label,
        currentApproverIds: [],
        currentSequence: currentStep.sequence,
        completed: true,
        rejected: true,
      };
    }

    const stepsSorted = instance.steps.sort((a, b) => a.sequence - b.sequence);
    const currentIndex = stepsSorted.findIndex(
      (step) => step.sequence === currentStep.sequence,
    );

    if (
      decision === WorkflowDecision.APPROVED &&
      actorRole === WorkflowRole.ADMIN_POOL
    ) {
      // Mark remaining steps as skipped/overridden since admin approval is final
      const overriddenDescriptor = WorkflowStatusMapper.decisionForRole(
        WorkflowRole.ADMIN_POOL,
        WorkflowDecision.APPROVED,
        actorName,
      );

      stepsSorted.slice(currentIndex + 1).forEach((step) => {
        step.decision = WorkflowDecision.SKIPPED;
        step.decidedAt = new Date();
        step.decidedBy = actorId;
        step.statusCode = overriddenDescriptor.code;
      });

      return {
        statusCode: overriddenDescriptor.code,
        statusLabel: overriddenDescriptor.label,
        currentApproverIds: [],
        currentSequence: currentStep.sequence,
        completed: true,
        rejected: false,
      };
    }

    const nextStep = stepsSorted[currentIndex + 1];
    if (!nextStep) {
      const descriptor = WorkflowStatusMapper.decisionForRole(
        actorRole,
        WorkflowDecision.APPROVED,
        actorName,
      );
      return {
        statusCode: descriptor.code,
        statusLabel: descriptor.label,
        currentApproverIds: [],
        currentSequence: currentStep.sequence,
        completed: true,
        rejected: false,
      };
    }

    const descriptor = WorkflowStatusMapper.pendingForRole(
      nextStep.role,
      nextStep.approverName ?? undefined,
    );
    // Ensure approverId is properly converted to ObjectId if it exists
    // Handle both string and ObjectId cases to prevent null/undefined issues
    let nextApproverIds: Types.ObjectId[] = [];
    if (nextStep.approverId) {
      nextApproverIds = [
        nextStep.approverId instanceof Types.ObjectId
          ? nextStep.approverId
          : new Types.ObjectId(nextStep.approverId),
      ];
    }

    return {
      statusCode: descriptor.code,
      statusLabel: descriptor.label,
      currentApproverIds: nextApproverIds,
      currentSequence: nextStep.sequence,
      completed: false,
      rejected: false,
      nextRole: nextStep.role,
    };
  }

  private async resolveUserName(userId: Types.ObjectId): Promise<string> {
    const user = await this.userModel
      .findById(userId)
      .select("firstName lastName username email workEmail")
      .exec();
    if (!user) {
      return "";
    }
    const first = user.firstName ?? "";
    const last = user.lastName ?? "";
    const fullName = [first, last].filter(Boolean).join(" ").trim();
    const fallback = user.username || user.workEmail || user.email || "";
    return fullName || fallback;
  }
}
