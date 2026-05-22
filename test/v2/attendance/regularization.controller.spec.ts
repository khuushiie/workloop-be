import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { RegularizationControllerV2 } from '../../../src/v2/attendance/regularization.controller.v2';
import { RegularizationServiceV2 } from '../../../src/v2/attendance/regularization.service.v2';
import { JwtAuthGuard } from '../../../src/common/guards/jwt-auth.guard';
// RegularizationType is stored in MasterConfig, not as an enum
// import { RegularizationType } from '../../../src/v2/attendance/schemas/attendance-regularization.schema.v2';
import { WorkflowStatusCode, WorkflowDecision } from '../../../src/v2/common/constants';
import { UserRole } from '../../../src/v2/users/schemas';

interface IAuthenticatedRequest {
  user: {
    sub: string;
    email: string;
    role: UserRole;
  };
}

describe('RegularizationControllerV2', () => {
  let controller: RegularizationControllerV2;
  let regularizationService: jest.Mocked<RegularizationServiceV2>;

  const mockUserId = new Types.ObjectId().toString();
  const mockRequestId = new Types.ObjectId().toString();

  const mockUser = {
    sub: mockUserId,
    email: 'test@example.com',
    role: UserRole.EMPLOYEE,
  };

  const mockRequest: IAuthenticatedRequest = {
    user: mockUser,
  } as IAuthenticatedRequest;

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const mockRegTypeId = '507f1f77bcf86cd799439099';

  const mockRegularizationResponse = {
    id: mockRequestId,
    userId: mockUserId,
    date: yesterday,
    regularizationType: mockRegTypeId,
    regularizationTypeLabel: 'Forgot to Check Out',
    requestedCheckInTime: new Date(yesterday.getTime()),
    requestedCheckOutTime: new Date(yesterday.getTime() + 9 * 60 * 60 * 1000),
    reason: 'Forgot to checkout',
    status: WorkflowStatusCode.PENDING_L1,
    statusLabel: 'Pending with L1',
    attendanceUpdated: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [RegularizationControllerV2],
      providers: [
        {
          provide: RegularizationServiceV2,
          useValue: {
            createRegularization: jest.fn(),
            getRegularizations: jest.fn(),
            getMyRegularizations: jest.fn(),
            getRegularizationById: jest.fn(),
            performAction: jest.fn(),
            // TODO: Implement cancelRegularization method
            // cancelRegularization: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<RegularizationControllerV2>(RegularizationControllerV2);
    regularizationService = module.get(RegularizationServiceV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createRegularization', () => {
    it('should create a regularization request', async () => {
      const createDto = {
        date: yesterday,
        regularizationType: mockRegTypeId, // string ID
        requestedCheckInTime: new Date(yesterday.getTime()),
        requestedCheckOutTime: new Date(yesterday.getTime() + 9 * 60 * 60 * 1000),
        reason: 'Forgot to checkout',
      } as any; // Cast to any to allow test data

      regularizationService.createRegularization.mockResolvedValue(mockRegularizationResponse as any);

      const result = await controller.createRegularization(createDto, mockRequest as any);

      expect(result.id).toBe(mockRequestId);
      expect(regularizationService.createRegularization).toHaveBeenCalledWith(createDto, mockUser);
    });
  });

  describe('getRegularizations', () => {
    it('should return paginated regularization requests', async () => {
      const mockListResponse = {
        data: [mockRegularizationResponse],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      };

      regularizationService.getRegularizations.mockResolvedValue(mockListResponse as any);

      const result = await controller.getRegularizations({}, mockRequest as any);

      expect(result.data).toHaveLength(1);
      expect(regularizationService.getRegularizations).toHaveBeenCalledWith({}, mockUser);
    });
  });

  describe('getMyRegularizations', () => {
    it('should return paginated regularization requests for current user', async () => {
      const mockListResponse = {
        data: [mockRegularizationResponse],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      };

      regularizationService.getMyRegularizations.mockResolvedValue(mockListResponse as any);

      const result = await controller.getMyRegularizations(mockRequest as IAuthenticatedRequest, undefined, undefined);

      expect(result.data).toHaveLength(1);
      expect(regularizationService.getMyRegularizations).toHaveBeenCalledWith(mockUser, undefined, undefined);
    });

    it('should return paginated regularization requests with page and limit', async () => {
      const mockListResponse = {
        data: [mockRegularizationResponse],
        total: 1,
        page: 2,
        limit: 5,
        totalPages: 1,
      };

      regularizationService.getMyRegularizations.mockResolvedValue(mockListResponse as any);

      const result = await controller.getMyRegularizations(mockRequest as IAuthenticatedRequest, '2', '5');

      expect(result.data).toHaveLength(1);
      expect(regularizationService.getMyRegularizations).toHaveBeenCalledWith(mockUser, 2, 5);
    });
  });

  describe('getRegularizationById', () => {
    it('should return regularization request by ID', async () => {
      regularizationService.getRegularizationById.mockResolvedValue(mockRegularizationResponse as any);

      const result = await controller.getRegularizationById(mockRequestId, mockRequest as any);

      expect(result.id).toBe(mockRequestId);
      expect(regularizationService.getRegularizationById).toHaveBeenCalledWith(mockRequestId, mockUser);
    });
  });

  describe('performAction', () => {
    it('should perform action on regularization request', async () => {
      const actionDto = { decision: WorkflowDecision.APPROVED as WorkflowDecision.APPROVED | WorkflowDecision.REJECTED };
      const approvedResponse = { ...mockRegularizationResponse, status: WorkflowStatusCode.APPROVED };

      regularizationService.performAction.mockResolvedValue(approvedResponse as any);

      const result = await controller.performAction(mockRequestId, actionDto, mockRequest as any);

      expect(result.status).toBe(WorkflowStatusCode.APPROVED);
      expect(regularizationService.performAction).toHaveBeenCalledWith(mockRequestId, actionDto, mockUser);
    });
  });

  // TODO: Implement cancelRegularization in controller
  // describe('cancelRegularization', () => {
  //   it('should cancel a regularization request', async () => {
  //     const cancelDto = { reason: 'Found correct time' };
  //     const cancelledResponse = { ...mockRegularizationResponse, status: WorkflowStatusCode.CANCELLED };

  //     regularizationService.cancelRegularization.mockResolvedValue(cancelledResponse as any);

  //     const result = await controller.cancelRegularization(mockRequestId, cancelDto, mockRequest as any);

  //     expect(result.status).toBe(WorkflowStatusCode.CANCELLED);
  //     expect(regularizationService.cancelRegularization).toHaveBeenCalledWith(
  //       mockRequestId,
  //       'Found correct time',
  //       mockUser,
  //     );
  //   });
  // });
});

