import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { KpiControllerV2 } from '../../../src/v2/kpi/kpi.controller.v2';
import { KpiServiceV2 } from '../../../src/v2/kpi/kpi.service.v2';
import { KpiSetServiceV2 } from '../../../src/v2/kpi/kpi-set.service.v2';
import { KpiSetAssignmentServiceV2 } from '../../../src/v2/kpi/kpi-set-assignment.service.v2';
import { KpiSetScoreServiceV2 } from '../../../src/v2/kpi/kpi-set-score.service.v2';
import { TimelineType, ApprovalStatusV2, AssignmentStatusV2 } from '../../../src/v2/kpi/schemas';
import {
  CreateKpiDtoV2,
  CreateKpiSetDtoV2,
  CreateAssignmentDtoV2,
  CreateScoreDtoV2,
  ApproveScoreDtoV2,
} from '../../../src/v2/kpi/dto';

describe('KpiControllerV2', () => {
  let controller: KpiControllerV2;
  let kpiService: jest.Mocked<KpiServiceV2>;
  let kpiSetService: jest.Mocked<KpiSetServiceV2>;
  let assignmentService: jest.Mocked<KpiSetAssignmentServiceV2>;
  let scoreService: jest.Mocked<KpiSetScoreServiceV2>;

  const mockKpiId = new Types.ObjectId().toString();
  const mockSetId = new Types.ObjectId().toString();
  const mockUserId = new Types.ObjectId().toString();
  const mockAssignmentId = new Types.ObjectId().toString();
  const mockScoreId = new Types.ObjectId().toString();

  const mockAuthRequest = {
    user: {
      sub: mockUserId,
      email: 'test@company.com',
      role: 'EMPLOYEE',
    },
  };

  const mockKpiResponse = {
    id: mockKpiId,
    code: 'KPI001',
    name: 'Complete Code Reviews',
    description: 'Review PRs',
    category: 'Development',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [KpiControllerV2],
      providers: [
        {
          provide: KpiServiceV2,
          useValue: {
            createKpi: jest.fn(),
            getKpis: jest.fn(),
            getKpiById: jest.fn(),
            updateKpi: jest.fn(),
            deleteKpi: jest.fn(),
            getCategories: jest.fn(),
          },
        },
        {
          provide: KpiSetServiceV2,
          useValue: {
            createKpiSet: jest.fn(),
            getKpiSets: jest.fn(),
            getKpiSetById: jest.fn(),
            updateKpiSet: jest.fn(),
            deleteKpiSet: jest.fn(),
          },
        },
        {
          provide: KpiSetAssignmentServiceV2,
          useValue: {
            createAssignment: jest.fn(),
            bulkCreateAssignments: jest.fn(),
            getAssignmentById: jest.fn(),
            updateAssignment: jest.fn(),
            deleteAssignment: jest.fn(),
            getAssignmentsList: jest.fn(),
            getAssignmentStats: jest.fn(),
          },
        },
        {
          provide: KpiSetScoreServiceV2,
          useValue: {
            createScore: jest.fn(),
            getScores: jest.fn(),
            getScoreById: jest.fn(),
            updateScore: jest.fn(),
            deleteScore: jest.fn(),
            approveScore: jest.fn(),
            getUserScoreHistory: jest.fn(),
            getScoreStats: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<KpiControllerV2>(KpiControllerV2);
    kpiService = module.get(KpiServiceV2);
    kpiSetService = module.get(KpiSetServiceV2);
    assignmentService = module.get(KpiSetAssignmentServiceV2);
    scoreService = module.get(KpiSetScoreServiceV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('KPI Endpoints', () => {
    describe('POST /v2/kpi/kpis', () => {
      it('should create a KPI', async () => {
        const createDto: CreateKpiDtoV2 = {
          code: 'KPI001',
          name: 'Complete Code Reviews',
          category: 'Development',
          isActive: true,
        };
        kpiService.createKpi.mockResolvedValue(mockKpiResponse);

        const result = await controller.createKpi(createDto);

        expect(kpiService.createKpi).toHaveBeenCalledWith(createDto);
        expect(result).toEqual(mockKpiResponse);
      });
    });

    describe('GET /v2/kpi/kpis', () => {
      it('should return list of KPIs', async () => {
        const mockResponse = {
          data: [mockKpiResponse],
          total: 1,
          page: 1,
          limit: 10,
          totalPages: 1,
        };
        kpiService.getKpis.mockResolvedValue(mockResponse);

        const result = await controller.getKpis({ page: 1, limit: 10 });

        expect(kpiService.getKpis).toHaveBeenCalled();
        expect(result.data).toHaveLength(1);
      });
    });

    describe('GET /v2/kpi/kpis/categories', () => {
      it('should return unique categories', async () => {
        const categories = ['Development', 'Testing'];
        kpiService.getCategories.mockResolvedValue(categories);

        const result = await controller.getKpiCategories();

        expect(result).toEqual(categories);
      });
    });

    describe('GET /v2/kpi/kpis/:id', () => {
      it('should return KPI by ID', async () => {
        kpiService.getKpiById.mockResolvedValue(mockKpiResponse);

        const result = await controller.getKpiById(mockKpiId);

        expect(kpiService.getKpiById).toHaveBeenCalledWith(mockKpiId);
        expect(result).toEqual(mockKpiResponse);
      });
    });

    describe('PUT /v2/kpi/kpis/:id', () => {
      it('should update KPI', async () => {
        const updateDto = { name: 'Updated Name' };
        kpiService.updateKpi.mockResolvedValue({ ...mockKpiResponse, ...updateDto });

        const result = await controller.updateKpi(mockKpiId, updateDto);

        expect(kpiService.updateKpi).toHaveBeenCalledWith(mockKpiId, updateDto);
        expect(result.name).toBe('Updated Name');
      });
    });

    describe('DELETE /v2/kpi/kpis/:id', () => {
      it('should delete KPI', async () => {
        const deleteResponse = { message: 'KPI deleted successfully' };
        kpiService.deleteKpi.mockResolvedValue(deleteResponse);

        const result = await controller.deleteKpi(mockKpiId);

        expect(kpiService.deleteKpi).toHaveBeenCalledWith(mockKpiId);
        expect(result.message).toContain('deleted');
      });
    });
  });

  describe('KPI Set Endpoints', () => {
    const mockSetResponse = {
      id: mockSetId,
      code: 'SET-W-001',
      name: 'Developer Weekly Goals',
      timeline: TimelineType.WEEKLY,
      kpiCount: 5,
      points: 10,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    describe('POST /v2/kpi/sets', () => {
      it('should create a KPI Set', async () => {
        const createDto: CreateKpiSetDtoV2 = {
          code: 'SET-W-001',
          name: 'Developer Weekly Goals',
          timeline: TimelineType.WEEKLY,
          kpiIds: [mockKpiId],
          points: 10,
        };
        kpiSetService.createKpiSet.mockResolvedValue(mockSetResponse as any);

        const result = await controller.createKpiSet(createDto);

        expect(kpiSetService.createKpiSet).toHaveBeenCalledWith(createDto);
        expect(result).toEqual(mockSetResponse);
      });
    });

    describe('GET /v2/kpi/kpi-sets', () => {
      it('should return list of KPI Sets', async () => {
        const mockResponse = { data: [mockSetResponse], total: 1, filteredBy: 'WEEKLY' };
        kpiSetService.getKpiSets.mockResolvedValue(mockResponse as any);

        const result = await controller.getKpiSets({ period: TimelineType.WEEKLY });

        expect(kpiSetService.getKpiSets).toHaveBeenCalled();
        expect(result.data).toHaveLength(1);
      });
    });

    describe('GET /v2/kpi/sets/:id', () => {
      it('should return KPI Set by ID', async () => {
        kpiSetService.getKpiSetById.mockResolvedValue(mockSetResponse as any);

        const result = await controller.getKpiSetById(mockSetId);

        expect(kpiSetService.getKpiSetById).toHaveBeenCalledWith(mockSetId);
        expect(result).toEqual(mockSetResponse);
      });
    });

    describe('PUT /v2/kpi/sets/:id', () => {
      it('should update KPI Set', async () => {
        const updateDto = { name: 'Updated Set Name' };
        kpiSetService.updateKpiSet.mockResolvedValue({ ...mockSetResponse, ...updateDto } as any);

        const result = await controller.updateKpiSet(mockSetId, updateDto);

        expect(kpiSetService.updateKpiSet).toHaveBeenCalledWith(mockSetId, updateDto);
      });
    });

    describe('DELETE /v2/kpi/sets/:id', () => {
      it('should delete KPI Set', async () => {
        const deleteResponse = { message: 'Set deleted successfully' };
        kpiSetService.deleteKpiSet.mockResolvedValue(deleteResponse);

        const result = await controller.deleteKpiSet(mockSetId);

        expect(kpiSetService.deleteKpiSet).toHaveBeenCalledWith(mockSetId);
      });
    });
  });

  describe('Assignment Endpoints', () => {
    const mockAssignmentResponse = {
      id: mockAssignmentId,
      userId: mockUserId,
      setId: mockSetId,
      status: AssignmentStatusV2.ACTIVE,
      assignedDate: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    describe('POST /v2/kpi/assignments', () => {
      it('should create assignment', async () => {
        const createDto: CreateAssignmentDtoV2 = {
          userId: mockUserId,
          setId: mockSetId,
        };
        assignmentService.createAssignment.mockResolvedValue(mockAssignmentResponse);

        const result = await controller.createAssignment(createDto);

        expect(assignmentService.createAssignment).toHaveBeenCalledWith(createDto);
        expect(result).toEqual(mockAssignmentResponse);
      });
    });

    describe('POST /v2/kpi/assignments/bulk', () => {
      it('should bulk create assignments', async () => {
        const bulkDto = { userIds: [mockUserId], setId: mockSetId };
        const bulkResponse = { created: 1, skipped: 0, message: 'Created 1' };
        assignmentService.bulkCreateAssignments.mockResolvedValue(bulkResponse);

        const result = await controller.bulkCreateAssignments(bulkDto);

        expect(result.created).toBe(1);
      });
    });

    describe('GET /v2/kpi/set-assignments', () => {
      it('should return paginated assignments', async () => {
        const mockResponse = { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
        assignmentService.getAssignmentsList.mockResolvedValue(mockResponse);

        const result = await controller.getAssignmentsList({ page: 1, limit: 10 });

        expect(assignmentService.getAssignmentsList).toHaveBeenCalled();
        expect(result).toEqual(mockResponse);
      });
    });

    describe('GET /v2/kpi/assignments/:id', () => {
      it('should return assignment by ID', async () => {
        assignmentService.getAssignmentById.mockResolvedValue(mockAssignmentResponse);

        const result = await controller.getAssignmentById(mockAssignmentId);

        expect(result).toEqual(mockAssignmentResponse);
      });
    });

    describe('PUT /v2/kpi/assignments/:id', () => {
      it('should update assignment', async () => {
        const updateDto = { status: AssignmentStatusV2.INACTIVE };
        assignmentService.updateAssignment.mockResolvedValue(mockAssignmentResponse);

        const result = await controller.updateAssignment(mockAssignmentId, updateDto);

        expect(assignmentService.updateAssignment).toHaveBeenCalledWith(mockAssignmentId, updateDto);
      });
    });

    describe('DELETE /v2/kpi/assignments/:id', () => {
      it('should delete assignment', async () => {
        const deleteResponse = { message: 'Deleted' };
        assignmentService.deleteAssignment.mockResolvedValue(deleteResponse);

        const result = await controller.deleteAssignment(mockAssignmentId);

        expect(result.message).toContain('Deleted');
      });
    });

    describe('GET /v2/kpi/set-assignments/stats', () => {
      it('should return assignment statistics', async () => {
        const mockStats = { totalUsers: 100, usersWithAssignments: 80 };
        assignmentService.getAssignmentStats.mockResolvedValue(mockStats as any);

        const result = await controller.getAssignmentStats({});

        expect(result.totalUsers).toBe(100);
      });
    });
  });

  describe('Score Endpoints', () => {
    const mockScoreResponse = {
      id: mockScoreId,
      userId: mockUserId,
      setId: mockSetId,
      kpiCompletionStatus: [],
      pointsEarned: 8,
      period: '2026-W05',
      periodStart: new Date('2026-02-03'),
      periodEnd: new Date('2026-02-09'),
      approvalStatus: ApprovalStatusV2.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    describe('POST /v2/kpi/scores', () => {
      it('should create score', async () => {
        const createDto: CreateScoreDtoV2 = {
          userId: mockUserId,
          setId: mockSetId,
          kpiCompletionStatus: [
            { kpiId: new Types.ObjectId().toString(), isCompleted: true },
          ],
          pointsEarned: 8,
          period: '2026-W05',
          periodStart: new Date('2026-02-03'),
          periodEnd: new Date('2026-02-09'),
        };
        scoreService.createScore.mockResolvedValue(mockScoreResponse);

        const result = await controller.createScore(createDto);

        expect(scoreService.createScore).toHaveBeenCalledWith(createDto);
        expect(result).toEqual(mockScoreResponse);
      });
    });

    describe('GET /v2/kpi/scores', () => {
      it('should return paginated scores', async () => {
        const mockResponse = {
          data: [mockScoreResponse],
          total: 1,
          page: 1,
          limit: 10,
          totalPages: 1,
        };
        scoreService.getScores.mockResolvedValue(mockResponse);

        const result = await controller.getScores({ page: 1, limit: 10 });

        expect(result.data).toHaveLength(1);
      });
    });

    describe('GET /v2/kpi/scores/stats', () => {
      it('should return score statistics', async () => {
        const mockStats = { totalScores: 50, avgPoints: 7.5 };
        scoreService.getScoreStats.mockResolvedValue(mockStats as any);

        const result = await controller.getScoreStats();

        expect(scoreService.getScoreStats).toHaveBeenCalled();
      });
    });

    describe('GET /v2/kpi/scores/user/:userId', () => {
      it('should return user score history', async () => {
        scoreService.getUserScoreHistory.mockResolvedValue([mockScoreResponse]);

        const result = await controller.getUserScoreHistory(mockUserId);

        expect(scoreService.getUserScoreHistory).toHaveBeenCalledWith(mockUserId, {});
        expect(result).toHaveLength(1);
      });
    });

    describe('GET /v2/kpi/scores/:id', () => {
      it('should return score by ID', async () => {
        scoreService.getScoreById.mockResolvedValue(mockScoreResponse);

        const result = await controller.getScoreById(mockScoreId);

        expect(result).toEqual(mockScoreResponse);
      });
    });

    describe('PUT /v2/kpi/scores/:id', () => {
      it('should update score', async () => {
        const updateDto = { pointsEarned: 9 };
        scoreService.updateScore.mockResolvedValue(mockScoreResponse);

        const result = await controller.updateScore(mockScoreId, updateDto);

        expect(scoreService.updateScore).toHaveBeenCalledWith(mockScoreId, updateDto);
      });
    });

    describe('DELETE /v2/kpi/scores/:id', () => {
      it('should delete score', async () => {
        const deleteResponse = { message: 'Score deleted' };
        scoreService.deleteScore.mockResolvedValue(deleteResponse);

        const result = await controller.deleteScore(mockScoreId);

        expect(result.message).toContain('deleted');
      });
    });

    describe('POST /v2/kpi/scores/:id/approve', () => {
      it('should approve score', async () => {
        const approveDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.APPROVED,
          comment: 'Great work',
        };
        const approvedResponse = { ...mockScoreResponse, approvalStatus: ApprovalStatusV2.APPROVED };
        scoreService.approveScore.mockResolvedValue(approvedResponse);

        const result = await controller.approveScore(mockScoreId, approveDto, mockAuthRequest as any);

        expect(scoreService.approveScore).toHaveBeenCalledWith(
          mockScoreId,
          approveDto,
          mockUserId,
        );
        expect(result.approvalStatus).toBe(ApprovalStatusV2.APPROVED);
      });

      it('should reject score', async () => {
        const rejectDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.REJECTED,
          comment: 'Needs improvement',
        };
        const rejectedResponse = { ...mockScoreResponse, approvalStatus: ApprovalStatusV2.REJECTED };
        scoreService.approveScore.mockResolvedValue(rejectedResponse);

        const result = await controller.approveScore(mockScoreId, rejectDto, mockAuthRequest as any);

        expect(result.approvalStatus).toBe(ApprovalStatusV2.REJECTED);
      });

      it('should extract user ID from request', async () => {
        const approveDto: ApproveScoreDtoV2 = {
          approvalStatus: ApprovalStatusV2.APPROVED,
        };
        scoreService.approveScore.mockResolvedValue(mockScoreResponse);

        await controller.approveScore(mockScoreId, approveDto, mockAuthRequest as any);

        expect(scoreService.approveScore).toHaveBeenCalledWith(
          mockScoreId,
          approveDto,
          mockUserId,
        );
      });
    });
  });

  describe('Additional Controller Tests', () => {
    describe('KPI endpoints - additional coverage', () => {
      it('GET /v2/kpi/kpis should handle empty results', async () => {
        kpiService.getKpis.mockResolvedValue({
          data: [],
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
        });

        const result = await controller.getKpis({ page: 1, limit: 10 });

        expect(result.data).toEqual([]);
      });

      it('GET /v2/kpi/kpis should apply all filters', async () => {
        kpiService.getKpis.mockResolvedValue({
          data: [],
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
        });

        await controller.getKpis({
          isActive: true,
          category: 'Development',
          search: 'code',
          page: 1,
          limit: 10,
        });

        expect(kpiService.getKpis).toHaveBeenCalledWith(
          expect.objectContaining({
            isActive: true,
            category: 'Development',
            search: 'code',
          }),
        );
      });

      it('GET /v2/kpi/kpis/categories should handle empty categories', async () => {
        kpiService.getCategories.mockResolvedValue([]);

        const result = await controller.getKpiCategories();

        expect(result).toEqual([]);
      });
    });

    describe('KPI Set endpoints - additional coverage', () => {
      it('GET /v2/kpi/kpi-sets should handle all timeline filters', async () => {
        const timelines = [TimelineType.WEEKLY, TimelineType.MONTHLY, TimelineType.YEARLY];

        for (const timeline of timelines) {
          kpiSetService.getKpiSets.mockResolvedValue({ data: [], total: 0, filteredBy: timeline });

          await controller.getKpiSets({ period: timeline });

          expect(kpiSetService.getKpiSets).toHaveBeenCalledWith(
            expect.objectContaining({ period: timeline }),
          );
          jest.clearAllMocks();
        }
      });

      it('GET /v2/kpi/kpi-sets should handle includeKpis parameter', async () => {
        kpiSetService.getKpiSets.mockResolvedValue({ data: [], total: 0, filteredBy: 'ALL' });

        await controller.getKpiSets({ includeKpis: true });

        expect(kpiSetService.getKpiSets).toHaveBeenCalledWith(
          expect.objectContaining({ includeKpis: true }),
        );
      });
    });

    describe('Assignment endpoints - additional coverage', () => {
      it('POST /v2/kpi/assignments/bulk should handle userIds scenario', async () => {
        const bulkDto = { userIds: [mockUserId], setId: mockSetId };
        assignmentService.bulkCreateAssignments.mockResolvedValue({
          created: 1,
          skipped: 0,
          message: 'Created 1',
        });

        const result = await controller.bulkCreateAssignments(bulkDto);

        expect(result.created).toBe(1);
      });

      it('POST /v2/kpi/assignments/bulk should handle setIds scenario', async () => {
        const bulkDto = { userId: mockUserId, setIds: [mockSetId] };
        assignmentService.bulkCreateAssignments.mockResolvedValue({
          created: 1,
          skipped: 0,
          message: 'Created 1',
        });

        const result = await controller.bulkCreateAssignments(bulkDto);

        expect(result.created).toBe(1);
      });

      it('GET /v2/kpi/set-assignments should pass all query parameters', async () => {
        assignmentService.getAssignmentsList.mockResolvedValue({
          data: [],
          total: 0,
          page: 2,
          limit: 20,
          totalPages: 0,
        });

        await controller.getAssignmentsList({
          page: 2,
          limit: 20,
          search: 'john',
          department: 'IT',
          status: AssignmentStatusV2.ACTIVE,
        });

        expect(assignmentService.getAssignmentsList).toHaveBeenCalledWith(
          expect.objectContaining({
            page: 2,
            limit: 20,
            search: 'john',
            department: 'IT',
            status: AssignmentStatusV2.ACTIVE,
          }),
        );
      });
    });

    describe('Score endpoints - additional coverage', () => {
      it('GET /v2/kpi/scores should handle all filters', async () => {
        scoreService.getScores.mockResolvedValue({
          data: [],
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
        });

        await controller.getScores({
          userId: mockUserId,
          setId: mockSetId,
          period: '2026-W05',
          approvalStatus: ApprovalStatusV2.PENDING,
          page: 1,
          limit: 10,
        });

        expect(scoreService.getScores).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: mockUserId,
            setId: mockSetId,
            period: '2026-W05',
            approvalStatus: ApprovalStatusV2.PENDING,
          }),
        );
      });

      it('GET /v2/kpi/scores/stats should handle optional parameters', async () => {
        scoreService.getScoreStats.mockResolvedValue({ totalScores: 0 } as any);

        await controller.getScoreStats(mockUserId, mockSetId, '2026-W05');

        expect(scoreService.getScoreStats).toHaveBeenCalledWith({
          userId: mockUserId,
          setId: mockSetId,
          period: '2026-W05',
        });
      });

      it('GET /v2/kpi/scores/stats should handle no parameters', async () => {
        scoreService.getScoreStats.mockResolvedValue({ totalScores: 0 } as any);

        await controller.getScoreStats();

        expect(scoreService.getScoreStats).toHaveBeenCalledWith({
          userId: undefined,
          setId: undefined,
          period: undefined,
        });
      });

      it('GET /v2/kpi/scores/user/:userId should filter by setId', async () => {
        const mockHistory = [
          {
            id: mockScoreId,
            userId: mockUserId,
            setId: mockSetId,
            kpiCompletionStatus: [],
            pointsEarned: 8,
            period: '2026-W05',
            periodStart: new Date('2026-02-03'),
            periodEnd: new Date('2026-02-09'),
            approvalStatus: ApprovalStatusV2.PENDING,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ];
        scoreService.getUserScoreHistory.mockResolvedValue(mockHistory);

        await controller.getUserScoreHistory(mockUserId, mockSetId);

        expect(scoreService.getUserScoreHistory).toHaveBeenCalledWith(mockUserId, {
          setId: mockSetId,
        });
      });

      it('GET /v2/kpi/scores/user/:userId should work without setId filter', async () => {
        const mockHistory = [
          {
            id: mockScoreId,
            userId: mockUserId,
            setId: mockSetId,
            kpiCompletionStatus: [],
            pointsEarned: 8,
            period: '2026-W05',
            periodStart: new Date('2026-02-03'),
            periodEnd: new Date('2026-02-09'),
            approvalStatus: ApprovalStatusV2.PENDING,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ];
        scoreService.getUserScoreHistory.mockResolvedValue(mockHistory);

        await controller.getUserScoreHistory(mockUserId);

        expect(scoreService.getUserScoreHistory).toHaveBeenCalledWith(mockUserId, {});
      });
    });
  });

  describe('Error Propagation', () => {
    it('should propagate service errors for create operations', async () => {
      const createDto: CreateKpiDtoV2 = {
        code: 'KPI001',
        name: 'Test',
        isActive: true,
      };
      kpiService.createKpi.mockRejectedValue(new Error('Service error'));

      await expect(controller.createKpi(createDto)).rejects.toThrow('Service error');
    });

    it('should propagate service errors for update operations', async () => {
      const updateDto = { name: 'Updated' };
      kpiService.updateKpi.mockRejectedValue(new Error('Update error'));

      await expect(controller.updateKpi(mockKpiId, updateDto)).rejects.toThrow('Update error');
    });

    it('should propagate service errors for delete operations', async () => {
      kpiService.deleteKpi.mockRejectedValue(new Error('Delete error'));

      await expect(controller.deleteKpi(mockKpiId)).rejects.toThrow('Delete error');
    });
  });
});
