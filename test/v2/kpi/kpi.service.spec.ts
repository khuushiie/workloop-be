import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { KpiServiceV2 } from '../../../src/v2/kpi/kpi.service.v2';
import { KpiRepositoryV2 } from '../../../src/v2/kpi/kpi.repository.v2';
import { KpiDocumentV2 } from '../../../src/v2/kpi/schemas';
import { CreateKpiDtoV2, UpdateKpiDtoV2 } from '../../../src/v2/kpi/dto';

describe('KpiServiceV2', () => {
  let service: KpiServiceV2;
  let repository: jest.Mocked<KpiRepositoryV2>;

  const mockKpiId = new Types.ObjectId().toString();
  
  const mockKpi: Partial<KpiDocumentV2> = {
    _id: new Types.ObjectId(mockKpiId),
    code: 'KPI001',
    name: 'Complete Code Reviews',
    description: 'Review at least 5 PRs per week',
    category: 'Development',
    isActive: true,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiServiceV2,
        {
          provide: KpiRepositoryV2,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            findByCode: jest.fn(),
            findAll: jest.fn(),
            updateById: jest.fn(),
            deleteById: jest.fn(),
            isCodeExists: jest.fn(),
            canHardDelete: jest.fn(),
            getUniqueCategories: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<KpiServiceV2>(KpiServiceV2);
    repository = module.get(KpiRepositoryV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createKpi', () => {
    const createDto: CreateKpiDtoV2 = {
      code: 'KPI001',
      name: 'Complete Code Reviews',
      description: 'Review at least 5 PRs per week',
      category: 'Development',
      isActive: true,
    };

    it('should create KPI with valid data', async () => {
      repository.findByCode.mockResolvedValue(null);
      repository.create.mockResolvedValue(mockKpi as KpiDocumentV2);

      const result = await service.createKpi(createDto);

      expect(repository.findByCode).toHaveBeenCalledWith('KPI001');
      expect(repository.create).toHaveBeenCalled();
      expect(result).toMatchObject({
        id: mockKpiId,
        code: 'KPI001',
        name: 'Complete Code Reviews',
      });
    });

    it('should throw ConflictException if code already exists', async () => {
      repository.findByCode.mockResolvedValue(mockKpi as KpiDocumentV2);

      await expect(service.createKpi(createDto)).rejects.toThrow(ConflictException);
      expect(repository.findByCode).toHaveBeenCalledWith('KPI001');
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('should set isActive to true by default', async () => {
      const dtoWithoutIsActive: Partial<CreateKpiDtoV2> = { ...createDto };
      delete dtoWithoutIsActive.isActive;

      repository.findByCode.mockResolvedValue(null);
      repository.create.mockResolvedValue(mockKpi as KpiDocumentV2);

      await service.createKpi(dtoWithoutIsActive as CreateKpiDtoV2);

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: true }),
      );
    });
  });

  describe('getKpis', () => {
    it('should return paginated list of KPIs', async () => {
      const mockKpis: Partial<KpiDocumentV2>[] = [
        mockKpi,
        { ...mockKpi, _id: new Types.ObjectId() },
      ];
      repository.findAll.mockResolvedValue({
        data: mockKpis as KpiDocumentV2[],
        total: 2,
      });

      const result = await service.getKpis({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.totalPages).toBe(1);
    });

    it('should filter by isActive status', async () => {
      repository.findAll.mockResolvedValue({ data: [mockKpi] as KpiDocumentV2[], total: 1 });

      await service.getKpis({ isActive: true, page: 1, limit: 10 });

      expect(repository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: true }),
        expect.any(Object),
      );
    });

    it('should filter by category', async () => {
      repository.findAll.mockResolvedValue({ data: [mockKpi] as KpiDocumentV2[], total: 1 });

      await service.getKpis({ category: 'Development', page: 1, limit: 10 });

      expect(repository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'Development' }),
        expect.any(Object),
      );
    });

    it('should search by code/name', async () => {
      repository.findAll.mockResolvedValue({ data: [mockKpi] as KpiDocumentV2[], total: 1 });

      await service.getKpis({ search: 'code review', page: 1, limit: 10 });

      expect(repository.findAll).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: expect.arrayContaining([
            expect.objectContaining({ code: expect.any(Object) }),
            expect.objectContaining({ name: expect.any(Object) }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it('should return empty array if no results', async () => {
      repository.findAll.mockResolvedValue({ data: [], total: 0 });

      const result = await service.getKpis({ page: 1, limit: 10 });

      expect(result.data).toHaveLength(0);
      expect(result.total).toBe(0);
    });
  });

  describe('getKpiById', () => {
    it('should return KPI by valid ID', async () => {
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);

      const result = await service.getKpiById(mockKpiId);

      expect(repository.findById).toHaveBeenCalledWith(mockKpiId);
      expect(result.id).toBe(mockKpiId);
      expect(result.code).toBe('KPI001');
    });

    it('should throw NotFoundException for invalid ID', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.getKpiById(mockKpiId)).rejects.toThrow(NotFoundException);
      expect(repository.findById).toHaveBeenCalledWith(mockKpiId);
    });

    it('should throw BadRequestException for malformed ObjectId', async () => {
      await expect(service.getKpiById('invalid-id')).rejects.toThrow(BadRequestException);
      expect(repository.findById).not.toHaveBeenCalled();
    });
  });

  describe('updateKpi', () => {
    const updateDto: UpdateKpiDtoV2 = {
      name: 'Updated Name',
      description: 'Updated description',
    };

    it('should update KPI with valid data', async () => {
      const updatedKpi: Partial<KpiDocumentV2> = { ...mockKpi, ...updateDto };
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
      repository.updateById.mockResolvedValue(updatedKpi as KpiDocumentV2);

      const result = await service.updateKpi(mockKpiId, updateDto);

      expect(repository.findById).toHaveBeenCalledWith(mockKpiId);
      expect(repository.updateById).toHaveBeenCalled();
      expect(result.name).toBe('Updated Name');
    });

    it('should throw NotFoundException if KPI does not exist', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.updateKpi(mockKpiId, updateDto)).rejects.toThrow(
        NotFoundException,
      );
      expect(repository.updateById).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if new code conflicts', async () => {
      const updateWithCode = { ...updateDto, code: 'KPI002' };
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
      repository.isCodeExists.mockResolvedValue(true);

      await expect(service.updateKpi(mockKpiId, updateWithCode)).rejects.toThrow(
        ConflictException,
      );
      expect(repository.updateById).not.toHaveBeenCalled();
    });

    it('should not throw conflict if code unchanged', async () => {
      const updateWithSameCode = { ...updateDto, code: 'KPI001' };
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
      repository.isCodeExists.mockResolvedValue(false);
      repository.updateById.mockResolvedValue(mockKpi as KpiDocumentV2);

      await service.updateKpi(mockKpiId, updateWithSameCode);

      // Should not check for code existence if code hasn't changed
      expect(repository.isCodeExists).not.toHaveBeenCalled();
      expect(repository.updateById).toHaveBeenCalled();
    });

    it('should allow toggling isActive status', async () => {
      const inactiveKpi: Partial<KpiDocumentV2> = { ...mockKpi, isActive: false };
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
      repository.updateById.mockResolvedValue(inactiveKpi as KpiDocumentV2);

      await service.updateKpi(mockKpiId, { isActive: false });

      expect(repository.updateById).toHaveBeenCalledWith(
        mockKpiId,
        expect.objectContaining({ isActive: false }),
      );
    });
  });

  describe('deleteKpi', () => {
    it('should delete KPI if not used anywhere', async () => {
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
      repository.canHardDelete.mockResolvedValue({
        canDelete: true,
        usageInSets: 0,
        usageInScores: 0,
      });
      repository.deleteById.mockResolvedValue(true);

      const result = await service.deleteKpi(mockKpiId);

      expect(repository.canHardDelete).toHaveBeenCalledWith(mockKpiId);
      expect(repository.deleteById).toHaveBeenCalledWith(mockKpiId);
      expect(result.message).toContain('deleted successfully');
    });

    it('should throw ConflictException if used in KPI sets', async () => {
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
      repository.canHardDelete.mockResolvedValue({
        canDelete: false,
        usageInSets: 2,
        usageInScores: 0,
        message: 'Cannot delete: used in 2 KPI set(s)',
      });

      await expect(service.deleteKpi(mockKpiId)).rejects.toThrow(ConflictException);
      expect(repository.deleteById).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if used in scores', async () => {
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
      repository.canHardDelete.mockResolvedValue({
        canDelete: false,
        usageInSets: 0,
        usageInScores: 5,
        message: 'Cannot delete: referenced in 5 score record(s)',
      });

      await expect(service.deleteKpi(mockKpiId)).rejects.toThrow(ConflictException);
      expect(repository.deleteById).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException if KPI does not exist', async () => {
      repository.findById.mockResolvedValue(null);

      await expect(service.deleteKpi(mockKpiId)).rejects.toThrow(NotFoundException);
      expect(repository.canHardDelete).not.toHaveBeenCalled();
    });
  });

  describe('getCategories', () => {
    it('should return unique categories', async () => {
      const categories = ['Development', 'Testing', 'Documentation'];
      repository.getUniqueCategories.mockResolvedValue(categories);

      const result = await service.getCategories();

      expect(repository.getUniqueCategories).toHaveBeenCalled();
      expect(result).toEqual(categories);
      expect(result).toHaveLength(3);
    });

    it('should return empty array if no categories', async () => {
      repository.getUniqueCategories.mockResolvedValue([]);

      const result = await service.getCategories();

      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    describe('createKpi - additional validations', () => {
      it('should handle code with uppercase conversion', async () => {
        const dto: CreateKpiDtoV2 = {
          code: 'kpi001',
          name: 'Test',
          isActive: true,
        };
        repository.findByCode.mockResolvedValue(null);
        repository.create.mockResolvedValue(mockKpi as KpiDocumentV2);

        await service.createKpi(dto);

        expect(repository.create).toHaveBeenCalled();
      });

      it('should handle optional fields correctly', async () => {
        const minimalDto: CreateKpiDtoV2 = {
          code: 'KPI002',
          name: 'Minimal KPI',
          isActive: true,
        };
        repository.findByCode.mockResolvedValue(null);
        repository.create.mockResolvedValue(mockKpi as KpiDocumentV2);

        await service.createKpi(minimalDto);

        expect(repository.create).toHaveBeenCalledWith(
          expect.objectContaining({
            code: 'KPI002',
            name: 'Minimal KPI',
            description: undefined,
            category: undefined,
          }),
        );
      });
    });

    describe('updateKpi - additional validations', () => {
      it('should update only provided fields (partial update)', async () => {
        const partialUpdate: UpdateKpiDtoV2 = { name: 'New Name Only' };
        const updatedKpi: Partial<KpiDocumentV2> = { ...mockKpi, name: 'New Name Only' };
        repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
        repository.updateById.mockResolvedValue(updatedKpi as KpiDocumentV2);

        await service.updateKpi(mockKpiId, partialUpdate);

        expect(repository.updateById).toHaveBeenCalledWith(
          mockKpiId,
          expect.objectContaining({ name: 'New Name Only' }),
        );
      });

      it('should handle updating category to empty string', async () => {
        const update: UpdateKpiDtoV2 = { category: '' };
        const updatedKpi: Partial<KpiDocumentV2> = { ...mockKpi, category: '' };
        repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);
        repository.updateById.mockResolvedValue(updatedKpi as KpiDocumentV2);

        await service.updateKpi(mockKpiId, update);

        expect(repository.updateById).toHaveBeenCalledWith(
          mockKpiId,
          expect.objectContaining({ category: '' }),
        );
      });
    });

    describe('getKpis - pagination edge cases', () => {
      it('should handle page=0', async () => {
        repository.findAll.mockResolvedValue({ data: [], total: 0 });

        await service.getKpis({ page: 0, limit: 10 });

        expect(repository.findAll).toHaveBeenCalled();
      });

      it('should handle page > totalPages', async () => {
        repository.findAll.mockResolvedValue({ data: [], total: 5 });

        const result = await service.getKpis({ page: 10, limit: 10 });

        expect(result.data).toEqual([]);
        expect(result.totalPages).toBe(1);
      });

      it('should handle limit=1', async () => {
        repository.findAll.mockResolvedValue({ data: [mockKpi] as KpiDocumentV2[], total: 100 });

        const result = await service.getKpis({ page: 1, limit: 1 });

        expect(result.limit).toBe(1);
        expect(result.totalPages).toBe(100);
      });

      it('should handle limit=100 (maximum)', async () => {
        repository.findAll.mockResolvedValue({ data: [] as KpiDocumentV2[], total: 0 });

        await service.getKpis({ page: 1, limit: 100 });

        expect(repository.findAll).toHaveBeenCalledWith(
          expect.any(Object),
          expect.objectContaining({ limit: 100 }),
        );
      });
    });

    describe('deleteKpi - error scenarios', () => {
      it('should handle database error during deletion', async () => {
        repository.findById.mockResolvedValue(mockKpi as any);
        repository.canHardDelete.mockResolvedValue({
          canDelete: true,
          usageInSets: 0,
          usageInScores: 0,
        });
        repository.deleteById.mockRejectedValue(new Error('Database error'));

        await expect(service.deleteKpi(mockKpiId)).rejects.toThrow('Database error');
      });
    });
  });

  describe('Response Mapping', () => {
    it('should correctly map document to response DTO', async () => {
      repository.findById.mockResolvedValue(mockKpi as KpiDocumentV2);

      const result = await service.getKpiById(mockKpiId);

      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('code');
      expect(result).toHaveProperty('name');
      expect(result).toHaveProperty('description');
      expect(result).toHaveProperty('category');
      expect(result).toHaveProperty('isActive');
      expect(result).toHaveProperty('createdAt');
      expect(result).toHaveProperty('updatedAt');
    });

    it('should handle undefined optional fields in response', async () => {
      const kpiWithoutOptionals: Partial<KpiDocumentV2> = {
        ...mockKpi,
        description: undefined,
        category: undefined,
      };
      repository.findById.mockResolvedValue(kpiWithoutOptionals as KpiDocumentV2);

      const result = await service.getKpiById(mockKpiId);

      expect(result.description).toBeUndefined();
      expect(result.category).toBeUndefined();
    });
  });
});
