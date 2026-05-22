import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { ConflictException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { LeaveServiceV2 } from '../../../src/v2/leave/leave.service.v2';
import { LeaveRepositoryV2 } from '../../../src/v2/leave/leave.repository.v2';
import { WorkflowServiceV2 } from '../../../src/v2/workflow/workflow.service.v2';
import { WorkflowRepositoryV2 } from '../../../src/v2/workflow/workflow.repository.v2';
import { FeatureFlagsServiceV2 } from '../../../src/v2/feature-flags/feature-flags.service.v2';
import { UsersRepositoryV2 } from '../../../src/v2/users/users.repository.v2';
import { MasterConfigServiceV2 } from '../../../src/v2/master-config/master-config.service.v2';
import { HolidayRepositoryV2 } from '../../../src/v2/holiday/holiday.repository.v2';
import { WorkflowStatusCode, WorkflowDecision } from '../../../src/v2/common/constants';
import { UserRole } from '../../../src/v2/users/schemas';

describe('LeaveServiceV2', () => {
  let service: LeaveServiceV2;
  let leaveRepository: jest.Mocked<LeaveRepositoryV2>;
  let workflowService: jest.Mocked<WorkflowServiceV2>;
  let featureFlagsService: jest.Mocked<FeatureFlagsServiceV2>;
  let usersRepository: jest.Mocked<UsersRepositoryV2>;

  const mockUserId = new Types.ObjectId().toString();
  const mockLeaveTypeId = new Types.ObjectId().toString();
  const mockRequestId = new Types.ObjectId().toString();
  const mockManagerId = new Types.ObjectId().toString();

  const mockUser = {
    sub: mockUserId,
    workEmail: 'test@example.com',
    role: UserRole.EMPLOYEE,
    organizationId: '507f1f77bcf86cd799439099',
  };

  const mockAdminUser = {
    sub: mockUserId,
    workEmail: 'admin@example.com',
    role: UserRole.ADMIN,
    organizationId: '507f1f77bcf86cd799439099',
  };

  const mockLeaveRequest = {
    _id: new Types.ObjectId(mockRequestId),
    userId: new Types.ObjectId(mockUserId),
    leaveType: new Types.ObjectId(mockLeaveTypeId),
    startDate: new Date('2026-01-25'),
    endDate: new Date('2026-01-27'),
    days: 3,
    reason: 'Vacation',
    isHalfDay: false,
    status: WorkflowStatusCode.PENDING_L1,
    balanceDeducted: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaveServiceV2,
        {
          provide: LeaveRepositoryV2,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            findByIdWithPopulate: jest.fn(),
            findLeaveRequests: jest.fn(),
            findOverlappingLeaves: jest.fn(),
            findPendingForActor: jest.fn(),
            updateApprovalInstance: jest.fn(),
            deleteById: jest.fn(),
            updateById: jest.fn(),
            createCredit: jest.fn(),
            createDebit: jest.fn(),
            createTransaction: jest.fn(),
            getLeaveBalance: jest.fn(),
            getPendingDays: jest.fn(),
            debitExistsForRequest: jest.fn(),
            findMany: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: WorkflowServiceV2,
          useValue: {
            initializeWorkflow: jest.fn(),
            performAction: jest.fn(),
          },
        },
        {
          provide: WorkflowRepositoryV2,
          useValue: {
            findActionsByRequest: jest.fn(),
            createAction: jest.fn(),
          },
        },
        {
          provide: FeatureFlagsServiceV2,
          useValue: {
            isEnabled: jest.fn(),
          },
        },
        {
          provide: UsersRepositoryV2,
          useValue: {
            findDirectReportees: jest.fn().mockResolvedValue([]),
            findReporteeObjectIds: jest.fn().mockResolvedValue([]),
            findProfilesByUserIds: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: MasterConfigServiceV2,
          useValue: {
            findConfigByCode: jest.fn(),
            findById: jest.fn().mockResolvedValue({ displayName: 'Test Leave', filterCode: 'TL' }),
          },
        },
        {
          provide: HolidayRepositoryV2,
          useValue: {
            findHolidaysByDateRange: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compile();

    service = module.get<LeaveServiceV2>(LeaveServiceV2);
    leaveRepository = module.get(LeaveRepositoryV2);
    workflowService = module.get(WorkflowServiceV2);
    featureFlagsService = module.get(FeatureFlagsServiceV2);
    usersRepository = module.get(UsersRepositoryV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createLeaveRequest', () => {
    const createDto = {
      leaveType: mockLeaveTypeId,
      startDate: new Date('2026-01-25'),
      endDate: new Date('2026-01-27'),
      days: 3,
      reason: 'Vacation',
    };

    it('should create leave request with workflow enabled', async () => {
      featureFlagsService.isEnabled.mockResolvedValue(true);
      leaveRepository.findOverlappingLeaves.mockResolvedValue([]);
      leaveRepository.getLeaveBalance.mockResolvedValue({ available: 10, used: 0, credited: 10, pending: 0 });
      leaveRepository.getPendingDays.mockResolvedValue(0);
      leaveRepository.create.mockResolvedValue(mockLeaveRequest as any);
      workflowService.initializeWorkflow.mockResolvedValue({
        _id: new Types.ObjectId(),
        status: WorkflowStatusCode.PENDING_L1,
        statusLabel: 'Pending with L1',
        currentActorId: new Types.ObjectId(mockManagerId),
        currentActorName: 'Manager',
      } as any);
      leaveRepository.updateApprovalInstance.mockResolvedValue(mockLeaveRequest as any);
      leaveRepository.findByIdWithPopulate.mockResolvedValue(mockLeaveRequest as any);

      const result = await service.createLeaveRequest(createDto, mockUser);

      expect(result.id).toBe(mockRequestId);
      expect(workflowService.initializeWorkflow).toHaveBeenCalled();
    });

    it('should create leave request with workflow disabled', async () => {
      const createdLeave = {
        ...mockLeaveRequest,
        _id: new Types.ObjectId(mockRequestId),
        status: WorkflowStatusCode.PENDING_ADMIN,
      };
      
      featureFlagsService.isEnabled.mockResolvedValue(false);
      leaveRepository.findOverlappingLeaves.mockResolvedValue([]);
      leaveRepository.getLeaveBalance.mockResolvedValue({ available: 10, used: 0, credited: 10, pending: 0 });
      leaveRepository.getPendingDays.mockResolvedValue(0);
      leaveRepository.create.mockResolvedValue(createdLeave as any);
      workflowService.initializeWorkflow.mockResolvedValue({
        _id: new Types.ObjectId(),
        status: WorkflowStatusCode.PENDING_ADMIN,
        statusLabel: 'Pending with Admin',
      } as any);
      leaveRepository.updateApprovalInstance.mockResolvedValue(createdLeave as any);
      leaveRepository.findByIdWithPopulate.mockResolvedValue({
        ...createdLeave,
        toObject: () => createdLeave,
      } as any);

      const result = await service.createLeaveRequest(createDto, mockUser);

      expect(result.status).toBe(WorkflowStatusCode.PENDING_ADMIN);
    });

    it('should throw ConflictException for overlapping leaves', async () => {
      leaveRepository.findOverlappingLeaves.mockResolvedValue([mockLeaveRequest as any]);

      await expect(service.createLeaveRequest(createDto, mockUser)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw BadRequestException for invalid date range', async () => {
      const invalidDto = {
        ...createDto,
        startDate: new Date('2026-01-27'),
        endDate: new Date('2026-01-25'),
      };

      await expect(service.createLeaveRequest(invalidDto, mockUser)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for invalid half-day', async () => {
      const invalidDto = {
        ...createDto,
        isHalfDay: true,
        days: 1,
      };

      leaveRepository.findOverlappingLeaves.mockResolvedValue([]);

      await expect(service.createLeaveRequest(invalidDto, mockUser)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // TODO: Implement getLeaveRequestById method
  // describe('getLeaveRequestById', () => {
  //   it('should return leave request for owner', async () => {
  //     leaveRepository.findById.mockResolvedValue(mockLeaveRequest);

  //     const result = await service.getLeaveRequestById(mockRequestId, mockUser);

  //     expect(result.id).toBe(mockRequestId);
  //   });

  //   it('should return leave request for admin', async () => {
  //     const otherUserRequest = {
  //       ...mockLeaveRequest,
  //       userId: new Types.ObjectId(),
  //     };
  //     leaveRepository.findById.mockResolvedValue(otherUserRequest);

  //     const result = await service.getLeaveRequestById(mockRequestId, mockAdminUser);

  //     expect(result.id).toBe(mockRequestId);
  //   });

  //   it('should throw NotFoundException when not found', async () => {
  //     leaveRepository.findById.mockResolvedValue(null);

  //     await expect(service.getLeaveRequestById(mockRequestId, mockUser)).rejects.toThrow(
  //       NotFoundException,
  //     );
  //   });

  //   it('should throw ForbiddenException for unauthorized access', async () => {
  //     const otherUserRequest = {
  //       ...mockLeaveRequest,
  //       userId: new Types.ObjectId(),
  //     };
  //     leaveRepository.findById.mockResolvedValue(otherUserRequest);
  //     usersRepository.findDirectReportees.mockResolvedValue([]);

  //     await expect(service.getLeaveRequestById(mockRequestId, mockUser)).rejects.toThrow(
  //       ForbiddenException,
  //     );
  //   });
  // });

  describe('getLeaveRequests', () => {
    it('should return all requests for admin', async () => {
      const mockRequests = [mockLeaveRequest];
      leaveRepository.findLeaveRequests.mockResolvedValue({
        data: mockRequests as any[],
        total: 1,
      });

      const result = await service.getLeaveRequests({}, mockAdminUser);

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should filter by reportees for non-admin', async () => {
      usersRepository.findDirectReportees.mockResolvedValue([new Types.ObjectId().toString()]);
      leaveRepository.findLeaveRequests.mockResolvedValue({
        data: [],
        total: 0,
      });

      const result = await service.getLeaveRequests({}, mockUser);

      expect(result.data).toHaveLength(0);
    });
  });

  describe('performAction', () => {
    it('should approve with workflow enabled', async () => {
      const approvalInstanceIdObj = new Types.ObjectId();
      const approvedRequest = {
        ...mockLeaveRequest,
        _id: new Types.ObjectId(mockRequestId),
        status: WorkflowStatusCode.APPROVED,
        approvalInstanceId: {
          _id: approvalInstanceIdObj,
          status: WorkflowStatusCode.APPROVED,
          statusLabel: 'Approved',
          isCompleted: true,
          isRejected: false,
          steps: [],
        },
        toObject: () => ({ ...mockLeaveRequest, _id: new Types.ObjectId(mockRequestId) }),
      };

      featureFlagsService.isEnabled.mockResolvedValue(true);
      leaveRepository.findByIdWithPopulate
        .mockResolvedValueOnce({
          ...mockLeaveRequest,
          _id: new Types.ObjectId(mockRequestId),
          approvalInstanceId: approvalInstanceIdObj,
          toObject: () => mockLeaveRequest,
        } as any)
        .mockResolvedValueOnce(approvedRequest as any);
      workflowService.performAction.mockResolvedValue({
        _id: approvalInstanceIdObj,
        status: WorkflowStatusCode.APPROVED,
        statusLabel: 'Approved',
        isCompleted: true,
        isRejected: false,
      } as any);
      leaveRepository.updateById.mockResolvedValue(approvedRequest as any);

      const result = await service.performAction(
        mockRequestId,
        { decision: WorkflowDecision.APPROVED },
        mockAdminUser,
      );

      expect(result.status).toBe(WorkflowStatusCode.APPROVED);
    });

    it('should approve with workflow disabled (admin only)', async () => {
      const approvalInstanceIdObj = new Types.ObjectId();
      const approvedRequest = {
        ...mockLeaveRequest,
        _id: new Types.ObjectId(mockRequestId),
        status: WorkflowStatusCode.APPROVED,
        approvalInstanceId: {
          _id: approvalInstanceIdObj,
          status: WorkflowStatusCode.APPROVED,
          statusLabel: 'Approved',
          isCompleted: true,
          isRejected: false,
          steps: [],
        },
        toObject: () => ({ ...mockLeaveRequest, _id: new Types.ObjectId(mockRequestId) }),
      };
      
      featureFlagsService.isEnabled.mockResolvedValue(false);
      leaveRepository.findByIdWithPopulate
        .mockResolvedValueOnce({
          ...mockLeaveRequest,
          _id: new Types.ObjectId(mockRequestId),
          approvalInstanceId: approvalInstanceIdObj, // Has approval instance
          toObject: () => mockLeaveRequest,
        } as any)
        .mockResolvedValueOnce(approvedRequest as any);
      workflowService.performAction.mockResolvedValue({
        _id: approvalInstanceIdObj,
        status: WorkflowStatusCode.APPROVED,
        statusLabel: 'Approved',
        isCompleted: true,
        isRejected: false,
      } as any);
      leaveRepository.updateById.mockResolvedValue(approvedRequest as any);

      const result = await service.performAction(
        mockRequestId,
        { decision: WorkflowDecision.APPROVED },
        mockAdminUser,
      );

      expect(result.status).toBe(WorkflowStatusCode.APPROVED);
    });

    it('should throw ForbiddenException for non-admin when workflow disabled', async () => {
      featureFlagsService.isEnabled.mockResolvedValue(false);
      leaveRepository.findByIdWithPopulate.mockResolvedValue({
        ...mockLeaveRequest,
        approvalInstanceId: null, // No workflow
      } as any);

      await expect(
        service.performAction(
          mockRequestId,
          { decision: WorkflowDecision.APPROVED },
          mockUser,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException when request not found', async () => {
      leaveRepository.findByIdWithPopulate.mockResolvedValue(null);

      await expect(
        service.performAction(
          mockRequestId,
          { decision: WorkflowDecision.APPROVED },
          mockAdminUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // TODO: Implement cancelLeaveRequest method  
  // describe('cancelLeaveRequest', () => {
  //   it('should cancel own pending request', async () => {
  //     const cancelledRequest = {
  //       ...mockLeaveRequest,
  //       status: WorkflowStatusCode.CANCELLED,
  //     };

  //     leaveRepository.findByIdWithPopulate
  //       .mockResolvedValueOnce(mockLeaveRequest)
  //       .mockResolvedValueOnce(cancelledRequest);
  //     leaveRepository.updateById.mockResolvedValue(cancelledRequest);

  //     const result = await service.cancelLeaveRequest(mockRequestId, 'Plans changed', mockUser);

  //     expect(result.status).toBe(WorkflowStatusCode.CANCELLED);
  //   });

  //   it('should throw BadRequestException for non-pending request', async () => {
  //     const approvedRequest = {
  //       ...mockLeaveRequest,
  //       status: WorkflowStatusCode.APPROVED,
  //     };

  //     leaveRepository.findById.mockResolvedValue(approvedRequest);

  //     await expect(
  //       service.cancelLeaveRequest(mockRequestId, 'Plans changed', mockUser),
  //     ).rejects.toThrow(BadRequestException);
  //   });

  //   it('should throw ForbiddenException for non-owner', async () => {
  //     const otherUserRequest = {
  //       ...mockLeaveRequest,
  //       userId: new Types.ObjectId(),
  //     };

  //     leaveRepository.findById.mockResolvedValue(otherUserRequest);

  //     await expect(
  //       service.cancelLeaveRequest(mockRequestId, 'Plans changed', mockUser),
  //     ).rejects.toThrow(ForbiddenException);
  //   });
  // });

  describe('getLeaveBalance', () => {
    it('should return balance for own user', async () => {
      leaveRepository.getLeaveBalance.mockResolvedValue({
        credited: 12,
        used: 5,
        pending: 0,
        available: 7,
      });
      leaveRepository.getPendingDays.mockResolvedValue(2);

      const result = await service.getLeaveBalance(
        mockUserId,
        { leaveType: mockLeaveTypeId },
        mockUser,
      );

      expect(result.userId).toBe(mockUserId);
    });

    it('should throw ForbiddenException for unauthorized balance access', async () => {
      const otherUserId = new Types.ObjectId().toString();
      usersRepository.findDirectReportees.mockResolvedValue([]);

      await expect(
        service.getLeaveBalance(otherUserId, {}, mockUser),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('creditLeave', () => {
    it('should credit leave for admin (single or multiple users)', async () => {
      leaveRepository.getLeaveBalance.mockResolvedValue({
        credited: 13,
        used: 5,
        pending: 0,
        available: 8,
      });

      const result = await service.creditLeave(
        {
          userIds: [mockUserId],
          leaveType: mockLeaveTypeId,
          credited: 0.5,
          month: 2,
          year: 2026,
          reason: 'Compensatory off',
        },
        mockAdminUser,
      );

      expect(result.credited).toBe(0.5);
      expect(result.count).toBe(1);
      expect(result.results).toHaveLength(1);
      expect(result.results[0].userId).toBe(mockUserId);
      expect(result.results[0].newBalance).toBe(8);
    });

    it('should throw ForbiddenException for non-admin', async () => {
      await expect(
        service.creditLeave(
          {
            userIds: [mockUserId],
            leaveType: mockLeaveTypeId,
            credited: 1,
            month: 2,
            year: 2026,
          },
          mockUser,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});

