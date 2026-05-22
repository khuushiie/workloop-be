import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { HolidayControllerV2 } from '../../../src/v2/holiday/holiday.controller.v2';
import { HolidayServiceV2 } from '../../../src/v2/holiday/holiday.service.v2';
import { JwtAuthGuard } from '../../../src/common/guards/jwt-auth.guard';
import { UserRole } from '../../../src/v2/users/schemas';

describe('HolidayControllerV2', () => {
  let controller: HolidayControllerV2;
  let holidayService: jest.Mocked<HolidayServiceV2>;

  const mockOrganizationId = '507f1f77bcf86cd799439099';
  const mockHolidayId = new Types.ObjectId().toString();

  const mockUser = {
    sub: new Types.ObjectId().toString(),
    workEmail: 'test@example.com',
    role: UserRole.ADMIN,
    organizationId: mockOrganizationId,
  };

  const mockRequest = {
    user: mockUser,
  };

  const mockHolidayResponse = {
    id: mockHolidayId,
    organizationId: mockOrganizationId,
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
      controllers: [HolidayControllerV2],
      providers: [
        {
          provide: HolidayServiceV2,
          useValue: {
            createHoliday: jest.fn(),
            getHolidays: jest.fn(),
            getCurrentYearHolidays: jest.fn(),
            getHolidayById: jest.fn(),
            updateHoliday: jest.fn(),
            deleteHoliday: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<HolidayControllerV2>(HolidayControllerV2);
    holidayService = module.get(HolidayServiceV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createHoliday', () => {
    it('should create a holiday with organizationId from req.user', async () => {
      const createDto = {
        name: 'Independence Day',
        date: new Date('2026-08-15'),
        year: 2026,
        isMandatory: true,
        description: 'National Independence Day celebration',
      };

      holidayService.createHoliday.mockResolvedValue(mockHolidayResponse);

      const result = await controller.createHoliday(createDto, mockRequest as any);

      expect(result.id).toBe(mockHolidayId);
      expect(result.organizationId).toBe(mockOrganizationId);
      expect(holidayService.createHoliday).toHaveBeenCalledWith(createDto, mockOrganizationId);
    });

    it('should pass null organizationId for SuperAdmin', async () => {
      const superAdminRequest = {
        user: { ...mockUser, organizationId: null },
      };
      const createDto = {
        name: 'Global Holiday',
        date: new Date('2026-01-01'),
        year: 2026,
      };

      holidayService.createHoliday.mockResolvedValue(mockHolidayResponse);

      await controller.createHoliday(createDto, superAdminRequest as any);

      expect(holidayService.createHoliday).toHaveBeenCalledWith(createDto, null);
    });
  });

  describe('getHolidays', () => {
    it('should return holidays with organizationId filter', async () => {
      const query = { year: 2026 };

      holidayService.getHolidays.mockResolvedValue([mockHolidayResponse]);

      const result = await controller.getHolidays(query, mockRequest as any);

      expect(result).toHaveLength(1);
      expect(result[0].organizationId).toBe(mockOrganizationId);
      expect(holidayService.getHolidays).toHaveBeenCalledWith(query, mockOrganizationId);
    });

    it('should return empty array when no holidays', async () => {
      holidayService.getHolidays.mockResolvedValue([]);

      const result = await controller.getHolidays({}, mockRequest as any);

      expect(result).toHaveLength(0);
    });
  });

  describe('getCurrentYearHolidays', () => {
    it('should return current year holidays with organizationId', async () => {
      holidayService.getCurrentYearHolidays.mockResolvedValue([mockHolidayResponse]);

      const result = await controller.getCurrentYearHolidays(mockRequest as any);

      expect(result).toHaveLength(1);
      expect(holidayService.getCurrentYearHolidays).toHaveBeenCalledWith(mockOrganizationId);
    });
  });

  describe('getHolidayById', () => {
    it('should return a holiday by ID', async () => {
      holidayService.getHolidayById.mockResolvedValue(mockHolidayResponse);

      const result = await controller.getHolidayById(mockHolidayId, mockRequest as any);

      expect(result.id).toBe(mockHolidayId);
      expect(holidayService.getHolidayById).toHaveBeenCalledWith(mockHolidayId, mockOrganizationId);
    });
  });

  describe('updateHoliday', () => {
    it('should update a holiday with organizationId from req.user', async () => {
      const updateDto = {
        name: 'Updated Independence Day',
      };

      const updatedResponse = { ...mockHolidayResponse, name: 'Updated Independence Day' };
      holidayService.updateHoliday.mockResolvedValue(updatedResponse);

      const result = await controller.updateHoliday(mockHolidayId, updateDto, mockRequest as any);

      expect(result.name).toBe('Updated Independence Day');
      expect(holidayService.updateHoliday).toHaveBeenCalledWith(
        mockHolidayId,
        updateDto,
        mockOrganizationId,
      );
    });
  });

  describe('deleteHoliday', () => {
    it('should delete a holiday', async () => {
      holidayService.deleteHoliday.mockResolvedValue({ message: 'Holiday deleted successfully' });

      const result = await controller.deleteHoliday(mockHolidayId, mockRequest as any);

      expect(result.message).toBe('Holiday deleted successfully');
      expect(holidayService.deleteHoliday).toHaveBeenCalledWith(mockHolidayId, mockOrganizationId);
    });
  });
});
