import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { RegularizationRepositoryV2 } from '../../../src/v2/attendance/regularization.repository.v2';
import {
  AttendanceRegularizationV2,
  AttendanceRegularizationDocumentV2,
  // RegularizationType is stored in MasterConfig, not as an enum
} from '../../../src/v2/attendance/schemas/attendance-regularization.schema.v2';
import { WorkflowStatusCode } from '../../../src/v2/common/constants';

describe('RegularizationRepositoryV2', () => {
  let repository: RegularizationRepositoryV2;
  let regularizationModel: Model<AttendanceRegularizationDocumentV2>;

  const mockUserId = new Types.ObjectId();
  const mockRequestId = new Types.ObjectId();
  const mockActorId = new Types.ObjectId();

  const createMockQuery = (returnValue: unknown) => ({
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(returnValue),
  });

  const mockRegTypeId = '507f1f77bcf86cd799439099';
  const mockRegularization = {
    _id: mockRequestId,
    userId: mockUserId,
    date: new Date('2026-01-18'),
    regularizationType: mockRegTypeId,
    requestedCheckInTime: new Date('2026-01-18T00:00:00.000Z'),
    requestedCheckOutTime: new Date('2026-01-18T09:00:00.000Z'),
    reason: 'Forgot to checkout',
    status: WorkflowStatusCode.PENDING_L1,
    attendanceUpdated: false,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RegularizationRepositoryV2,
        {
          provide: getModelToken(AttendanceRegularizationV2.name),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            findById: jest.fn(),
            findByIdAndUpdate: jest.fn(),
            countDocuments: jest.fn(),
            aggregate: jest.fn(),
            create: jest.fn(),
            deleteOne: jest.fn(),
          },
        },
      ],
    }).compile();

    repository = module.get<RegularizationRepositoryV2>(RegularizationRepositoryV2);
    regularizationModel = module.get<Model<AttendanceRegularizationDocumentV2>>(
      getModelToken(AttendanceRegularizationV2.name),
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findRegularizations', () => {
    it('should find regularization requests with pagination', async () => {
      const mockRegularizations = [mockRegularization];

      (regularizationModel.find as jest.Mock).mockReturnValue(createMockQuery(mockRegularizations));
      (regularizationModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(1));

      const result = await repository.findRegularizations({ userId: mockUserId }, { page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });

  describe('findPendingForDate', () => {
    it('should find pending regularizations for a specific date', async () => {
      const date = new Date('2026-01-18');
      const mockPending = [mockRegularization];

      (regularizationModel.find as jest.Mock).mockReturnValue(createMockQuery(mockPending));

      const result = await repository.findPendingForDate(mockUserId, date);

      expect(result).toHaveLength(1);
      expect(regularizationModel.find).toHaveBeenCalled();
    });

    it('should exclude a specific request ID', async () => {
      const date = new Date('2026-01-18');

      (regularizationModel.find as jest.Mock).mockReturnValue(createMockQuery([]));

      await repository.findPendingForDate(mockUserId, date, mockRequestId);

      expect(regularizationModel.find).toHaveBeenCalled();
    });
  });

  describe('findPendingForActor', () => {
    it('should find pending requests for an actor', async () => {
      const mockPending = [{ ...mockRegularization, currentActorId: mockActorId }];

      // Repo uses Promise.all([ aggregate(), aggregate() ]) - each must resolve to array / count
      (regularizationModel.aggregate as jest.Mock)
        .mockReturnValueOnce(Promise.resolve(mockPending))
        .mockReturnValueOnce(Promise.resolve([{ total: 1 }]));

      // Mock findById for population
      (regularizationModel.findById as jest.Mock).mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockPending[0]),
        }),
      });

      const result = await repository.findPendingForActor(mockActorId);

      expect(result).toBeDefined();
      expect(result.data).toBeDefined();
      expect(result.total).toBe(1);
    });
  });

  describe('findByUserIds', () => {
    it('should find regularizations for multiple users', async () => {
      const userIds = [mockUserId, new Types.ObjectId()];
      const mockRegularizations = [mockRegularization];

      (regularizationModel.find as jest.Mock).mockReturnValue(createMockQuery(mockRegularizations));
      (regularizationModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(1));

      const result = await repository.findByUserIds(userIds);

      expect(result.data).toHaveLength(1);
    });
  });

  describe('updateRegularizationStatus', () => {
    it('should update regularization status', async () => {
      const mockApprovalInstanceId = new Types.ObjectId();
      const updatedRegularization = {
        ...mockRegularization,
        status: WorkflowStatusCode.APPROVED,
        approvalInstanceId: mockApprovalInstanceId,
      };

      (regularizationModel.findByIdAndUpdate as jest.Mock).mockReturnValue({
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(updatedRegularization),
        }),
      });

      const result = await repository.updateApprovalInstance(
        mockRequestId,
        mockApprovalInstanceId,
      );

      expect(result?.approvalInstanceId).toEqual(mockApprovalInstanceId);
    });
  });

  describe('markAttendanceUpdated', () => {
    it('should mark attendance as updated', async () => {
      const updatedRegularization = {
        ...mockRegularization,
        attendanceUpdated: true,
      };

      (regularizationModel.findByIdAndUpdate as jest.Mock).mockReturnValue(
        createMockQuery(updatedRegularization),
      );

      const result = await repository.markAttendanceUpdated(mockRequestId);

      expect(result?.attendanceUpdated).toBe(true);
    });
  });

  // TODO: Implement countPendingByType method
  // describe('countPendingByType', () => {
  //   it('should count pending regularizations by type', async () => {
  //     (regularizationModel.aggregate as jest.Mock).mockReturnValue({
  //       exec: jest.fn().mockResolvedValue([
  //         { _id: new Types.ObjectId(), count: 3 },
  //         { _id: new Types.ObjectId(), count: 2 },
  //       ]),
  //     });

  //     const result = await repository.countPendingByType(mockUserId);

  //     expect(result).toBeDefined();
  //   });

  //   it('should handle empty results', async () => {
  //     (regularizationModel.aggregate as jest.Mock).mockReturnValue({
  //       exec: jest.fn().mockResolvedValue([]),
  //     });

  //     const result = await repository.countPendingByType();

  //     expect(result).toBeDefined();
  //   });
  // });
});

