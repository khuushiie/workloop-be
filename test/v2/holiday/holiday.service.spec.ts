import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { HolidayServiceV2 } from '../../../src/v2/holiday/holiday.service.v2';
import { HolidayRepositoryV2 } from '../../../src/v2/holiday/holiday.repository.v2';

describe('HolidayServiceV2', () => {
  let service: HolidayServiceV2;
  let holidayRepository: jest.Mocked<HolidayRepositoryV2>;

  const mockOrganizationId = '507f1f77bcf86cd799439099';
  const mockHolidayId = new Types.ObjectId().toString();

  const mockHolidayDoc = {
    _id: new Types.ObjectId(mockHolidayId),
    organizationId: new Types.ObjectId(mockOrganizationId),
    name: 'Independence Day',
    date: new Date('2026-08-15'),
    year: 2026,
    isMandatory: true,
    description: 'National Independence Day celebration',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HolidayServiceV2,
        {
          provide: HolidayRepositoryV2,
          useValue: {
            create: jest.fn(),
            findById: jest.fn(),
            findMany: jest.fn(),
            findAllHolidays: jest.fn(),
            findCurrentYearHolidays: jest.fn(),
            findByYear: jest.fn(),
            checkDuplicateHoliday: jest.fn(),
            updateById: jest.fn(),
            deleteById: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<HolidayServiceV2>(HolidayServiceV2);
    holidayRepository = module.get(HolidayRepositoryV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ============================================
  // CREATE HOLIDAY
  // ============================================

  describe('createHoliday', () => {
    const createDto = {
      name: 'Independence Day',
      date: new Date('2026-08-15'),
      year: 2026,
      isMandatory: true,
      description: 'National Independence Day celebration',
    };

    it('should create a holiday with organizationId', async () => {
      holidayRepository.checkDuplicateHoliday.mockResolvedValue(false);
      holidayRepository.create.mockResolvedValue(mockHolidayDoc as any);

      const result = await service.createHoliday(createDto, mockOrganizationId);

      expect(result.id).toBe(mockHolidayId);
      expect(result.organizationId).toBe(mockOrganizationId);
      expect(result.name).toBe('Independence Day');
      expect(holidayRepository.checkDuplicateHoliday).toHaveBeenCalledWith(
        createDto.date,
        createDto.year,
        mockOrganizationId,
      );
      expect(holidayRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Independence Day',
          organizationId: expect.any(Types.ObjectId),
        }),
      );
    });

    it('should create a holiday with null organizationId (SuperAdmin)', async () => {
      holidayRepository.checkDuplicateHoliday.mockResolvedValue(false);
      holidayRepository.create.mockResolvedValue(mockHolidayDoc as any);

      await service.createHoliday(createDto, null);

      expect(holidayRepository.checkDuplicateHoliday).toHaveBeenCalledWith(
        createDto.date,
        createDto.year,
        undefined,
      );
    });

    it('should throw ConflictException for duplicate holiday', async () => {
      holidayRepository.checkDuplicateHoliday.mockResolvedValue(true);

      await expect(service.createHoliday(createDto, mockOrganizationId)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw BadRequestException for date-year mismatch', async () => {
      const invalidDto = {
        ...createDto,
        date: new Date('2026-08-15'),
        year: 2025, // Year doesn't match date
      };

      await expect(service.createHoliday(invalidDto, mockOrganizationId)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ============================================
  // GET HOLIDAYS
  // ============================================

  describe('getHolidays', () => {
    it('should return holidays filtered by organizationId', async () => {
      holidayRepository.findAllHolidays.mockResolvedValue([mockHolidayDoc as any]);

      const result = await service.getHolidays({ year: 2026 }, mockOrganizationId);

      expect(result).toHaveLength(1);
      expect(result[0].organizationId).toBe(mockOrganizationId);
      expect(holidayRepository.findAllHolidays).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: mockOrganizationId,
          year: 2026,
        }),
      );
    });

    it('should return holidays without organizationId for SuperAdmin', async () => {
      holidayRepository.findAllHolidays.mockResolvedValue([mockHolidayDoc as any]);

      await service.getHolidays({}, null);

      expect(holidayRepository.findAllHolidays).toHaveBeenCalledWith({});
    });

    it('should return empty array when no holidays match', async () => {
      holidayRepository.findAllHolidays.mockResolvedValue([]);

      const result = await service.getHolidays({ year: 2030 }, mockOrganizationId);

      expect(result).toHaveLength(0);
    });

    it('should filter by isMandatory when provided', async () => {
      holidayRepository.findAllHolidays.mockResolvedValue([mockHolidayDoc as any]);

      await service.getHolidays({ isMandatory: true }, mockOrganizationId);

      expect(holidayRepository.findAllHolidays).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: mockOrganizationId,
          isMandatory: true,
        }),
      );
    });
  });

  // ============================================
  // GET CURRENT YEAR HOLIDAYS
  // ============================================

  describe('getCurrentYearHolidays', () => {
    it('should return current year holidays with organizationId', async () => {
      holidayRepository.findCurrentYearHolidays.mockResolvedValue([mockHolidayDoc as any]);

      const result = await service.getCurrentYearHolidays(mockOrganizationId);

      expect(result).toHaveLength(1);
      expect(holidayRepository.findCurrentYearHolidays).toHaveBeenCalledWith(mockOrganizationId);
    });

    it('should pass undefined for null organizationId', async () => {
      holidayRepository.findCurrentYearHolidays.mockResolvedValue([]);

      await service.getCurrentYearHolidays(null);

      expect(holidayRepository.findCurrentYearHolidays).toHaveBeenCalledWith(undefined);
    });
  });

  // ============================================
  // GET HOLIDAY BY ID
  // ============================================

  describe('getHolidayById', () => {
    it('should return a holiday by ID', async () => {
      holidayRepository.findById.mockResolvedValue(mockHolidayDoc as any);

      const result = await service.getHolidayById(mockHolidayId);

      expect(result.id).toBe(mockHolidayId);
      expect(result.name).toBe('Independence Day');
      expect(holidayRepository.findById).toHaveBeenCalledWith(mockHolidayId);
    });

    it('should throw NotFoundException when holiday not found', async () => {
      holidayRepository.findById.mockResolvedValue(null);

      await expect(service.getHolidayById(mockHolidayId)).rejects.toThrow(NotFoundException);
    });
  });

  // ============================================
  // UPDATE HOLIDAY
  // ============================================

  describe('updateHoliday', () => {
    it('should update a holiday with organizationId', async () => {
      const updateDto = { name: 'Updated Holiday' };
      const updatedDoc = { ...mockHolidayDoc, name: 'Updated Holiday' };

      holidayRepository.findById.mockResolvedValue(mockHolidayDoc as any);
      holidayRepository.updateById.mockResolvedValue(updatedDoc as any);

      const result = await service.updateHoliday(mockHolidayId, updateDto, mockOrganizationId);

      expect(result.name).toBe('Updated Holiday');
    });

    it('should throw NotFoundException when holiday not found', async () => {
      holidayRepository.findById.mockResolvedValue(null);

      await expect(
        service.updateHoliday(mockHolidayId, { name: 'test' }, mockOrganizationId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException for duplicate when date changes', async () => {
      const updateDto = {
        date: new Date('2026-12-25'),
        year: 2026,
      };

      holidayRepository.findById.mockResolvedValue(mockHolidayDoc as any);
      holidayRepository.checkDuplicateHoliday.mockResolvedValue(true);

      await expect(
        service.updateHoliday(mockHolidayId, updateDto, mockOrganizationId),
      ).rejects.toThrow(ConflictException);
    });

    it('should throw BadRequestException for date-year mismatch on update', async () => {
      const updateDto = {
        date: new Date('2026-08-15'),
        year: 2025, // Mismatch
      };

      holidayRepository.findById.mockResolvedValue(mockHolidayDoc as any);

      await expect(
        service.updateHoliday(mockHolidayId, updateDto, mockOrganizationId),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ============================================
  // DELETE HOLIDAY
  // ============================================

  describe('deleteHoliday', () => {
    it('should delete a holiday', async () => {
      holidayRepository.deleteById.mockResolvedValue(mockHolidayDoc as any);

      const result = await service.deleteHoliday(mockHolidayId);

      expect(result.message).toBe('Holiday deleted successfully');
      expect(holidayRepository.deleteById).toHaveBeenCalledWith(mockHolidayId);
    });

    it('should throw NotFoundException when holiday not found', async () => {
      holidayRepository.deleteById.mockResolvedValue(null);

      await expect(service.deleteHoliday(mockHolidayId)).rejects.toThrow(NotFoundException);
    });
  });
});
