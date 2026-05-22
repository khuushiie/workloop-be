import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { WorkflowControllerV2 } from '../../../src/v2/workflow/workflow.controller.v2';
import { WorkflowServiceV2 } from '../../../src/v2/workflow/workflow.service.v2';
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from '../../../src/v2/common/constants/workflow.constants';
import { UserRole } from '../../../src/v2/users/schemas';
import { IAuthenticatedRequest } from '../../../src/v2/common/interfaces';

describe('WorkflowControllerV2', () => {
  let controller: WorkflowControllerV2;
  let service: jest.Mocked<WorkflowServiceV2>;

  const mockInstanceId = new Types.ObjectId();
  const mockRequestId = new Types.ObjectId();
  const mockRequesterId = new Types.ObjectId();
  const mockActorId = new Types.ObjectId();

  const mockInstance = {
    _id: mockInstanceId,
    requestType: ApprovalRequestType.LEAVE,
    requestId: mockRequestId,
    requesterId: mockRequesterId,
    steps: [
      {
        sequence: 1,
        role: WorkflowRole.REPORTING_MANAGER,
        actorId: mockActorId,
        actorName: 'Test Manager',
        decision: WorkflowDecision.PENDING,
      },
    ],
    status: WorkflowStatusCode.PENDING_L1,
    statusLabel: 'Pending with L1',
    currentSequence: 1,
    currentActorId: mockActorId,
    currentActorName: 'Test Manager',
    isCompleted: false,
    isRejected: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockAction = {
    _id: new Types.ObjectId(),
    approvalInstanceId: mockInstanceId,
    requestType: ApprovalRequestType.LEAVE,
    requestId: mockRequestId,
    stepSequence: 1,
    actorRole: WorkflowRole.REPORTING_MANAGER,
    actorId: mockActorId,
    actorName: 'Test Manager',
    decision: WorkflowDecision.APPROVED,
    statusAfter: WorkflowStatusCode.APPROVED,
    createdAt: new Date(),
  };

  const mockDefinition = {
    _id: new Types.ObjectId(),
    requestType: ApprovalRequestType.LEAVE,
    isActive: true,
    steps: [
      { sequence: 1, role: WorkflowRole.REPORTING_MANAGER, isOptional: true },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockReq: IAuthenticatedRequest = {
    user: {
      sub: mockActorId.toString(),
      email: 'test@example.com',
      role: UserRole.EMPLOYEE,
    },
  };

  beforeEach(async () => {
    const mockService = {
      findPendingForActor: jest.fn().mockResolvedValue([mockInstance]),
      findByRequest: jest.fn().mockResolvedValue(mockInstance),
      getStatus: jest.fn().mockResolvedValue({
        status: WorkflowStatusCode.PENDING_L1,
        statusLabel: 'Pending with L1',
        currentActorId: mockActorId.toString(),
        currentActorName: 'Test Manager',
        isCompleted: false,
        isRejected: false,
      }),
      getActionHistory: jest.fn().mockResolvedValue([mockAction]),
      performAction: jest.fn().mockResolvedValue(mockInstance),
      canUserAct: jest.fn().mockResolvedValue({
        canAct: true,
        role: WorkflowRole.REPORTING_MANAGER,
      }),
      getAllDefinitions: jest.fn().mockResolvedValue([mockDefinition]),
      updateDefinition: jest.fn().mockResolvedValue(mockDefinition),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WorkflowControllerV2],
      providers: [{ provide: WorkflowServiceV2, useValue: mockService }],
    }).compile();

    controller = module.get<WorkflowControllerV2>(WorkflowControllerV2);
    service = module.get(WorkflowServiceV2);
  });

  describe('getPendingApprovals', () => {
    it('should return pending approvals for current user', async () => {
      const result = await controller.getPendingApprovals(mockReq, {});

      expect(service.findPendingForActor).toHaveBeenCalledWith(
        mockActorId.toString(),
        undefined,
      );
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });

    it('should filter by request type if provided', async () => {
      const result = await controller.getPendingApprovals(mockReq, {
        requestType: ApprovalRequestType.LEAVE,
      });

      expect(service.findPendingForActor).toHaveBeenCalledWith(
        mockActorId.toString(),
        ApprovalRequestType.LEAVE,
      );
      expect(result.success).toBe(true);
    });
  });

  describe('getApprovalInstance', () => {
    it('should return approval instance details', async () => {
      const result = await controller.getApprovalInstance(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(service.findByRequest).toHaveBeenCalledWith(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should return null if instance not found', async () => {
      service.findByRequest.mockResolvedValueOnce(null);

      const result = await controller.getApprovalInstance(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });
  });

  describe('getStatus', () => {
    it('should return workflow status', async () => {
      const result = await controller.getStatus(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(service.getStatus).toHaveBeenCalledWith(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );
      expect(result.success).toBe(true);
      expect(result.data?.status).toBe(WorkflowStatusCode.PENDING_L1);
    });

    it('should return null if no workflow found', async () => {
      service.getStatus.mockResolvedValueOnce(null);

      const result = await controller.getStatus(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });
  });

  describe('getActionHistory', () => {
    it('should return action history', async () => {
      const result = await controller.getActionHistory(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(service.getActionHistory).toHaveBeenCalledWith(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('performAction', () => {
    it('should approve request successfully', async () => {
      const result = await controller.performAction(
        mockReq,
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
        { decision: WorkflowDecision.APPROVED, remarks: 'Approved' },
      );

      expect(service.canUserAct).toHaveBeenCalled();
      expect(service.performAction).toHaveBeenCalledWith({
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockActorId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
        remarks: 'Approved',
      });
      expect(result.success).toBe(true);
    });

    it('should reject request successfully', async () => {
      const result = await controller.performAction(
        mockReq,
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
        { decision: WorkflowDecision.REJECTED, remarks: 'Rejected' },
      );

      expect(result.success).toBe(true);
    });

    it('should cancel request successfully', async () => {
      service.canUserAct.mockResolvedValueOnce({
        canAct: true,
        role: WorkflowRole.REQUESTER,
      });

      const result = await controller.performAction(
        mockReq,
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
        { decision: WorkflowDecision.CANCELLED },
      );

      expect(result.success).toBe(true);
    });

    it('should return error for invalid decision', async () => {
      const result = await controller.performAction(
        mockReq,
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
        { decision: WorkflowDecision.PENDING }, // Invalid for action
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid decision');
    });

    it('should return error if user not authorized', async () => {
      service.canUserAct.mockResolvedValueOnce({ canAct: false, role: null });

      const result = await controller.performAction(
        mockReq,
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
        { decision: WorkflowDecision.APPROVED },
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not authorized');
    });
  });

  describe('canAct', () => {
    it('should return authorization status', async () => {
      const result = await controller.canAct(
        mockReq,
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(service.canUserAct).toHaveBeenCalledWith(
        mockRequestId.toString(),
        ApprovalRequestType.LEAVE,
        mockActorId.toString(),
      );
      expect(result.success).toBe(true);
      expect(result.data?.canAct).toBe(true);
      expect(result.data?.role).toBe(WorkflowRole.REPORTING_MANAGER);
    });
  });

  describe('getDefinitions', () => {
    it('should return all workflow definitions', async () => {
      const result = await controller.getDefinitions();

      expect(service.getAllDefinitions).toHaveBeenCalled();
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('updateDefinition', () => {
    it('should update workflow definition', async () => {
      const result = await controller.updateDefinition(
        ApprovalRequestType.LEAVE,
        { isActive: false },
      );

      expect(service.updateDefinition).toHaveBeenCalledWith(
        ApprovalRequestType.LEAVE,
        { isActive: false },
      );
      expect(result.success).toBe(true);
    });

    it('should return error if definition not found', async () => {
      service.updateDefinition.mockResolvedValueOnce(null);

      const result = await controller.updateDefinition(
        ApprovalRequestType.LEAVE,
        { isActive: false },
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });
});



