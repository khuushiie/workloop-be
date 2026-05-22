import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { KpiSetRepositoryV2 } from '../../../src/v2/kpi/kpi-set.repository.v2';
import { KpiSetV2, KpiSetDocumentV2, TimelineType } from '../../../src/v2/kpi/schemas';

describe('KpiSetRepositoryV2', () => {
  let repository: KpiSetRepositoryV2;
  let kpiSetModel: Model<KpiSetDocumentV2>;

  const mockSetId = new Types.ObjectId();
  const mockKpiId1 = new Types.ObjectId();
  const mockKpiId2 = new Types.ObjectId();

  const mockKpiSet = {
    _id: mockSetId,
    code: 'SET-W-001',
    name: 'Developer Weekly Goals',
    description: 'Weekly goals for developers',
    timeline: TimelineType.WEEKLY,
    kpiIds: [mockKpiId1, mockKpiId2],
    points: 10,
    minKpisToComplete: 2,
    isActive: true,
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
        KpiSetRepositoryV2,
        {
          provide: getModelToken(KpiSetV2.name),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            findById: jest.fn(),
            findByIdAndUpdate: jest.fn(),
            findByIdAndDelete: jest.fn(),
            countDocuments: jest.fn(),
            exists: jest.fn(),
            db: {
              model: jest.fn().mockReturnValue({
                countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
              }),
            },
          },
        },
      ],
    }).compile();

    repository = module.get<KpiSetRepositoryV2>(KpiSetRepositoryV2);
    kpiSetModel = module.get<Model<KpiSetDocumentV2>>(getModelToken(KpiSetV2.name));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAllSets', () => {
    it('should find all KPI sets with filters', async () => {
      (kpiSetModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpiSet]));

      const result = await repository.findAllSets({ timeline: TimelineType.WEEKLY });

      expect(kpiSetModel.find).toHaveBeenCalled();
      expect(result).toHaveLength(1);
      expect(result[0].code).toBe('SET-W-001');
    });

    it('should filter by timeline', async () => {
      (kpiSetModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpiSet]));

      await repository.findAllSets({ timeline: TimelineType.WEEKLY });

      expect(kpiSetModel.find).toHaveBeenCalled();
    });

    it('should filter by isActive', async () => {
      (kpiSetModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpiSet]));

      await repository.findAllSets({ isActive: true });

      expect(kpiSetModel.find).toHaveBeenCalled();
    });

    it('should populate KPIs when requested', async () => {
      (kpiSetModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpiSet]));

      await repository.findAllSets({}, { populateKpis: true });

      const mockQuery = (kpiSetModel.find as jest.Mock).mock.results[0].value;
      expect(mockQuery.populate).toHaveBeenCalledWith('kpiIds');
    });

    it('should not populate KPIs when not requested', async () => {
      (kpiSetModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpiSet]));

      await repository.findAllSets({}, { populateKpis: false });

      expect(kpiSetModel.find).toHaveBeenCalled();
    });
  });

  describe('findByCode', () => {
    it('should find set by code', async () => {
      (kpiSetModel.findOne as jest.Mock).mockReturnValue(createMockQuery(mockKpiSet));

      const result = await repository.findByCode('SET-W-001');

      expect(kpiSetModel.findOne).toHaveBeenCalledWith({ code: 'SET-W-001' });
      expect(result).toEqual(mockKpiSet);
    });

    it('should return null if not found', async () => {
      (kpiSetModel.findOne as jest.Mock).mockReturnValue(createMockQuery(null));

      const result = await repository.findByCode('NONEXISTENT');

      expect(result).toBeNull();
    });
  });

  describe('findByIdWithKpis', () => {
    it('should find set by ID with populated KPIs', async () => {
      const mockQuery = createMockQuery(mockKpiSet);
      (kpiSetModel.findById as jest.Mock).mockReturnValue(mockQuery);

      const result = await repository.findByIdWithKpis(mockSetId.toString());

      expect(kpiSetModel.findById).toHaveBeenCalledWith(mockSetId);
      expect(mockQuery.populate).toHaveBeenCalledWith('kpiIds');
      expect(result).toEqual(mockKpiSet);
    });
  });

  describe('isCodeExists', () => {
    it('should return true if code exists', async () => {
      const mockExistsResult = { _id: mockSetId };
      (kpiSetModel.exists as jest.Mock).mockResolvedValue(mockExistsResult);

      const result = await repository.isCodeExists('SET-W-001');

      expect(result).toBe(true);
    });

    it('should return false if code does not exist', async () => {
      (kpiSetModel.exists as jest.Mock).mockResolvedValue(null);

      const result = await repository.isCodeExists('NONEXISTENT');

      expect(result).toBe(false);
    });

    it('should exclude specific ID when provided', async () => {
      const excludeId = new Types.ObjectId().toString();
      (kpiSetModel.exists as jest.Mock).mockResolvedValue(null);

      await repository.isCodeExists('SET-W-001', excludeId);

      expect(kpiSetModel.exists).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'SET-W-001',
          _id: expect.objectContaining({ $ne: expect.any(Types.ObjectId) }),
        }),
      );
    });
  });

  describe('checkUsageInAssignments', () => {
    it('should return count of assignments for the set', async () => {
      const mockAssignmentModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(5)),
      };
      (kpiSetModel.db.model as jest.Mock).mockReturnValue(mockAssignmentModel);

      const result = await repository.checkUsageInAssignments(mockSetId.toString());

      expect(result).toBe(5);
    });

    it('should return 0 if no assignments', async () => {
      const mockAssignmentModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiSetModel.db.model as jest.Mock).mockReturnValue(mockAssignmentModel);

      const result = await repository.checkUsageInAssignments(mockSetId.toString());

      expect(result).toBe(0);
    });
  });

  describe('checkUsageInScores', () => {
    it('should return count of score records for the set', async () => {
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(10)),
      };
      (kpiSetModel.db.model as jest.Mock).mockReturnValue(mockScoreModel);

      const result = await repository.checkUsageInScores(mockSetId.toString());

      expect(result).toBe(10);
    });

    it('should return 0 if no scores', async () => {
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiSetModel.db.model as jest.Mock).mockReturnValue(mockScoreModel);

      const result = await repository.checkUsageInScores(mockSetId.toString());

      expect(result).toBe(0);
    });
  });

  describe('canHardDelete', () => {
    it('should return true if not used anywhere', async () => {
      const mockAssignmentModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiSetModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockAssignmentModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockSetId.toString());

      expect(result.canDelete).toBe(true);
      expect(result.usageInAssignments).toBe(0);
      expect(result.usageInScores).toBe(0);
      expect(result.message).toBeUndefined();
    });

    it('should return false if has assignments', async () => {
      const mockAssignmentModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(5)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiSetModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockAssignmentModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockSetId.toString());

      expect(result.canDelete).toBe(false);
      expect(result.usageInAssignments).toBe(5);
      expect(result.message).toContain('has 5 assignment(s)');
    });

    it('should return false if has score records', async () => {
      const mockAssignmentModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(10)),
      };
      (kpiSetModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockAssignmentModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockSetId.toString());

      expect(result.canDelete).toBe(false);
      expect(result.usageInScores).toBe(10);
      expect(result.message).toContain('has 10 score record(s)');
    });

    it('should return usage details for both assignments and scores', async () => {
      const mockAssignmentModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(3)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(7)),
      };
      (kpiSetModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockAssignmentModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockSetId.toString());

      expect(result.canDelete).toBe(false);
      expect(result.usageInAssignments).toBe(3);
      expect(result.usageInScores).toBe(7);
      expect(result.message).toContain('has 3 assignment(s)');
      expect(result.message).toContain('has 7 score record(s)');
    });
  });
});
