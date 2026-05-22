/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types, Model } from 'mongoose';
import { MasterConfigRepositoryV2 } from '../../../src/v2/master-config/master-config.repository.v2';
import { MasterConfigV2 } from '../../../src/v2/master-config/schemas';

describe('MasterConfigRepositoryV2', () => {
  let repository: MasterConfigRepositoryV2;
  let model: any;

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
  };

  beforeEach(async () => {
    const mockModel = {
      findOne: jest.fn(),
      find: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      findByIdAndDelete: jest.fn(),
      countDocuments: jest.fn(),
      aggregate: jest.fn(),
      create: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MasterConfigRepositoryV2,
        {
          provide: getModelToken(MasterConfigV2.name),
          useValue: mockModel,
        },
      ],
    }).compile();

    repository = module.get<MasterConfigRepositoryV2>(MasterConfigRepositoryV2);
    model = mockModel;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('isActiveMasterConfig', () => {
    it('should return true for an active config in the organization', async () => {
      model.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({ _id: mockConfigId }),
          }),
        }),
      });

      const result = await repository.isActiveMasterConfig(mockConfigId, mockOrgId, 'department');

      expect(result).toBe(true);
      expect(model.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: mockConfigId,
          organizationId: expect.any(Types.ObjectId),
          isActive: true,
          categoryCode: 'department',
        }),
      );
    });

    it('should return false when config is not found', async () => {
      model.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(null),
          }),
        }),
      });

      const result = await repository.isActiveMasterConfig(mockConfigId, mockOrgId);

      expect(result).toBe(false);
    });

    it('should not include categoryCode in filter when not provided', async () => {
      model.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(null),
          }),
        }),
      });

      await repository.isActiveMasterConfig(mockConfigId, mockOrgId);

      const calledFilter = model.findOne.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('categoryCode');
    });
  });

  describe('findByCategoryCode', () => {
    it('should filter by organization and category', async () => {
      model.find.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([mockConfigDoc]),
        }),
      });

      const result = await repository.findByCategoryCode('department', mockOrgId);

      expect(result).toEqual([mockConfigDoc]);
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryCode: 'department',
          organizationId: expect.any(Types.ObjectId),
          isActive: true,
        }),
      );
    });

    it('should not filter by isActive when activeOnly is false', async () => {
      model.find.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([mockConfigDoc]),
        }),
      });

      await repository.findByCategoryCode('department', mockOrgId, false);

      const calledFilter = model.find.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('isActive');
    });
  });

  describe('getAllCategoryCodes', () => {
    it('should aggregate with $match for organizationId', async () => {
      const mockCategories = [
        { categoryCode: 'department', categoryName: 'Department' },
      ];
      model.aggregate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockCategories),
      });

      const result = await repository.getAllCategoryCodes(mockOrgId);

      expect(result).toEqual(mockCategories);
      const pipeline = model.aggregate.mock.calls[0][0];
      expect(pipeline[0]).toEqual({
        $match: { organizationId: expect.any(Types.ObjectId) },
      });
    });
  });

  describe('findByCategoryCodePaginated', () => {
    it('should return paginated results with organization filter', async () => {
      model.find.mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              sort: jest.fn().mockReturnValue({
                lean: jest.fn().mockReturnValue({
                  exec: jest.fn().mockResolvedValue([mockConfigDoc]),
                }),
              }),
            }),
          }),
        }),
      });
      model.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });

      const result = await repository.findByCategoryCodePaginated(
        'department',
        mockOrgId,
        0,
        10,
      );

      expect(result).toHaveProperty('data');
      expect(result).toHaveProperty('pagination');
      if (!Array.isArray(result)) {
        expect(result.pagination.total).toBe(1);
        expect(result.pagination.page).toBe(1);
      }
    });

    it('should return array without pagination params', async () => {
      model.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([mockConfigDoc]),
            }),
          }),
        }),
      });

      const result = await repository.findByCategoryCodePaginated('department', mockOrgId);

      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('findAllPaginated', () => {
    it('should return paginated results filtered by organization', async () => {
      model.find.mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              sort: jest.fn().mockReturnValue({
                lean: jest.fn().mockReturnValue({
                  exec: jest.fn().mockResolvedValue([mockConfigDoc]),
                }),
              }),
            }),
          }),
        }),
      });
      model.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });

      const result = await repository.findAllPaginated(mockOrgId, 0, 10);

      expect(result).toHaveProperty('pagination');
    });

    it('should return all results without pagination', async () => {
      model.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([mockConfigDoc]),
            }),
          }),
        }),
      });

      const result = await repository.findAllPaginated(mockOrgId);

      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('getFilterIdByCode', () => {
    it('should return ID for matching filter with organization', async () => {
      model.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({ _id: mockConfigId }),
          }),
        }),
      });

      const result = await repository.getFilterIdByCode('engineering', 'department', mockOrgId);

      expect(result).toBe(mockConfigId.toString());
      expect(model.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          filterCode: 'engineering',
          categoryCode: 'department',
          organizationId: expect.any(Types.ObjectId),
        }),
      );
    });

    it('should return null when not found', async () => {
      model.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(null),
          }),
        }),
      });

      const result = await repository.getFilterIdByCode('nonexistent', 'department', mockOrgId);

      expect(result).toBeNull();
    });
  });

  describe('findByIdLean', () => {
    it('should find by ID without organization filter', async () => {
      model.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockConfigDoc),
        }),
      });

      const result = await repository.findByIdLean(mockConfigId);

      expect(result).toEqual(mockConfigDoc);
    });
  });

  describe('getDisplayNameById', () => {
    it('should return display name', async () => {
      model.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({ displayName: 'Engineering' }),
          }),
        }),
      });

      const result = await repository.getDisplayNameById(mockConfigId.toString());

      expect(result).toBe('Engineering');
    });

    it('should return null when not found', async () => {
      model.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(null),
          }),
        }),
      });

      const result = await repository.getDisplayNameById('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('findByCategoryAndFilterCode', () => {
    it('should filter by category, filterCode, and organization', async () => {
      model.findOne.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockConfigDoc),
        }),
      });

      const result = await repository.findByCategoryAndFilterCode(
        'employment_status',
        'active',
        mockOrgId,
      );

      expect(result).toEqual(mockConfigDoc);
      expect(model.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryCode: 'employment_status',
          filterCode: 'active',
          organizationId: expect.any(Types.ObjectId),
          isActive: true,
        }),
      );
    });

    it('should not filter by isActive when activeOnly is false', async () => {
      model.findOne.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockConfigDoc),
        }),
      });

      await repository.findByCategoryAndFilterCode(
        'employment_status',
        'active',
        mockOrgId,
        false,
      );

      const calledFilter = model.findOne.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('isActive');
    });
  });

  describe('SuperAdmin edge case (organizationId = undefined)', () => {
    it('isActiveMasterConfig should not include organizationId in filter', async () => {
      model.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({ _id: mockConfigId }),
          }),
        }),
      });

      await repository.isActiveMasterConfig(mockConfigId, undefined, 'department');

      const calledFilter = model.findOne.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('organizationId');
      expect(calledFilter).toHaveProperty('_id', mockConfigId);
      expect(calledFilter).toHaveProperty('isActive', true);
      expect(calledFilter).toHaveProperty('categoryCode', 'department');
    });

    it('findByCategoryCode should not include organizationId in filter', async () => {
      model.find.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([mockConfigDoc]),
        }),
      });

      await repository.findByCategoryCode('department', undefined);

      const calledFilter = model.find.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('organizationId');
      expect(calledFilter).toHaveProperty('categoryCode', 'department');
    });

    it('getAllCategoryCodes should use empty $match when organizationId is undefined', async () => {
      model.aggregate.mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });

      await repository.getAllCategoryCodes(undefined);

      const pipeline = model.aggregate.mock.calls[0][0];
      expect(pipeline[0]).toEqual({ $match: {} });
    });

    it('findAllPaginated should not include organizationId in filter', async () => {
      model.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([mockConfigDoc]),
            }),
          }),
        }),
      });

      await repository.findAllPaginated(undefined);

      const calledFilter = model.find.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('organizationId');
    });

    it('getFilterIdByCode should not include organizationId in filter', async () => {
      model.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({ _id: mockConfigId }),
          }),
        }),
      });

      await repository.getFilterIdByCode('engineering', 'department', undefined);

      const calledFilter = model.findOne.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('organizationId');
      expect(calledFilter).toHaveProperty('filterCode', 'engineering');
      expect(calledFilter).toHaveProperty('categoryCode', 'department');
    });

    it('findByCategoryAndFilterCode should not include organizationId in filter', async () => {
      model.findOne.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockConfigDoc),
        }),
      });

      await repository.findByCategoryAndFilterCode('employment_status', 'active', undefined);

      const calledFilter = model.findOne.mock.calls[0][0];
      expect(calledFilter).not.toHaveProperty('organizationId');
      expect(calledFilter).toHaveProperty('categoryCode', 'employment_status');
      expect(calledFilter).toHaveProperty('filterCode', 'active');
    });
  });
});
