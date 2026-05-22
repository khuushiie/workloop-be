import { Test, TestingModule } from '@nestjs/testing';
import { FeatureFlagsControllerV2 } from '../../../src/v2/feature-flags/feature-flags.controller.v2';
import { FeatureFlagsServiceV2 } from '../../../src/v2/feature-flags/feature-flags.service.v2';
import { FeatureFlagCategory } from '../../../src/v2/common/constants';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { JwtAuthGuard } from '../../../src/common/guards/jwt-auth.guard';
import { PermissionGuard } from '../../../src/rbac/guards/permission.guard';

describe('FeatureFlagsControllerV2', () => {
  let controller: FeatureFlagsControllerV2;
  let service: jest.Mocked<FeatureFlagsServiceV2>;

  const mockResponse = {
    id: '507f1f77bcf86cd799439011',
    key: 'showKpis',
    name: 'Show KPIs',
    enabled: true,
    description: 'Controls visibility of KPI components',
    category: FeatureFlagCategory.UI_VISIBILITY,
    updatedAt: new Date(),
  };

  const mockService = {
    getAllFlags: jest.fn(),
    getBulkStatus: jest.fn(),
    findAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    invalidateCache: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [FeatureFlagsControllerV2],
      providers: [
        {
          provide: FeatureFlagsServiceV2,
          useValue: mockService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .overrideGuard(PermissionGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    controller = module.get<FeatureFlagsControllerV2>(FeatureFlagsControllerV2);
    service = module.get(FeatureFlagsServiceV2);
  });

  describe('getPublicFlags', () => {
    it('should return all flags with full details', async () => {
      const mockFlags = [mockResponse];
      mockService.getAllFlags.mockResolvedValue(mockFlags);

      const result = await controller.getPublicFlags();

      expect(result).toEqual(mockFlags);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('507f1f77bcf86cd799439011');
      expect(result[0].key).toBe('showKpis');
      expect(result[0].name).toBe('Show KPIs');
      expect(result[0].enabled).toBe(true);
      expect(mockService.getAllFlags).toHaveBeenCalled();
    });
  });

  describe('getBulkStatus', () => {
    it('should return status for specified keys', async () => {
      const mockBulkStatus = {
        flags: { showKpis: true, showTimesheet: false },
      };
      mockService.getBulkStatus.mockResolvedValue(mockBulkStatus);

      const result = await controller.getBulkStatus('showKpis,showTimesheet');

      expect(result).toEqual(mockBulkStatus);
      expect(mockService.getBulkStatus).toHaveBeenCalledWith([
        'showKpis',
        'showTimesheet',
      ]);
    });

    it('should handle single key', async () => {
      mockService.getBulkStatus.mockResolvedValue({ flags: { showKpis: true } });

      await controller.getBulkStatus('showKpis');

      expect(mockService.getBulkStatus).toHaveBeenCalledWith(['showKpis']);
    });

    it('should filter empty keys', async () => {
      mockService.getBulkStatus.mockResolvedValue({ flags: {} });

      await controller.getBulkStatus('showKpis,  , showTimesheet');

      expect(mockService.getBulkStatus).toHaveBeenCalledWith([
        'showKpis',
        'showTimesheet',
      ]);
    });
  });

  describe('findAll', () => {
    it('should return paginated feature flags', async () => {
      const mockList = {
        data: [mockResponse],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };
      mockService.findAll.mockResolvedValue(mockList);

      const result = await controller.findAll({});

      expect(result).toEqual(mockList);
    });

    it('should pass query parameters to service', async () => {
      const query = {
        search: 'kpi',
        category: FeatureFlagCategory.UI_VISIBILITY,
        page: 2,
        limit: 10,
      };
      mockService.findAll.mockResolvedValue({
        data: [],
        pagination: { page: 2, limit: 10, total: 0, totalPages: 0 },
      });

      await controller.findAll(query);

      expect(mockService.findAll).toHaveBeenCalledWith(query);
    });
  });

  describe('create', () => {
    const createDto = {
      key: 'newFlag',
      name: 'New Flag',
      enabled: true,
    };

    it('should create a new feature flag', async () => {
      mockService.create.mockResolvedValue({
        ...mockResponse,
        key: 'newFlag',
        name: 'New Flag',
      });

      const result = await controller.create(createDto);

      expect(result.key).toBe('newFlag');
      expect(mockService.create).toHaveBeenCalledWith(createDto);
    });

    it('should propagate ConflictException', async () => {
      mockService.create.mockRejectedValue(
        new ConflictException('Key already exists'),
      );

      await expect(controller.create(createDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('update', () => {
    const updateDto = { name: 'Updated Name' };

    it('should update a feature flag', async () => {
      mockService.update.mockResolvedValue({
        ...mockResponse,
        name: 'Updated Name',
      });

      const result = await controller.update('showKpis', updateDto);

      expect(result.name).toBe('Updated Name');
      expect(mockService.update).toHaveBeenCalledWith('showKpis', updateDto);
    });
  });

  describe('delete', () => {
    it('should delete a feature flag', async () => {
      mockService.delete.mockResolvedValue({
        message: "Feature flag 'showKpis' deleted successfully",
      });

      const result = await controller.delete('showKpis');

      expect(result.message).toContain('deleted successfully');
    });
  });

  describe('invalidateCache', () => {
    it('should invalidate the cache', async () => {
      const result = await controller.invalidateCache();

      expect(result.message).toBe('Cache invalidated successfully');
      expect(mockService.invalidateCache).toHaveBeenCalled();
    });
  });
});
