import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  FeatureFlagsRepositoryV2,
} from '../../../src/v2/feature-flags/feature-flags.repository.v2';
import {
  FeatureFlagV2,
  FeatureFlagDocumentV2,
} from '../../../src/v2/feature-flags/schemas';
import { FeatureFlagCategory } from '../../../src/v2/common/constants';

describe('FeatureFlagsRepositoryV2', () => {
  let repository: FeatureFlagsRepositoryV2;
  let model: Model<FeatureFlagDocumentV2>;

  const mockFeatureFlag = {
    _id: new Types.ObjectId(),
    key: 'showKpis',
    name: 'Show KPIs',
    enabled: true,
    description: 'Controls visibility of KPI components',
    category: FeatureFlagCategory.UI_VISIBILITY,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockFeatureFlagDoc = {
    ...mockFeatureFlag,
    save: jest.fn().mockResolvedValue(mockFeatureFlag),
  };

  const mockModel = {
    findOne: jest.fn(),
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    deleteOne: jest.fn(),
    updateMany: jest.fn(),
    countDocuments: jest.fn(),
    exists: jest.fn(),
    create: jest.fn(),
    new: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeatureFlagsRepositoryV2,
        {
          provide: getModelToken(FeatureFlagV2.name),
          useValue: {
            ...mockModel,
            new: jest.fn().mockReturnValue(mockFeatureFlagDoc),
          },
        },
      ],
    }).compile();

    repository = module.get<FeatureFlagsRepositoryV2>(FeatureFlagsRepositoryV2);
    model = module.get<Model<FeatureFlagDocumentV2>>(
      getModelToken(FeatureFlagV2.name),
    );
  });

  describe('findByKey', () => {
    it('should find a feature flag by key', async () => {
      mockModel.findOne.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockFeatureFlag),
        }),
      });

      const result = await repository.findByKey('showKpis');

      expect(result).toEqual(mockFeatureFlag);
      expect(mockModel.findOne).toHaveBeenCalledWith({ key: 'showKpis' });
    });

    it('should return null if flag not found', async () => {
      mockModel.findOne.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      });

      const result = await repository.findByKey('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('existsByKey', () => {
    it('should return true if key exists', async () => {
      mockModel.exists.mockResolvedValue({ _id: mockFeatureFlag._id });

      const result = await repository.existsByKey('showKpis');

      expect(result).toBe(true);
      expect(mockModel.exists).toHaveBeenCalledWith({ key: 'showKpis' });
    });

    it('should return false if key does not exist', async () => {
      mockModel.exists.mockResolvedValue(null);

      const result = await repository.existsByKey('nonexistent');

      expect(result).toBe(false);
    });
  });

  describe('findAllWithQuery', () => {
    const mockFlags = [mockFeatureFlag];

    beforeEach(() => {
      mockModel.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          skip: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue(mockFlags),
              }),
            }),
          }),
        }),
      });
      mockModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });
    });

    it('should return paginated results with default options', async () => {
      const result = await repository.findAllWithQuery({});

      expect(result.data).toEqual(mockFlags);
      expect(result.total).toBe(1);
    });

    it('should filter by search term', async () => {
      await repository.findAllWithQuery({ search: 'kpi' });

      expect(mockModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: expect.any(Array),
        }),
      );
    });

    it('should filter by category', async () => {
      await repository.findAllWithQuery({
        category: FeatureFlagCategory.WORKFLOW,
      });

      expect(mockModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          category: FeatureFlagCategory.WORKFLOW,
        }),
      );
    });

    it('should filter by enabled status', async () => {
      await repository.findAllWithQuery({ enabled: true });

      expect(mockModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          enabled: true,
        }),
      );
    });

    it('should apply pagination', async () => {
      const findSortMock = mockModel.find();
      await repository.findAllWithQuery({ page: 2, limit: 10 });

      expect(findSortMock.sort().skip).toHaveBeenCalledWith(10);
      expect(findSortMock.sort().skip().limit).toHaveBeenCalledWith(10);
    });
  });

  describe('findAllEnabled', () => {
    it('should return all enabled flags', async () => {
      mockModel.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([mockFeatureFlag]),
          }),
        }),
      });

      const result = await repository.findAllEnabled();

      expect(result).toEqual([mockFeatureFlag]);
      expect(mockModel.find).toHaveBeenCalledWith({ enabled: true });
    });
  });

  describe('findByKeys', () => {
    it('should return flags matching provided keys', async () => {
      mockModel.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([mockFeatureFlag]),
          }),
        }),
      });

      const result = await repository.findByKeys(['showKpis', 'showTimesheet']);

      expect(mockModel.find).toHaveBeenCalledWith({
        key: { $in: ['showKpis', 'showTimesheet'] },
      });
      expect(result).toEqual([mockFeatureFlag]);
    });
  });

  describe('updateByKey', () => {
    it('should update and return the flag', async () => {
      mockModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockFeatureFlag),
      });

      const result = await repository.updateByKey('showKpis', { name: 'Updated' });

      expect(mockModel.findOneAndUpdate).toHaveBeenCalledWith(
        { key: 'showKpis' },
        { $set: { name: 'Updated' } },
        { new: true },
      );
      expect(result).toEqual(mockFeatureFlag);
    });

    it('should return null if flag not found', async () => {
      mockModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await repository.updateByKey('nonexistent', { name: 'Test' });

      expect(result).toBeNull();
    });
  });

  describe('deleteByKey', () => {
    it('should delete a flag and return true', async () => {
      mockModel.deleteOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ deletedCount: 1 }),
      });

      const result = await repository.deleteByKey('showKpis');

      expect(result).toBe(true);
      expect(mockModel.deleteOne).toHaveBeenCalledWith({ key: 'showKpis' });
    });

    it('should return false if flag not found', async () => {
      mockModel.deleteOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
      });

      const result = await repository.deleteByKey('nonexistent');

      expect(result).toBe(false);
    });
  });

});
