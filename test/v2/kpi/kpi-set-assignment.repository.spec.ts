import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { KpiSetAssignmentRepositoryV2 } from '../../../src/v2/kpi/kpi-set-assignment.repository.v2';
import { KpiSetAssignmentV2, KpiSetAssignmentDocumentV2, AssignmentStatusV2, TimelineType } from '../../../src/v2/kpi/schemas';

describe('KpiSetAssignmentRepositoryV2', () => {
  let repository: KpiSetAssignmentRepositoryV2;
  let assignmentModel: Model<KpiSetAssignmentDocumentV2>;

  const mockUserId = new Types.ObjectId();
  const mockSetId = new Types.ObjectId();
  const mockAssignmentId = new Types.ObjectId();

  const mockAssignment = {
    _id: mockAssignmentId,
    userId: mockUserId,
    setId: mockSetId,
    status: AssignmentStatusV2.ACTIVE,
    assignedDate: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const createMockQuery = (returnValue: unknown) => ({
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(returnValue),
  });

  const createMockAggregate = (returnValue: unknown) => ({
    exec: jest.fn().mockResolvedValue(returnValue),
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiSetAssignmentRepositoryV2,
        {
          provide: getModelToken(KpiSetAssignmentV2.name),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            findById: jest.fn(),
            findByIdAndUpdate: jest.fn(),
            findByIdAndDelete: jest.fn(),
            countDocuments: jest.fn(),
            aggregate: jest.fn(),
            distinct: jest.fn().mockReturnValue(createMockQuery([])),
            exists: jest.fn(),
            db: {
              collection: jest.fn().mockReturnValue({
                countDocuments: jest.fn().mockResolvedValue(0),
              }),
              model: jest.fn().mockReturnValue({
                aggregate: jest.fn(),
                countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
              }),
            },
          },
        },
      ],
    }).compile();

    repository = module.get<KpiSetAssignmentRepositoryV2>(KpiSetAssignmentRepositoryV2);
    assignmentModel = module.get<Model<KpiSetAssignmentDocumentV2>>(
      getModelToken(KpiSetAssignmentV2.name),
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getPaginatedAssignmentsWithUserDetails', () => {
    it('should return paginated assignments with user details', async () => {
      const mockDataResult = [
        {
          userId: mockUserId,
          userName: 'John Doe',
          email: 'john@company.com',
          employeeId: 'EMP001',
          department: 'Engineering',
          position: 'Developer',
          assignments: [],
          sets: [],
        },
      ];
      const mockCountResult = [{ total: 1 }];

      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(mockCountResult) })
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(mockDataResult) });

      const result = await repository.getPaginatedAssignmentsWithUserDetails({
        page: 1,
        limit: 10,
      });

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.totalPages).toBe(1);
    });

    it('should filter by search', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue([{ total: 0 }]) })
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue([]) });

      await repository.getPaginatedAssignmentsWithUserDetails({
        page: 1,
        limit: 10,
        search: 'John',
      });

      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });

    it('should filter by department', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([{ total: 0 }]))
        .mockReturnValueOnce(createMockAggregate([]));

      await repository.getPaginatedAssignmentsWithUserDetails({
        page: 1,
        limit: 10,
        department: 'IT',
      });

      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });

    it('should filter by status', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([{ total: 0 }]))
        .mockReturnValueOnce(createMockAggregate([]));

      await repository.getPaginatedAssignmentsWithUserDetails({
        page: 1,
        limit: 10,
        status: AssignmentStatusV2.ACTIVE,
      });

      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });
  });

  describe('getAssignmentStats', () => {
    it('should return assignment statistics', async () => {
      const mockStatsResult = [
        {
          totalUsers: 150,
          usersWithAssignments: 120,
          totalAssignments: 450,
          activeAssignments: 380,
          inactiveAssignments: 70,
          assignmentsByTimeline: {
            WEEKLY: 200,
            MONTHLY: 150,
            YEARLY: 100,
          },
        },
      ];

      const mockSetId = new Types.ObjectId();
      const mockCountStats = [{ totalUsers: 500, usersWithAssignments: 450 }];
      const mockTimelineStats = [{ _id: 'MONTHLY', count: 200 }];
      const mockDepartmentStats = [{ department: 'IT', userCount: 100, assignmentCount: 150 }];
      const mockTopSets = [{ setId: mockSetId, setName: 'Q1 KPIs', assignedToCount: 50 }];

      // getAssignmentStats calls model.aggregate 4 times: assignmentStats, timeline, department, topSets
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([{ _id: null, total: 450, active: 380, inactive: 70 }]))
        .mockReturnValueOnce(createMockAggregate(mockTimelineStats))
        .mockReturnValueOnce(createMockAggregate(mockDepartmentStats))
        .mockReturnValueOnce(createMockAggregate(mockTopSets));

      (assignmentModel.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              populate: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue([]),
              }),
            }),
          }),
        }),
      });

      const result = await repository.getAssignmentStats({});

      expect(result.totalAssignments).toBe(450);
      expect(result.activeAssignments).toBe(380);
      expect(result.inactiveAssignments).toBe(70);
    });

    it('should calculate users without assignments', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([{ _id: null, total: 400, active: 380, inactive: 20 }]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]));

      (assignmentModel.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              populate: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue([]),
              }),
            }),
          }),
        }),
      });

      const result = await repository.getAssignmentStats({});

      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });

    it('should filter by department', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]));

      (assignmentModel.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              populate: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue([]),
              }),
            }),
          }),
        }),
      });

      await repository.getAssignmentStats({ department: 'IT' });

      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });

    it('should filter by timeline', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]));

      (assignmentModel.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              populate: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue([]),
              }),
            }),
          }),
        }),
      });

      await repository.getAssignmentStats({ timeline: TimelineType.WEEKLY });

      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });

    it('should return empty stats if no data', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]));

      (assignmentModel.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              populate: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue([]),
              }),
            }),
          }),
        }),
      });

      const result = await repository.getAssignmentStats({});

      // Should handle gracefully even with no data
      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });

    it('should handle stats with only active assignments', async () => {
      const mockCountStats = [{ totalUsers: 100, usersWithAssignments: 100 }];

      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([{ _id: null, total: 200, active: 200, inactive: 0 }]))
        .mockReturnValueOnce(createMockAggregate(mockCountStats))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]))
        .mockReturnValueOnce(createMockAggregate([]));

      (assignmentModel.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            populate: jest.fn().mockReturnValue({
              populate: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue([]),
              }),
            }),
          }),
        }),
      });

      const result = await repository.getAssignmentStats({});

      expect(result.totalAssignments).toBe(200);
      expect(result.activeAssignments).toBe(200);
      expect(result.inactiveAssignments).toBe(0);
    });
  });

  describe('getPaginatedAssignmentsWithUserDetails - edge cases', () => {
    it('should handle empty results', async () => {
      const mockCountResult = [{ total: 0 }];
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate(mockCountResult))
        .mockReturnValueOnce(createMockAggregate([]));

      const result = await repository.getPaginatedAssignmentsWithUserDetails({
        page: 1,
        limit: 10,
      });

      expect(result.data).toEqual([]);
      expect(result.total).toBe(0);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.totalPages).toBe(0);
    });

    it('should handle pagination with different page sizes', async () => {
      const mockCountResult = [{ total: 100 }];
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate(mockCountResult))
        .mockReturnValueOnce(createMockAggregate([]));

      const result = await repository.getPaginatedAssignmentsWithUserDetails({
        page: 2,
        limit: 20,
      });

      expect(result.page).toBe(2);
      expect(result.limit).toBe(20);
      expect(result.total).toBe(100);
      expect(result.totalPages).toBe(5);
    });

    it('should filter by all status types', async () => {
      const statuses = [AssignmentStatusV2.ACTIVE, AssignmentStatusV2.INACTIVE];

      for (const status of statuses) {
        (assignmentModel.aggregate as jest.Mock)
          .mockReturnValueOnce(createMockAggregate([{ total: 0 }]))
          .mockReturnValueOnce(createMockAggregate([]));

        await repository.getPaginatedAssignmentsWithUserDetails({
          page: 1,
          limit: 10,
          status,
        });

        expect(assignmentModel.aggregate).toHaveBeenCalled();
        jest.clearAllMocks();
      }
    });

    it('should handle search with special characters', async () => {
      (assignmentModel.aggregate as jest.Mock)
        .mockReturnValueOnce(createMockAggregate([{ total: 0 }]))
        .mockReturnValueOnce(createMockAggregate([]));

      await repository.getPaginatedAssignmentsWithUserDetails({
        page: 1,
        limit: 10,
        search: 'john.doe@company.com',
      });

      expect(assignmentModel.aggregate).toHaveBeenCalled();
    });
  });

  describe('BaseRepository Methods Coverage', () => {
    it('should use findOne correctly', async () => {
      (assignmentModel.findOne as jest.Mock).mockReturnValue(createMockQuery(mockAssignment));

      const result = await repository.findOne({ userId: mockUserId });

      expect(assignmentModel.findOne).toHaveBeenCalledWith({ userId: mockUserId });
      expect(result).toEqual(mockAssignment);
    });

    it('should use count correctly', async () => {
      (assignmentModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(25));

      const result = await repository.count({ status: AssignmentStatusV2.ACTIVE });

      expect(result).toBe(25);
    });

    it('should handle exists check', async () => {
      (assignmentModel.exists as jest.Mock).mockResolvedValue({ _id: mockAssignmentId });

      const result = await repository.exists({ userId: mockUserId, setId: mockSetId });

      expect(result).toBe(true);
    });
  });
});
