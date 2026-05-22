import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { LeaveControllerV2 } from '../../../src/v2/leave/leave.controller.v2';
import { LeaveServiceV2 } from '../../../src/v2/leave/leave.service.v2';
import { JwtAuthGuard } from '../../../src/common/guards/jwt-auth.guard';
import { WorkflowStatusCode, WorkflowDecision } from '../../../src/v2/common/constants';
import { UserRole } from '../../../src/v2/users/schemas';

describe('LeaveControllerV2', () => {
  let controller: LeaveControllerV2;
  let leaveService: jest.Mocked<LeaveServiceV2>;

  const mockUserId = new Types.ObjectId().toString();
  const mockRequestId = new Types.ObjectId().toString();
  const mockLeaveTypeId = new Types.ObjectId().toString();

  const mockUser = {
    sub: mockUserId,
    workEmail: 'test@example.com',
    role: UserRole.EMPLOYEE,
    organizationId: '507f1f77bcf86cd799439099',
  };

  const mockRequest = {
    user: mockUser,
  };

  const mockLeaveResponse = {
    id: mockRequestId,
    userId: mockUserId,
    leaveType: mockLeaveTypeId,
    startDate: new Date('2026-01-25'),
    endDate: new Date('2026-01-27'),
    days: 3,
    reason: 'Vacation',
    isHalfDay: false,
    status: WorkflowStatusCode.PENDING_L1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [LeaveControllerV2],
      providers: [
        {
          provide: LeaveServiceV2,
          useValue: {
            createLeaveRequest: jest.fn(),
            getLeaveRequests: jest.fn(),
            getLeaveRequestById: jest.fn(),
            getPendingForApproval: jest.fn(),
            performAction: jest.fn(),
            cancelLeaveRequest: jest.fn(),
            getLeaveBalance: jest.fn(),
            creditLeave: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<LeaveControllerV2>(LeaveControllerV2);
    leaveService = module.get(LeaveServiceV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createLeaveRequest', () => {
    it('should create a leave request', async () => {
      const createDto = {
        leaveType: mockLeaveTypeId,
        startDate: new Date('2026-01-25'),
        endDate: new Date('2026-01-27'),
        days: 3,
        reason: 'Vacation',
      };

      leaveService.createLeaveRequest.mockResolvedValue(mockLeaveResponse as any);

      const result = await controller.createLeaveRequest(createDto, mockRequest as any);

      expect(result.data?.id).toBe(mockRequestId);
      expect(leaveService.createLeaveRequest).toHaveBeenCalledWith(createDto, mockUser);
    });
  });

  describe('getLeaveRequests', () => {
    it('should return paginated leave requests', async () => {
      const mockListResponse = {
        data: [mockLeaveResponse],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      };

      leaveService.getLeaveRequests.mockResolvedValue(mockListResponse as any);

      const result = await controller.getLeaveRequests({}, mockRequest as any);

      expect(result.data).toHaveLength(1);
      expect(leaveService.getLeaveRequests).toHaveBeenCalledWith({}, mockUser);
    });
  });

  // TODO: Implement these controller methods
  // describe('getPendingForApproval', () => {
  //   it('should return pending requests for approval', async () => {
  //     const mockListResponse = {
  //       data: [mockLeaveResponse],
  //       total: 1,
  //       page: 1,
  //       limit: 10,
  //       totalPages: 1,
  //     };

  //     leaveService.getPendingForApproval.mockResolvedValue(mockListResponse);

  //     const result = await controller.getPendingForApproval('1', '10', mockRequest);

  //     expect(result.data).toHaveLength(1);
  //     expect(leaveService.getPendingForApproval).toHaveBeenCalledWith(mockUser, 1, 10);
  //   });
  // });

  // describe('getLeaveRequestById', () => {
  //   it('should return leave request by ID', async () => {
  //     leaveService.getLeaveRequestById.mockResolvedValue(mockLeaveResponse);

  //     const result = await controller.getLeaveRequestById(mockRequestId, mockRequest);

  //     expect(result.id).toBe(mockRequestId);
  //     expect(leaveService.getLeaveRequestById).toHaveBeenCalledWith(mockRequestId, mockUser);
  //   });
  // });

  describe('performAction', () => {
    it('should perform action on leave request', async () => {
      const actionDto = { decision: WorkflowDecision.APPROVED as WorkflowDecision.APPROVED | WorkflowDecision.REJECTED };
      const approvedResponse = { ...mockLeaveResponse, status: WorkflowStatusCode.APPROVED };

      leaveService.performAction.mockResolvedValue(approvedResponse as any);

      const result = await controller.performAction(mockRequestId, actionDto, mockRequest as any);

      expect(result.status).toBe(WorkflowStatusCode.APPROVED);
      expect(leaveService.performAction).toHaveBeenCalledWith(mockRequestId, actionDto, mockUser);
    });
  });

  // TODO: Implement cancelLeaveRequest method
  // describe('cancelLeaveRequest', () => {
  //   it('should cancel a leave request', async () => {
  //     const cancelDto = { reason: 'Plans changed' };
  //     const cancelledResponse = { ...mockLeaveResponse, status: WorkflowStatusCode.CANCELLED };

  //     leaveService.cancelLeaveRequest.mockResolvedValue(cancelledResponse);

  //     const result = await controller.cancelLeaveRequest(mockRequestId, cancelDto, mockRequest);

  //     expect(result.status).toBe(WorkflowStatusCode.CANCELLED);
  //     expect(leaveService.cancelLeaveRequest).toHaveBeenCalledWith(
  //       mockRequestId,
  //       'Plans changed',
  //       mockUser,
  //     );
  //   });
  // });

  describe('getMyLeaveBalance', () => {
    it('should return my leave balance', async () => {
      const mockBalance = {
        userId: mockUserId,
        year: 2026,
        balances: [],
      };

      leaveService.getLeaveBalance.mockResolvedValue(mockBalance as any);

      const result = await controller.getMyLeaveBalance({}, mockRequest as any);

      expect(result.userId).toBe(mockUserId);
      expect(leaveService.getLeaveBalance).toHaveBeenCalledWith(mockUserId, {}, mockUser);
    });
  });

  describe('getLeaveBalance', () => {
    it('should return leave balance for a user', async () => {
      const targetUserId = new Types.ObjectId().toString();
      const mockBalance = {
        userId: targetUserId,
        year: 2026,
        balances: [],
      };

      leaveService.getLeaveBalance.mockResolvedValue(mockBalance as any);

      const result = await controller.getLeaveBalance(targetUserId, {}, mockRequest as any);

      expect(result.userId).toBe(targetUserId);
      expect(leaveService.getLeaveBalance).toHaveBeenCalledWith(targetUserId, {}, mockUser);
    });
  });

  describe('creditLeave', () => {
    it('should credit leave to one or more users', async () => {
      const creditDto = {
        userIds: [mockUserId],
        leaveType: mockLeaveTypeId,
        credited: 0.5,
        month: 2,
        year: 2026,
        reason: 'Compensatory off',
      };
      const creditResult = { credited: 0.5, count: 1, results: [{ userId: mockUserId, newBalance: 8 }] };

      leaveService.creditLeave.mockResolvedValue(creditResult);

      const result = await controller.creditLeave(creditDto, mockRequest as any);

      expect(result.credited).toBe(0.5);
      expect(result.count).toBe(1);
      expect(result.results).toHaveLength(1);
      expect(result.results[0].userId).toBe(mockUserId);
      expect(result.results[0].newBalance).toBe(8);
      expect(leaveService.creditLeave).toHaveBeenCalledWith(creditDto, mockUser);
    });
  });
});

