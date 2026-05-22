/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { MasterConfigControllerV2 } from '../../../src/v2/master-config/master-config.controller.v2';
import { MasterConfigServiceV2, MasterConfigResponse } from '../../../src/v2/master-config/master-config.service.v2';
import { CreateMasterConfigDtoV2 } from '../../../src/v2/master-config/dto';
import { IAuthenticatedRequest } from '../../../src/v2/common/interfaces/authenticated-request.interface';

// Mock the guards to avoid circular dependency chain
const MockJwtAuthGuard = { canActivate: jest.fn().mockReturnValue(true) };
const MockPermissionGuard = { canActivate: jest.fn().mockReturnValue(true) };

jest.mock('../../../src/v2/common', () => ({
  JwtAuthGuardV2: class MockJwtAuthGuardV2 { canActivate() { return true; } },
  PermissionCodeV2: { MASTER_CONFIG_VIEW: 'MASTER_CONFIG_VIEW', MASTER_CONFIG_MANAGE: 'MASTER_CONFIG_MANAGE' },
  IAuthenticatedRequest: {},
}));
jest.mock('../../../src/v2/rbac/guards/permission.guard.v2', () => ({
  PermissionGuardV2: class MockPermissionGuardV2 { canActivate() { return true; } },
}));
jest.mock('../../../src/v2/rbac/decorators/require-permission.decorator.v2', () => ({
  RequirePermissionV2: () => () => {},
}));

describe('MasterConfigControllerV2', () => {
  let controller: MasterConfigControllerV2;
  let service: jest.Mocked<MasterConfigServiceV2>;

  const mockOrgId = new Types.ObjectId().toString();

  const mockRequest: IAuthenticatedRequest = {
    user: {
      sub: new Types.ObjectId().toString(),
      workEmail: 'admin@test.com',
      role: 'Admin',
      organizationId: mockOrgId,
    },
  };

  const mockConfigResponse: MasterConfigResponse = {
    id: new Types.ObjectId().toString(),
    organizationId: mockOrgId,
    categoryName: 'Department',
    categoryCode: 'department',
    displayName: 'Engineering',
    filterCode: 'engineering',
    isActive: true,
  };

  const mockMasterConfigService = {
    getAllCategoryCodes: jest.fn(),
    getGroupedByCategory: jest.fn(),
    getAllWithPagination: jest.fn(),
    findByCategoryCodePaginated: jest.fn(),
    getActiveCodes: jest.fn(),
    getActiveOptions: jest.fn(),
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MasterConfigControllerV2],
      providers: [
        {
          provide: MasterConfigServiceV2,
          useValue: mockMasterConfigService,
        },
      ],
    }).compile();

    controller = module.get<MasterConfigControllerV2>(MasterConfigControllerV2);
    service = module.get(MasterConfigServiceV2);

  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getAllCategoryCodes', () => {
    it('should return category codes for the organization', async () => {
      const mockCategories = [
        { categoryCode: 'department', categoryName: 'Department' },
        { categoryCode: 'designation', categoryName: 'Designation' },
      ];
      service.getAllCategoryCodes.mockResolvedValue(mockCategories);

      const result = await controller.getAllCategoryCodes(mockRequest);

      expect(result).toEqual(mockCategories);
      expect(service.getAllCategoryCodes).toHaveBeenCalledWith(mockOrgId);
    });
  });

  describe('getGroupedByCategory', () => {
    it('should return configs grouped by category for the organization', async () => {
      const mockGrouped = [
        {
          categoryCode: 'department',
          categoryName: 'Department',
          filters: [mockConfigResponse],
        },
      ];
      service.getGroupedByCategory.mockResolvedValue(mockGrouped);

      const result = await controller.getGroupedByCategory(mockRequest);

      expect(result).toEqual(mockGrouped);
      expect(service.getGroupedByCategory).toHaveBeenCalledWith(mockOrgId);
    });
  });

  describe('getAllWithPagination', () => {
    it('should return all configs with pagination for the organization', async () => {
      const paginatedResult = {
        data: [mockConfigResponse],
        pagination: { total: 1, skip: 0, limit: 10, page: 1, totalPages: 1 },
      };
      service.getAllWithPagination.mockResolvedValue(paginatedResult);

      const result = await controller.getAllWithPagination(mockRequest, '0', '10');

      expect(result).toEqual(paginatedResult);
      expect(service.getAllWithPagination).toHaveBeenCalledWith(mockOrgId, 0, 10);
    });

    it('should handle missing pagination params', async () => {
      service.getAllWithPagination.mockResolvedValue([mockConfigResponse]);

      const result = await controller.getAllWithPagination(mockRequest);

      expect(result).toEqual([mockConfigResponse]);
      expect(service.getAllWithPagination).toHaveBeenCalledWith(
        mockOrgId,
        undefined,
        undefined,
      );
    });
  });

  describe('findByCategoryCode', () => {
    it('should return configs by category code for the organization', async () => {
      service.findByCategoryCodePaginated.mockResolvedValue([mockConfigResponse]);

      const result = await controller.findByCategoryCode(
        mockRequest,
        'department',
      );

      expect(result).toEqual([mockConfigResponse]);
      expect(service.findByCategoryCodePaginated).toHaveBeenCalledWith(
        'department',
        mockOrgId,
        undefined,
        undefined,
      );
    });

    it('should pass pagination params', async () => {
      service.findByCategoryCodePaginated.mockResolvedValue([mockConfigResponse]);

      await controller.findByCategoryCode(mockRequest, 'department', '5', '10');

      expect(service.findByCategoryCodePaginated).toHaveBeenCalledWith(
        'department',
        mockOrgId,
        5,
        10,
      );
    });
  });

  describe('getActiveCodes', () => {
    it('should return active codes for the organization', async () => {
      const mockCodes = ['engineering', 'marketing'];
      service.getActiveCodes.mockResolvedValue(mockCodes);

      const result = await controller.getActiveCodes(mockRequest, 'department');

      expect(result).toEqual(mockCodes);
      expect(service.getActiveCodes).toHaveBeenCalledWith('department', mockOrgId);
    });
  });

  describe('getActiveOptions', () => {
    it('should return active options for the organization', async () => {
      const mockOptions = [
        { code: 'engineering', label: 'Engineering' },
        { code: 'marketing', label: 'Marketing' },
      ];
      service.getActiveOptions.mockResolvedValue(mockOptions);

      const result = await controller.getActiveOptions(mockRequest, 'department');

      expect(result).toEqual(mockOptions);
      expect(service.getActiveOptions).toHaveBeenCalledWith('department', mockOrgId);
    });
  });

  describe('create', () => {
    it('should create a config with the organization ID from the token', async () => {
      const dto: CreateMasterConfigDtoV2 = {
        categoryName: 'Department',
        categoryCode: 'department',
        displayName: 'Engineering',
        filterCode: 'engineering',
        isActive: true,
      };
      service.create.mockResolvedValue(mockConfigResponse);

      const result = await controller.create(mockRequest, dto);

      expect(result).toEqual(mockConfigResponse);
      expect(service.create).toHaveBeenCalledWith(dto, mockOrgId);
    });
  });

  describe('findAll', () => {
    it('should return all configs for the organization', async () => {
      service.findAll.mockResolvedValue([mockConfigResponse]);

      const result = await controller.findAll(mockRequest);

      expect(result).toEqual([mockConfigResponse]);
      expect(service.findAll).toHaveBeenCalledWith(mockOrgId);
    });
  });

  describe('findOne', () => {
    it('should return a config by ID', async () => {
      service.findOne.mockResolvedValue(mockConfigResponse);

      const result = await controller.findOne(mockConfigResponse.id);

      expect(result).toEqual(mockConfigResponse);
      expect(service.findOne).toHaveBeenCalledWith(mockConfigResponse.id);
    });

    it('should return null when config not found', async () => {
      service.findOne.mockResolvedValue(null);

      const result = await controller.findOne('nonexistent-id');

      expect(result).toBeNull();
    });
  });

  describe('update', () => {
    it('should update a config', async () => {
      const dto = { displayName: 'Updated Engineering' };
      const updatedResponse = { ...mockConfigResponse, displayName: 'Updated Engineering' };
      service.update.mockResolvedValue(updatedResponse);

      const result = await controller.update(mockConfigResponse.id, dto);

      expect(result).toEqual(updatedResponse);
      expect(service.update).toHaveBeenCalledWith(mockConfigResponse.id, dto);
    });

    it('should return null when config not found', async () => {
      service.update.mockResolvedValue(null);

      const result = await controller.update('nonexistent-id', { displayName: 'Test' });

      expect(result).toBeNull();
    });
  });

  describe('remove', () => {
    it('should delete a config', async () => {
      service.remove.mockResolvedValue(mockConfigResponse);

      const result = await controller.remove(mockConfigResponse.id);

      expect(result).toEqual(mockConfigResponse);
      expect(service.remove).toHaveBeenCalledWith(mockConfigResponse.id);
    });

    it('should return null when config not found', async () => {
      service.remove.mockResolvedValue(null);

      const result = await controller.remove('nonexistent-id');

      expect(result).toBeNull();
    });
  });

  describe('SuperAdmin edge case (organizationId = null)', () => {
    const superAdminRequest: IAuthenticatedRequest = {
      user: {
        sub: new Types.ObjectId().toString(),
        workEmail: 'superadmin@platform.com',
        role: 'SuperAdmin',
        organizationId: null,
      },
    };

    it('getAllCategoryCodes should pass undefined when organizationId is null', async () => {
      service.getAllCategoryCodes.mockResolvedValue([]);

      await controller.getAllCategoryCodes(superAdminRequest);

      expect(service.getAllCategoryCodes).toHaveBeenCalledWith(undefined);
    });

    it('getGroupedByCategory should pass undefined when organizationId is null', async () => {
      service.getGroupedByCategory.mockResolvedValue([]);

      await controller.getGroupedByCategory(superAdminRequest);

      expect(service.getGroupedByCategory).toHaveBeenCalledWith(undefined);
    });

    it('getAllWithPagination should pass undefined when organizationId is null', async () => {
      service.getAllWithPagination.mockResolvedValue([]);

      await controller.getAllWithPagination(superAdminRequest, '0', '10');

      expect(service.getAllWithPagination).toHaveBeenCalledWith(undefined, 0, 10);
    });

    it('findByCategoryCode should pass undefined when organizationId is null', async () => {
      service.findByCategoryCodePaginated.mockResolvedValue([]);

      await controller.findByCategoryCode(superAdminRequest, 'department');

      expect(service.findByCategoryCodePaginated).toHaveBeenCalledWith(
        'department',
        undefined,
        undefined,
        undefined,
      );
    });

    it('getActiveCodes should pass undefined when organizationId is null', async () => {
      service.getActiveCodes.mockResolvedValue([]);

      await controller.getActiveCodes(superAdminRequest, 'department');

      expect(service.getActiveCodes).toHaveBeenCalledWith('department', undefined);
    });

    it('getActiveOptions should pass undefined when organizationId is null', async () => {
      service.getActiveOptions.mockResolvedValue([]);

      await controller.getActiveOptions(superAdminRequest, 'department');

      expect(service.getActiveOptions).toHaveBeenCalledWith('department', undefined);
    });

    it('create should pass undefined when organizationId is null', async () => {
      const dto: CreateMasterConfigDtoV2 = {
        categoryName: 'Department',
        categoryCode: 'department',
        displayName: 'Engineering',
        filterCode: 'engineering',
        isActive: true,
      };
      service.create.mockResolvedValue(mockConfigResponse);

      await controller.create(superAdminRequest, dto);

      expect(service.create).toHaveBeenCalledWith(dto, undefined);
    });

    it('findAll should pass undefined when organizationId is null', async () => {
      service.findAll.mockResolvedValue([]);

      await controller.findAll(superAdminRequest);

      expect(service.findAll).toHaveBeenCalledWith(undefined);
    });
  });
});
