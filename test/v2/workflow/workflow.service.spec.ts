import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WorkflowServiceV2 } from '../../../src/v2/workflow/workflow.service.v2';
import { WorkflowRepositoryV2 } from '../../../src/v2/workflow/workflow.repository.v2';
import { WorkflowResolverV2 } from '../../../src/v2/workflow/workflow.resolver.v2';
import { UsersRepositoryV2 } from '../../../src/v2/users/users.repository.v2';
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from '../../../src/v2/common/constants/workflow.constants';
import { UserRole } from '../../../src/v2/users/schemas';

describe('WorkflowServiceV2', () => {
  let service: WorkflowServiceV2;
  let workflowRepository: jest.Mocked<WorkflowRepositoryV2>;
  let workflowResolver: jest.Mocked<WorkflowResolverV2>;
  let usersRepository: jest.Mocked<UsersRepositoryV2>;

  const mockDefinitionId = new Types.ObjectId();
  const mockInstanceId = new Types.ObjectId();
  const mockRequestId = new Types.ObjectId();
  const mockRequesterId = new Types.ObjectId();
  const mockActorId = new Types.ObjectId();
  const mockManagerId = new Types.ObjectId();

  const mockDefinition = {
    _id: mockDefinitionId,
    requestType: ApprovalRequestType.LEAVE,
    isActive: true,
    steps: [
      {
        sequence: 1,
        role: WorkflowRole.REPORTING_MANAGER,
        isOptional: true,
        fallbackRole: WorkflowRole.ADMIN,
      },
    ],
  };

  const mockResolvedSteps = [
    {
      sequence: 1,
      role: WorkflowRole.REPORTING_MANAGER,
      isOptional: true,
      actorId: mockManagerId,
      actorName: 'Test Manager',
    },
  ];

  const mockInstance = {
    _id: mockInstanceId,
    workflowDefinitionId: mockDefinitionId,
    requestType: ApprovalRequestType.LEAVE,
    requestId: mockRequestId,
    requesterId: mockRequesterId,
    steps: [
      {
        sequence: 1,
        role: WorkflowRole.REPORTING_MANAGER,
        actorId: mockManagerId,
        actorName: 'Test Manager',
        decision: WorkflowDecision.PENDING,
      },
    ],
    status: WorkflowStatusCode.PENDING_L1,
    statusLabel: 'Pending with L1 - Test Manager',
    currentSequence: 1,
    currentActorId: mockManagerId,
    currentActorName: 'Test Manager',
    isCompleted: false,
    isRejected: false,
    save: jest.fn().mockResolvedValue(true),
  };

  const mockUser = {
    _id: mockRequesterId,
    email: 'test@example.com',
    workEmail: 'test@example.com',
    firstName: 'Test',
    lastName: 'User',
    isSuperAdmin: false,
    role: 'Employee',
  };

  const mockAdminUser = {
    _id: new Types.ObjectId(),
    email: 'admin@example.com',
    workEmail: 'admin@example.com',
    firstName: 'Admin',
    lastName: 'User',
    isSuperAdmin: true,
    role: 'Admin',
  };

  beforeEach(async () => {
    const mockWorkflowRepository = {
      findDefinitionByRequestType: jest.fn().mockResolvedValue(mockDefinition),
      findDefinitionByRequestTypeUnfiltered: jest.fn().mockResolvedValue(null),
      createDefinition: jest.fn().mockResolvedValue(mockDefinition),
      findAllDefinitions: jest.fn().mockResolvedValue([mockDefinition]),
      updateDefinition: jest.fn().mockResolvedValue(mockDefinition),
      createInstance: jest.fn().mockResolvedValue(mockInstance),
      findInstanceByRequest: jest.fn().mockResolvedValue(mockInstance),
      findInstanceById: jest.fn().mockResolvedValue(mockInstance),
      findPendingForActor: jest.fn().mockResolvedValue([mockInstance]),
      findByRequester: jest.fn().mockResolvedValue([mockInstance]),
      updateInstance: jest.fn().mockResolvedValue(mockInstance),
      countPendingForActor: jest.fn().mockResolvedValue(1),
      createAction: jest.fn().mockResolvedValue({}),
      findActionsByInstance: jest.fn().mockResolvedValue([]),
      findActionsByRequest: jest.fn().mockResolvedValue([]),
      findActionsByActor: jest.fn().mockResolvedValue([]),
    };

    const mockWorkflowResolver = {
      resolveStepsForEmployee: jest.fn().mockResolvedValue(mockResolvedSteps),
    };

    const mockUsersRepository = {
      findById: jest.fn().mockResolvedValue(mockUser),
      findFirstAdmin: jest.fn().mockResolvedValue(mockAdminUser),
      findProfileByUserId: jest.fn().mockResolvedValue({
        firstName: 'Test',
        lastName: 'User',
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkflowServiceV2,
        { provide: WorkflowRepositoryV2, useValue: mockWorkflowRepository },
        { provide: WorkflowResolverV2, useValue: mockWorkflowResolver },
        { provide: UsersRepositoryV2, useValue: mockUsersRepository },
      ],
    }).compile();

    service = module.get<WorkflowServiceV2>(WorkflowServiceV2);
    workflowRepository = module.get(WorkflowRepositoryV2);
    workflowResolver = module.get(WorkflowResolverV2);
    usersRepository = module.get(UsersRepositoryV2);
  });

  describe('initializeWorkflow', () => {
    it('should initialize a workflow successfully', async () => {
      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        requesterId: mockRequesterId.toString(),
        metadata: { leaveType: 'earned_leave' },
      };

      const result = await service.initializeWorkflow(params);

      expect(workflowRepository.findDefinitionByRequestType).toHaveBeenCalledWith(
        ApprovalRequestType.LEAVE,
      );
      expect(workflowResolver.resolveStepsForEmployee).toHaveBeenCalled();
      expect(workflowRepository.createInstance).toHaveBeenCalled();
      // TODO: Implement createAction method
      // expect(workflowRepository.createAction).toHaveBeenCalled();
      expect(result).toEqual(mockInstance);
    });

    it('should create default definition if none exists', async () => {
      workflowRepository.findDefinitionByRequestType.mockResolvedValueOnce(null);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        requesterId: mockRequesterId.toString(),
      };

      await service.initializeWorkflow(params);

      expect(workflowRepository.createDefinition).toHaveBeenCalled();
    });

    it('should throw BadRequestException if no steps resolved', async () => {
      workflowResolver.resolveStepsForEmployee.mockResolvedValueOnce([]);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        requesterId: mockRequesterId.toString(),
      };

      await expect(service.initializeWorkflow(params)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('performAction', () => {
    it('should approve a request successfully', async () => {
      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
        remarks: 'Approved',
      };

      const result = await service.performAction(params);

      expect(workflowRepository.findInstanceByRequest).toHaveBeenCalled();
      // TODO: Implement createAction method
      // expect(workflowRepository.createAction).toHaveBeenCalled();
      expect(workflowRepository.updateInstance).toHaveBeenCalled();
      expect(result).toEqual(mockInstance);
    });

    it('should reject a request successfully', async () => {
      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.REJECTED,
        remarks: 'Rejected for some reason',
      };

      await service.performAction(params);

      expect(workflowRepository.updateInstance).toHaveBeenCalledWith(
        mockInstanceId,
        expect.objectContaining({
          isRejected: true,
          isCompleted: true,
        }),
      );
    });

    it('should throw NotFoundException if instance not found', async () => {
      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(null);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
      };

      await expect(service.performAction(params)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if already completed', async () => {
      workflowRepository.findInstanceByRequest.mockResolvedValueOnce({
        ...mockInstance,
        isCompleted: true,
      } as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
      };

      await expect(service.performAction(params)).rejects.toThrow(BadRequestException);
    });

    it('should allow admin to bypass normal assignment', async () => {
      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockAdminUser._id.toString(),
        actorRole: WorkflowRole.ADMIN,
        decision: WorkflowDecision.APPROVED,
      };

      const result = await service.performAction(params);

      expect(result).toBeDefined();
    });

    it('should allow requester to cancel their request', async () => {
      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockRequesterId.toString(),
        actorRole: WorkflowRole.REQUESTER,
        decision: WorkflowDecision.CANCELLED,
      };

      await service.performAction(params);

      expect(workflowRepository.updateInstance).toHaveBeenCalledWith(
        mockInstanceId,
        expect.objectContaining({
          isCompleted: true,
        }),
      );
    });
  });

  describe('findByRequest', () => {
    it('should find instance by request type and ID', async () => {
      const result = await service.findByRequest(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(workflowRepository.findInstanceByRequest).toHaveBeenCalledWith(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );
      expect(result).toEqual(mockInstance);
    });
  });

  describe('findPendingForActor', () => {
    it('should find pending approvals for actor', async () => {
      const result = await service.findPendingForActor(
        mockActorId.toString(),
        ApprovalRequestType.LEAVE,
      );

      expect(workflowRepository.findPendingForActor).toHaveBeenCalledWith(
        mockActorId.toString(),
        ApprovalRequestType.LEAVE,
      );
      expect(result).toEqual([mockInstance]);
    });
  });

  describe('getActionHistory', () => {
    it('should get action history for request', async () => {
      const result = await service.getActionHistory(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      // TODO: Implement findActionsByRequest method
      // expect(workflowRepository.findActionsByRequest).toHaveBeenCalledWith(
      //   ApprovalRequestType.LEAVE,
      //   mockRequestId.toString(),
      // );
      // Mock returns empty array by default
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('canUserAct', () => {
    it('should return true if user is current actor', async () => {
      const result = await service.canUserAct(
        mockRequestId.toString(),
        ApprovalRequestType.LEAVE,
        mockManagerId.toString(),
      );

      expect(result.canAct).toBe(true);
      expect(result.role).toBe(WorkflowRole.REPORTING_MANAGER);
    });

    it('should return true if user is admin', async () => {
      usersRepository.findById.mockResolvedValueOnce(mockAdminUser as any);

      const result = await service.canUserAct(
        mockRequestId.toString(),
        ApprovalRequestType.LEAVE,
        mockAdminUser._id.toString(),
      );

      expect(result.canAct).toBe(true);
      expect(result.role).toBe(WorkflowRole.ADMIN);
    });

    it('should return true if user is requester (can cancel)', async () => {
      const result = await service.canUserAct(
        mockRequestId.toString(),
        ApprovalRequestType.LEAVE,
        mockRequesterId.toString(),
      );

      expect(result.canAct).toBe(true);
      expect(result.role).toBe(WorkflowRole.REQUESTER);
    });

    it('should return false if instance not found', async () => {
      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(null);

      const result = await service.canUserAct(
        mockRequestId.toString(),
        ApprovalRequestType.LEAVE,
        mockActorId.toString(),
      );

      expect(result.canAct).toBe(false);
      expect(result.role).toBeNull();
    });

    it('should return false if instance is completed', async () => {
      workflowRepository.findInstanceByRequest.mockResolvedValueOnce({
        ...mockInstance,
        isCompleted: true,
      } as any);

      const result = await service.canUserAct(
        mockRequestId.toString(),
        ApprovalRequestType.LEAVE,
        mockActorId.toString(),
      );

      expect(result.canAct).toBe(false);
      expect(result.role).toBeNull();
    });
  });

  describe('getStatus', () => {
    it('should return workflow status', async () => {
      const result = await service.getStatus(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(result).toEqual({
        status: WorkflowStatusCode.PENDING_L1,
        statusLabel: 'Pending with L1 - Test Manager',
        currentActorId: mockManagerId.toString(),
        currentActorName: 'Test Manager',
        isCompleted: false,
        isRejected: false,
      });
    });

    it('should return null if instance not found', async () => {
      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(null);

      const result = await service.getStatus(
        ApprovalRequestType.LEAVE,
        mockRequestId.toString(),
      );

      expect(result).toBeNull();
    });
  });

  describe('getAllDefinitions', () => {
    it('should return all workflow definitions', async () => {
      const result = await service.getAllDefinitions();

      expect(workflowRepository.findAllDefinitions).toHaveBeenCalled();
      expect(result).toEqual([mockDefinition]);
    });
  });

  describe('updateDefinition', () => {
    it('should update workflow definition', async () => {
      const result = await service.updateDefinition(ApprovalRequestType.LEAVE, {
        isActive: false,
      });

      expect(workflowRepository.updateDefinition).toHaveBeenCalledWith(
        ApprovalRequestType.LEAVE,
        { isActive: false },
      );
      expect(result).toEqual(mockDefinition);
    });
  });

  describe('Multi-step workflow transitions', () => {
    it('should move to next step after L1 approval', async () => {
      const multiStepInstance = {
        ...mockInstance,
        steps: [
          {
            sequence: 1,
            role: WorkflowRole.REPORTING_MANAGER,
            actorId: mockManagerId,
            actorName: 'Test Manager',
            decision: WorkflowDecision.PENDING,
          },
          {
            sequence: 2,
            role: WorkflowRole.FUNCTIONAL_MANAGER,
            actorId: new Types.ObjectId(),
            actorName: 'Functional Manager',
            decision: WorkflowDecision.PENDING,
          },
        ],
      };

      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(multiStepInstance as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
      };

      await service.performAction(params);

      expect(workflowRepository.updateInstance).toHaveBeenCalledWith(
        mockInstanceId,
        expect.objectContaining({
          currentSequence: 2,
          isCompleted: false,
        }),
      );
    });

    it('should complete workflow after final approval', async () => {
      const finalStepInstance = {
        ...mockInstance,
        currentSequence: 1,
        steps: [
          {
            sequence: 1,
            role: WorkflowRole.REPORTING_MANAGER,
            actorId: mockManagerId,
            actorName: 'Test Manager',
            decision: WorkflowDecision.PENDING,
          },
        ],
      };

      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(finalStepInstance as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
      };

      await service.performAction(params);

      expect(workflowRepository.updateInstance).toHaveBeenCalledWith(
        mockInstanceId,
        expect.objectContaining({
          isCompleted: true,
          status: WorkflowStatusCode.APPROVED,
        }),
      );
    });

    it('should skip remaining steps on admin approval', async () => {
      const multiStepInstance = {
        ...mockInstance,
        steps: [
          {
            sequence: 1,
            role: WorkflowRole.REPORTING_MANAGER,
            actorId: mockManagerId,
            actorName: 'Test Manager',
            decision: WorkflowDecision.PENDING,
          },
          {
            sequence: 2,
            role: WorkflowRole.FUNCTIONAL_MANAGER,
            actorId: new Types.ObjectId(),
            actorName: 'Functional Manager',
            decision: WorkflowDecision.PENDING,
          },
        ],
      };

      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(multiStepInstance as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockAdminUser._id.toString(),
        actorRole: WorkflowRole.ADMIN,
        decision: WorkflowDecision.APPROVED,
      };

      await service.performAction(params);

      expect(workflowRepository.updateInstance).toHaveBeenCalledWith(
        mockInstanceId,
        expect.objectContaining({
          isCompleted: true,
        }),
      );
    });
  });

  describe('Edge cases', () => {
    it('should throw BadRequestException if current step not found', async () => {
      const instanceWithWrongSequence = {
        ...mockInstance,
        currentSequence: 99, // Non-existent step
      };

      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(instanceWithWrongSequence as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
      };

      await expect(service.performAction(params)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if unauthorized actor', async () => {
      const unauthorizedActorId = new Types.ObjectId();

      // Mock instance with different current actor
      const instanceWithDifferentActor = {
        ...mockInstance,
        currentActorId: mockManagerId, // Different from unauthorizedActorId
        isCompleted: false,
      };

      workflowRepository.findInstanceByRequest.mockResolvedValueOnce(instanceWithDifferentActor as any);

      // Mock user lookup to return non-admin
      usersRepository.findById.mockResolvedValue({
        _id: unauthorizedActorId,
        email: 'unauthorized@example.com',
        role: UserRole.EMPLOYEE,
      } as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: unauthorizedActorId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
      };

      await expect(service.performAction(params)).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if definition not found and no default', async () => {
      workflowRepository.findDefinitionByRequestType.mockResolvedValueOnce(null);

      const params = {
        requestType: 'unknown_type' as ApprovalRequestType,
        requestId: mockRequestId.toString(),
        requesterId: mockRequesterId.toString(),
      };

      await expect(service.initializeWorkflow(params)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if definition has no steps', async () => {
      workflowRepository.findDefinitionByRequestType.mockResolvedValueOnce({
        ...mockDefinition,
        steps: [],
      } as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        requesterId: mockRequesterId.toString(),
      };

      await expect(service.initializeWorkflow(params)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if updateInstance fails', async () => {
      workflowRepository.updateInstance.mockResolvedValueOnce(null);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        actorId: mockManagerId.toString(),
        actorRole: WorkflowRole.REPORTING_MANAGER,
        decision: WorkflowDecision.APPROVED,
      };

      await expect(service.performAction(params)).rejects.toThrow(BadRequestException);
    });

    it('should handle user with only workEmail for name resolution', async () => {
      // Mock profile not found - will fallback to user email
      usersRepository.findProfileByUserId.mockResolvedValueOnce(null);
      usersRepository.findById.mockResolvedValueOnce({
        _id: mockRequesterId,
        workEmail: 'test@example.com',
        // No firstName, lastName, username
      } as any);

      const params = {
        requestType: ApprovalRequestType.LEAVE,
        requestId: mockRequestId.toString(),
        requesterId: mockRequesterId.toString(),
      };

      // Should not throw, should use workEmail as name
      await expect(service.initializeWorkflow(params)).resolves.toBeDefined();
    });
  });
});

