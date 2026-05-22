import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { KpiSetServiceV2 } from '../../../src/v2/kpi/kpi-set.service.v2';
import { KpiSetRepositoryV2 } from '../../../src/v2/kpi/kpi-set.repository.v2';
import { KpiRepositoryV2 } from '../../../src/v2/kpi/kpi.repository.v2';
import { TimelineType, KpiSetDocumentV2, KpiDocumentV2 } from '../../../src/v2/kpi/schemas';
import { CreateKpiSetDtoV2, UpdateKpiSetDtoV2 } from '../../../src/v2/kpi/dto';

describe('KpiSetServiceV2', () => {
  let service: KpiSetServiceV2;
  let kpiSetRepository: jest.Mocked<KpiSetRepositoryV2>;
  let kpiRepository: jest.Mocked<KpiRepositoryV2>;

  const mockSetId = new Types.ObjectId().toString();
  const mockKpiId1 = new Types.ObjectId().toString();
  const mockKpiId2 = new Types.ObjectId().toString();
  const mockOrgId = new Types.ObjectId().toString();

  const mockKpi: Partial<KpiDocumentV2> = {
    _id: new Types.ObjectId(mockKpiId1),
    code: 'KPI001',
    name: 'Test KPI',
    isActive: true,
  };

  const mockKpiSet: Partial<KpiSetDocumentV2> = {
    _id: new Types.ObjectId(mockSetId),
    organizationId: new Types.ObjectId(mockOrgId),
    code: 'SET-W-001',
    name: 'Developer Weekly Goals',
    description: 'Weekly goals',
    timeline: TimelineType.WEEKLY,
    kpiIds: [new Types.ObjectId(mockKpiId1), new Types.ObjectId(mockKpiId2)],
    points: 10,
    minKpisToComplete: 2,
    isActive: true,
  } as any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiSetServiceV2,
        {
          provide: KpiSetRepositoryV2,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            findByIdWithKpis: jest.fn(),
            findByCode: jest.fn(),
            findAllSets: jest.fn(),
            updateById: jest.fn(),
            deleteById: jest.fn(),
            isCodeExists: jest.fn(),
            canHardDelete: jest.fn(),
          },
        },
        {
          provide: KpiRepositoryV2,
          useValue: {
            findById: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<KpiSetServiceV2>(KpiSetServiceV2);
    kpiSetRepository = module.get(KpiSetRepositoryV2);
    kpiRepository = module.get(KpiRepositoryV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createKpiSet', () => {
    const createDto: CreateKpiSetDtoV2 = {
      code: 'SET-W-001',
      name: 'Developer Weekly Goals',
      description: 'Weekly goals',
      timeline: TimelineType.WEEKLY,
      kpiIds: [mockKpiId1, mockKpiId2],
      points: 10,
      minKpisToComplete: 2,
      isActive: true,
    };

    it('should create KPI set with valid data', async () => {
      const mockKpi2: Partial<KpiDocumentV2> = { ...mockKpi, _id: new Types.ObjectId(mockKpiId2) };
      kpiSetRepository.findByCode.mockResolvedValue(null);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi as KpiDocumentV2);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi2 as KpiDocumentV2);
      kpiSetRepository.create.mockResolvedValue(mockKpiSet as KpiSetDocumentV2);
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as KpiSetDocumentV2);

      const result = await service.createKpiSet(createDto, mockOrgId);

      expect(kpiSetRepository.findByCode).toHaveBeenCalledWith('SET-W-001', mockOrgId);
      expect(kpiRepository.findById).toHaveBeenCalledTimes(2);
      expect(kpiSetRepository.create).toHaveBeenCalled();
      expect(result.code).toBe('SET-W-001');
    });

    it('should throw ConflictException if code exists', async () => {
      kpiSetRepository.findByCode.mockResolvedValue(mockKpiSet as KpiSetDocumentV2);

      await expect(service.createKpiSet(createDto, mockOrgId)).rejects.toThrow(ConflictException);
      expect(kpiSetRepository.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if KPI IDs array is empty', async () => {
      const invalidDto = { ...createDto, kpiIds: [] };
      kpiSetRepository.findByCode.mockResolvedValue(null);

      await expect(service.createKpiSet(invalidDto, mockOrgId)).rejects.toThrow(BadRequestException);
      expect(kpiRepository.findById).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if >20 KPIs provided', async () => {
      const tooManyKpis = Array.from({ length: 21 }, () => new Types.ObjectId().toString());
      const invalidDto = { ...createDto, kpiIds: tooManyKpis };
      kpiSetRepository.findByCode.mockResolvedValue(null);

      await expect(service.createKpiSet(invalidDto, mockOrgId)).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if any KPI ID does not exist', async () => {
      kpiSetRepository.findByCode.mockResolvedValue(null);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi as any);
      kpiRepository.findById.mockResolvedValueOnce(null);

      await expect(service.createKpiSet(createDto, mockOrgId)).rejects.toThrow(NotFoundException);
      expect(kpiSetRepository.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if any KPI is inactive', async () => {
      kpiSetRepository.findByCode.mockResolvedValue(null);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi as any);
      kpiRepository.findById.mockResolvedValueOnce({ ...mockKpi, isActive: false } as any);

      await expect(service.createKpiSet(createDto, mockOrgId)).rejects.toThrow(BadRequestException);
      expect(kpiSetRepository.create).not.toHaveBeenCalled();
    });

    it('should set default points to 1 if not provided', async () => {
      const dtoWithoutPoints = { ...createDto };
      delete (dtoWithoutPoints as any).points;

      kpiSetRepository.findByCode.mockResolvedValue(null);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi as any);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi as any);
      kpiSetRepository.create.mockResolvedValue(mockKpiSet as any);
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

      await service.createKpiSet(dtoWithoutPoints, mockOrgId);

      expect(kpiSetRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ points: 1 }),
      );
    });

    it('should validate minKpisToComplete <= kpiIds.length', async () => {
      const invalidDto = { ...createDto, minKpisToComplete: 5 };
      kpiSetRepository.findByCode.mockResolvedValue(null);

      await expect(service.createKpiSet(invalidDto, mockOrgId)).rejects.toThrow(BadRequestException);
    });
  });

  describe('getKpiSetById', () => {
    it('should return set with populated KPIs', async () => {
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

      const result = await service.getKpiSetById(mockSetId);

      expect(kpiSetRepository.findByIdWithKpis).toHaveBeenCalledWith(mockSetId);
      expect(result.id).toBe(mockSetId);
      expect(result.code).toBe('SET-W-001');
    });

    it('should throw NotFoundException for invalid ID', async () => {
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(null);

      await expect(service.getKpiSetById(mockSetId)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException for malformed ObjectId', async () => {
      await expect(service.getKpiSetById('invalid-id')).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateKpiSet', () => {
    const updateDto: UpdateKpiSetDtoV2 = {
      name: 'Updated Name',
      description: 'Updated description',
    };

    it('should update set with valid data', async () => {
      const updatedSet = { ...mockKpiSet, ...updateDto };
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
      kpiSetRepository.updateById.mockResolvedValue(updatedSet as any);
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(updatedSet as any);

      const result = await service.updateKpiSet(mockSetId, updateDto);

      expect(kpiSetRepository.findById).toHaveBeenCalledWith(mockSetId);
      expect(kpiSetRepository.updateById).toHaveBeenCalled();
      expect(result.name).toBe('Updated Name');
    });

    it('should throw NotFoundException if set does not exist', async () => {
      kpiSetRepository.findById.mockResolvedValue(null);

      await expect(service.updateKpiSet(mockSetId, updateDto)).rejects.toThrow(NotFoundException);
    });

    it('should validate new KPI IDs if provided', async () => {
      const updateWithKpis = { ...updateDto, kpiIds: [mockKpiId1, mockKpiId2] };
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi as any);
      kpiRepository.findById.mockResolvedValueOnce(mockKpi as any);
      kpiSetRepository.updateById.mockResolvedValue(mockKpiSet as any);
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

      await service.updateKpiSet(mockSetId, updateWithKpis);

      expect(kpiRepository.findById).toHaveBeenCalledTimes(2);
    });

    it('should throw error if updated kpiIds array violates 1-20 constraint', async () => {
      const tooManyKpis = Array.from({ length: 21 }, () => new Types.ObjectId().toString());
      const invalidUpdate = { ...updateDto, kpiIds: tooManyKpis };
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);

      await expect(service.updateKpiSet(mockSetId, invalidUpdate)).rejects.toThrow(BadRequestException);
    });

    it('should not allow removing KPIs if it violates minKpisToComplete', async () => {
      const updateWithOneKpi = { ...updateDto, kpiIds: [mockKpiId1] };
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);

      await expect(service.updateKpiSet(mockSetId, updateWithOneKpi)).rejects.toThrow(BadRequestException);
    });
  });

  describe('deleteKpiSet', () => {
    it('should delete set if not used', async () => {
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
      kpiSetRepository.canHardDelete.mockResolvedValue({
        canDelete: true,
        usageInAssignments: 0,
        usageInScores: 0,
      });
      kpiSetRepository.deleteById.mockResolvedValue(true);

      const result = await service.deleteKpiSet(mockSetId);

      expect(kpiSetRepository.canHardDelete).toHaveBeenCalledWith(mockSetId);
      expect(kpiSetRepository.deleteById).toHaveBeenCalledWith(mockSetId);
      expect(result.message).toContain('deleted successfully');
    });

    it('should throw ConflictException if has active assignments', async () => {
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
      kpiSetRepository.canHardDelete.mockResolvedValue({
        canDelete: false,
        usageInAssignments: 5,
        usageInScores: 0,
        message: 'Cannot delete: has 5 assignment(s)',
      });

      await expect(service.deleteKpiSet(mockSetId)).rejects.toThrow(ConflictException);
      expect(kpiSetRepository.deleteById).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if has score records', async () => {
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
      kpiSetRepository.canHardDelete.mockResolvedValue({
        canDelete: false,
        usageInAssignments: 0,
        usageInScores: 10,
        message: 'Cannot delete: has 10 score record(s)',
      });

      await expect(service.deleteKpiSet(mockSetId)).rejects.toThrow(ConflictException);
    });

    it('should provide detailed usage information in error', async () => {
      kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
      kpiSetRepository.canHardDelete.mockResolvedValue({
        canDelete: false,
        usageInAssignments: 3,
        usageInScores: 7,
        message: 'Cannot delete: has 3 assignment(s) and has 7 score record(s)',
      });

      try {
        await service.deleteKpiSet(mockSetId);
      } catch (error) {
        expect(error.message).toContain('SET-W-001');
        expect(error.message).toContain('has 3 assignment(s)');
        expect(error.message).toContain('has 7 score record(s)');
      }
    });
  });

  describe('getKpiSets', () => {
    it('should return all sets when no filters', async () => {
      kpiSetRepository.findAllSets.mockResolvedValue([mockKpiSet] as any);

      const result = await service.getKpiSets({});

      expect(kpiSetRepository.findAllSets).toHaveBeenCalled();
      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should filter by timeline (WEEKLY/MONTHLY/YEARLY)', async () => {
      kpiSetRepository.findAllSets.mockResolvedValue([mockKpiSet] as any);

      const result = await service.getKpiSets({ period: TimelineType.WEEKLY });

      expect(kpiSetRepository.findAllSets).toHaveBeenCalledWith(
        expect.objectContaining({ timeline: TimelineType.WEEKLY }),
        expect.any(Object),
      );
    });

    it('should filter by isActive status', async () => {
      kpiSetRepository.findAllSets.mockResolvedValue([mockKpiSet] as any);

      const result = await service.getKpiSets({ isActive: false });

      expect(kpiSetRepository.findAllSets).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: false }),
        expect.any(Object),
      );
    });

    it('should include populated KPIs when includeKpis=true', async () => {
      kpiSetRepository.findAllSets.mockResolvedValue([mockKpiSet] as any);

      await service.getKpiSets({ includeKpis: true });

      expect(kpiSetRepository.findAllSets).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ populateKpis: true }),
      );
    });

    it('should return correct kpiCount', async () => {
      kpiSetRepository.findAllSets.mockResolvedValue([mockKpiSet] as any);

      const result = await service.getKpiSets({});

      expect(result.data[0].kpiCount).toBe(2);
    });

    it('should default isActive to true if not provided', async () => {
      kpiSetRepository.findAllSets.mockResolvedValue([mockKpiSet] as any);

      await service.getKpiSets({});

      expect(kpiSetRepository.findAllSets).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: true }),
        expect.any(Object),
      );
    });

    it('should return empty array if no sets found', async () => {
      kpiSetRepository.findAllSets.mockResolvedValue([]);

      const result = await service.getKpiSets({});

      expect(result.data).toEqual([]);
      expect(result.total).toBe(0);
    });
  });

  describe('Edge Cases and Additional Coverage', () => {
    describe('createKpiSet - edge cases', () => {
      it('should throw BadRequestException for invalid KPI ID format', async () => {
        const invalidDto: CreateKpiSetDtoV2 = {
          code: 'SET-W-002',
          name: 'Test Set',
          timeline: TimelineType.WEEKLY,
          kpiIds: ['invalid-id'],
          isActive: true,
        };
        kpiSetRepository.findByCode.mockResolvedValue(null);

        await expect(service.createKpiSet(invalidDto, mockOrgId)).rejects.toThrow(BadRequestException);
      });

      it('should handle set with exactly 1 KPI', async () => {
        const singleKpiDto: CreateKpiSetDtoV2 = {
          code: 'SET-W-003',
          name: 'Single KPI Set',
          timeline: TimelineType.WEEKLY,
          kpiIds: [mockKpiId1],
          isActive: true,
        };
        kpiSetRepository.findByCode.mockResolvedValue(null);
        kpiRepository.findById.mockResolvedValue(mockKpi as any);
        kpiSetRepository.create.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await service.createKpiSet(singleKpiDto, mockOrgId);

        expect(kpiSetRepository.create).toHaveBeenCalled();
      });

      it('should handle set with exactly 20 KPIs', async () => {
        const twentyKpiIds = Array.from({ length: 20 }, () => new Types.ObjectId().toString());
        const maxKpiDto: CreateKpiSetDtoV2 = {
          code: 'SET-W-004',
          name: 'Max KPI Set',
          timeline: TimelineType.WEEKLY,
          kpiIds: twentyKpiIds,
          isActive: true,
        };
        kpiSetRepository.findByCode.mockResolvedValue(null);
        kpiRepository.findById.mockResolvedValue(mockKpi as any);
        kpiSetRepository.create.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await service.createKpiSet(maxKpiDto, mockOrgId);

        expect(kpiRepository.findById).toHaveBeenCalledTimes(20);
      });

      it('should handle all timeline types', async () => {
        const timelines = [TimelineType.WEEKLY, TimelineType.MONTHLY, TimelineType.YEARLY];
        
        for (const timeline of timelines) {
          const dto: CreateKpiSetDtoV2 = {
            code: `SET-${timeline}-001`,
            name: `${timeline} Set`,
            timeline,
            kpiIds: [mockKpiId1],
            isActive: true,
          };
          kpiSetRepository.findByCode.mockResolvedValue(null);
          kpiRepository.findById.mockResolvedValue(mockKpi as any);
          kpiSetRepository.create.mockResolvedValue(mockKpiSet as any);
          kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

          await service.createKpiSet(dto, mockOrgId);

          expect(kpiSetRepository.create).toHaveBeenCalledWith(
            expect.objectContaining({ timeline }),
          );
          jest.clearAllMocks();
        }
      });
    });

    describe('updateKpiSet - edge cases', () => {
      it('should handle empty update DTO', async () => {
        kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.updateById.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await service.updateKpiSet(mockSetId, {});

        expect(kpiSetRepository.updateById).toHaveBeenCalledWith(mockSetId, {});
      });

      it('should handle updating to minimum 1 KPI when minKpisToComplete allows it', async () => {
        const setWith1MinKpi = { ...mockKpiSet, minKpisToComplete: 1 };
        const update: UpdateKpiSetDtoV2 = { kpiIds: [mockKpiId1] };
        kpiSetRepository.findById.mockResolvedValue(setWith1MinKpi as any);
        kpiRepository.findById.mockResolvedValue(mockKpi as any);
        kpiSetRepository.updateById.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await service.updateKpiSet(mockSetId, update);

        expect(kpiSetRepository.updateById).toHaveBeenCalled();
      });

      it('should handle code change without conflict', async () => {
        const update: UpdateKpiSetDtoV2 = { code: 'SET-W-999' };
        kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.isCodeExists.mockResolvedValue(false);
        kpiSetRepository.updateById.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.findByIdWithKpis.mockResolvedValue(mockKpiSet as any);

        await service.updateKpiSet(mockSetId, update);

        expect(kpiSetRepository.isCodeExists).toHaveBeenCalledWith('SET-W-999', mockSetId);
      });

      it('should throw BadRequestException if update violates minKpisToComplete', async () => {
        const setWithMinKpis = { ...mockKpiSet, minKpisToComplete: 5 };
        const update: UpdateKpiSetDtoV2 = { kpiIds: [mockKpiId1, mockKpiId2] };
        kpiSetRepository.findById.mockResolvedValue(setWithMinKpis as any);

        await expect(service.updateKpiSet(mockSetId, update)).rejects.toThrow(BadRequestException);
      });
    });

    describe('deleteKpiSet - combined usage scenarios', () => {
      it('should handle usage in both assignments and scores', async () => {
        kpiSetRepository.findById.mockResolvedValue(mockKpiSet as any);
        kpiSetRepository.canHardDelete.mockResolvedValue({
          canDelete: false,
          usageInAssignments: 5,
          usageInScores: 10,
          message: 'Cannot delete: has 5 assignment(s) and has 10 score record(s)',
        });

        try {
          await service.deleteKpiSet(mockSetId);
        } catch (error) {
          expect(error.message).toContain('SET-W-001');
          expect(error.message).toContain('assignment(s)');
          expect(error.message).toContain('score record(s)');
        }
      });
    });
  });

  describe('Response Mapping', () => {
    it('should map set with populated KPIs correctly', async () => {
      const setWithPopulatedKpis = {
        ...mockKpiSet,
        kpiIds: [
          { _id: mockKpiId1, code: 'KPI001', name: 'KPI 1', isActive: true },
          { _id: mockKpiId2, code: 'KPI002', name: 'KPI 2', isActive: true },
        ],
      };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(setWithPopulatedKpis as any);

      const result = await service.getKpiSetById(mockSetId);

      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('code');
      expect(result).toHaveProperty('kpiCount');
      expect(result.kpiCount).toBe(2);
    });

    it('should handle optional fields in response', async () => {
      const setWithoutOptionals = {
        ...mockKpiSet,
        description: undefined,
        minKpisToComplete: undefined,
      };
      kpiSetRepository.findByIdWithKpis.mockResolvedValue(setWithoutOptionals as any);

      const result = await service.getKpiSetById(mockSetId);

      expect(result.description).toBeUndefined();
      expect(result.minKpisToComplete).toBeUndefined();
    });
  });
});
