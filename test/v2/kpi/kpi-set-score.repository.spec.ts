import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { KpiSetScoreRepositoryV2 } from '../../../src/v2/kpi/kpi-set-score.repository.v2';
import { KpiSetScoreV2, KpiSetScoreDocumentV2, ApprovalStatusV2 } from '../../../src/v2/kpi/schemas';

describe('KpiSetScoreRepositoryV2', () => {
  let repository: KpiSetScoreRepositoryV2;
  let scoreModel: Model<KpiSetScoreDocumentV2>;

  const mockUserId = new Types.ObjectId();
  const mockSetId = new Types.ObjectId();
  const mockScoreId = new Types.ObjectId();
  const mockKpiId1 = new Types.ObjectId();
  const mockKpiId2 = new Types.ObjectId();

  const mockScore = {
    _id: mockScoreId,
    userId: mockUserId,
    setId: mockSetId,
    kpiCompletionStatus: [
      { kpiId: mockKpiId1, isCompleted: true },
      { kpiId: mockKpiId2, isCompleted: false },
    ],
    pointsEarned: 5,
    period: '2026-W05',
    periodStart: new Date('2026-02-03'),
    periodEnd: new Date('2026-02-09'),
    comment: 'Good progress',
    approvalStatus: ApprovalStatusV2.PENDING,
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

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiSetScoreRepositoryV2,
        {
          provide: getModelToken(KpiSetScoreV2.name),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            findById: jest.fn(),
            findByIdAndUpdate: jest.fn(),
            findByIdAndDelete: jest.fn(),
            countDocuments: jest.fn(),
            aggregate: jest.fn(),
            db: {
              model: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    repository = module.get<KpiSetScoreRepositoryV2>(KpiSetScoreRepositoryV2);
    scoreModel = module.get<Model<KpiSetScoreDocumentV2>>(getModelToken(KpiSetScoreV2.name));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findUserScores', () => {
    it('should find user scores with filters', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      const result = await repository.findUserScores(mockUserId, {
        period: '2026-W05',
        approvalStatus: ApprovalStatusV2.PENDING,
      });

      expect(scoreModel.find).toHaveBeenCalled();
      expect(result).toHaveLength(1);
    });

    it('should filter by setId', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.findUserScores(mockUserId, { setId: mockSetId });

      expect(scoreModel.find).toHaveBeenCalled();
    });

    it('should filter by period', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.findUserScores(mockUserId, { period: '2026-W05' });

      expect(scoreModel.find).toHaveBeenCalled();
    });

    it('should filter by date range', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.findUserScores(mockUserId, {
        periodStartFrom: new Date('2026-02-01'),
        periodStartTo: new Date('2026-02-28'),
      });

      expect(scoreModel.find).toHaveBeenCalled();
    });
  });

  describe('findSetScores', () => {
    it('should find all scores for a set', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      const result = await repository.findSetScores(mockSetId);

      expect(scoreModel.find).toHaveBeenCalled();
      expect(result).toHaveLength(1);
    });

    it('should filter by period', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.findSetScores(mockSetId, { period: '2026-W05' });

      expect(scoreModel.find).toHaveBeenCalled();
    });

    it('should filter by approval status', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.findSetScores(mockSetId, { approvalStatus: ApprovalStatusV2.APPROVED });

      expect(scoreModel.find).toHaveBeenCalled();
    });
  });

  describe('findPendingApprovals', () => {
    it('should find pending approval scores', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      const result = await repository.findPendingApprovals();

      expect(scoreModel.find).toHaveBeenCalled();
      expect(result).toHaveLength(1);
    });

    it('should limit results when specified', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.findPendingApprovals({ limit: 20 });

      const mockQuery = (scoreModel.find as jest.Mock).mock.results[0].value;
      expect(mockQuery.limit).toHaveBeenCalledWith(20);
    });
  });

  describe('findByUserAndPeriod', () => {
    it('should find score by user, set, and period', async () => {
      (scoreModel.findOne as jest.Mock).mockReturnValue(createMockQuery(mockScore));

      const result = await repository.findByUserAndPeriod(mockUserId, mockSetId, '2026-W05');

      expect(scoreModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: expect.any(Types.ObjectId),
          setId: expect.any(Types.ObjectId),
          period: '2026-W05',
        }),
      );
      expect(result).toEqual(mockScore);
    });

    it('should return null if not found', async () => {
      (scoreModel.findOne as jest.Mock).mockReturnValue(createMockQuery(null));

      const result = await repository.findByUserAndPeriod(mockUserId, mockSetId, '2026-W06');

      expect(result).toBeNull();
    });
  });

  describe('getScoreStats', () => {
    it('should return correct statistics', async () => {
      const mockAggregateResult = [
        {
          _id: null,
          totalScores: 100,
          avgPoints: 7.5,
          approvedCount: 80,
          pendingCount: 15,
          rejectedCount: 5,
          totalCompletedKpis: 170,
          totalKpis: 200,
        },
      ];
      (scoreModel.aggregate as jest.Mock).mockResolvedValue(mockAggregateResult);

      const result = await repository.getScoreStats({ userId: mockUserId });

      expect(result.totalScores).toBe(100);
      expect(result.avgPoints).toBe(7.5);
      expect(result.approvedCount).toBe(80);
      expect(result.completionRate).toBe(85);
    });

    it('should return zeros if no scores', async () => {
      (scoreModel.aggregate as jest.Mock).mockResolvedValue([]);

      const result = await repository.getScoreStats();

      expect(result.totalScores).toBe(0);
      expect(result.avgPoints).toBe(0);
      expect(result.completionRate).toBe(0);
    });

    it('should filter by period', async () => {
      (scoreModel.aggregate as jest.Mock).mockResolvedValue([]);

      await repository.getScoreStats({ period: '2026-W05' });

      expect(scoreModel.aggregate).toHaveBeenCalled();
    });
  });

  describe('checkKpiUsageInScores', () => {
    it('should return count of scores using the KPI', async () => {
      (scoreModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(10));

      const result = await repository.checkKpiUsageInScores(mockKpiId1.toString());

      expect(scoreModel.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({
          'kpiCompletionStatus.kpiId': expect.any(Types.ObjectId),
        }),
      );
      expect(result).toBe(10);
    });

    it('should return 0 if not used', async () => {
      (scoreModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(0));

      const result = await repository.checkKpiUsageInScores(mockKpiId1.toString());

      expect(result).toBe(0);
    });
  });

  describe('checkSetUsageInScores', () => {
    it('should return count of scores for the set', async () => {
      (scoreModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(25));

      const result = await repository.checkSetUsageInScores(mockSetId.toString());

      expect(result).toBe(25);
    });

    it('should return 0 if no scores', async () => {
      (scoreModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(0));

      const result = await repository.checkSetUsageInScores(mockSetId.toString());

      expect(result).toBe(0);
    });
  });

  describe('getRecentScores', () => {
    it('should return recent scores with limit', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      const result = await repository.getRecentScores(10);

      expect(scoreModel.find).toHaveBeenCalled();
      const mockQuery = (scoreModel.find as jest.Mock).mock.results[0].value;
      expect(mockQuery.limit).toHaveBeenCalledWith(10);
    });

    it('should default to limit of 10', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.getRecentScores();

      const mockQuery = (scoreModel.find as jest.Mock).mock.results[0].value;
      expect(mockQuery.limit).toHaveBeenCalledWith(10);
    });

    it('should sort by createdAt descending', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.getRecentScores();

      const mockQuery = (scoreModel.find as jest.Mock).mock.results[0].value;
      expect(mockQuery.sort).toHaveBeenCalledWith({ createdAt: -1 });
    });

    it('should populate related fields', async () => {
      (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

      await repository.getRecentScores();

      const mockQuery = (scoreModel.find as jest.Mock).mock.results[0].value;
      expect(mockQuery.populate).toHaveBeenCalledTimes(3);
    });
  });

  describe('Edge Cases and Additional Coverage', () => {
    describe('findUserScores - comprehensive filtering', () => {
      it('should handle all filters combined', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findUserScores(mockUserId, {
          setId: mockSetId,
          period: '2026-W05',
          approvalStatus: ApprovalStatusV2.APPROVED,
          periodStartFrom: new Date('2026-02-01'),
          periodStartTo: new Date('2026-02-28'),
        });

        expect(scoreModel.find).toHaveBeenCalled();
      });

      it('should handle no filters', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findUserScores(mockUserId);

        expect(scoreModel.find).toHaveBeenCalled();
      });

      it('should handle only periodStartFrom', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findUserScores(mockUserId, {
          periodStartFrom: new Date('2026-02-01'),
        });

        expect(scoreModel.find).toHaveBeenCalled();
      });

      it('should handle only periodStartTo', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findUserScores(mockUserId, {
          periodStartTo: new Date('2026-02-28'),
        });

        expect(scoreModel.find).toHaveBeenCalled();
      });
    });

    describe('getScoreStats - edge cases', () => {
      it('should handle stats with no filters', async () => {
        const mockAggregateResult = [
          {
            _id: null,
            totalScores: 50,
            avgPoints: 6.5,
            approvedCount: 40,
            pendingCount: 8,
            rejectedCount: 2,
            totalCompletedKpis: 100,
            totalKpis: 150,
          },
        ];
        (scoreModel.aggregate as jest.Mock).mockResolvedValue(mockAggregateResult);

        const result = await repository.getScoreStats();

        expect(result.totalScores).toBe(50);
        expect(result.completionRate).toBeCloseTo(66.67, 1);
      });

      it('should handle 100% completion rate', async () => {
        const mockAggregateResult = [
          {
            _id: null,
            totalScores: 10,
            avgPoints: 10,
            approvedCount: 10,
            pendingCount: 0,
            rejectedCount: 0,
            totalCompletedKpis: 50,
            totalKpis: 50,
          },
        ];
        (scoreModel.aggregate as jest.Mock).mockResolvedValue(mockAggregateResult);

        const result = await repository.getScoreStats();

        expect(result.completionRate).toBe(100);
      });

      it('should handle 0% completion rate', async () => {
        const mockAggregateResult = [
          {
            _id: null,
            totalScores: 5,
            avgPoints: 0,
            approvedCount: 0,
            pendingCount: 5,
            rejectedCount: 0,
            totalCompletedKpis: 0,
            totalKpis: 25,
          },
        ];
        (scoreModel.aggregate as jest.Mock).mockResolvedValue(mockAggregateResult);

        const result = await repository.getScoreStats();

        expect(result.completionRate).toBe(0);
      });

      it('should round avgPoints to 2 decimal places', async () => {
        const mockAggregateResult = [
          {
            _id: null,
            totalScores: 3,
            avgPoints: 7.3333333,
            approvedCount: 3,
            pendingCount: 0,
            rejectedCount: 0,
            totalCompletedKpis: 15,
            totalKpis: 15,
          },
        ];
        (scoreModel.aggregate as jest.Mock).mockResolvedValue(mockAggregateResult);

        const result = await repository.getScoreStats();

        expect(result.avgPoints).toBe(7.33);
      });

      it('should filter by all date range parameters', async () => {
        (scoreModel.aggregate as jest.Mock).mockResolvedValue([]);

        await repository.getScoreStats({
          periodStartFrom: new Date('2026-02-01'),
          periodStartTo: new Date('2026-02-28'),
        });

        expect(scoreModel.aggregate).toHaveBeenCalled();
      });
    });

    describe('findPendingApprovals - limit handling', () => {
      it('should use default limit of 50', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findPendingApprovals();

        const mockQuery = (scoreModel.find as jest.Mock).mock.results[0].value;
        expect(mockQuery.limit).toHaveBeenCalledWith(50);
      });

      it('should filter only PENDING status', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findPendingApprovals();

        expect(scoreModel.find).toHaveBeenCalledWith(
          expect.objectContaining({ approvalStatus: ApprovalStatusV2.PENDING }),
        );
      });

      it('should sort by createdAt ascending (oldest first)', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findPendingApprovals();

        const mockQuery = (scoreModel.find as jest.Mock).mock.results[0].value;
        expect(mockQuery.sort).toHaveBeenCalledWith({ createdAt: 1 });
      });
    });

    describe('ObjectId handling', () => {
      it('should handle string userId in findUserScores', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findUserScores(mockUserId.toString());

        expect(scoreModel.find).toHaveBeenCalled();
      });

      it('should handle ObjectId userId in findUserScores', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findUserScores(mockUserId);

        expect(scoreModel.find).toHaveBeenCalled();
      });

      it('should handle string setId in findSetScores', async () => {
        (scoreModel.find as jest.Mock).mockReturnValue(createMockQuery([mockScore]));

        await repository.findSetScores(mockSetId.toString());

        expect(scoreModel.find).toHaveBeenCalled();
      });
    });
  });
});
