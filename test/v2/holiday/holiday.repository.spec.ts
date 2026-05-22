import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { HolidayRepositoryV2 } from '../../../src/v2/holiday/holiday.repository.v2';
import { HolidayV2, HolidayDocumentV2 } from '../../../src/v2/holiday/schemas';

describe('HolidayRepositoryV2', () => {
  let repository: HolidayRepositoryV2;
  let holidayModel: Model<HolidayDocumentV2>;

  const mockOrganizationId = new Types.ObjectId().toString();
  const mockHolidayId = new Types.ObjectId();

  const createMockQuery = (returnValue: unknown) => ({
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(returnValue),
  });

  const mockHoliday = {
    _id: mockHolidayId,
    organizationId: new Types.ObjectId(mockOrganizationId),
    name: 'Independence Day',
    date: new Date('2026-08-15'),
    year: 2026,
    isMandatory: true,
    description: 'National Independence Day celebration',
  };

  beforeEach(async () => {
    const mockModel = {
      find: jest.fn(),
      findOne: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      findByIdAndDelete: jest.fn(),
      countDocuments: jest.fn(),
      create: jest.fn(),
      deleteOne: jest.fn(),
      exists: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HolidayRepositoryV2,
        {
          provide: getModelToken(HolidayV2.name),
          useValue: mockModel,
        },
      ],
    }).compile();

    repository = module.get<HolidayRepositoryV2>(HolidayRepositoryV2);
    holidayModel = module.get<Model<HolidayDocumentV2>>(
      getModelToken(HolidayV2.name),
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAllHolidays', () => {
    it('should find all holidays with organizationId filter', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findAllHolidays({
        year: 2026,
        organizationId: mockOrganizationId,
      });

      expect(result).toHaveLength(1);
      expect(holidayModel.find).toHaveBeenCalled();
    });

    it('should find all holidays without organizationId filter', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findAllHolidays({ year: 2026 });

      expect(result).toHaveLength(1);
      expect(holidayModel.find).toHaveBeenCalled();
    });

    it('should filter by year and isMandatory', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findAllHolidays({
        year: 2026,
        isMandatory: true,
        organizationId: mockOrganizationId,
      });

      expect(result).toHaveLength(1);
    });

    it('should return empty array when no holidays match', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([]));

      const result = await repository.findAllHolidays({
        year: 2030,
        organizationId: mockOrganizationId,
      });

      expect(result).toHaveLength(0);
    });
  });

  describe('findByYear', () => {
    it('should find holidays by year with organizationId', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findByYear(2026, mockOrganizationId);

      expect(result).toHaveLength(1);
      expect(holidayModel.find).toHaveBeenCalled();
    });

    it('should find holidays by year without organizationId', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findByYear(2026);

      expect(result).toHaveLength(1);
    });
  });

  describe('findCurrentYearHolidays', () => {
    it('should find current year holidays with organizationId', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findCurrentYearHolidays(mockOrganizationId);

      expect(result).toBeDefined();
      expect(holidayModel.find).toHaveBeenCalled();
    });
  });

  describe('findMandatoryHolidays', () => {
    it('should find mandatory holidays with organizationId', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findMandatoryHolidays(2026, mockOrganizationId);

      expect(result).toHaveLength(1);
    });

    it('should find mandatory holidays without year', async () => {
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([mockHoliday]));

      const result = await repository.findMandatoryHolidays(undefined, mockOrganizationId);

      expect(result).toHaveLength(1);
    });
  });

  describe('findOptionalHolidays', () => {
    it('should find optional holidays with organizationId', async () => {
      const optionalHoliday = { ...mockHoliday, isMandatory: false };
      (holidayModel.find as jest.Mock).mockReturnValue(createMockQuery([optionalHoliday]));

      const result = await repository.findOptionalHolidays(2026, mockOrganizationId);

      expect(result).toHaveLength(1);
    });
  });

  describe('checkDuplicateHoliday', () => {
    it('should return true when duplicate exists within organization', async () => {
      (holidayModel.exists as jest.Mock).mockResolvedValue({ _id: mockHolidayId });

      const result = await repository.checkDuplicateHoliday(
        new Date('2026-08-15'),
        2026,
        mockOrganizationId,
      );

      expect(result).toBe(true);
    });

    it('should return false when no duplicate', async () => {
      (holidayModel.exists as jest.Mock).mockResolvedValue(null);

      const result = await repository.checkDuplicateHoliday(
        new Date('2026-08-15'),
        2026,
        mockOrganizationId,
      );

      expect(result).toBe(false);
    });

    it('should exclude a specific ID when checking duplicates', async () => {
      (holidayModel.exists as jest.Mock).mockResolvedValue(null);

      const excludeId = new Types.ObjectId().toString();
      const result = await repository.checkDuplicateHoliday(
        new Date('2026-08-15'),
        2026,
        mockOrganizationId,
        excludeId,
      );

      expect(result).toBe(false);
      expect(holidayModel.exists).toHaveBeenCalled();
    });

    it('should check without organizationId', async () => {
      (holidayModel.exists as jest.Mock).mockResolvedValue(null);

      const result = await repository.checkDuplicateHoliday(
        new Date('2026-08-15'),
        2026,
      );

      expect(result).toBe(false);
    });
  });
});
