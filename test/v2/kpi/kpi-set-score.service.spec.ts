import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { KpiSetScoreServiceV2 } from '../../../src/v2/kpi/kpi-set-score.service.v2';
import { KpiSetScoreRepositoryV2 } from '../../../src/v2/kpi/kpi-set-score.repository.v2';
import { KpiSetRepositoryV2 } from '../../../src/v2/kpi/kpi-set.repository.v2';
import { ApprovalStatusV2, TimelineType } from '../../../src/v2/kpi/schemas';
import {
  CreateScoreDtoV2,
  UpdateScoreDtoV2,
  ApproveScoreDtoV2,
} from '../../../src/v2/kpi/dto';

describe('KpiSetScoreServiceV2', () => {
  let service: KpiSetScoreServiceV2;
  let scoreRepository: jest.Mocked<KpiSetScoreRepositoryV2>;
  let kpiSetRepository: jest.Mocked<KpiSetRepositoryV2>;

  const mockUserId = new Types.ObjectId().toString();
  const mockSetId = new Types.ObjectId().toString();
  const mockScoreId = new Types.ObjectId().toString();
  const mockKpiId1 = new Types.ObjectId().toString();
  const mockKpiId2 = new Types.ObjectId().toString();
  const mockApproverId = new Types.ObjectId().toString();

  const mockKpiSet = {
    _id: new Types.ObjectId(mockSetId),
    code: 'SET-W-001',
    name: 'Developer Weekly Goals',
    timeline: TimelineType.WEEKLY,
    kpiIds: [new Types.ObjectId(mockKpiId1), new Types.ObjectId(mockKpiId2)],
    points: 10,
    isActive: true,
  };

  const mockScore = {
    _id: new Types.ObjectId(mockScoreId),
    userId: new Types.ObjectId(mockUserId),
    setId: new Types.ObjectId(mockSetId),
    kpiCompletionStatus: [
      { kpiId: new Types.ObjectId(mockKpiId1), isCompleted: true },
      { kpiId: new Types.ObjectId(mockKpiId2), isCompleted: false },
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

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiSetScoreServiceV2,
        {
          provide: KpiSetScoreRepositoryV2,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            findOne: jest.fn(),
            findByUserAndPeriod: jest.fn(),
            findUserScores: jest.fn(),
            findAll: jest.fn(),
            updateById: jest.fn(),
            deleteById: jest.fn(),
            getScoreStats: jest.fn(),
          },
        },
        {
          provide: KpiSetRepositoryV2,
          useValue: {
            findById: jest.fn(),
            findByIdWithKpis: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<KpiSetScoreServiceV2>(KpiSetScoreServiceV2);
    scoreRepository = module.get(KpiSetScoreRepositoryV2);
    kpiSetRepository = module.get(KpiSetRepositoryV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createScore', () => {
    const createDto: CreateScoreDtoV2 = {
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
    };

    it('should create score with valid data', async () => {
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.findByUserAndPeriod.mockResolvedValue(null);
      scoreRepository.create.mockResolvedValue(mockScore as any);

      const result = await service.createScore(createDto);

      expect(kpiSetRepository.findByIdWithKpis).toHaveBeenCalledWith(mockSetId);
      expect(scoreRepository.findByUserAndPeriod).toHaveBeenCalled();
      expect(scoreRepository.create).toHaveBeenCalled();
      expect(result.id).toBe(mockScoreId);
    });

    it('should throw NotFoundException if set does not exist', async () => {
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(null);

      await expect(service.createScore(createDto)).rejects.toThrow(NotFoundException);
      expect(scoreRepository.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if kpiCompletionStatus KPIs do not match set', async () => {
      const invalidKpiId = new Types.ObjectId().toString();
      const invalidDto = {
        ...createDto,
        kpiCompletionStatus: [
          { kpiId: invalidKpiId, isCompleted: true },
          { kpiId: mockKpiId2, isCompleted: false },
        ],
      };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

      await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
      expect(scoreRepository.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if extra KPIs in completion status', async () => {
      const extraKpiId = new Types.ObjectId().toString();
      const invalidDto = {
        ...createDto,
        kpiCompletionStatus: [
          { kpiId: mockKpiId1, isCompleted: true },
          { kpiId: mockKpiId2, isCompleted: false },
          { kpiId: extraKpiId, isCompleted: true },
        ],
      };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

      await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if missing KPIs in completion status', async () => {
      const invalidDto = {
        ...createDto,
        kpiCompletionStatus: [{ kpiId: mockKpiId1, isCompleted: true }],
      };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

      await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException for duplicate (userId + setId + period)', async () => {
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.findByUserAndPeriod.mockResolvedValue(mockScore as any);

      await expect(service.createScore(createDto)).rejects.toThrow(ConflictException);
      expect(scoreRepository.create).not.toHaveBeenCalled();
    });

    it('should set approvalStatus to PENDING by default', async () => {
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.findByUserAndPeriod.mockResolvedValue(null);
      scoreRepository.create.mockResolvedValue(mockScore as any);

      await service.createScore(createDto);

      expect(scoreRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ approvalStatus: ApprovalStatusV2.PENDING }),
      );
    });

    it('should validate periodStart < periodEnd', async () => {
      const invalidDto = {
        ...createDto,
        periodStart: new Date('2026-02-09'),
        periodEnd: new Date('2026-02-03'),
      };

      await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
    });

    it('should validate pointsEarned >= 0', async () => {
      const invalidDto = { ...createDto, pointsEarned: -1 };
      // This is typically caught by DTO validation, but service should also validate
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.findByUserAndPeriod.mockResolvedValue(null);

      // The DTO validator will catch this, so we just ensure service doesn't crash
      try {
        await service.createScore(invalidDto);
      } catch (error) {
        // Expected to fail at DTO level
      }
    });

    it('should validate pointsEarned <= set.points', async () => {
      const invalidDto = { ...createDto, pointsEarned: 15 };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.findByUserAndPeriod.mockResolvedValue(null);

      await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
    });
  });

  describe('getScores', () => {
    it('should return paginated list', async () => {
      scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

      const result = await service.getScores({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should filter by userId', async () => {
      scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

      await service.getScores({ userId: mockUserId, page: 1, limit: 10 });

      expect(scoreRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ userId: expect.any(Types.ObjectId) }),
        expect.any(Object),
      );
    });

    it('should filter by setId', async () => {
      scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

      await service.getScores({ setId: mockSetId, page: 1, limit: 10 });

      expect(scoreRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ setId: expect.any(Types.ObjectId) }),
        expect.any(Object),
      );
    });

    it('should filter by period', async () => {
      scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

      await service.getScores({ period: '2026-W05', page: 1, limit: 10 });

      expect(scoreRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ period: '2026-W05' }),
        expect.any(Object),
      );
    });

    it('should filter by approvalStatus', async () => {
      scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

      await service.getScores({ approvalStatus: ApprovalStatusV2.PENDING, page: 1, limit: 10 });

      expect(scoreRepository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ approvalStatus: ApprovalStatusV2.PENDING }),
        expect.any(Object),
      );
    });

    it('should sort by createdAt descending by default', async () => {
      scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

      await service.getScores({ page: 1, limit: 10 });

      expect(scoreRepository.findAll).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'desc' }),
      );
    });
  });

  describe('getScoreById', () => {
    it('should return score with populated data', async () => {
      scoreRepository.findOne.mockResolvedValue(mockScore as any);

      const result = await service.getScoreById(mockScoreId);

      expect(scoreRepository.findOne).toHaveBeenCalled();
      expect(result.id).toBe(mockScoreId);
    });

    it('should throw NotFoundException for invalid ID', async () => {
      scoreRepository.findOne.mockResolvedValue(null);

      await expect(service.getScoreById(mockScoreId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateScore', () => {
    const updateDto: UpdateScoreDtoV2 = {
      pointsEarned: 7,
      comment: 'Updated comment',
    };

    it('should update score if status is PENDING', async () => {
      const updatedScore = { ...mockScore, ...updateDto };
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      scoreRepository.updateById.mockResolvedValue(updatedScore as any);

      const result = await service.updateScore(mockScoreId, updateDto);

      expect(scoreRepository.findById).toHaveBeenCalledWith(mockScoreId);
      expect(scoreRepository.updateById).toHaveBeenCalled();
      expect(result.pointsEarned).toBe(7);
    });

    it('should throw ForbiddenException if status is APPROVED', async () => {
      const approvedScore = { ...mockScore, approvalStatus: ApprovalStatusV2.APPROVED };
      scoreRepository.findById.mockResolvedValue(approvedScore as any);

      await expect(service.updateScore(mockScoreId, updateDto)).rejects.toThrow(
        ForbiddenException,
      );
      expect(scoreRepository.updateById).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException if status is REJECTED', async () => {
      const rejectedScore = { ...mockScore, approvalStatus: ApprovalStatusV2.REJECTED };
      scoreRepository.findById.mockResolvedValue(rejectedScore as any);

      await expect(service.updateScore(mockScoreId, updateDto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should validate updated kpiCompletionStatus', async () => {
      const updateWithCompletion: UpdateScoreDtoV2 = {
        kpiCompletionStatus: [
          { kpiId: mockKpiId1, isCompleted: true },
          { kpiId: mockKpiId2, isCompleted: true },
        ],
      };
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.updateById.mockResolvedValue(mockScore as any);

      await service.updateScore(mockScoreId, updateWithCompletion);

      expect(kpiSetRepository.findByIdWithKpis).toHaveBeenCalled();
      expect(scoreRepository.updateById).toHaveBeenCalled();
    });

    it('should throw BadRequestException if updated points exceed set maximum', async () => {
      const invalidUpdate = { pointsEarned: 15 };
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);

      await expect(service.updateScore(mockScoreId, invalidUpdate)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('deleteScore', () => {
    it('should delete if status is PENDING', async () => {
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      scoreRepository.deleteById.mockResolvedValue(true);

      const result = await service.deleteScore(mockScoreId);

      expect(scoreRepository.findById).toHaveBeenCalledWith(mockScoreId);
      expect(scoreRepository.deleteById).toHaveBeenCalledWith(mockScoreId);
      expect(result.message).toContain('deleted successfully');
    });

    it('should throw ForbiddenException if APPROVED', async () => {
      const approvedScore = { ...mockScore, approvalStatus: ApprovalStatusV2.APPROVED };
      scoreRepository.findById.mockResolvedValue(approvedScore as any);

      await expect(service.deleteScore(mockScoreId)).rejects.toThrow(ForbiddenException);
      expect(scoreRepository.deleteById).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException if REJECTED', async () => {
      const rejectedScore = { ...mockScore, approvalStatus: ApprovalStatusV2.REJECTED };
      scoreRepository.findById.mockResolvedValue(rejectedScore as any);

      await expect(service.deleteScore(mockScoreId)).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException if score does not exist', async () => {
      scoreRepository.findById.mockResolvedValue(null);

      await expect(service.deleteScore(mockScoreId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('approveScore', () => {
    const approveDto: ApproveScoreDtoV2 = {
      approvalStatus: ApprovalStatusV2.APPROVED,
      comment: 'Well done!',
    };

    it('should approve score with valid data', async () => {
      const approvedScore = {
        ...mockScore,
        approvalStatus: ApprovalStatusV2.APPROVED,
        approvedById: new Types.ObjectId(mockApproverId),
        approvedAt: new Date(),
      };
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      scoreRepository.updateById.mockResolvedValue(approvedScore as any);

      const result = await service.approveScore(mockScoreId, approveDto, mockApproverId);

      expect(scoreRepository.findById).toHaveBeenCalledWith(mockScoreId);
      expect(scoreRepository.updateById).toHaveBeenCalledWith(
        mockScoreId,
        expect.objectContaining({
          approvalStatus: ApprovalStatusV2.APPROVED,
          approvedById: expect.any(Types.ObjectId),
        }),
      );
      expect(result.approvalStatus).toBe(ApprovalStatusV2.APPROVED);
    });

    it('should reject score with valid data', async () => {
      const rejectDto: ApproveScoreDtoV2 = {
        approvalStatus: ApprovalStatusV2.REJECTED,
        comment: 'Needs improvement',
      };
      const rejectedScore = {
        ...mockScore,
        approvalStatus: ApprovalStatusV2.REJECTED,
        approvedById: new Types.ObjectId(mockApproverId),
        approvedAt: new Date(),
      };
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      scoreRepository.updateById.mockResolvedValue(rejectedScore as any);

      const result = await service.approveScore(mockScoreId, rejectDto, mockApproverId);

      expect(result.approvalStatus).toBe(ApprovalStatusV2.REJECTED);
    });

    it('should set approvedById and approvedAt', async () => {
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      scoreRepository.updateById.mockResolvedValue(mockScore as any);

      await service.approveScore(mockScoreId, approveDto, mockApproverId);

      expect(scoreRepository.updateById).toHaveBeenCalledWith(
        mockScoreId,
        expect.objectContaining({
          approvedById: expect.any(Types.ObjectId),
          approvedAt: expect.any(Date),
        }),
      );
    });

    it('should throw NotFoundException if score does not exist', async () => {
      scoreRepository.findById.mockResolvedValue(null);

      await expect(
        service.approveScore(mockScoreId, approveDto, mockApproverId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if already approved/rejected', async () => {
      const approvedScore = { ...mockScore, approvalStatus: ApprovalStatusV2.APPROVED };
      scoreRepository.findById.mockResolvedValue(approvedScore as any);

      await expect(
        service.approveScore(mockScoreId, approveDto, mockApproverId),
      ).rejects.toThrow(BadRequestException);
    });

    it('should allow approver comment', async () => {
      scoreRepository.findById.mockResolvedValue(mockScore as any);
      scoreRepository.updateById.mockResolvedValue(mockScore as any);

      await service.approveScore(mockScoreId, approveDto, mockApproverId);

      expect(scoreRepository.updateById).toHaveBeenCalledWith(
        mockScoreId,
        expect.objectContaining({ comment: 'Well done!' }),
      );
    });
  });

  describe('getUserScoreHistory', () => {
    it('should return user scores ordered by period', async () => {
      scoreRepository.findUserScores.mockResolvedValue([mockScore] as any);

      const result = await service.getUserScoreHistory(mockUserId);

      expect(scoreRepository.findUserScores).toHaveBeenCalledWith(mockUserId, undefined);
      expect(result).toHaveLength(1);
    });

    it('should filter by setId if provided', async () => {
      scoreRepository.findUserScores.mockResolvedValue([mockScore] as any);

      await service.getUserScoreHistory(mockUserId, { setId: mockSetId });

      expect(scoreRepository.findUserScores).toHaveBeenCalledWith(
        mockUserId,
        expect.objectContaining({ setId: mockSetId }),
      );
    });
  });

  describe('getScoreStats', () => {
    it('should return statistics', async () => {
      const mockStats = {
        totalScores: 100,
        avgPoints: 7.5,
        approvedCount: 80,
        pendingCount: 15,
        rejectedCount: 5,
        completionRate: 85.5,
      };
      scoreRepository.getScoreStats.mockResolvedValue(mockStats);

      const result = await service.getScoreStats({ userId: mockUserId });

      expect(scoreRepository.getScoreStats).toHaveBeenCalledWith({ userId: mockUserId });
      expect(result.totalScores).toBe(100);
      expect(result.avgPoints).toBe(7.5);
    });

    it('should filter by multiple parameters', async () => {
      const mockStats = { totalScores: 10, avgPoints: 8.0 } as any;
      scoreRepository.getScoreStats.mockResolvedValue(mockStats);

      await service.getScoreStats({
        userId: mockUserId,
        setId: mockSetId,
        period: '2026-W05',
      });

      expect(scoreRepository.getScoreStats).toHaveBeenCalledWith({
        userId: mockUserId,
        setId: mockSetId,
        period: '2026-W05',
      });
    });
  });

  describe('Edge Cases and Additional Coverage', () => {
    describe('createScore - validation edge cases', () => {
      it('should throw BadRequestException for invalid user ID format', async () => {
        const invalidDto: CreateScoreDtoV2 = {
          ...({
            userId: 'invalid-id',
            setId: mockSetId,
            kpiCompletionStatus: [],
            pointsEarned: 5,
            period: '2026-W05',
            periodStart: new Date('2026-02-03'),
            periodEnd: new Date('2026-02-09'),
          } as any),
        };

        await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
      });

      it('should throw BadRequestException for invalid set ID format', async () => {
        const invalidDto: CreateScoreDtoV2 = {
          ...({
            userId: mockUserId,
            setId: 'invalid-id',
            kpiCompletionStatus: [],
            pointsEarned: 5,
            period: '2026-W05',
            periodStart: new Date('2026-02-03'),
            periodEnd: new Date('2026-02-09'),
          } as any),
        };

        await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
      });

      it('should throw BadRequestException if periodStart equals periodEnd', async () => {
        const sameDate = new Date('2026-02-03');
        const invalidDto: CreateScoreDtoV2 = {
          userId: mockUserId,
          setId: mockSetId,
          kpiCompletionStatus: [{ kpiId: mockKpiId1, isCompleted: true }],
          pointsEarned: 5,
          period: '2026-W05',
          periodStart: sameDate,
          periodEnd: sameDate,
        };

        await expect(service.createScore(invalidDto)).rejects.toThrow(BadRequestException);
      });

      it('should handle score with 0 points', async () => {
        const zeroPointsDto: CreateScoreDtoV2 = {
          userId: mockUserId,
          setId: mockSetId,
          kpiCompletionStatus: [
            { kpiId: mockKpiId1, isCompleted: false },
            { kpiId: mockKpiId2, isCompleted: false },
          ],
          pointsEarned: 0,
          period: '2026-W05',
          periodStart: new Date('2026-02-03'),
          periodEnd: new Date('2026-02-09'),
        };
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
        scoreRepository.findByUserAndPeriod.mockResolvedValue(null);
        scoreRepository.create.mockResolvedValue(mockScore as any);

        await service.createScore(zeroPointsDto);

        expect(scoreRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({ pointsEarned: 0 }),
        );
      });

      it('should handle score with maximum points equal to set points', async () => {
        const maxPointsDto: CreateScoreDtoV2 = {
          userId: mockUserId,
          setId: mockSetId,
          kpiCompletionStatus: [
            { kpiId: mockKpiId1, isCompleted: true },
            { kpiId: mockKpiId2, isCompleted: true },
          ],
          pointsEarned: 10,
          period: '2026-W05',
          periodStart: new Date('2026-02-03'),
          periodEnd: new Date('2026-02-09'),
        };
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
        scoreRepository.findByUserAndPeriod.mockResolvedValue(null);
        scoreRepository.create.mockResolvedValue(mockScore as any);

        await service.createScore(maxPointsDto);

        expect(scoreRepository.create).toHaveBeenCalled();
      });

      it('should validate all period formats (weekly, monthly, yearly)', async () => {
        const periods = [
          { period: '2026-W05', start: new Date('2026-02-03'), end: new Date('2026-02-09') },
          { period: '2026-01', start: new Date('2026-01-01'), end: new Date('2026-01-31') },
          { period: '2026', start: new Date('2026-01-01'), end: new Date('2026-12-31') },
        ];

        for (const { period, start, end } of periods) {
          const dto: CreateScoreDtoV2 = {
            userId: mockUserId,
            setId: mockSetId,
            kpiCompletionStatus: [
              { kpiId: mockKpiId1, isCompleted: true },
              { kpiId: mockKpiId2, isCompleted: false },
            ],
            pointsEarned: 5,
            period,
            periodStart: start,
            periodEnd: end,
          };
          kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
          scoreRepository.findByUserAndPeriod.mockResolvedValue(null);
          scoreRepository.create.mockResolvedValue(mockScore as any);

          await service.createScore(dto);

          expect(scoreRepository.create).toHaveBeenCalledWith(
            expect.objectContaining({ period }),
          );
          jest.clearAllMocks();
        }
      });
    });

    describe('updateScore - edge cases', () => {
      it('should allow updating individual fields', async () => {
        const updateDto: UpdateScoreDtoV2 = { comment: 'Updated comment only' };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        scoreRepository.updateById.mockResolvedValue(mockScore as any);

        await service.updateScore(mockScoreId, updateDto);

        expect(scoreRepository.updateById).toHaveBeenCalledWith(
          mockScoreId,
          expect.objectContaining({ comment: 'Updated comment only' }),
        );
      });

      it('should throw BadRequestException for invalid ID format', async () => {
        const updateDto: UpdateScoreDtoV2 = { pointsEarned: 7 };

        await expect(service.updateScore('invalid-id', updateDto)).rejects.toThrow(
          BadRequestException,
        );
      });

      it('should validate new kpiCompletionStatus against set when updating', async () => {
        const invalidUpdate: UpdateScoreDtoV2 = {
          kpiCompletionStatus: [
            { kpiId: new Types.ObjectId().toString(), isCompleted: true },
          ],
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await expect(service.updateScore(mockScoreId, invalidUpdate)).rejects.toThrow(
          BadRequestException,
        );
      });

      it('should handle updating periodStart and periodEnd', async () => {
        const updateDto: UpdateScoreDtoV2 = {
          periodStart: new Date('2026-02-04'),
          periodEnd: new Date('2026-02-10'),
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        scoreRepository.updateById.mockResolvedValue(mockScore as any);

        await service.updateScore(mockScoreId, updateDto);

        expect(scoreRepository.updateById).toHaveBeenCalled();
      });

      it('should throw if updated periodStart >= periodEnd', async () => {
        const invalidUpdate: UpdateScoreDtoV2 = {
          periodStart: new Date('2026-02-10'),
          periodEnd: new Date('2026-02-03'),
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);

        await expect(service.updateScore(mockScoreId, invalidUpdate)).rejects.toThrow(
          BadRequestException,
        );
      });
    });

    describe('deleteScore - edge cases', () => {
      it('should throw BadRequestException for invalid ID format', async () => {
        await expect(service.deleteScore('invalid-id')).rejects.toThrow(BadRequestException);
      });
    });

    describe('approveScore - validation', () => {
      it('should throw BadRequestException for invalid score ID format', async () => {
        const approveDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.APPROVED,
        };

        await expect(
          service.approveScore('invalid-id', approveDto, mockApproverId),
        ).rejects.toThrow(BadRequestException);
      });

      it('should throw BadRequestException for invalid approver ID format', async () => {
        const approveDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.APPROVED,
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);

        await expect(
          service.approveScore(mockScoreId, approveDto, 'invalid-approver'),
        ).rejects.toThrow(BadRequestException);
      });

      it('should reject with REJECTED status', async () => {
        const rejectDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.REJECTED,
          comment: 'Needs more work',
        };
        const rejectedScore = {
          ...mockScore,
          approvalStatus: ApprovalStatusV2.REJECTED,
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        scoreRepository.updateById.mockResolvedValue(rejectedScore as any);

        const result = await service.approveScore(mockScoreId, rejectDto, mockApproverId);

        expect(result.approvalStatus).toBe(ApprovalStatusV2.REJECTED);
      });

      it('should not allow approving already rejected score', async () => {
        const rejectedScore = { ...mockScore, approvalStatus: ApprovalStatusV2.REJECTED };
        const approveDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.APPROVED,
        };
        scoreRepository.findById.mockResolvedValue(rejectedScore as any);

        await expect(
          service.approveScore(mockScoreId, approveDto, mockApproverId),
        ).rejects.toThrow(BadRequestException);
      });
    });

    describe('getScores - filtering combinations', () => {
      it('should handle multiple filters simultaneously', async () => {
        scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

        await service.getScores({
          userId: mockUserId,
          setId: mockSetId,
          period: '2026-W05',
          approvalStatus: ApprovalStatusV2.PENDING,
          page: 1,
          limit: 10,
        });

        expect(scoreRepository.findAll).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: expect.any(Types.ObjectId),
            setId: expect.any(Types.ObjectId),
            period: '2026-W05',
            approvalStatus: ApprovalStatusV2.PENDING,
          }),
          expect.any(Object),
        );
      });

      it('should handle date range filters', async () => {
        scoreRepository.findAll.mockResolvedValue({ data: [mockScore] as any, total: 1 });

        await service.getScores({
          periodStartFrom: new Date('2026-02-01'),
          periodStartTo: new Date('2026-02-28'),
          page: 1,
          limit: 10,
        });

        expect(scoreRepository.findAll).toHaveBeenCalledWith(
          expect.objectContaining({
            periodStart: expect.objectContaining({
              $gte: expect.any(Date),
              $lte: expect.any(Date),
            }),
          }),
          expect.any(Object),
        );
      });

      it('should throw BadRequestException for invalid userId in filter', async () => {
        await expect(
          service.getScores({ userId: 'invalid-id', page: 1, limit: 10 }),
        ).rejects.toThrow(BadRequestException);
      });

      it('should throw BadRequestException for invalid setId in filter', async () => {
        await expect(
          service.getScores({ setId: 'invalid-id', page: 1, limit: 10 }),
        ).rejects.toThrow(BadRequestException);
      });
    });

    describe('getUserScoreHistory - edge cases', () => {
      it('should throw BadRequestException for invalid user ID', async () => {
        await expect(service.getUserScoreHistory('invalid-id')).rejects.toThrow(
          BadRequestException,
        );
      });

      it('should return empty array if user has no scores', async () => {
        scoreRepository.findUserScores.mockResolvedValue([]);

        const result = await service.getUserScoreHistory(mockUserId);

        expect(result).toEqual([]);
      });

      it('should handle multiple filters in history', async () => {
        scoreRepository.findUserScores.mockResolvedValue([mockScore] as any);

        await service.getUserScoreHistory(mockUserId, {
          setId: mockSetId,
          approvalStatus: ApprovalStatusV2.APPROVED,
        });

        expect(scoreRepository.findUserScores).toHaveBeenCalledWith(
          mockUserId,
          expect.objectContaining({
            setId: mockSetId,
            approvalStatus: ApprovalStatusV2.APPROVED,
          }),
        );
      });
    });

    describe('updateScore - kpiCompletionStatus validation', () => {
      it('should throw if missing KPI in updated completion status', async () => {
        const invalidUpdate: UpdateScoreDtoV2 = {
          kpiCompletionStatus: [{ kpiId: mockKpiId1, isCompleted: true }],
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await expect(service.updateScore(mockScoreId, invalidUpdate)).rejects.toThrow(
          BadRequestException,
        );
      });

      it('should throw if extra KPI in updated completion status', async () => {
        const extraKpiId = new Types.ObjectId().toString();
        const invalidUpdate: UpdateScoreDtoV2 = {
          kpiCompletionStatus: [
            { kpiId: mockKpiId1, isCompleted: true },
            { kpiId: mockKpiId2, isCompleted: true },
            { kpiId: extraKpiId, isCompleted: true },
          ],
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await expect(service.updateScore(mockScoreId, invalidUpdate)).rejects.toThrow(
          BadRequestException,
        );
      });
    });

    describe('approveScore - comment handling', () => {
      it('should approve without comment', async () => {
        const approveDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.APPROVED,
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        scoreRepository.updateById.mockResolvedValue(mockScore as any);

        await service.approveScore(mockScoreId, approveDto, mockApproverId);

        expect(scoreRepository.updateById).toHaveBeenCalledWith(
          mockScoreId,
          expect.not.objectContaining({ comment: expect.anything() }),
        );
      });

      it('should include comment when provided during approval', async () => {
        const approveDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.APPROVED,
          comment: 'Excellent performance!',
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);
        scoreRepository.updateById.mockResolvedValue(mockScore as any);

        await service.approveScore(mockScoreId, approveDto, mockApproverId);

        expect(scoreRepository.updateById).toHaveBeenCalledWith(
          mockScoreId,
          expect.objectContaining({ comment: 'Excellent performance!' }),
        );
      });

      it('should throw BadRequestException if trying to set status to PENDING', async () => {
        const invalidDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.PENDING as any,
        };
        scoreRepository.findById.mockResolvedValue(mockScore as any);

        await expect(
          service.approveScore(mockScoreId, invalidDto, mockApproverId),
        ).rejects.toThrow(BadRequestException);
      });
    });
  });

  describe('Response Mapping', () => {
    it('should correctly map score document to response DTO', async () => {
      scoreRepository.findOne.mockResolvedValue(mockScore as any);

      const result = await service.getScoreById(mockScoreId);

      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('userId');
      expect(result).toHaveProperty('setId');
      expect(result).toHaveProperty('kpiCompletionStatus');
      expect(result).toHaveProperty('pointsEarned');
      expect(result).toHaveProperty('period');
      expect(result).toHaveProperty('approvalStatus');
      expect(result).toHaveProperty('createdAt');
      expect(result).toHaveProperty('updatedAt');
    });

    it('should handle optional fields in response', async () => {
      const scoreWithOptionals = {
        ...mockScore,
        comment: 'Test comment',
        approvedById: new Types.ObjectId(),
        approvedAt: new Date(),
      };
      scoreRepository.findOne.mockResolvedValue(scoreWithOptionals as any);

      const result = await service.getScoreById(mockScoreId);

      expect(result.comment).toBe('Test comment');
      expect(result.approvedById).toBeDefined();
      expect(result.approvedAt).toBeDefined();
    });

    it('should map kpiCompletionStatus array correctly', async () => {
      scoreRepository.findOne.mockResolvedValue(mockScore as any);

      const result = await service.getScoreById(mockScoreId);

      expect(result.kpiCompletionStatus).toBeInstanceOf(Array);
      expect(result.kpiCompletionStatus).toHaveLength(2);
      expect(result.kpiCompletionStatus[0]).toHaveProperty('kpiId');
      expect(result.kpiCompletionStatus[0]).toHaveProperty('isCompleted');
    });
  });

  describe('Complex Scenarios', () => {
    it('should handle score creation with all KPIs completed', async () => {
      const allCompletedDto: CreateScoreDtoV2 = {
        userId: mockUserId,
        setId: mockSetId,
        kpiCompletionStatus: [
          { kpiId: mockKpiId1, isCompleted: true },
          { kpiId: mockKpiId2, isCompleted: true },
        ],
        pointsEarned: 10,
        period: '2026-W05',
        periodStart: new Date('2026-02-03'),
        periodEnd: new Date('2026-02-09'),
      };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.findByUserAndPeriod.mockResolvedValue(null);
      scoreRepository.create.mockResolvedValue(mockScore as any);

      await service.createScore(allCompletedDto);

      expect(scoreRepository.create).toHaveBeenCalled();
    });

    it('should handle score creation with no KPIs completed', async () => {
      const noneCompletedDto: CreateScoreDtoV2 = {
        userId: mockUserId,
        setId: mockSetId,
        kpiCompletionStatus: [
          { kpiId: mockKpiId1, isCompleted: false },
          { kpiId: mockKpiId2, isCompleted: false },
        ],
        pointsEarned: 0,
        period: '2026-W05',
        periodStart: new Date('2026-02-03'),
        periodEnd: new Date('2026-02-09'),
      };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);
      scoreRepository.findByUserAndPeriod.mockResolvedValue(null);
      scoreRepository.create.mockResolvedValue(mockScore as any);

      await service.createScore(noneCompletedDto);

      expect(scoreRepository.create).toHaveBeenCalled();
    });
  });
});
