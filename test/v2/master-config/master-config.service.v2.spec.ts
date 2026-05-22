/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { MasterConfigServiceV2, MasterConfigResponse } from '../../../src/v2/master-config/master-config.service.v2';
import { MasterConfigRepositoryV2 } from '../../../src/v2/master-config/master-config.repository.v2';
import { UserV2 } from '../../../src/v2/users/schemas';
import { EmploymentInfoV2 } from '../../../src/v2/users/schemas';
import { LeaveRequestV2, LeaveTransactionV2 } from '../../../src/v2/leave/schemas';
import { AttendanceRegularizationV2 } from '../../../src/v2/attendance/schemas';

describe('MasterConfigServiceV2', () => {
  let service: MasterConfigServiceV2;
  let repository: jest.Mocked<MasterConfigRepositoryV2>;

  const mockOrgId = new Types.ObjectId();
  const mockConfigId = new Types.ObjectId();

  const mockConfigDoc = {
    _id: mockConfigId,
    organizationId: mockOrgId,
    categoryName: 'Department',
    categoryCode: 'department',
    displayName: 'Engineering',
    filterCode: 'engineering',
    isActive: true,
    toObject: jest.fn().mockReturnThis(),
  } as any;

  const mockRepository = {
    isActiveMasterConfig: jest.fn(),
    findByIdLean: jest.fn(),
    findByCategoryAndFilterCode: jest.fn(),
    findByCategoryCode: jest.fn(),
    getAllCategoryCodes: jest.fn(),
    findByCategoryCodePaginated: jest.fn(),
    findAllPaginated: jest.fn(),
    getFilterIdByCode: jest.fn(),
    getDisplayNameById: jest.fn(),
    findMany: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    updateById: jest.fn(),
    deleteById: jest.fn(),
  };

  const mockUserModel = { countDocuments: jest.fn().mockReturnThis(), exec: jest.fn() };
  const mockEmploymentInfoModel = { countDocuments: jest.fn().mockReturnThis(), exec: jest.fn() };
  const mockLeaveRequestModel = { countDocuments: jest.fn().mockReturnThis(), exec: jest.fn() };
  const mockLeaveTransactionModel = { countDocuments: jest.fn().mockReturnThis(), exec: jest.fn() };
  const mockAttendanceRegularizationModel = {
    countDocuments: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MasterConfigServiceV2,
        { provide: MasterConfigRepositoryV2, useValue: mockRepository },
        { provide: getModelToken(UserV2.name), useValue: mockUserModel },
        { provide: getModelToken(EmploymentInfoV2.name), useValue: mockEmploymentInfoModel },
        { provide: getModelToken(LeaveRequestV2.name), useValue: mockLeaveRequestModel },
        { provide: getModelToken(LeaveTransactionV2.name), useValue: mockLeaveTransactionModel },
        {
          provide: getModelToken(AttendanceRegularizationV2.name),
          useValue: mockAttendanceRegularizationModel,
        },
      ],
    }).compile();

    service = module.get<MasterConfigServiceV2>(MasterConfigServiceV2);
    repository = module.get(MasterConfigRepositoryV2);

  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('isActiveMasterConfig', () => {
    it('should delegate to repository with organizationId', async () => {
      repository.isActiveMasterConfig.mockResolvedValue(true);

      const result = await service.isActiveMasterConfig(mockConfigId, mockOrgId, 'department');

      expect(result).toBe(true);
      expect(repository.isActiveMasterConfig).toHaveBeenCalledWith(
        mockConfigId,
        mockOrgId,
        'department',
      );
    });

    it('should return false for inactive config', async () => {
      repository.isActiveMasterConfig.mockResolvedValue(false);

      const result = await service.isActiveMasterConfig(mockConfigId, mockOrgId);

      expect(result).toBe(false);
    });
  });

  describe('findById', () => {
    it('should return a config document', async () => {
      repository.findByIdLean.mockResolvedValue(mockConfigDoc);

      const result = await service.findById(mockConfigId);

      expect(result).toEqual(mockConfigDoc);
      expect(repository.findByIdLean).toHaveBeenCalledWith(mockConfigId);
    });

    it('should return null when not found', async () => {
      repository.findByIdLean.mockResolvedValue(null);

      const result = await service.findById(mockConfigId);

      expect(result).toBeNull();
    });
  });

  describe('getEmploymentStatusId', () => {
    it('should return ObjectId for a valid status filter code', async () => {
      repository.findByCategoryAndFilterCode.mockResolvedValue(mockConfigDoc);

      const result = await service.getEmploymentStatusId('active', mockOrgId);

      expect(result).toBeInstanceOf(Types.ObjectId);
      expect(repository.findByCategoryAndFilterCode).toHaveBeenCalledWith(
        'employment_status',
        'active',
        mockOrgId,
        true,
      );
    });

    it('should return null when status not found', async () => {
      repository.findByCategoryAndFilterCode.mockResolvedValue(null);

      const result = await service.getEmploymentStatusId('nonexistent', mockOrgId);

      expect(result).toBeNull();
    });
  });

  describe('getAllCategoryCodes', () => {
    it('should return category codes for the organization', async () => {
      const mockCategories = [
        { categoryCode: 'department', categoryName: 'Department' },
        { categoryCode: 'designation', categoryName: 'Designation' },
      ];
      repository.getAllCategoryCodes.mockResolvedValue(mockCategories);

      const result = await service.getAllCategoryCodes(mockOrgId);

      expect(result).toEqual(mockCategories);
      expect(repository.getAllCategoryCodes).toHaveBeenCalledWith(mockOrgId);
    });
  });

  describe('findByCategoryCode', () => {
    it('should return configs for a category and organization', async () => {
      repository.findByCategoryCode.mockResolvedValue([mockConfigDoc]);

      const result = await service.findByCategoryCode('department', mockOrgId);

      expect(result).toEqual([mockConfigDoc]);
      expect(repository.findByCategoryCode).toHaveBeenCalledWith(
        'department',
        mockOrgId,
        true,
      );
    });

    it('should pass activeOnly flag', async () => {
      repository.findByCategoryCode.mockResolvedValue([mockConfigDoc]);

      await service.findByCategoryCode('department', mockOrgId, false);

      expect(repository.findByCategoryCode).toHaveBeenCalledWith(
        'department',
        mockOrgId,
        false,
      );
    });
  });

  describe('getGroupedByCategory', () => {
    it('should group configs by category', async () => {
      const mockDocs = [mockConfigDoc];
      repository.findMany.mockResolvedValue(mockDocs);

      const result = await service.getGroupedByCategory(mockOrgId);

      expect(result).toHaveLength(1);
      expect(result[0].categoryCode).toBe('department');
      expect(result[0].filters).toHaveLength(1);
      expect(result[0].filters[0].organizationId).toBe(mockOrgId.toString());
    });
  });

  describe('getAllWithPagination', () => {
    it('should return paginated results', async () => {
      const paginatedResult = {
        data: [mockConfigDoc],
        pagination: { total: 1, skip: 0, limit: 10, page: 1, totalPages: 1 },
      };
      repository.findAllPaginated.mockResolvedValue(paginatedResult);

      const result = await service.getAllWithPagination(mockOrgId, 0, 10);

      expect(repository.findAllPaginated).toHaveBeenCalledWith(mockOrgId, 0, 10);
      expect(result).toHaveProperty('pagination');
    });

    it('should return array without pagination params', async () => {
      repository.findAllPaginated.mockResolvedValue([mockConfigDoc]);

      const result = await service.getAllWithPagination(mockOrgId);

      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('getActiveCodes', () => {
    it('should return lowercase filter codes', async () => {
      repository.findByCategoryCode.mockResolvedValue([
        { ...mockConfigDoc, filterCode: 'Engineering' },
        { ...mockConfigDoc, filterCode: 'Marketing' },
      ]);

      const result = await service.getActiveCodes('department', mockOrgId);

      expect(result).toEqual(['engineering', 'marketing']);
    });
  });

  describe('getActiveOptions', () => {
    it('should return sorted code/label pairs', async () => {
      const docs = [
        { ...mockConfigDoc, displayName: 'Marketing', filterCode: 'marketing' },
        { ...mockConfigDoc, displayName: 'Engineering', filterCode: 'engineering' },
      ];
      repository.findByCategoryCode.mockResolvedValue(docs);

      const result = await service.getActiveOptions('department', mockOrgId);

      expect(result[0].label).toBe('Engineering');
      expect(result[1].label).toBe('Marketing');
    });
  });

  describe('findAll', () => {
    it('should return all configs for the organization', async () => {
      repository.findMany.mockResolvedValue([mockConfigDoc]);

      const result = await service.findAll(mockOrgId);

      expect(result).toHaveLength(1);
      expect(result[0].organizationId).toBe(mockOrgId.toString());
    });
  });

  describe('findOne', () => {
    it('should return a transformed response', async () => {
      repository.findByIdLean.mockResolvedValue(mockConfigDoc);

      const result = await service.findOne(mockConfigId);

      expect(result).not.toBeNull();
      expect(result!.id).toBe(mockConfigId.toString());
      expect(result!.organizationId).toBe(mockOrgId.toString());
    });

    it('should return null when not found', async () => {
      repository.findByIdLean.mockResolvedValue(null);

      const result = await service.findOne(mockConfigId);

      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    const createDto = {
      categoryName: 'Department',
      categoryCode: 'department',
      displayName: 'Engineering',
      filterCode: 'engineering',
      isActive: true,
    };

    it('should create config with organizationId', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockResolvedValue(mockConfigDoc);

      const result = await service.create(createDto, mockOrgId);

      expect(result.organizationId).toBe(mockOrgId.toString());
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: expect.any(Types.ObjectId),
          categoryName: 'Department',
          categoryCode: 'department',
          displayName: 'Engineering',
          filterCode: 'engineering',
          isActive: true,
        }),
      );
    });

    it('should throw BadRequestException for duplicate displayName', async () => {
      repository.findOne.mockResolvedValue(mockConfigDoc);

      await expect(service.create(createDto, mockOrgId)).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('should normalize codes to lowercase', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockResolvedValue(mockConfigDoc);

      await service.create(
        { ...createDto, categoryCode: 'DEPARTMENT', filterCode: 'ENGINEERING' },
        mockOrgId,
      );

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryCode: 'department',
          filterCode: 'engineering',
        }),
      );
    });
  });

  describe('update', () => {
    it('should update a config', async () => {
      repository.findById.mockResolvedValue(mockConfigDoc);
      repository.findOne.mockResolvedValue(null);
      const updatedDoc = { ...mockConfigDoc, displayName: 'Updated' };
      repository.updateById.mockResolvedValue(updatedDoc);

      const result = await service.update(mockConfigId, { displayName: 'Updated' });

      expect(result).not.toBeNull();
      expect(result!.displayName).toBe('Updated');
    });

    it('should return null when config not found', async () => {
      repository.findById.mockResolvedValue(null);

      const result = await service.update(mockConfigId, { displayName: 'Updated' });

      expect(result).toBeNull();
    });

    it('should throw BadRequestException for duplicate displayName on update', async () => {
      repository.findById.mockResolvedValue(mockConfigDoc);
      repository.findOne.mockResolvedValue({ ...mockConfigDoc, _id: new Types.ObjectId() });

      await expect(
        service.update(mockConfigId, { displayName: 'Duplicate Name' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should include organizationId in duplicate check filter', async () => {
      repository.findById.mockResolvedValue(mockConfigDoc);
      repository.findOne.mockResolvedValue(null);
      repository.updateById.mockResolvedValue(mockConfigDoc);

      await service.update(mockConfigId, { displayName: 'New Name' });

      expect(repository.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: mockOrgId,
        }),
      );
    });
  });

  describe('remove', () => {
    it('should delete a config when not in use', async () => {
      repository.findById.mockResolvedValue(mockConfigDoc);
      repository.deleteById.mockResolvedValue(true);

      // countDocuments is awaited directly via Promise.all (no .exec() chain)
      mockUserModel.countDocuments = jest.fn().mockResolvedValue(0);
      mockEmploymentInfoModel.countDocuments = jest.fn().mockResolvedValue(0);
      mockLeaveRequestModel.countDocuments = jest.fn().mockResolvedValue(0);
      mockLeaveTransactionModel.countDocuments = jest.fn().mockResolvedValue(0);
      mockAttendanceRegularizationModel.countDocuments = jest.fn().mockResolvedValue(0);

      const result = await service.remove(mockConfigId);

      expect(result).not.toBeNull();
      expect(repository.deleteById).toHaveBeenCalledWith(mockConfigId);
    });

    it('should throw BadRequestException when config is in use by users', async () => {
      repository.findById.mockResolvedValue(mockConfigDoc);

      // The remove method uses `await Promise.all([model.countDocuments(...), ...])` directly
      // so countDocuments needs to return a thenable (Promise), not { exec: fn }
      mockUserModel.countDocuments = jest.fn().mockResolvedValue(3);
      mockEmploymentInfoModel.countDocuments = jest.fn().mockResolvedValue(0);
      mockLeaveRequestModel.countDocuments = jest.fn().mockResolvedValue(0);
      mockLeaveTransactionModel.countDocuments = jest.fn().mockResolvedValue(0);
      mockAttendanceRegularizationModel.countDocuments = jest.fn().mockResolvedValue(0);

      await expect(service.remove(mockConfigId)).rejects.toThrow(BadRequestException);
      expect(repository.deleteById).not.toHaveBeenCalled();
    });

    it('should return null when config not found', async () => {
      repository.findById.mockResolvedValue(null);

      const result = await service.remove(mockConfigId);

      expect(result).toBeNull();
    });
  });

  describe('getFilterIdByCode', () => {
    it('should return ObjectId for existing filter', async () => {
      const mockId = new Types.ObjectId().toString();
      repository.getFilterIdByCode.mockResolvedValue(mockId);

      const result = await service.getFilterIdByCode('engineering', 'department', mockOrgId);

      expect(result).toBeInstanceOf(Types.ObjectId);
      expect(repository.getFilterIdByCode).toHaveBeenCalledWith(
        'engineering',
        'department',
        mockOrgId,
      );
    });

    it('should return null when filter not found', async () => {
      repository.getFilterIdByCode.mockResolvedValue(null);

      const result = await service.getFilterIdByCode('nonexistent', 'department', mockOrgId);

      expect(result).toBeNull();
    });
  });

  describe('getDisplayNameById', () => {
    it('should return display name', async () => {
      repository.getDisplayNameById.mockResolvedValue('Engineering');

      const result = await service.getDisplayNameById(mockConfigId.toString());

      expect(result).toBe('Engineering');
    });

    it('should return null when not found', async () => {
      repository.getDisplayNameById.mockResolvedValue(null);

      const result = await service.getDisplayNameById('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('SuperAdmin edge case (organizationId = undefined)', () => {
    it('create should throw BadRequestException when organizationId is undefined', async () => {
      const createDto = {
        categoryName: 'Department',
        categoryCode: 'department',
        displayName: 'Engineering',
        filterCode: 'engineering',
        isActive: true,
      };

      await expect(service.create(createDto, undefined)).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('create should throw BadRequestException when organizationId is null', async () => {
      const createDto = {
        categoryName: 'Department',
        categoryCode: 'department',
        displayName: 'Engineering',
        filterCode: 'engineering',
        isActive: true,
      };

      await expect(service.create(createDto, null)).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('getAllCategoryCodes should pass undefined to repository', async () => {
      repository.getAllCategoryCodes.mockResolvedValue([]);

      await service.getAllCategoryCodes(undefined);

      expect(repository.getAllCategoryCodes).toHaveBeenCalledWith(undefined);
    });

    it('findAll should pass empty filter to findMany when organizationId is undefined', async () => {
      repository.findMany.mockResolvedValue([]);

      await service.findAll(undefined);

      expect(repository.findMany).toHaveBeenCalledWith(
        {},
        { sort: { categoryName: 1, displayName: 1 } },
      );
    });

    it('getGroupedByCategory should pass empty filter when organizationId is undefined', async () => {
      repository.findMany.mockResolvedValue([]);

      await service.getGroupedByCategory(undefined);

      expect(repository.findMany).toHaveBeenCalledWith(
        {},
        { sort: { categoryCode: 1, displayName: 1 } },
      );
    });

    it('getAllWithPagination should pass undefined to repository', async () => {
      repository.findAllPaginated.mockResolvedValue([]);

      await service.getAllWithPagination(undefined);

      expect(repository.findAllPaginated).toHaveBeenCalledWith(undefined, undefined, undefined);
    });

    it('getActiveCodes should pass undefined organizationId to repository', async () => {
      repository.findByCategoryCode.mockResolvedValue([]);

      await service.getActiveCodes('department', undefined);

      expect(repository.findByCategoryCode).toHaveBeenCalledWith('department', undefined, true);
    });
  });
});
