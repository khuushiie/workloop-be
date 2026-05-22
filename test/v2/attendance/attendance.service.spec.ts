import { Test, TestingModule } from "@nestjs/testing";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { getModelToken } from "@nestjs/mongoose";
import { AttendanceServiceV2 } from "../../../src/v2/attendance/attendance.service.v2";
import { AttendanceRepositoryV2 } from "../../../src/v2/attendance/attendance.repository.v2";
import { UsersRepositoryV2 } from "../../../src/v2/users/users.repository.v2";
import { LeaveRepositoryV2 } from "../../../src/v2/leave/leave.repository.v2";
import { HolidayRepositoryV2 } from "../../../src/v2/holiday/holiday.repository.v2";
import { RegularizationRepositoryV2 } from "../../../src/v2/attendance/regularization.repository.v2";
import { Holiday } from "../../../src/holiday/schemas/holiday.schema";
import {
  CheckInDtoV2,
  CheckOutDtoV2,
  StartBreakDtoV2,
  EndBreakDtoV2,
  AttendanceReportQueryDtoV2,
} from "../../../src/v2/attendance/dto";
import { AttendanceStatus } from "../../../src/v2/common/constants";
import { UserRole } from "../../../src/v2/users/schemas";
import { Types } from "mongoose";

describe("AttendanceServiceV2", () => {
  let service: AttendanceServiceV2;
  let repository: AttendanceRepositoryV2;

  const mockUserId = "69674fda3c949e165f904e5f";
  const mockObjectId = new Types.ObjectId(mockUserId);
  const mockReporteeId = "69674fda3c949e165f904e60";

  const mockAttendanceDocument = {
    _id: new Types.ObjectId(),
    userId: mockObjectId,
    date: new Date("2026-01-14T00:00:00.000Z"),
    checkInTime: new Date("2026-01-14T03:30:00.000Z"),
    checkOutTime: null,
    status: AttendanceStatus.PRESENT,
    checkInLocation: {
      latitude: 18.5824222,
      longitude: 73.7260936,
      accuracy: 10,
    },
    checkOutLocation: null,
    breaks: [],
    totalWorkHours: 0,
    netWorkHours: 0,
    isRegularized: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockAttendanceRepository = {
    createAttendance: jest.fn(),
    findAttendanceByDate: jest.fn(),
    findAttendancesByDateRange: jest.fn(),
    updateCheckOut: jest.fn(),
    addBreakStart: jest.fn(),
    endBreak: jest.fn(),
    findAttendanceByUserIdsAndDateRange: jest.fn(),
    countAttendanceByStatus: jest.fn(),
  };

  const mockUsersRepository = {
    findAllUsersForReport: jest.fn(),
    findUsersByIdsForReport: jest.fn(),
    isFunctionalManager: jest.fn(),
    isReportingManager: jest.fn(),
    findDirectReportees: jest.fn(),
    findProfilesByUserIds: jest.fn(),
    userModel: {
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      }),
    },
  };

  const mockHolidayModel = {
    find: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AttendanceServiceV2,
        {
          provide: AttendanceRepositoryV2,
          useValue: mockAttendanceRepository,
        },
        {
          provide: UsersRepositoryV2,
          useValue: mockUsersRepository,
        },
        {
          provide: LeaveRepositoryV2,
          useValue: {
            // Add any mock methods that might be used by AttendanceServiceV2
            findLeaveByDate: jest.fn(),
            findLeaveRequests: jest.fn().mockResolvedValue({ data: [] }),
          },
        },
        {
          provide: HolidayRepositoryV2,
          useValue: {
            findHolidaysByDateRange: jest.fn().mockResolvedValue([]),
            findAllHolidays: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: RegularizationRepositoryV2,
          useValue: {
            findPendingForDate: jest.fn(),
            findRegularizations: jest.fn().mockResolvedValue({ data: [] }),
          },
        },
        {
          provide: getModelToken(Holiday.name),
          useValue: mockHolidayModel,
        },
      ],
    }).compile();

    service = module.get<AttendanceServiceV2>(AttendanceServiceV2);
    repository = module.get<AttendanceRepositoryV2>(AttendanceRepositoryV2);

    // Mock Date.now() for consistent testing
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-01-14T10:00:00.000Z"));
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("checkIn", () => {
    const checkInDto: CheckInDtoV2 = {
      date: "2026-01-14",
      checkInTime: "03:30:00",
      checkInLocation: {
        latitude: 18.5824222,
        longitude: 73.7260936,
        accuracy: 10,
      },
    };

    it("should successfully check in a user with PRESENT status", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      mockAttendanceRepository.createAttendance.mockResolvedValue(
        mockAttendanceDocument,
      );

      const result = await service.checkIn(mockUserId, checkInDto);

      expect(result.success).toBe(true);
      expect(result.message).toBe("Check-in successful");
      expect(result.data).toBeDefined();
      expect(result.data.status).toBe(AttendanceStatus.PRESENT);
      expect(repository.findAttendanceByDate).toHaveBeenCalledWith(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
      );
      expect(repository.createAttendance).toHaveBeenCalledWith(
        expect.objectContaining({
          status: AttendanceStatus.PRESENT,
        }),
      );
    });

    it("should throw ConflictException if already checked in", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );

      await expect(service.checkIn(mockUserId, checkInDto)).rejects.toThrow(
        ConflictException,
      );
      await expect(service.checkIn(mockUserId, checkInDto)).rejects.toThrow(
        "You have already checked in for this date",
      );
    });

    it("should throw BadRequestException for future date", async () => {
      const futureDateDto: CheckInDtoV2 = {
        ...checkInDto,
        date: "2026-01-15", // Tomorrow
      };

      await expect(service.checkIn(mockUserId, futureDateDto)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.checkIn(mockUserId, futureDateDto)).rejects.toThrow(
        "Cannot check in for a future date",
      );
    });

    it("should correctly parse date and time to UTC", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      mockAttendanceRepository.createAttendance.mockResolvedValue(
        mockAttendanceDocument,
      );

      await service.checkIn(mockUserId, checkInDto);

      const createCall =
        mockAttendanceRepository.createAttendance.mock.calls[0][0];
      expect(createCall.date).toEqual(new Date("2026-01-14T00:00:00.000Z"));
      expect(createCall.checkInTime).toEqual(
        new Date("2026-01-14T03:30:00.000Z"),
      );
      expect(createCall.checkInLocation).toEqual(checkInDto.checkInLocation);
    });

    it("should handle time with seconds", async () => {
      const dtoWithSeconds: CheckInDtoV2 = {
        ...checkInDto,
        checkInTime: "03:30:45",
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      mockAttendanceRepository.createAttendance.mockResolvedValue(
        mockAttendanceDocument,
      );

      await service.checkIn(mockUserId, dtoWithSeconds);

      const createCall =
        mockAttendanceRepository.createAttendance.mock.calls[0][0];
      expect(createCall.checkInTime).toEqual(
        new Date("2026-01-14T03:30:45.000Z"),
      );
    });
  });

  describe("checkOut", () => {
    const checkOutDto: CheckOutDtoV2 = {
      date: "2026-01-14",
      checkOutTime: "12:30:00",
      checkOutLocation: {
        latitude: 18.5824222,
        longitude: 73.7260936,
        accuracy: 10,
      },
    };

    const mockCheckedOutDocument = {
      ...mockAttendanceDocument,
      checkOutTime: new Date("2026-01-14T12:30:00.000Z"),
      checkOutLocation: checkOutDto.checkOutLocation,
      totalWorkHours: 9.0,
      netWorkHours: 9.0,
      status: AttendanceStatus.PRESENT,
    };

    it("should successfully check out a user with PRESENT status (>= 7 hours)", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );
      mockAttendanceRepository.updateCheckOut.mockResolvedValue(
        mockCheckedOutDocument,
      );

      const result = await service.checkOut(mockUserId, checkOutDto);

      expect(result.success).toBe(true);
      expect(result.message).toBe("Check-out successful");
      expect(result.data.totalWorkHours).toBe(9.0);
      expect(result.data.status).toBe(AttendanceStatus.PRESENT);
      expect(repository.updateCheckOut).toHaveBeenCalled();
    });

    it("should check out with HALF_DAY status when net hours between 4-7", async () => {
      const halfDayCheckOutDto: CheckOutDtoV2 = {
        ...checkOutDto,
        checkOutTime: "09:00:00", // 5.5 hours
      };

      const halfDayDocument = {
        ...mockAttendanceDocument,
        checkOutTime: new Date("2026-01-14T09:00:00.000Z"),
        totalWorkHours: 5.5,
        netWorkHours: 5.5,
        status: AttendanceStatus.HALF_DAY,
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );
      mockAttendanceRepository.updateCheckOut.mockResolvedValue(
        halfDayDocument,
      );

      const result = await service.checkOut(mockUserId, halfDayCheckOutDto);

      expect(result.success).toBe(true);
      expect(result.data.status).toBe(AttendanceStatus.HALF_DAY);
      expect(result.data.netWorkHours).toBe(5.5);
    });

    it("should check out with ABSENT status when net hours less than 4", async () => {
      const absentCheckOutDto: CheckOutDtoV2 = {
        ...checkOutDto,
        checkOutTime: "06:00:00", // 2.5 hours
      };

      const absentDocument = {
        ...mockAttendanceDocument,
        checkOutTime: new Date("2026-01-14T06:00:00.000Z"),
        totalWorkHours: 2.5,
        netWorkHours: 2.5,
        status: AttendanceStatus.ABSENT,
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );
      mockAttendanceRepository.updateCheckOut.mockResolvedValue(absentDocument);

      const result = await service.checkOut(mockUserId, absentCheckOutDto);

      expect(result.success).toBe(true);
      expect(result.data.status).toBe(AttendanceStatus.ABSENT);
      expect(result.data.netWorkHours).toBe(2.5);
    });

    it("should throw NotFoundException if no check-in exists", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);

      await expect(service.checkOut(mockUserId, checkOutDto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.checkOut(mockUserId, checkOutDto)).rejects.toThrow(
        "No check-in record found for this date",
      );
    });

    it("should throw ConflictException if already checked out", async () => {
      const alreadyCheckedOut = {
        ...mockAttendanceDocument,
        checkOutTime: new Date("2026-01-14T12:00:00.000Z"),
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        alreadyCheckedOut,
      );

      await expect(service.checkOut(mockUserId, checkOutDto)).rejects.toThrow(
        ConflictException,
      );
      await expect(service.checkOut(mockUserId, checkOutDto)).rejects.toThrow(
        "You have already checked out for this date",
      );
    });

    it("should throw BadRequestException if checkout time is before check-in", async () => {
      const earlyCheckOutDto: CheckOutDtoV2 = {
        ...checkOutDto,
        checkOutTime: "02:00:00", // Before 03:30:00 check-in
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );

      await expect(
        service.checkOut(mockUserId, earlyCheckOutDto),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.checkOut(mockUserId, earlyCheckOutDto),
      ).rejects.toThrow("Check-out time must be after check-in time");
    });

    it("should throw NotFoundException if update fails", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );
      mockAttendanceRepository.updateCheckOut.mockResolvedValue(null);

      await expect(service.checkOut(mockUserId, checkOutDto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.checkOut(mockUserId, checkOutDto)).rejects.toThrow(
        "Failed to update check-out",
      );
    });
  });

  describe("startBreak", () => {
    const startBreakDto: StartBreakDtoV2 = {
      date: "2026-01-14",
      startTime: "07:00:00",
      type: "lunch",
    };

    const mockDocumentWithBreak = {
      ...mockAttendanceDocument,
      breaks: [
        {
          startTime: new Date("2026-01-14T07:00:00.000Z"),
          endTime: undefined,
          type: "lunch",
          duration: 0,
        },
      ],
    };

    it("should successfully start a break", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );
      mockAttendanceRepository.addBreakStart.mockResolvedValue(
        mockDocumentWithBreak,
      );

      const result = await service.startBreak(mockUserId, startBreakDto);

      expect(result.success).toBe(true);
      expect(result.message).toBe("Break started successfully");
      expect(result.data.breaks).toHaveLength(1);
      expect(repository.addBreakStart).toHaveBeenCalled();
    });

    it("should throw NotFoundException if no check-in exists", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);

      await expect(
        service.startBreak(mockUserId, startBreakDto),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.startBreak(mockUserId, startBreakDto),
      ).rejects.toThrow("No check-in record found for this date");
    });

    it("should throw BadRequestException if break time is before check-in", async () => {
      const earlyBreakDto: StartBreakDtoV2 = {
        ...startBreakDto,
        startTime: "02:00:00", // Before 03:30:00 check-in
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );

      await expect(
        service.startBreak(mockUserId, earlyBreakDto),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.startBreak(mockUserId, earlyBreakDto),
      ).rejects.toThrow("Break start time must be after check-in time");
    });

    it("should throw ConflictException if break already ongoing", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );
      mockAttendanceRepository.addBreakStart.mockResolvedValue(null);

      await expect(
        service.startBreak(mockUserId, startBreakDto),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.startBreak(mockUserId, startBreakDto),
      ).rejects.toThrow(
        "Cannot start a new break. There is already an ongoing break",
      );
    });

    it("should handle optional type parameter", async () => {
      const dtoWithoutType: StartBreakDtoV2 = {
        date: "2026-01-14",
        startTime: "07:00:00",
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );
      mockAttendanceRepository.addBreakStart.mockResolvedValue(
        mockDocumentWithBreak,
      );

      await service.startBreak(mockUserId, dtoWithoutType);

      expect(repository.addBreakStart).toHaveBeenCalledWith(
        mockUserId,
        expect.any(Date),
        expect.any(Date),
        undefined,
      );
    });
  });

  describe("endBreak", () => {
    const endBreakDto: EndBreakDtoV2 = {
      date: "2026-01-14",
      endTime: "07:30:00",
    };

    const mockDocumentWithOngoingBreak = {
      ...mockAttendanceDocument,
      breaks: [
        {
          startTime: new Date("2026-01-14T07:00:00.000Z"),
          endTime: undefined,
          type: "lunch",
          duration: 0,
        },
      ],
    };

    const mockDocumentWithCompletedBreak = {
      ...mockAttendanceDocument,
      breaks: [
        {
          startTime: new Date("2026-01-14T07:00:00.000Z"),
          endTime: new Date("2026-01-14T07:30:00.000Z"),
          type: "lunch",
          duration: 30.0,
        },
      ],
    };

    it("should successfully end a break", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockDocumentWithOngoingBreak,
      );
      mockAttendanceRepository.endBreak.mockResolvedValue(
        mockDocumentWithCompletedBreak,
      );

      const result = await service.endBreak(mockUserId, endBreakDto);

      expect(result.success).toBe(true);
      expect(result.message).toBe("Break ended successfully");
      expect(result.data.breaks[0].endTime).toBeDefined();
      expect(result.data.breaks[0].duration).toBe(30.0);
      expect(repository.endBreak).toHaveBeenCalled();
    });

    it("should throw NotFoundException if no check-in exists", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);

      await expect(service.endBreak(mockUserId, endBreakDto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.endBreak(mockUserId, endBreakDto)).rejects.toThrow(
        "No check-in record found for this date",
      );
    });

    it("should throw NotFoundException if no ongoing break exists", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );

      await expect(service.endBreak(mockUserId, endBreakDto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.endBreak(mockUserId, endBreakDto)).rejects.toThrow(
        "No ongoing break to end",
      );
    });

    it("should throw BadRequestException if end time is before start time", async () => {
      const earlyEndDto: EndBreakDtoV2 = {
        date: "2026-01-14",
        endTime: "06:30:00", // Before 07:00:00 start
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockDocumentWithOngoingBreak,
      );

      await expect(service.endBreak(mockUserId, earlyEndDto)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.endBreak(mockUserId, earlyEndDto)).rejects.toThrow(
        "Break end time must be after break start time",
      );
    });

    it("should throw NotFoundException if end break fails", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockDocumentWithOngoingBreak,
      );
      mockAttendanceRepository.endBreak.mockResolvedValue(null);

      await expect(service.endBreak(mockUserId, endBreakDto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.endBreak(mockUserId, endBreakDto)).rejects.toThrow(
        "Failed to end break",
      );
    });
  });

  describe("Date and Time Parsing", () => {
    it("should correctly parse YYYY-MM-DD date format", async () => {
      const checkInDto: CheckInDtoV2 = {
        date: "2026-01-13", // Use a past date relative to the mocked current time (2026-01-14)
        checkInTime: "23:59:59",
        checkInLocation: { latitude: 0, longitude: 0 },
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      mockAttendanceRepository.createAttendance.mockResolvedValue(
        mockAttendanceDocument,
      );

      await service.checkIn(mockUserId, checkInDto);

      const findCall =
        mockAttendanceRepository.findAttendanceByDate.mock.calls[0][1];
      expect(findCall).toEqual(new Date("2026-01-13T00:00:00.000Z"));
    });

    it("should handle time without seconds", async () => {
      const checkInDto: CheckInDtoV2 = {
        date: "2026-01-14",
        checkInTime: "03:30", // No seconds
        checkInLocation: { latitude: 0, longitude: 0 },
      };

      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);
      mockAttendanceRepository.createAttendance.mockResolvedValue(
        mockAttendanceDocument,
      );

      await service.checkIn(mockUserId, checkInDto);

      const createCall =
        mockAttendanceRepository.createAttendance.mock.calls[0][0];
      expect(createCall.checkInTime).toEqual(
        new Date("2026-01-14T03:30:00.000Z"),
      );
    });
  });

  describe("getTodayStatus", () => {
    it("should return not_checked_in status when no attendance exists", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.success).toBe(true);
      expect(result.message).toBe("Not checked in");
      expect(result.data.status).toBe("not_checked_in");
      expect(result.data.canCheckIn).toBe(true);
      expect(result.data.canCheckOut).toBe(false);
      expect(result.data.canStartBreak).toBe(false);
      expect(result.data.canEndBreak).toBe(false);
      expect(result.data.id).toBeNull();
      expect(result.data.checkInTime).toBeNull();
      expect(result.data.totalWorkHours).toBe(0);
    });

    it("should return status with correct action flags when checked in", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.success).toBe(true);
      expect(result.data.canCheckIn).toBe(false);
      expect(result.data.canCheckOut).toBe(true);
      expect(result.data.canStartBreak).toBe(true);
      expect(result.data.canEndBreak).toBe(false);
      expect(result.data.checkInTime).toBeDefined();
    });

    it("should return canEndBreak true when there is an active break", async () => {
      const docWithActiveBreak = {
        ...mockAttendanceDocument,
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: undefined,
            type: "lunch",
            duration: 0,
          },
        ],
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        docWithActiveBreak,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.data.canEndBreak).toBe(true);
      expect(result.data.canStartBreak).toBe(false);
      expect(result.data.activeBreak).toBeDefined();
      expect(result.data.activeBreak?.type).toBe("lunch");
    });

    it("should return status with action flags disabled when checked out", async () => {
      const checkedOutDoc = {
        ...mockAttendanceDocument,
        checkOutTime: new Date("2026-01-14T12:30:00.000Z"),
        totalWorkHours: 9.0,
        netWorkHours: 9.0,
        status: AttendanceStatus.PRESENT,
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        checkedOutDoc,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.data.canCheckIn).toBe(false);
      expect(result.data.canCheckOut).toBe(false);
      expect(result.data.canStartBreak).toBe(false);
      expect(result.data.checkOutTime).toBeDefined();
      expect(result.data.totalWorkHours).toBe(9.0);
    });

    it("should use current UTC date when date is not provided", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);

      await service.getTodayStatus(mockUserId);

      expect(repository.findAttendanceByDate).toHaveBeenCalledWith(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
      );
    });

    it("should calculate real-time work hours when not checked out", async () => {
      // Check-in at 03:30 UTC, current time is 10:00 UTC = 6.5 hours
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      // Should calculate hours from check-in to now
      expect(result.data.totalWorkHours).toBeGreaterThan(0);
      expect(result.data.netWorkHours).toBeGreaterThan(0);
    });

    it("should calculate break hours for ongoing breaks", async () => {
      // Set system time to 10:00 UTC
      const docWithOngoingBreak = {
        ...mockAttendanceDocument,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [
          {
            startTime: new Date("2026-01-14T09:00:00.000Z"), // 1 hour ago
            endTime: undefined,
            type: "lunch",
            duration: 0,
          },
        ],
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        docWithOngoingBreak,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      // Break started at 09:00, current time 10:00 = 1 hour break
      expect(result.data.totalBreakHours).toBeGreaterThan(0);
    });

    it("should include completed breaks in break hours calculation", async () => {
      const docWithCompletedBreak = {
        ...mockAttendanceDocument,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: new Date("2026-01-14T07:30:00.000Z"),
            type: "lunch",
            duration: 30,
          },
        ],
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        docWithCompletedBreak,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.data.totalBreakHours).toBe(0.5); // 30 minutes = 0.5 hours
    });

    it("should return correct message for different statuses", async () => {
      // Test "Working" message
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        mockAttendanceDocument,
      );

      let result = await service.getTodayStatus(mockUserId, "2026-01-14");
      expect(result.data.message).toBe("Working");

      // Test "On break" message
      const docWithActiveBreak = {
        ...mockAttendanceDocument,
        breaks: [{ startTime: new Date(), endTime: undefined }],
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        docWithActiveBreak,
      );

      result = await service.getTodayStatus(mockUserId, "2026-01-14");
      expect(result.data.message).toBe("On break");

      // Test status message after checkout
      const checkedOutDoc = {
        ...mockAttendanceDocument,
        checkOutTime: new Date("2026-01-14T12:30:00.000Z"),
        status: AttendanceStatus.PRESENT,
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        checkedOutDoc,
      );

      result = await service.getTodayStatus(mockUserId, "2026-01-14");
      expect(result.data.message).toBe(AttendanceStatus.PRESENT);
    });

    it("should return breaks array in response", async () => {
      const docWithBreaks = {
        ...mockAttendanceDocument,
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: new Date("2026-01-14T07:30:00.000Z"),
            type: "lunch",
            duration: 30,
          },
          {
            startTime: new Date("2026-01-14T09:00:00.000Z"),
            endTime: new Date("2026-01-14T09:15:00.000Z"),
            type: "tea",
            duration: 15,
          },
        ],
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        docWithBreaks,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.data.breaks).toHaveLength(2);
      expect(result.data.breaks[0].type).toBe("lunch");
      expect(result.data.breaks[1].type).toBe("tea");
    });

    it("should return correct date in response", async () => {
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(null);

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.data.date).toEqual(new Date("2026-01-14T00:00:00.000Z"));
    });

    it("should return notes if present", async () => {
      const docWithNotes = {
        ...mockAttendanceDocument,
        notes: "Working from home",
      };
      mockAttendanceRepository.findAttendanceByDate.mockResolvedValue(
        docWithNotes,
      );

      const result = await service.getTodayStatus(mockUserId, "2026-01-14");

      expect(result.data.notes).toBe("Working from home");
    });
  });

  describe("getAttendanceReport", () => {
    const mockQuery: AttendanceReportQueryDtoV2 = {
      month: 1,
      year: 2026,
      page: 1,
      limit: 10,
    };

    const adminAccessControl = {
      currentUserId: mockUserId,
      role: UserRole.ADMIN,
    };

    const employeeAccessControl = {
      currentUserId: mockUserId,
      role: UserRole.EMPLOYEE,
    };

    const mockProfile = {
      userId: mockObjectId,
      get: (key: string) => {
        const data: Record<string, string> = {
          firstName: "John",
          lastName: "Doe",
          employeeId: "EMP001",
          workEmail: "john@example.com",
        };
        return data[key];
      },
    };

    beforeEach(() => {
      // Reset all mocks
      mockUsersRepository.findAllUsersForReport.mockReset();
      mockUsersRepository.findUsersByIdsForReport.mockReset();
      mockUsersRepository.isFunctionalManager.mockReset();
      mockUsersRepository.isReportingManager.mockReset();
      mockUsersRepository.findDirectReportees.mockReset();
      mockUsersRepository.findProfilesByUserIds.mockReset();
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockReset();
      mockHolidayModel.exec.mockReset();
    });

    it("should return attendance report for admin (all users)", async () => {
      mockUsersRepository.findAllUsersForReport.mockResolvedValue({
        users: [{ _id: new Types.ObjectId(mockUserId) }],
        total: 1,
      });
      mockUsersRepository.findProfilesByUserIds.mockResolvedValue([mockProfile]);
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockResolvedValue([
        mockAttendanceDocument,
      ]);
      mockHolidayModel.exec.mockResolvedValue([]);

      const result = await service.getAttendanceReport(mockQuery, adminAccessControl);

      expect(result.success).toBe(true);
      expect(result.data.users).toHaveLength(1);
      expect(mockUsersRepository.findAllUsersForReport).toHaveBeenCalled();
    });

    it("should return only reportees data for non-admin managers", async () => {
      mockUsersRepository.isFunctionalManager.mockResolvedValue(true);
      mockUsersRepository.isReportingManager.mockResolvedValue(false);
      mockUsersRepository.findDirectReportees.mockResolvedValue([mockReporteeId]);
      mockUsersRepository.findProfilesByUserIds.mockResolvedValue([mockProfile]);
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockResolvedValue([]);
      mockHolidayModel.exec.mockResolvedValue([]);

      const result = await service.getAttendanceReport(mockQuery, employeeAccessControl);

      expect(result.success).toBe(true);
      expect(mockUsersRepository.isFunctionalManager).toHaveBeenCalledWith(mockUserId);
      expect(mockUsersRepository.findDirectReportees).toHaveBeenCalledWith(mockUserId, {
        includeFunctional: true,
      });
    });

    it("should return only self data for regular employees", async () => {
      mockUsersRepository.isFunctionalManager.mockResolvedValue(false);
      mockUsersRepository.isReportingManager.mockResolvedValue(false);
      mockUsersRepository.findProfilesByUserIds.mockResolvedValue([mockProfile]);
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockResolvedValue([]);
      mockHolidayModel.exec.mockResolvedValue([]);

      const result = await service.getAttendanceReport(mockQuery, employeeAccessControl);

      expect(result.success).toBe(true);
      expect(result.data.users).toHaveLength(1);
    });

    // TODO: Add userId filtering to AttendanceReportQueryDtoV2 if needed
    // it("should deny access when userId is requested but not in user's scope", async () => {
    //   const queryWithUserId = {
    //     ...mockQuery,
    //     userId: "differentUserId123456789012",
    //   };

    //   mockUsersRepository.isFunctionalManager.mockResolvedValue(false);
    //   mockUsersRepository.isReportingManager.mockResolvedValue(false);

    //   const result = await service.getAttendanceReport(queryWithUserId, employeeAccessControl);

    //   expect(result.success).toBe(false);
    //   expect(result.error).toContain("do not have access");
    // });

    it("should return empty report when no users found", async () => {
      mockUsersRepository.findAllUsersForReport.mockResolvedValue({
        users: [],
        total: 0,
      });
      mockUsersRepository.findProfilesByUserIds.mockResolvedValue([]);
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockResolvedValue([]);
      mockHolidayModel.exec.mockResolvedValue([]);

      const result = await service.getAttendanceReport(mockQuery, adminAccessControl);

      expect(result.success).toBe(true);
      expect(result.data.users).toHaveLength(0);
      expect(result.data.pagination.total).toBe(0);
    });

    it("should include holidays in the response", async () => {
      const mockHoliday = {
        _id: new Types.ObjectId(),
        name: "New Year",
        date: new Date("2026-01-01"),
        type: "National",
        isOptional: false,
      };

      mockUsersRepository.findAllUsersForReport.mockResolvedValue({
        users: [{ _id: new Types.ObjectId(mockUserId) }],
        total: 1,
      });
      mockUsersRepository.userModel.find.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([{
            _id: new Types.ObjectId(mockUserId),
            firstName: 'Test',
            lastName: 'User',
            email: 'test@example.com',
            department: 'IT',
          }]),
        }),
      });
      mockUsersRepository.findProfilesByUserIds.mockResolvedValue([mockProfile]);
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockResolvedValue([]);
      
      // Override HolidayRepositoryV2 mock for this test
      const holidayRepository = {
        findHolidaysByDateRange: jest.fn().mockResolvedValue([mockHoliday]),
        findAllHolidays: jest.fn().mockResolvedValue([mockHoliday]),
      };
      
      (service as any).holidayRepository = holidayRepository;

      const result = await service.getAttendanceReport(mockQuery, adminAccessControl);

      expect(result.data.holidays).toHaveLength(1);
      expect(result.data.holidays[0].name).toBe("New Year");
    });

    it("should calculate attendance status per day correctly", async () => {
      const testUserId = new Types.ObjectId();
      const attendanceRecords = [
        {
          ...mockAttendanceDocument,
          _id: new Types.ObjectId(),
          userId: testUserId,
          date: new Date("2026-01-14T00:00:00.000Z"),
          status: AttendanceStatus.PRESENT,
          totalWorkHours: 8,
          netWorkHours: 8,
        },
        {
          ...mockAttendanceDocument,
          _id: new Types.ObjectId(),
          userId: testUserId,
          date: new Date("2026-01-15T00:00:00.000Z"),
          status: AttendanceStatus.HALF_DAY,
          totalWorkHours: 4,
          netWorkHours: 4,
        },
      ];

      mockUsersRepository.findAllUsersForReport.mockResolvedValue({
        users: [{ _id: testUserId }],
        total: 1,
      });
      mockUsersRepository.userModel.find.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([{
            _id: testUserId,
            firstName: 'Test',
            lastName: 'User',
            email: 'test@example.com',
            department: 'IT',
          }]),
        }),
      });
      mockUsersRepository.findProfilesByUserIds.mockResolvedValue([{
        ...mockProfile,
        userId: testUserId,
      }]);
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockResolvedValue(
        attendanceRecords,
      );
      mockHolidayModel.exec.mockResolvedValue([]);

      const result = await service.getAttendanceReport(mockQuery, adminAccessControl);

      expect(result.data.users[0].attendanceStatus["14"]).toBe("P");
      expect(result.data.users[0].attendanceStatus["15"]).toBe("HD");
    });

    it("should calculate summary correctly", async () => {
      const attendanceRecords = [
        { ...mockAttendanceDocument, status: AttendanceStatus.PRESENT, totalWorkHours: 8, netWorkHours: 8 },
        {
          ...mockAttendanceDocument,
          _id: new Types.ObjectId(),
          date: new Date("2026-01-15T00:00:00.000Z"),
          status: AttendanceStatus.HALF_DAY,
          totalWorkHours: 4,
          netWorkHours: 4,
        },
        {
          ...mockAttendanceDocument,
          _id: new Types.ObjectId(),
          date: new Date("2026-01-16T00:00:00.000Z"),
          status: AttendanceStatus.ABSENT,
          totalWorkHours: 0,
          netWorkHours: 0,
        },
      ];

      mockUsersRepository.findAllUsersForReport.mockResolvedValue({
        users: [{ _id: mockObjectId }],
        total: 1,
      });
      mockUsersRepository.findProfilesByUserIds.mockResolvedValue([mockProfile]);
      mockAttendanceRepository.findAttendanceByUserIdsAndDateRange.mockResolvedValue(
        attendanceRecords,
      );
      mockHolidayModel.exec.mockResolvedValue([]);

      const result = await service.getAttendanceReport(mockQuery, adminAccessControl);

      const summary = result.data.users[0].summary;
      expect(summary.presentDays).toBe(1.5); // 1 full + 0.5 half
      expect(summary.absentDays).toBe(1.5); // 1 full + 0.5 half
      expect(summary.halfDays).toBe(1);
      expect(summary.totalWorkHours).toBe(12);
    });
  });
});
