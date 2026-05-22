import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { FeatureFlagsServiceV2 } from '../../../src/v2/feature-flags/feature-flags.service.v2';
import { FeatureFlagsRepositoryV2 } from '../../../src/v2/feature-flags/feature-flags.repository.v2';
import { FeatureFlagCategory } from '../../../src/v2/common/constants';

describe('FeatureFlagsServiceV2', () => {
  let service: FeatureFlagsServiceV2;
  let repository: jest.Mocked<FeatureFlagsRepositoryV2>;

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

  const mockRepository = {
    findByKey: jest.fn(),
    existsByKey: jest.fn(),
    findAllWithQuery: jest.fn(),
    findAllEnabled: jest.fn(),
    findByKeys: jest.fn(),
    createFlag: jest.fn(),
    updateByKey: jest.fn(),
    deleteByKey: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeatureFlagsServiceV2,
        {
          provide: FeatureFlagsRepositoryV2,
          useValue: mockRepository,
        },
      ],
    }).compile();

    service = module.get<FeatureFlagsServiceV2>(FeatureFlagsServiceV2);
    repository = module.get(FeatureFlagsRepositoryV2);

    // Reset cache before each test
    service.invalidateCache();
  });

  describe('isEnabled', () => {
    beforeEach(() => {
      mockRepository.findAllEnabled.mockResolvedValue([mockFeatureFlag]);
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [mockFeatureFlag],
        total: 1,
      });
    });

    it('should return true for enabled flag', async () => {
      const result = await service.isEnabled('showKpis');

      expect(result).toBe(true);
    });

    it('should return false for disabled flag', async () => {
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [{ ...mockFeatureFlag, enabled: false }],
        total: 1,
      });

      service.invalidateCache();
      const result = await service.isEnabled('showKpis');

      expect(result).toBe(false);
    });

    it('should return false for non-existent flag', async () => {
      const result = await service.isEnabled('nonexistent');

      expect(result).toBe(false);
    });

    it('should use cache on subsequent calls', async () => {
      await service.isEnabled('showKpis');
      await service.isEnabled('showKpis');

      expect(mockRepository.findAllWithQuery).toHaveBeenCalledTimes(1);
    });
  });

  describe('getBulkStatus', () => {
    beforeEach(() => {
      mockRepository.findAllEnabled.mockResolvedValue([mockFeatureFlag]);
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [
          mockFeatureFlag,
          { ...mockFeatureFlag, key: 'showTimesheet', enabled: false },
        ],
        total: 2,
      });
    });

    it('should return status for multiple flags', async () => {
      const result = await service.getBulkStatus(['showKpis', 'showTimesheet']);

      expect(result.flags).toEqual({
        showKpis: true,
        showTimesheet: false,
      });
    });

    it('should return false for non-existent flags', async () => {
      const result = await service.getBulkStatus(['nonexistent']);

      expect(result.flags.nonexistent).toBe(false);
    });
  });

  describe('getAllFlags', () => {
    it('should return all flags with full details', async () => {
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [mockFeatureFlag],
        total: 1,
      });

      const result = await service.getAllFlags();

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(mockFeatureFlag._id.toString());
      expect(result[0].key).toBe('showKpis');
      expect(result[0].name).toBe('Show KPIs');
      expect(result[0].enabled).toBe(true);
      expect(result[0].category).toBe(FeatureFlagCategory.UI_VISIBILITY);
    });
  });

  describe('findAll', () => {
    it('should return paginated results', async () => {
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [mockFeatureFlag],
        total: 1,
      });

      const result = await service.findAll({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(1);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      });
    });

    it('should handle default pagination values', async () => {
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [],
        total: 0,
      });

      const result = await service.findAll({});

      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(20);
    });

    it('should clamp limit to max 100', async () => {
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [],
        total: 0,
      });

      await service.findAll({ limit: 200 });

      expect(mockRepository.findAllWithQuery).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 100 }),
      );
    });
  });

  describe('create', () => {
    const createDto = {
      key: 'newFlag',
      name: 'New Flag',
      enabled: true,
      description: 'A new feature flag',
    };

    it('should create a new feature flag', async () => {
      mockRepository.existsByKey.mockResolvedValue(false);
      mockRepository.createFlag.mockResolvedValue({
        ...mockFeatureFlag,
        ...createDto,
      });

      const result = await service.create(createDto);

      expect(result.key).toBe('newFlag');
      expect(mockRepository.createFlag).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'newFlag',
          name: 'New Flag',
        }),
      );
    });

    it('should throw ConflictException if key exists', async () => {
      mockRepository.existsByKey.mockResolvedValue(true);

      await expect(service.create(createDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should invalidate cache after creation', async () => {
      mockRepository.existsByKey.mockResolvedValue(false);
      mockRepository.createFlag.mockResolvedValue(mockFeatureFlag);
      mockRepository.findAllWithQuery.mockResolvedValue({
        data: [mockFeatureFlag],
        total: 1,
      });

      // Populate cache
      await service.isEnabled('showKpis');
      expect(mockRepository.findAllWithQuery).toHaveBeenCalledTimes(1);

      // Create should invalidate cache
      await service.create(createDto);

      // Next isEnabled call should fetch again
      await service.isEnabled('showKpis');
      expect(mockRepository.findAllWithQuery).toHaveBeenCalledTimes(2);
    });
  });

  describe('update', () => {
    const updateDto = {
      name: 'Updated Name',
      enabled: false,
    };

    it('should update a feature flag', async () => {
      mockRepository.findByKey.mockResolvedValue(mockFeatureFlag);
      mockRepository.updateByKey.mockResolvedValue({
        ...mockFeatureFlag,
        ...updateDto,
      });

      const result = await service.update('showKpis', updateDto);

      expect(result.name).toBe('Updated Name');
    });

    it('should throw NotFoundException if flag not found', async () => {
      mockRepository.findByKey.mockResolvedValue(null);

      await expect(service.update('nonexistent', updateDto)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('delete', () => {
    it('should delete a feature flag', async () => {
      mockRepository.deleteByKey.mockResolvedValue(true);

      const result = await service.delete('showKpis');

      expect(result.message).toContain('deleted successfully');
    });

    it('should throw NotFoundException if flag not found', async () => {
      mockRepository.deleteByKey.mockResolvedValue(false);

      await expect(service.delete('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('cache behavior', () => {
    it('should prevent thundering herd with concurrent requests', async () => {
      mockRepository.findAllWithQuery.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve({ data: [mockFeatureFlag], total: 1 }),
              100,
            ),
          ),
      );

      // Make multiple concurrent requests
      const promises = [
        service.isEnabled('showKpis'),
        service.isEnabled('showKpis'),
        service.isEnabled('showKpis'),
      ];

      await Promise.all(promises);

      // Should only call repository once
      expect(mockRepository.findAllWithQuery).toHaveBeenCalledTimes(1);
    });
  });
});
