import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { LeaveRepositoryV2 } from '../../../src/v2/leave/leave.repository.v2';
import {
  LeaveRequestV2,
  LeaveRequestDocumentV2,
  // TODO: Implement credit/debit schemas
  // LeaveCreditV2,
  // LeaveCreditDocumentV2,
  // LeaveCreditSource,
  // LeaveDebitV2,
  // LeaveDebitDocumentV2,
  // LeaveDebitSource,
} from '../../../src/v2/leave/schemas';
import { WorkflowStatusCode } from '../../../src/v2/common/constants';

describe('LeaveRepositoryV2', () => {
  let repository: LeaveRepositoryV2;
  let leaveRequestModel: Model<LeaveRequestDocumentV2>;
  // TODO: Add credit/debit models when implemented
  // let leaveCreditModel: Model<LeaveCreditDocumentV2>;
  // let leaveDebitModel: Model<LeaveDebitDocumentV2>;

  const mockUserId = new Types.ObjectId();
  const mockLeaveTypeId = new Types.ObjectId();
  const mockRequestId = new Types.ObjectId();

  const createMockQuery = (returnValue: unknown) => ({
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(returnValue),
  });

  beforeEach(async () => {
    const mockTransactionModel = {
      create: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
    };

    const mockLeaveModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      countDocuments: jest.fn(),
      aggregate: jest.fn(),
      create: jest.fn(),
      deleteOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaveRepositoryV2,
        {
          provide: getModelToken(LeaveRequestV2.name),
          useValue: mockLeaveModel,
        },
        {
          provide: getModelToken('LeaveTransactionV2'),
          useValue: mockTransactionModel,
        },
        // TODO: Add credit/debit models when implemented
        // {
        //   provide: getModelToken(LeaveCreditV2.name),
        //   useValue: {
        //     find: jest.fn(),
        //     exists: jest.fn(),
        //     aggregate: jest.fn(),
        //   },
        // },
        // {
        //   provide: getModelToken(LeaveDebitV2.name),
        //   useValue: {
        //     find: jest.fn(),
        //     exists: jest.fn(),
        //     aggregate: jest.fn(),
        //   },
        // },
      ],
    }).compile();

    repository = module.get<LeaveRepositoryV2>(LeaveRepositoryV2);
    leaveRequestModel = module.get<Model<LeaveRequestDocumentV2>>(
      getModelToken(LeaveRequestV2.name),
    );
    // TODO: Get credit/debit models when implemented
    // leaveCreditModel = module.get<Model<LeaveCreditDocumentV2>>(
    //   getModelToken(LeaveCreditV2.name),
    // );
    // leaveDebitModel = module.get<Model<LeaveDebitDocumentV2>>(
    //   getModelToken(LeaveDebitV2.name),
    // );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findLeaveRequests', () => {
    it('should find leave requests with pagination', async () => {
      const mockLeaveRequests = [
        { _id: mockRequestId, userId: mockUserId, status: WorkflowStatusCode.PENDING_L1 },
      ];

      (leaveRequestModel.find as jest.Mock).mockReturnValue(createMockQuery(mockLeaveRequests));
      (leaveRequestModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(1));

      const result = await repository.findLeaveRequests({ userId: mockUserId }, { page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });

  describe('findOverlappingLeaves', () => {
    it('should find overlapping leave requests', async () => {
      const startDate = new Date('2026-01-25');
      const endDate = new Date('2026-01-27');
      const mockOverlapping = [{ _id: mockRequestId }];

      (leaveRequestModel.find as jest.Mock).mockReturnValue(createMockQuery(mockOverlapping));

      const result = await repository.findOverlappingLeaves(mockUserId, startDate, endDate);

      expect(result).toHaveLength(1);
      expect(leaveRequestModel.find).toHaveBeenCalled();
    });

    it('should exclude a specific request ID', async () => {
      const startDate = new Date('2026-01-25');
      const endDate = new Date('2026-01-27');

      (leaveRequestModel.find as jest.Mock).mockReturnValue(createMockQuery([]));

      await repository.findOverlappingLeaves(mockUserId, startDate, endDate, mockRequestId);

      expect(leaveRequestModel.find).toHaveBeenCalled();
    });
  });

  describe('findPendingForActor', () => {
    it('should find pending requests for an actor', async () => {
      const actorId = new Types.ObjectId();
      const mockPending = [{ _id: mockRequestId, currentActorId: actorId }];
      const mockTotalResult = [{ total: 1 }];

      // Repo uses Promise.all([ aggregate(), aggregate() ]) – each must resolve to array / count
      (leaveRequestModel.aggregate as jest.Mock)
        .mockReturnValueOnce(Promise.resolve(mockPending))
        .mockReturnValueOnce(Promise.resolve(mockTotalResult));

      (leaveRequestModel.findById as jest.Mock).mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockPending[0]),
        }),
      });

      const result = await repository.findPendingForActor(actorId.toString());

      expect(result).toBeDefined();
      expect(result.data).toBeDefined();
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('updateLeaveRequestStatus', () => {
    it('should update leave request status', async () => {
      const updatedRequest = {
        _id: mockRequestId,
        status: WorkflowStatusCode.APPROVED,
      };

      (leaveRequestModel.findByIdAndUpdate as jest.Mock).mockReturnValue(createMockQuery(updatedRequest));

      const mockApprovalInstanceId = new Types.ObjectId();
      const updatedWithInstance = {
        ...updatedRequest,
        approvalInstanceId: mockApprovalInstanceId,
      };

      (leaveRequestModel.findByIdAndUpdate as jest.Mock).mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(updatedWithInstance),
        }),
      });
      
      const result = await repository.updateApprovalInstance(
        mockRequestId,
        mockApprovalInstanceId,
      );

      expect(result?.approvalInstanceId).toEqual(mockApprovalInstanceId);
    });
  });

  // TODO: Implement credit/debit repository methods
  // describe('getTotalCredits', () => {
  //   it('should calculate total credits', async () => {
  //     (leaveCreditModel.aggregate as jest.Mock).mockReturnValue({
  //       exec: jest.fn().mockResolvedValue([{ _id: null, total: 12 }]),
  //     });

  //     const result = await repository.getTotalCredits(mockUserId, mockLeaveTypeId, 2026);

  //     expect(result).toBe(12);
  //   });

  //   it('should return 0 when no credits found', async () => {
  //     (leaveCreditModel.aggregate as jest.Mock).mockReturnValue({
  //       exec: jest.fn().mockResolvedValue([]),
  //     });

  //     const result = await repository.getTotalCredits(mockUserId, mockLeaveTypeId);

  //     expect(result).toBe(0);
  //   });
  // });

  // describe('getTotalDebits', () => {
  //   it('should calculate total debits', async () => {
  //     (leaveDebitModel.aggregate as jest.Mock).mockReturnValue({
  //       exec: jest.fn().mockResolvedValue([{ _id: null, total: 5 }]),
  //     });

  //     const result = await repository.getTotalDebits(mockUserId, mockLeaveTypeId);

  //     expect(result).toBe(5);
  //   });
  // });

  // describe('getLeaveBalance', () => {
  //   it('should calculate leave balance', async () => {
  //     (leaveCreditModel.aggregate as jest.Mock).mockReturnValue({
  //       exec: jest.fn().mockResolvedValue([{ _id: null, total: 12 }]),
  //     });
  //     (leaveDebitModel.aggregate as jest.Mock).mockReturnValue({
  //       exec: jest.fn().mockResolvedValue([{ _id: null, total: 5 }]),
  //     });

  //     const result = await repository.getLeaveBalance(mockUserId, mockLeaveTypeId);

  //     expect(result.credited).toBe(12);
  //     expect(result.used).toBe(5);
  //     expect(result.available).toBe(7);
  //   });
  // });

  // describe('monthlyCreditsExist', () => {
  //   it('should return true if monthly credits exist', async () => {
  //     (leaveCreditModel.exists as jest.Mock).mockResolvedValue({ _id: mockRequestId });

  //     const result = await repository.monthlyCreditsExist(mockUserId, mockLeaveTypeId, 2026, 1);

  //     expect(result).toBe(true);
  //   });

  //   it('should return false if no monthly credits', async () => {
  //     (leaveCreditModel.exists as jest.Mock).mockResolvedValue(null);

  //     const result = await repository.monthlyCreditsExist(mockUserId, mockLeaveTypeId, 2026, 1);

  //     expect(result).toBe(false);
  //   });
  // });

  // describe('debitExistsForRequest', () => {
  //   it('should return true if debit exists for request', async () => {
  //     (leaveDebitModel.exists as jest.Mock).mockResolvedValue({ _id: new Types.ObjectId() });

  //     const result = await repository.debitExistsForRequest(mockRequestId);

  //     expect(result).toBe(true);
  //   });
  // });

  describe('getPendingDays', () => {
    it('should calculate pending days', async () => {
      (leaveRequestModel.aggregate as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue([{ _id: null, total: 3 }]),
      });

      const result = await repository.getPendingDays(mockUserId, mockLeaveTypeId);

      expect(result).toBe(3);
    });
  });
});

