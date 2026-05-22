import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { Types } from "mongoose";
import { LeaveService } from "../../src/leave/leave.service";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
  WorkflowStatusDisplayMap,
} from "../../src/common/enum/workflow.enum";
import {
  InitializeWorkflowParams,
  PerformWorkflowActionParams,
} from "../../src/workflow/interfaces/workflow.types";
import { WorkflowStatusMapper } from "../../src/workflow/workflow-status.mapper";

type FakeUser = {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  username?: string;
  email?: string;
  workEmail?: string;
  department?: string;
  reportingManager?: Types.ObjectId | null;
  functionalManager?: Types.ObjectId | null;
};

type FlowConfig = {
  reportingManagerId?: Types.ObjectId | null;
  functionalManagerId?: Types.ObjectId | null;
  adminId: Types.ObjectId;
};

type FlowMap = Record<string, FlowConfig>;

interface FakeWorkflowStep {
  sequence: number;
  role: WorkflowRole;
  approverId?: Types.ObjectId | null;
  approverName?: string | null;
  decision: WorkflowDecision;
  decidedAt: Date | null;
  decidedBy: Types.ObjectId | null;
  statusCode: WorkflowStatusCode;
}

interface FakeWorkflowInstance {
  workflowDefinitionId: Types.ObjectId;
  requestType: ApprovalRequestType;
  requestId: string | Types.ObjectId;
  employeeId: Types.ObjectId;
  steps: FakeWorkflowStep[];
  currentStatus: WorkflowStatusCode;
  currentStatusLabel: string;
  currentSequence: number;
  currentApproverIds: Types.ObjectId[];
  metadata: Record<string, unknown>;
  isCompleted: boolean;
  isRejected: boolean;
  lastActionAt?: Date;
  completedAt?: Date;
}

class FakeWorkflowService {
  private readonly instances = new Map<string, FakeWorkflowInstance>();

  constructor(
    private readonly flows: FlowMap,
    private readonly users: Record<string, FakeUser>,
  ) {}

  async initializeInstance(
    params: InitializeWorkflowParams,
  ): Promise<FakeWorkflowInstance> {
    const employeeHex = params.employeeId.toHexString();
    const flow = this.flows[employeeHex];

    if (!flow) {
      throw new Error(`No workflow configured for employee ${employeeHex}`);
    }

    const steps: FakeWorkflowStep[] = [];
    let sequence = 1;

    if (flow.reportingManagerId) {
      steps.push(
        this.createStep(
          sequence++,
          WorkflowRole.REPORTING_MANAGER,
          flow.reportingManagerId,
        ),
      );
    }

    if (
      flow.functionalManagerId &&
      (!flow.reportingManagerId ||
        flow.functionalManagerId.toHexString() !==
          flow.reportingManagerId.toHexString())
    ) {
      steps.push(
        this.createStep(
          sequence++,
          WorkflowRole.FUNCTIONAL_MANAGER,
          flow.functionalManagerId,
        ),
      );
    }

    steps.push(
      this.createStep(sequence++, WorkflowRole.ADMIN_POOL, flow.adminId),
    );

    const firstStep = steps[0];
    const descriptor = WorkflowStatusMapper.pendingForRole(
      firstStep.role,
      firstStep.approverName ?? undefined,
    );

    const instance: FakeWorkflowInstance = {
      workflowDefinitionId: new Types.ObjectId(),
      requestType: params.requestType,
      requestId: params.requestId as string,
      employeeId: params.employeeId,
      steps,
      currentStatus: descriptor.code,
      currentStatusLabel: descriptor.label,
      currentSequence: firstStep.sequence,
      currentApproverIds: firstStep.approverId
        ? [firstStep.approverId]
        : ([] as Types.ObjectId[]),
      metadata: params.metadata ?? {},
      isCompleted: false,
      isRejected: false,
    };

    this.instances.set(params.requestId as string, instance);
    return instance;
  }

  async performAction(
    params: PerformWorkflowActionParams,
  ): Promise<FakeWorkflowInstance> {
    const instance = this.instances.get(params.requestId as string);
    if (!instance) {
      throw new Error(
        `Workflow instance not found for ${params.requestType}:${params.requestId}`,
      );
    }

    const now = new Date();
    const actorName = this.getUserName(params.actorId);

    if (params.decision === WorkflowDecision.APPROVED) {
      if (params.actorRole === WorkflowRole.ADMIN_POOL) {
        const adminStep = instance.steps.find(
          (step) => step.role === WorkflowRole.ADMIN_POOL,
        );
        const descriptor = WorkflowStatusMapper.decisionForRole(
          WorkflowRole.ADMIN_POOL,
          WorkflowDecision.APPROVED,
          actorName,
        );

        instance.steps.forEach((step) => {
          if (step.role === WorkflowRole.ADMIN_POOL) {
            step.decision = WorkflowDecision.APPROVED;
            step.decidedAt = now;
            step.decidedBy = params.actorId;
            step.statusCode = descriptor.code;
          } else if (step.decision === WorkflowDecision.PENDING) {
            step.decision = WorkflowDecision.SKIPPED;
            step.decidedAt = now;
            step.decidedBy = params.actorId;
            step.statusCode = descriptor.code;
          }
        });

        instance.currentStatus = descriptor.code;
        instance.currentStatusLabel = descriptor.label;
        instance.currentApproverIds = [];
        instance.currentSequence =
          adminStep?.sequence ?? instance.currentSequence;
        instance.isCompleted = true;
        instance.isRejected = false;
        instance.lastActionAt = now;
        instance.completedAt = now;
        return instance;
      }

      const currentStep = instance.steps.find(
        (step) => step.sequence === instance.currentSequence,
      );

      if (!currentStep) {
        throw new Error("Current workflow step could not be found");
      }

      currentStep.decision = WorkflowDecision.APPROVED;
      currentStep.decidedAt = now;
      currentStep.decidedBy = params.actorId;
      currentStep.statusCode = WorkflowStatusMapper.decisionForRole(
        currentStep.role,
        WorkflowDecision.APPROVED,
        currentStep.approverName ?? actorName,
      ).code;

      const nextStep = instance.steps
        .filter((step) => step.sequence > currentStep.sequence)
        .find((step) => step.decision === WorkflowDecision.PENDING);

      if (nextStep) {
        const pendingDescriptor = WorkflowStatusMapper.pendingForRole(
          nextStep.role,
          nextStep.approverName ?? undefined,
        );
        instance.currentSequence = nextStep.sequence;
        instance.currentApproverIds = nextStep.approverId
          ? [nextStep.approverId]
          : [];
        instance.currentStatus = pendingDescriptor.code;
        instance.currentStatusLabel = pendingDescriptor.label;
        instance.isCompleted = false;
        instance.isRejected = false;
      } else {
        const finalDescriptor = WorkflowStatusMapper.decisionForRole(
          currentStep.role,
          WorkflowDecision.APPROVED,
          currentStep.approverName ?? actorName,
        );
        instance.currentStatus = finalDescriptor.code;
        instance.currentStatusLabel = finalDescriptor.label;
        instance.currentApproverIds = [];
        instance.isCompleted = true;
        instance.isRejected = false;
        instance.completedAt = now;
      }

      instance.lastActionAt = now;
      return instance;
    }

    throw new Error(
      `FakeWorkflowService does not support decision ${params.decision} in tests`,
    );
  }

  async findInstance(
    _requestType: ApprovalRequestType,
    requestId: string,
  ): Promise<FakeWorkflowInstance | null> {
    return this.instances.get(requestId) ?? null;
  }

  private createStep(
    sequence: number,
    role: WorkflowRole,
    approverId?: Types.ObjectId | null,
  ): FakeWorkflowStep {
    const approverName = approverId ? this.getUserName(approverId) : undefined;
    const descriptor = WorkflowStatusMapper.pendingForRole(
      role,
      approverName ?? undefined,
    );
    return {
      sequence,
      role,
      approverId: approverId ?? null,
      approverName: approverName ?? null,
      decision: WorkflowDecision.PENDING,
      decidedAt: null,
      decidedBy: null,
      statusCode: descriptor.code,
    };
  }

  private getUserName(id: Types.ObjectId): string {
    const user = this.users[id.toHexString()];
    if (!user) {
      return "Unknown";
    }
    const first = user.firstName ?? "";
    const last = user.lastName ?? "";
    const fullName = [first, last].filter(Boolean).join(" ").trim();
    return (
      fullName || user.username || user.workEmail || user.email || "Unknown"
    );
  }
}

class MockLeaveRequestDocument {
  _id: Types.ObjectId;
  id: string;
  toObject: () => any;

  constructor(
    private readonly store: Map<string, MockLeaveRequestDocument>,
    data: Record<string, any>,
  ) {
    this._id = data._id ? new Types.ObjectId(data._id) : new Types.ObjectId();
    Object.assign(this, data);
    this.id = this._id.toHexString();
    this.toObject = () => ({ ...this, _id: this._id });
  }

  async save(): Promise<this> {
    this.store.set(this._id.toHexString(), this);
    return this;
  }
}

function toHex(id: Types.ObjectId | string | null | undefined): string {
  if (!id) {
    return "";
  }
  if (id instanceof Types.ObjectId) {
    return id.toHexString();
  }
  return id;
}

function buildLeaveServiceTestContext(
  users: Record<string, FakeUser>,
  flows: FlowMap,
) {
  const leaveStore = new Map<string, MockLeaveRequestDocument>();

  const leaveRequestModel: any = function (
    this: any,
    data: Record<string, any>,
  ) {
    return new MockLeaveRequestDocument(leaveStore, data);
  };
  leaveRequestModel.find = () => ({
    exec: () => Promise.resolve([]),
  });
  leaveRequestModel.findOne = () => ({
    sort: () => ({
      exec: () => Promise.resolve(null),
    }),
  });
  leaveRequestModel.findById = (id: string) => ({
    exec: () => Promise.resolve(leaveStore.get(id) ?? null),
  });

  const leaveCreditModel: any = {
    find: () => ({
      exec: () => Promise.resolve([]),
    }),
  };

  const leaveAuditModel: any = function (data: Record<string, any>) {
    return {
      ...data,
      save: () => Promise.resolve(undefined),
    };
  };

  const userModel: any = {
    findById: (id: any) => ({
      exec: () => Promise.resolve(users[toHex(id)] ?? null),
    }),
  };

  const featureFlagModel: any = {
    findOne: () => ({
      exec: () => Promise.resolve({ enabled: true }),
    }),
  };

  const holidayService = {
    findAll: async () => [],
  };

  const templateMailerService = {
    sendLeaveApplyEmail: async () => undefined,
    sendLeaveApproveEmail: async () => undefined,
    sendLeaveRejectedEmail: async () => undefined,
  };

  const usersRepository = {
    findById: async (id: any) => users[toHex(id)] ?? null,
  };

  const holidayModel = {
    find: () => ({
      exec: () => Promise.resolve([]),
    }),
  };

  const leaveValidationService = {
    assertValidLeaveType: async (type: string) => type ?? "wfh",
    isFeatureEnabled: async () => false,
  };

  const filtersService = {
    getActiveCodes: async () => [],
  };

  const workflowService = new FakeWorkflowService(flows, users);

  const leaveService = new LeaveService(
    leaveRequestModel,
    leaveCreditModel,
    leaveAuditModel,
    userModel,
    featureFlagModel,
    holidayService as any,
    templateMailerService as any,
    usersRepository as any,
    holidayModel as any,
    leaveValidationService as any,
    filtersService as any,
    workflowService as any,
  );

  return {
    leaveService,
    workflowService,
    leaveRequestModel,
    templateMailerService,
    usersRepository,
    leaveStore,
  };
}

describe("LeaveService multi-level workflow integration", () => {
  const originalHrEmail = process.env.HR_EMAIL;

  beforeAll(() => {
    process.env.HR_EMAIL = "hr@example.com";
  });

  afterAll(() => {
    process.env.HR_EMAIL = originalHrEmail;
  });

  it("progresses through reporting and functional approvals to completion", async () => {
    const employeeId = new Types.ObjectId();
    const reportingManagerId = new Types.ObjectId();
    const functionalManagerId = new Types.ObjectId();
    const adminId = new Types.ObjectId();

    const users: Record<string, FakeUser> = {
      [employeeId.toHexString()]: {
        _id: employeeId,
        firstName: "Emma",
        lastName: "Employee",
        email: "emma@example.com",
        department: "Engineering",
        reportingManager: reportingManagerId,
        functionalManager: functionalManagerId,
      },
      [reportingManagerId.toHexString()]: {
        _id: reportingManagerId,
        firstName: "Ryan",
        lastName: "Reporter",
        email: "ryan@example.com",
      },
      [functionalManagerId.toHexString()]: {
        _id: functionalManagerId,
        firstName: "Fran",
        lastName: "Functional",
        email: "fran@example.com",
      },
      [adminId.toHexString()]: {
        _id: adminId,
        firstName: "Ada",
        lastName: "Admin",
        email: "ada@example.com",
      },
    };

    const flows: FlowMap = {
      [employeeId.toHexString()]: {
        reportingManagerId,
        functionalManagerId,
        adminId,
      },
    };

    const { leaveService, workflowService } = buildLeaveServiceTestContext(
      users,
      flows,
    );

    const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const dateStr = future.toISOString().split("T")[0];

    const created = await leaveService.createLeaveRequest({
      userId: employeeId.toHexString(),
      leaveType: "wfh",
      startDate: dateStr,
      endDate: dateStr,
      days: 1,
      reason: "family event",
      isHalfDay: false,
    } as any);

    expect(created.status).toBe(WorkflowStatusCode.PENDING_L1);
    expect(created.currentApproverId).toBe(reportingManagerId.toHexString());

    const afterReporting = await leaveService.performWorkflowAction(
      created.id,
      reportingManagerId.toHexString(),
      WorkflowRole.REPORTING_MANAGER,
      WorkflowDecision.APPROVED,
    );

    expect(afterReporting.status).toBe(WorkflowStatusCode.PENDING_L2);
    expect(afterReporting.currentApproverId).toBe(
      functionalManagerId.toHexString(),
    );

    const afterFunctional = await leaveService.performWorkflowAction(
      created.id,
      functionalManagerId.toHexString(),
      WorkflowRole.FUNCTIONAL_MANAGER,
      WorkflowDecision.APPROVED,
    );

    // After L2 approval, workflow is complete (no admin step in normal flow)
    expect(afterFunctional.status).toBe(WorkflowStatusCode.APPROVED);
    expect(afterFunctional.currentApproverId).toBeUndefined();
    expect(afterFunctional.statusLabel).toContain(
      WorkflowStatusDisplayMap[WorkflowStatusCode.APPROVED],
    );

    const instance = await workflowService.findInstance(
      ApprovalRequestType.LEAVE,
      created.id,
    );
    expect(instance?.isCompleted).toBe(true);
  });

  it("allows admin override to complete the workflow immediately", async () => {
    const employeeId = new Types.ObjectId();
    const reportingManagerId = new Types.ObjectId();
    const functionalManagerId = new Types.ObjectId();
    const adminId = new Types.ObjectId();

    const users: Record<string, FakeUser> = {
      [employeeId.toHexString()]: {
        _id: employeeId,
        firstName: "Lila",
        lastName: "Leave",
        email: "lila@example.com",
        department: "Design",
        reportingManager: reportingManagerId,
        functionalManager: functionalManagerId,
      },
      [reportingManagerId.toHexString()]: {
        _id: reportingManagerId,
        firstName: "Mike",
        lastName: "Manager",
        email: "mike@example.com",
      },
      [functionalManagerId.toHexString()]: {
        _id: functionalManagerId,
        firstName: "Fay",
        lastName: "Functional",
        email: "fay@example.com",
      },
      [adminId.toHexString()]: {
        _id: adminId,
        firstName: "Ari",
        lastName: "Admin",
        email: "ari@example.com",
      },
    };

    const flows: FlowMap = {
      [employeeId.toHexString()]: {
        reportingManagerId,
        functionalManagerId,
        adminId,
      },
    };

    const { leaveService, workflowService } = buildLeaveServiceTestContext(
      users,
      flows,
    );

    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const dateStr = future.toISOString().split("T")[0];

    const created = await leaveService.createLeaveRequest({
      userId: employeeId.toHexString(),
      leaveType: "wfh",
      startDate: dateStr,
      endDate: dateStr,
      days: 1,
      reason: "medical appointment",
      isHalfDay: false,
    } as any);

    const adminApproved = await leaveService.performWorkflowAction(
      created.id,
      adminId.toHexString(),
      WorkflowRole.ADMIN_POOL,
      WorkflowDecision.APPROVED,
    );

    expect(adminApproved.status).toBe(WorkflowStatusCode.APPROVED_ADMIN);
    expect(adminApproved.currentApproverId).toBeUndefined();

    const instance = await workflowService.findInstance(
      ApprovalRequestType.LEAVE,
      created.id,
    );

    expect(instance?.currentApproverIds).toHaveLength(0);
    const nonAdminSteps =
      instance?.steps.filter((step) => step.role !== WorkflowRole.ADMIN_POOL) ??
      [];
    expect(
      nonAdminSteps.every(
        (step) =>
          step.decision === WorkflowDecision.APPROVED ||
          step.decision === WorkflowDecision.SKIPPED,
      ),
    ).toBe(true);
  });

  it("skips the functional manager step when both manager roles resolve to the same approver", async () => {
    const employeeId = new Types.ObjectId();
    const dualManagerId = new Types.ObjectId();
    const adminId = new Types.ObjectId();

    const users: Record<string, FakeUser> = {
      [employeeId.toHexString()]: {
        _id: employeeId,
        firstName: "Nina",
        lastName: "Newhire",
        email: "nina@example.com",
        department: "QA",
        reportingManager: dualManagerId,
        functionalManager: dualManagerId,
      },
      [dualManagerId.toHexString()]: {
        _id: dualManagerId,
        firstName: "Sam",
        lastName: "Supervisor",
        email: "sam@example.com",
      },
      [adminId.toHexString()]: {
        _id: adminId,
        firstName: "Alex",
        lastName: "Admin",
        email: "alex@example.com",
      },
    };

    const flows: FlowMap = {
      [employeeId.toHexString()]: {
        reportingManagerId: dualManagerId,
        functionalManagerId: dualManagerId,
        adminId,
      },
    };

    const { leaveService, workflowService } = buildLeaveServiceTestContext(
      users,
      flows,
    );

    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const dateStr = future.toISOString().split("T")[0];

    const created = await leaveService.createLeaveRequest({
      userId: employeeId.toHexString(),
      leaveType: "wfh",
      startDate: dateStr,
      endDate: dateStr,
      days: 1,
      reason: "onboarding errands",
      isHalfDay: false,
    } as any);

    const instance = await workflowService.findInstance(
      ApprovalRequestType.LEAVE,
      created.id,
    );
    expect(instance?.steps.map((step) => step.role)).toEqual([
      WorkflowRole.REPORTING_MANAGER,
      WorkflowRole.ADMIN_POOL,
    ]);

    const afterManager = await leaveService.performWorkflowAction(
      created.id,
      dualManagerId.toHexString(),
      WorkflowRole.REPORTING_MANAGER,
      WorkflowDecision.APPROVED,
    );

    expect(afterManager.status).toBe(WorkflowStatusCode.PENDING_ADMIN);
    expect(afterManager.currentApproverId).toBe(adminId.toHexString());
  });
});
