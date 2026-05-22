import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { KpiRepositoryV2 } from '../../../src/v2/kpi/kpi.repository.v2';
import { KpiV2, KpiDocumentV2 } from '../../../src/v2/kpi/schemas';

describe('KpiRepositoryV2', () => {
  let repository: KpiRepositoryV2;
  let kpiModel: Model<KpiDocumentV2>;

  const mockKpiId = new Types.ObjectId();

  const mockKpi = {
    _id: mockKpiId,
    code: 'KPI001',
    name: 'Complete Code Reviews',
    description: 'Review at least 5 PRs per week',
    category: 'Development',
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
        KpiRepositoryV2,
        {
          provide: getModelToken(KpiV2.name),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            findById: jest.fn(),
            findByIdAndUpdate: jest.fn(),
            findByIdAndDelete: jest.fn(),
            countDocuments: jest.fn(),
            distinct: jest.fn(),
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

    repository = module.get<KpiRepositoryV2>(KpiRepositoryV2);
    kpiModel = module.get<Model<KpiDocumentV2>>(getModelToken(KpiV2.name));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAllKpis', () => {
    it('should find all KPIs with filters', async () => {
      const mockKpis = [mockKpi];
      (kpiModel.find as jest.Mock).mockReturnValue(createMockQuery(mockKpis));

      const result = await repository.findAllKpis({ isActive: true });

      expect(kpiModel.find).toHaveBeenCalled();
      expect(result).toEqual(mockKpis);
    });

    it('should filter by category', async () => {
      (kpiModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpi]));

      const result = await repository.findAllKpis({ category: 'Development' });

      expect(result).toHaveLength(1);
    });

    it('should return empty array if no KPIs found', async () => {
      (kpiModel.find as jest.Mock).mockReturnValue(createMockQuery([]));

      const result = await repository.findAllKpis({});

      expect(result).toEqual([]);
    });
  });

  describe('findByCode', () => {
    it('should find KPI by code', async () => {
      (kpiModel.findOne as jest.Mock).mockReturnValue(createMockQuery(mockKpi));

      const result = await repository.findByCode('KPI001');

      expect(kpiModel.findOne).toHaveBeenCalledWith({ code: 'KPI001' });
      expect(result).toEqual(mockKpi);
    });

    it('should return null if not found', async () => {
      (kpiModel.findOne as jest.Mock).mockReturnValue(createMockQuery(null));

      const result = await repository.findByCode('NONEXISTENT');

      expect(result).toBeNull();
    });
  });

  describe('isCodeExists', () => {
    it('should return true if code exists', async () => {
      const mockExistsResult = { _id: mockKpiId };
      (kpiModel.exists as jest.Mock).mockResolvedValue(mockExistsResult);

      const result = await repository.isCodeExists('KPI001');

      expect(result).toBe(true);
    });

    it('should return false if code does not exist', async () => {
      (kpiModel.exists as jest.Mock).mockResolvedValue(null);

      const result = await repository.isCodeExists('NONEXISTENT');

      expect(result).toBe(false);
    });

    it('should exclude specific ID when provided', async () => {
      const excludeId = new Types.ObjectId().toString();
      (kpiModel.exists as jest.Mock).mockResolvedValue(null);

      await repository.isCodeExists('KPI001', excludeId);

      expect(kpiModel.exists).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'KPI001',
          _id: expect.objectContaining({ $ne: expect.any(Types.ObjectId) }),
        }),
      );
    });
  });

  describe('getUniqueCategories', () => {
    it('should return unique categories', async () => {
      const categories = ['Development', 'Testing', 'Documentation'];
      (kpiModel.distinct as jest.Mock).mockReturnValue(createMockQuery(categories));

      const result = await repository.getUniqueCategories();

      expect(kpiModel.distinct).toHaveBeenCalledWith('category');
      expect(result).toEqual(categories);
    });

    it('should exclude null/undefined categories', async () => {
      const categoriesWithNull = ['Development', null, 'Testing', undefined];
      (kpiModel.distinct as jest.Mock).mockReturnValue(createMockQuery(categoriesWithNull));

      const result = await repository.getUniqueCategories();

      expect(result).not.toContain(null);
      expect(result).not.toContain(undefined);
    });
  });

  describe('checkUsageInSets', () => {
    it('should return count of sets using the KPI', async () => {
      const mockSetModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(2)),
      };
      (kpiModel.db.model as jest.Mock).mockReturnValue(mockSetModel);

      const result = await repository.checkUsageInSets(mockKpiId.toString());

      expect(result).toBe(2);
    });

    it('should return 0 if not used', async () => {
      const mockSetModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiModel.db.model as jest.Mock).mockReturnValue(mockSetModel);

      const result = await repository.checkUsageInSets(mockKpiId.toString());

      expect(result).toBe(0);
    });
  });

  describe('checkUsageInScores', () => {
    it('should return count of scores with KPI in completionStatus', async () => {
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(5)),
      };
      (kpiModel.db.model as jest.Mock).mockReturnValue(mockScoreModel);

      const result = await repository.checkUsageInScores(mockKpiId.toString());

      expect(result).toBe(5);
    });

    it('should return 0 if not used', async () => {
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiModel.db.model as jest.Mock).mockReturnValue(mockScoreModel);

      const result = await repository.checkUsageInScores(mockKpiId.toString());

      expect(result).toBe(0);
    });
  });

  describe('canHardDelete', () => {
    it('should return true if not used anywhere', async () => {
      const mockSetModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockSetModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockKpiId.toString());

      expect(result.canDelete).toBe(true);
      expect(result.usageInSets).toBe(0);
      expect(result.usageInScores).toBe(0);
      expect(result.message).toBeUndefined();
    });

    it('should return false if used in sets', async () => {
      const mockSetModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(2)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      (kpiModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockSetModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockKpiId.toString());

      expect(result.canDelete).toBe(false);
      expect(result.usageInSets).toBe(2);
      expect(result.message).toContain('used in 2 KPI set(s)');
    });

    it('should return false if used in scores', async () => {
      const mockSetModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(0)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(5)),
      };
      (kpiModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockSetModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockKpiId.toString());

      expect(result.canDelete).toBe(false);
      expect(result.usageInScores).toBe(5);
      expect(result.message).toContain('referenced in 5 score record(s)');
    });

    it('should return usage details for both sets and scores', async () => {
      const mockSetModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(2)),
      };
      const mockScoreModel = {
        countDocuments: jest.fn().mockReturnValue(createMockQuery(3)),
      };
      (kpiModel.db.model as jest.Mock)
        .mockReturnValueOnce(mockSetModel)
        .mockReturnValueOnce(mockScoreModel);

      const result = await repository.canHardDelete(mockKpiId.toString());

      expect(result.canDelete).toBe(false);
      expect(result.usageInSets).toBe(2);
      expect(result.usageInScores).toBe(3);
      expect(result.message).toContain('used in 2 KPI set(s)');
      expect(result.message).toContain('referenced in 3 score record(s)');
    });
  });

  describe('BaseRepository Methods Coverage', () => {
    describe('findById', () => {
      it('should find KPI by ID', async () => {
        (kpiModel.findById as jest.Mock).mockReturnValue(createMockQuery(mockKpi));

        const result = await repository.findById(mockKpiId);

        expect(kpiModel.findById).toHaveBeenCalledWith(mockKpiId);
        expect(result).toEqual(mockKpi);
      });

      it('should return null if not found', async () => {
        (kpiModel.findById as jest.Mock).mockReturnValue(createMockQuery(null));

        const result = await repository.findById(mockKpiId);

        expect(result).toBeNull();
      });
    });

    describe('create', () => {
      it('should verify repository is properly instantiated', async () => {
        // Verify that repository extends BaseRepository
        expect(repository).toBeDefined();
        expect(repository.create).toBeDefined();
        expect(repository.findById).toBeDefined();
        expect(repository.updateById).toBeDefined();
        expect(repository.deleteById).toBeDefined();
      });
    });

    describe('updateById', () => {
      it('should update KPI by ID', async () => {
        const updateData = { name: 'Updated Name' };
        const updatedKpi = { ...mockKpi, ...updateData };
        const mockQuery = {
          ...createMockQuery(updatedKpi),
        };
        (kpiModel.findByIdAndUpdate as jest.Mock).mockReturnValue(mockQuery);

        const result = await repository.updateById(mockKpiId, updateData);

        expect(kpiModel.findByIdAndUpdate).toHaveBeenCalled();
        expect(result).toEqual(updatedKpi);
      });
    });

    describe('deleteById', () => {
      it('should delete KPI by ID', async () => {
        (kpiModel.findByIdAndDelete as jest.Mock).mockReturnValue(createMockQuery(mockKpi));

        const result = await repository.deleteById(mockKpiId);

        expect(kpiModel.findByIdAndDelete).toHaveBeenCalled();
        expect(result).toBe(true);
      });

      it('should return false if document not found', async () => {
        (kpiModel.findByIdAndDelete as jest.Mock).mockReturnValue(createMockQuery(null));

        const result = await repository.deleteById(mockKpiId);

        expect(result).toBe(false);
      });
    });

    describe('count', () => {
      it('should count documents matching filter', async () => {
        (kpiModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(15));

        const result = await repository.count({ isActive: true });

        expect(result).toBe(15);
      });

      it('should count all documents with empty filter', async () => {
        (kpiModel.countDocuments as jest.Mock).mockReturnValue(createMockQuery(50));

        const result = await repository.count({});

        expect(result).toBe(50);
      });
    });

    describe('exists', () => {
      it('should return true if document exists', async () => {
        (kpiModel.exists as jest.Mock).mockResolvedValue({ _id: mockKpiId });

        const result = await repository.exists({ code: 'KPI001' });

        expect(result).toBe(true);
      });

      it('should return false if document does not exist', async () => {
        (kpiModel.exists as jest.Mock).mockResolvedValue(null);

        const result = await repository.exists({ code: 'NONEXISTENT' });

        expect(result).toBe(false);
      });
    });
  });

  describe('Additional Edge Cases', () => {
    it('should handle findAllKpis with multiple filters', async () => {
      (kpiModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpi]));

      await repository.findAllKpis({ isActive: true, category: 'Development' });

      expect(kpiModel.find).toHaveBeenCalled();
    });

    it('should handle findAllKpis with no filters', async () => {
      (kpiModel.find as jest.Mock).mockReturnValue(createMockQuery([mockKpi]));

      await repository.findAllKpis();

      expect(kpiModel.find).toHaveBeenCalled();
    });

    it('should handle isCodeExists with excludeId as ObjectId', async () => {
      const excludeObjectId = new Types.ObjectId();
      (kpiModel.exists as jest.Mock).mockResolvedValue(null);

      await repository.isCodeExists('KPI001', excludeObjectId.toString());

      expect(kpiModel.exists).toHaveBeenCalled();
    });

    it('should handle getUniqueCategories with mixed null values', async () => {
      const categories = ['Dev', null, 'Test', null, 'Docs'];
      (kpiModel.distinct as jest.Mock).mockReturnValue(createMockQuery(categories));

      const result = await repository.getUniqueCategories();

      expect(result).toHaveLength(3);
      expect(result).toEqual(['Dev', 'Test', 'Docs']);
    });
  });
});
