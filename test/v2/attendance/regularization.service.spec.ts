import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { RegularizationServiceV2 } from '../../../src/v2/attendance/regularization.service.v2';
import { RegularizationRepositoryV2 } from '../../../src/v2/attendance/regularization.repository.v2';
import { AttendanceRepositoryV2 } from '../../../src/v2/attendance/attendance.repository.v2';
import { WorkflowServiceV2 } from '../../../src/v2/workflow/workflow.service.v2';
import { WorkflowRepositoryV2 } from '../../../src/v2/workflow/workflow.repository.v2';
import { FeatureFlagsServiceV2 } from '../../../src/v2/feature-flags/feature-flags.service.v2';
import { UsersRepositoryV2 } from '../../../src/v2/users/users.repository.v2';
import { MasterConfigServiceV2 } from '../../../src/v2/master-config/master-config.service.v2';
// RegularizationType is stored in MasterConfig, not as an enum
// import { RegularizationType } from '../../../src/v2/attendance/schemas/attendance-regularization.schema.v2';
import { WorkflowStatusCode, WorkflowDecision } from '../../../src/v2/common/constants';
import { UserRole } from '../../../src/v2/users/schemas';

describe('RegularizationServiceV2', () => {
  let service: RegularizationServiceV2;
  let regularizationRepository: jest.Mocked<RegularizationRepositoryV2>;
  let attendanceRepository: jest.Mocked<AttendanceRepositoryV2>;
  let workflowService: jest.Mocked<WorkflowServiceV2>;
  let featureFlagsService: jest.Mocked<FeatureFlagsServiceV2>;
  let usersRepository: jest.Mocked<UsersRepositoryV2>;

  const mockUserId = new Types.ObjectId().toString();
  const mockRequestId = new Types.ObjectId().toString();
  const mockManagerId = new Types.ObjectId().toString();
  const mockAttendanceId = new Types.ObjectId().toString();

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

  // Use yesterday's date to avoid "future date" validation
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setUTCHours(0, 0, 0, 0);

  const mockRegTypeId = '507f1f77bcf86cd799439099';
  const mockRegularization = {
    _id: new Types.ObjectId(mockRequestId),
    userId: new Types.ObjectId(mockUserId),
    date: yesterday,
    regularizationType: mockRegTypeId,
    requestedCheckInTime: new Date(yesterday.getTime()),
    requestedCheckOutTime: new Date(yesterday.getTime() + 9 * 60 * 60 * 1000), // 9 hours after start
    reason: 'Forgot to checkout',
    status: WorkflowStatusCode.PENDING_L1,
    attendanceUpdated: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RegularizationServiceV2,
        {
          provide: RegularizationRepositoryV2,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            findByIdWithPopulate: jest.fn(),
            findRegularizations: jest.fn(),
            findPendingForDate: jest.fn(),
            findPendingForActor: jest.fn(),
            updateApprovalInstance: jest.fn(),
            updateById: jest.fn(),
            markAttendanceUpdated: jest.fn(),
            deleteById: jest.fn(),
          },
        },
        {
          provide: AttendanceRepositoryV2,
          useValue: {
            findAttendanceByDate: jest.fn(),
            findById: jest.fn().mockResolvedValue(null),
            updateById: jest.fn(),
            createAttendance: jest.fn(),
          } as unknown as AttendanceRepositoryV2,
        },
        {
          provide: WorkflowServiceV2,
          useValue: {
            initializeWorkflow: jest.fn(),
            performAction: jest.fn(),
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
          provide: MasterConfigServiceV2,
          useValue: {
            findConfigByCode: jest.fn(),
            findById: jest.fn().mockImplementation(() => 
              Promise.resolve({ 
                _id: mockRegTypeId, 
                displayName: 'Forgot Checkout', 
                isActive: true,
                categoryCode: 'attendance_regularization_reason',
              })
            ),
          },
        },
      ],
    }).compile();

    service = module.get<RegularizationServiceV2>(RegularizationServiceV2);
    regularizationRepository = module.get(RegularizationRepositoryV2);
    attendanceRepository = module.get(AttendanceRepositoryV2);
    workflowService = module.get(WorkflowServiceV2);
    featureFlagsService = module.get(FeatureFlagsServiceV2);
    usersRepository = module.get(UsersRepositoryV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createRegularization', () => {
    const createDto = {
      date: yesterday,
      regularizationType: mockRegTypeId, // string ID
      requestedCheckInTime: new Date(yesterday.getTime()),
      requestedCheckOutTime: new Date(yesterday.getTime() + 9 * 60 * 60 * 1000),
      reason: 'Forgot to checkout',
    } as any; // Cast to any to allow test data

    it('should create regularization with workflow enabled', async () => {
      featureFlagsService.isEnabled.mockResolvedValue(true);
      regularizationRepository.findPendingForDate.mockResolvedValue([]);
      attendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      regularizationRepository.create.mockResolvedValue(mockRegularization as any);
      workflowService.initializeWorkflow.mockResolvedValue({
        _id: new Types.ObjectId(),
        status: WorkflowStatusCode.PENDING_L1,
        statusLabel: 'Pending with L1',
        currentActorId: new Types.ObjectId(mockManagerId),
        currentActorName: 'Manager',
      } as any);
      regularizationRepository.updateApprovalInstance.mockResolvedValue(mockRegularization as any);
      regularizationRepository.findByIdWithPopulate.mockResolvedValue(mockRegularization as any);

      const result = await service.createRegularization(createDto, mockUser);

      expect(result.id).toBe(mockRequestId);
      expect(workflowService.initializeWorkflow).toHaveBeenCalled();
    });

    it('should create regularization with workflow disabled', async () => {
      featureFlagsService.isEnabled.mockResolvedValue(false);
      regularizationRepository.findPendingForDate.mockResolvedValue([]);
      attendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      
      const createdReg = {
        ...mockRegularization,
        _id: new Types.ObjectId(mockRequestId),
        status: WorkflowStatusCode.PENDING_ADMIN,
      };
      
      regularizationRepository.create.mockResolvedValue(createdReg as any);
      workflowService.initializeWorkflow.mockResolvedValue({
        _id: new Types.ObjectId(),
        status: WorkflowStatusCode.PENDING_ADMIN,
        statusLabel: 'Pending with Admin',
      } as any);
      regularizationRepository.updateApprovalInstance.mockResolvedValue(createdReg as any);
      regularizationRepository.findByIdWithPopulate.mockResolvedValue({
        ...createdReg,
        toObject: () => createdReg,
      } as any);

      const result = await service.createRegularization(createDto, mockUser);

      expect(result.status).toBe(WorkflowStatusCode.PENDING_ADMIN);
    });

    it('should throw ConflictException for existing regularization', async () => {
      regularizationRepository.findPendingForDate.mockResolvedValue([mockRegularization as any]);

      await expect(service.createRegularization(createDto, mockUser)).rejects.toThrow(
        ConflictException,
      );
      
      // Verify create was never called due to conflict
      expect(regularizationRepository.create).not.toHaveBeenCalled();
    });


    it('should throw BadRequestException for future date', async () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 5);

      const invalidDto = {
        ...createDto,
        date: futureDate,
      };

      await expect(service.createRegularization(invalidDto, mockUser)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for missing required time', async () => {
      const invalidDto = {
        date: yesterday,
        regularizationType: mockRegTypeId,
        reason: 'Forgot to checkout',
        // Missing requestedCheckInTime and requestedCheckOutTime
      };

      await expect(service.createRegularization(invalidDto as any, mockUser)).rejects.toThrow(
        BadRequestException,
      );
      
      // Verify create was never called due to validation failure
      expect(regularizationRepository.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid time order', async () => {
      const invalidDto = {
        date: yesterday,
        regularizationType: mockRegTypeId,
        requestedCheckInTime: new Date(yesterday.getTime() + 10 * 60 * 60 * 1000),
        requestedCheckOutTime: new Date(yesterday.getTime() + 5 * 60 * 60 * 1000),
        reason: 'System error',
      };

      await expect(service.createRegularization(invalidDto, mockUser)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getRegularizationById', () => {
    it('should return regularization for owner', async () => {
      regularizationRepository.findByIdWithPopulate.mockResolvedValue({
        ...mockRegularization,
        _id: new Types.ObjectId(mockRequestId),
        userId: new Types.ObjectId(mockUserId),
      } as any);

      const result = await service.getRegularizationById(mockRequestId, mockUser);

      expect(result.id).toBe(mockRequestId);
    });

    it('should return regularization for admin', async () => {
      const otherUserRegularization = {
        ...mockRegularization,
        _id: new Types.ObjectId(mockRequestId),
        userId: new Types.ObjectId(),
      };
      regularizationRepository.findByIdWithPopulate.mockResolvedValue(otherUserRegularization as any);

      const result = await service.getRegularizationById(mockRequestId, mockAdminUser);

      expect(result.id).toBe(mockRequestId);
    });

    it('should throw NotFoundException when not found', async () => {
      regularizationRepository.findByIdWithPopulate.mockResolvedValue(null);

      await expect(service.getRegularizationById(mockRequestId, mockUser)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException for unauthorized access', async () => {
      const otherUserRegularization = {
        ...mockRegularization,
        _id: new Types.ObjectId(mockRequestId),
        userId: new Types.ObjectId(),
      };
      regularizationRepository.findByIdWithPopulate.mockResolvedValue(otherUserRegularization as any);
      // User is not a manager of the other user
      usersRepository.findReporteeObjectIds.mockResolvedValue([]);

      await expect(service.getRegularizationById(mockRequestId, mockUser)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('getRegularizations', () => {
    it('should return all requests for admin', async () => {
      const mockRegularizations = [mockRegularization];
      regularizationRepository.findRegularizations.mockResolvedValue({
        data: mockRegularizations as any[],
        total: 1,
      });

      const result = await service.getRegularizations({}, mockAdminUser);

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should filter by reportees for non-admin', async () => {
      usersRepository.findReporteeObjectIds.mockResolvedValue([new Types.ObjectId()]);
      regularizationRepository.findRegularizations.mockResolvedValue({
        data: [],
        total: 0,
      });

      const result = await service.getRegularizations({}, mockUser);

      expect(result.data).toHaveLength(0);
    });
  });

  describe('getMyRegularizations', () => {
    it('should return regularization requests for current user only', async () => {
      const mockRegularizations = [mockRegularization];
      regularizationRepository.findRegularizations.mockResolvedValue({
        data: mockRegularizations as any[],
        total: 1,
      });

      const result = await service.getMyRegularizations(mockUser);

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(regularizationRepository.findRegularizations).toHaveBeenCalledWith(
        { userId: new Types.ObjectId(mockUserId) },
        expect.objectContaining({
          page: 1,
          limit: 10,
          sortBy: 'createdAt',
          sortOrder: 'desc',
        }),
      );
    });

    it('should return paginated results with custom page and limit', async () => {
      const mockRegularizations = [mockRegularization];
      regularizationRepository.findRegularizations.mockResolvedValue({
        data: mockRegularizations as any[],
        total: 1,
      });

      const result = await service.getMyRegularizations(mockUser, 2, 5);

      expect(result.page).toBe(2);
      expect(result.limit).toBe(5);
      expect(regularizationRepository.findRegularizations).toHaveBeenCalledWith(
        { userId: new Types.ObjectId(mockUserId) },
        expect.objectContaining({
          page: 2,
          limit: 5,
        }),
      );
    });

    it('should return empty array when user has no regularization requests', async () => {
      regularizationRepository.findRegularizations.mockResolvedValue({
        data: [],
        total: 0,
      });

      const result = await service.getMyRegularizations(mockUser);

      expect(result.data).toHaveLength(0);
      expect(result.total).toBe(0);
      expect(result.totalPages).toBe(1);
    });
  });

  describe('performAction', () => {
    it('should approve with workflow enabled', async () => {
      const approvedRegularization = {
        ...mockRegularization,
        status: WorkflowStatusCode.APPROVED,
        approvalInstanceId: new Types.ObjectId(),
      };

      const approvalInstanceIdObj = new Types.ObjectId();
      const approvedRegWithInstance = {
        ...mockRegularization,
        _id: new Types.ObjectId(mockRequestId),
        approvalInstanceId: {
          _id: approvalInstanceIdObj,
          status: WorkflowStatusCode.APPROVED,
          statusLabel: 'Approved',
          isCompleted: true,
          isRejected: false,
          steps: [],
        },
        toObject: () => ({
          ...mockRegularization,
          _id: new Types.ObjectId(mockRequestId),
        }),
      };

      featureFlagsService.isEnabled.mockResolvedValue(true);
      regularizationRepository.findByIdWithPopulate
        .mockResolvedValueOnce({
          ...mockRegularization,
          _id: new Types.ObjectId(mockRequestId),
          approvalInstanceId: approvalInstanceIdObj,
          toObject: () => mockRegularization,
        } as any)
        .mockResolvedValueOnce(approvedRegWithInstance as any);
      workflowService.performAction.mockResolvedValue({
        _id: approvalInstanceIdObj,
        status: WorkflowStatusCode.APPROVED,
        statusLabel: 'Approved',
        isCompleted: true,
        isRejected: false,
      } as any);
      attendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      attendanceRepository.createAttendance.mockResolvedValue({ _id: new Types.ObjectId() } as any);
      attendanceRepository.findById.mockResolvedValue(null);
      regularizationRepository.markAttendanceUpdated.mockResolvedValue(approvedRegWithInstance as any);

      const result = await service.performAction(
        mockRequestId,
        { decision: WorkflowDecision.APPROVED },
        mockAdminUser,
      );

      expect(result.status).toBe(WorkflowStatusCode.APPROVED);
    });

    it('should approve with workflow disabled (admin only)', async () => {
      const approvedRegularization = {
        ...mockRegularization,
        status: WorkflowStatusCode.APPROVED,
      };
      
      const approvalInstanceIdObj = new Types.ObjectId();
      const approvedRegWithInstance = {
        ...mockRegularization,
        _id: new Types.ObjectId(mockRequestId),
        approvalInstanceId: {
          _id: approvalInstanceIdObj,
          status: WorkflowStatusCode.APPROVED,
          statusLabel: 'Approved',
          isCompleted: true,
          isRejected: false,
          steps: [],
        },
        toObject: () => ({
          ...mockRegularization,
          _id: new Types.ObjectId(mockRequestId),
        }),
      };

      featureFlagsService.isEnabled.mockResolvedValue(false);
      regularizationRepository.findByIdWithPopulate
        .mockResolvedValueOnce({
          ...mockRegularization,
          _id: new Types.ObjectId(mockRequestId),
          approvalInstanceId: null,
          toObject: () => mockRegularization,
        } as any)
        .mockResolvedValueOnce(approvedRegWithInstance as any);
      workflowService.performAction.mockResolvedValue({
        _id: approvalInstanceIdObj,
        status: WorkflowStatusCode.APPROVED,
        statusLabel: 'Approved',
        isCompleted: true,
        isRejected: false,
      } as any);
      attendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      attendanceRepository.createAttendance.mockResolvedValue({ _id: new Types.ObjectId() } as any);
      attendanceRepository.findById.mockResolvedValue(null);
      regularizationRepository.markAttendanceUpdated.mockResolvedValue(approvedRegWithInstance as any);

      const result = await service.performAction(
        mockRequestId,
        { decision: WorkflowDecision.APPROVED },
        mockAdminUser,
      );

      expect(result.status).toBe(WorkflowStatusCode.APPROVED);
    });

    it('should throw ForbiddenException for non-admin when workflow disabled', async () => {
      featureFlagsService.isEnabled.mockResolvedValue(false);
      regularizationRepository.findByIdWithPopulate.mockResolvedValue({
        ...mockRegularization,
        approvalInstanceId: null, // No workflow
        userId: new Types.ObjectId(mockUserId), // Owner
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
      regularizationRepository.findByIdWithPopulate.mockResolvedValue(null);

      await expect(
        service.performAction(
          mockRequestId,
          { decision: WorkflowDecision.APPROVED },
          mockAdminUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('cancelRegularization', () => {
    it('should cancel own pending request', async () => {
      const cancelledRegularization = {
        ...mockRegularization,
        status: WorkflowStatusCode.CANCELLED,
      };

      const approvalInstanceIdObj = new Types.ObjectId();
      const cancelledWithInstance = {
        ...mockRegularization,
        _id: new Types.ObjectId(mockRequestId),
        userId: new Types.ObjectId(mockUserId),
        approvalInstanceId: {
          _id: approvalInstanceIdObj,
          status: WorkflowStatusCode.CANCELLED,
          statusLabel: 'Cancelled',
          isCompleted: true,
          steps: [],
        },
        toObject: () => ({
          ...mockRegularization,
          _id: new Types.ObjectId(mockRequestId),
        }),
      };

      regularizationRepository.findByIdWithPopulate
        .mockResolvedValueOnce({
          ...mockRegularization,
          _id: new Types.ObjectId(mockRequestId),
          userId: new Types.ObjectId(mockUserId),
          approvalInstanceId: {
            _id: approvalInstanceIdObj,
            status: WorkflowStatusCode.PENDING_L1,
            isCompleted: false,
          },
          toObject: () => mockRegularization,
        } as any)
        .mockResolvedValueOnce(cancelledWithInstance as any);
      regularizationRepository.updateById.mockResolvedValue(cancelledRegularization as any);
      workflowService.performAction.mockResolvedValue({
        _id: approvalInstanceIdObj,
        status: WorkflowStatusCode.CANCELLED,
        statusLabel: 'Cancelled',
        isCompleted: true,
      } as any);

      const result = await service.cancelRegularization(
        mockRequestId,
        'Found correct time',
        mockUser,
      );

      expect(result.status).toBe(WorkflowStatusCode.CANCELLED);
    });

    it('should throw BadRequestException for non-pending request', async () => {
      const approvedRegularization = {
        ...mockRegularization,
        status: WorkflowStatusCode.APPROVED,
        userId: new Types.ObjectId(mockUserId), // Ensure userId matches
        approvalInstanceId: {
          _id: new Types.ObjectId(),
          status: WorkflowStatusCode.APPROVED,
          isCompleted: true,
        },
      };

      regularizationRepository.findByIdWithPopulate.mockResolvedValue(approvedRegularization as any);

      await expect(
        service.cancelRegularization(mockRequestId, 'Found correct time', mockUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ForbiddenException for non-owner', async () => {
      const otherUserRegularization = {
        ...mockRegularization,
        userId: new Types.ObjectId(), // Different user
        status: WorkflowStatusCode.PENDING_L1, // Pending status
        approvalInstanceId: {
          _id: new Types.ObjectId(),
          status: WorkflowStatusCode.PENDING_L1,
          isCompleted: false,
        },
      };

      regularizationRepository.findByIdWithPopulate.mockResolvedValue(otherUserRegularization as any);

      await expect(
        service.cancelRegularization(mockRequestId, 'Found correct time', mockUser),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});

