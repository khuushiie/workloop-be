import { Test, TestingModule } from "@nestjs/testing";
import { AttendanceControllerV2 } from "../../../src/v2/attendance/attendance.controller.v2";
import { AttendanceServiceV2 } from "../../../src/v2/attendance/attendance.service.v2";
import {
  CheckInDtoV2,
  CheckOutDtoV2,
  StartBreakDtoV2,
  EndBreakDtoV2,
  TodayStatusResponseDtoV2,
  TodayStatusQueryDtoV2,
  AttendanceReportQueryDtoV2,
  AttendanceReportResponseDtoV2,
} from "../../../src/v2/attendance/dto";
import { ApiResponseDto } from "../../../src/v2/common/dto";
import { AttendanceResponseDtoV2 } from "../../../src/v2/attendance/dto/attendance-response.dto.v2";
import { AttendanceStatus } from "../../../src/v2/common/constants";
import { UserRole } from "../../../src/v2/users/schemas";
import { JwtAuthGuard } from "../../../src/common/guards/jwt-auth.guard";
import { IAuthenticatedRequest } from "../../../src/v2/common/interfaces";

describe("AttendanceControllerV2", () => {
  let controller: AttendanceControllerV2;
  let service: AttendanceServiceV2;

  const mockUserId = "69674fda3c949e165f904e5f";

  const mockRequest: IAuthenticatedRequest = {
    user: {
      sub: mockUserId,
      workEmail: "test@example.com",
      role: UserRole.EMPLOYEE,
      organizationId: "507f1f77bcf86cd799439099",
    },
  };

  const mockAttendanceService = {
    checkIn: jest.fn(),
    checkOut: jest.fn(),
    startBreak: jest.fn(),
    endBreak: jest.fn(),
    getTodayStatus: jest.fn(),
    getAttendanceReport: jest.fn(),
  };

  const mockAttendanceResponse: AttendanceResponseDtoV2 = {
    id: "507f1f77bcf86cd799439011",
    userId: mockUserId,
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

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AttendanceControllerV2],
      providers: [
        {
          provide: AttendanceServiceV2,
          useValue: mockAttendanceService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    controller = module.get<AttendanceControllerV2>(AttendanceControllerV2);
    service = module.get<AttendanceServiceV2>(AttendanceServiceV2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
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

    it("should call service.checkIn with correct parameters", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockAttendanceResponse,
        "Check-in successful",
      );
      mockAttendanceService.checkIn.mockResolvedValue(expectedResponse);

      const result = await controller.checkIn(checkInDto, mockRequest);

      expect(service.checkIn).toHaveBeenCalledWith(mockUserId, checkInDto);
      expect(result).toEqual(expectedResponse);
      expect(result.success).toBe(true);
      expect(result.message).toBe("Check-in successful");
    });

    it("should return check-in response with attendance data", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockAttendanceResponse,
        "Check-in successful",
      );
      mockAttendanceService.checkIn.mockResolvedValue(expectedResponse);

      const result = await controller.checkIn(checkInDto, mockRequest);

      expect(result.data).toBeDefined();
      expect(result.data.userId).toBe(mockUserId);
      expect(result.data.checkInTime).toBeDefined();
      expect(result.data.checkInLocation).toEqual(checkInDto.checkInLocation);
    });

    it("should handle service errors", async () => {
      mockAttendanceService.checkIn.mockRejectedValue(
        new Error("Database error"),
      );

      await expect(controller.checkIn(checkInDto, mockRequest)).rejects.toThrow(
        "Database error",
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

    const mockCheckOutResponse: AttendanceResponseDtoV2 = {
      ...mockAttendanceResponse,
      checkOutTime: new Date("2026-01-14T12:30:00.000Z"),
      checkOutLocation: checkOutDto.checkOutLocation,
      totalWorkHours: 9.0,
      netWorkHours: 9.0,
      status: AttendanceStatus.PRESENT,
    };

    it("should call service.checkOut with correct parameters", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockCheckOutResponse,
        "Check-out successful",
      );
      mockAttendanceService.checkOut.mockResolvedValue(expectedResponse);

      const result = await controller.checkOut(checkOutDto, mockRequest);

      expect(service.checkOut).toHaveBeenCalledWith(mockUserId, checkOutDto);
      expect(result).toEqual(expectedResponse);
    });

    it("should return check-out response with calculated work hours", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockCheckOutResponse,
        "Check-out successful",
      );
      mockAttendanceService.checkOut.mockResolvedValue(expectedResponse);

      const result = await controller.checkOut(checkOutDto, mockRequest);

      expect(result.data.checkOutTime).toBeDefined();
      expect(result.data.totalWorkHours).toBe(9.0);
      expect(result.data.netWorkHours).toBe(9.0);
    });

    it("should handle service errors", async () => {
      mockAttendanceService.checkOut.mockRejectedValue(
        new Error("No check-in found"),
      );

      await expect(controller.checkOut(checkOutDto, mockRequest)).rejects.toThrow(
        "No check-in found",
      );
    });
  });

  describe("startBreak", () => {
    const startBreakDto: StartBreakDtoV2 = {
      date: "2026-01-14",
      startTime: "07:00:00",
      type: "lunch",
    };

    const mockBreakResponse: AttendanceResponseDtoV2 = {
      ...mockAttendanceResponse,
      breaks: [
        {
          startTime: new Date("2026-01-14T07:00:00.000Z"),
          endTime: undefined,
          type: "lunch",
          duration: 0,
        },
      ],
    };

    it("should call service.startBreak with correct parameters", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockBreakResponse,
        "Break started successfully",
      );
      mockAttendanceService.startBreak.mockResolvedValue(expectedResponse);

      const result = await controller.startBreak(startBreakDto, mockRequest);

      expect(service.startBreak).toHaveBeenCalledWith(mockUserId, startBreakDto);
      expect(result).toEqual(expectedResponse);
    });

    it("should return response with break information", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockBreakResponse,
        "Break started successfully",
      );
      mockAttendanceService.startBreak.mockResolvedValue(expectedResponse);

      const result = await controller.startBreak(startBreakDto, mockRequest);

      expect(result.data.breaks).toHaveLength(1);
      expect(result.data.breaks[0].type).toBe("lunch");
      expect(result.data.breaks[0].endTime).toBeUndefined();
    });

    it("should handle service errors", async () => {
      mockAttendanceService.startBreak.mockRejectedValue(
        new Error("Break already ongoing"),
      );

      await expect(controller.startBreak(startBreakDto, mockRequest)).rejects.toThrow(
        "Break already ongoing",
      );
    });
  });

  describe("endBreak", () => {
    const endBreakDto: EndBreakDtoV2 = {
      date: "2026-01-14",
      endTime: "07:30:00",
    };

    const mockEndBreakResponse: AttendanceResponseDtoV2 = {
      ...mockAttendanceResponse,
      breaks: [
        {
          startTime: new Date("2026-01-14T07:00:00.000Z"),
          endTime: new Date("2026-01-14T07:30:00.000Z"),
          type: "lunch",
          duration: 30.0,
        },
      ],
    };

    it("should call service.endBreak with correct parameters", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockEndBreakResponse,
        "Break ended successfully",
      );
      mockAttendanceService.endBreak.mockResolvedValue(expectedResponse);

      const result = await controller.endBreak(endBreakDto, mockRequest);

      expect(service.endBreak).toHaveBeenCalledWith(mockUserId, endBreakDto);
      expect(result).toEqual(expectedResponse);
    });

    it("should return response with completed break information", async () => {
      const expectedResponse = ApiResponseDto.success(
        mockEndBreakResponse,
        "Break ended successfully",
      );
      mockAttendanceService.endBreak.mockResolvedValue(expectedResponse);

      const result = await controller.endBreak(endBreakDto, mockRequest);

      expect(result.data.breaks).toHaveLength(1);
      expect(result.data.breaks[0].endTime).toBeDefined();
      expect(result.data.breaks[0].duration).toBe(30.0);
    });

    it("should handle service errors", async () => {
      mockAttendanceService.endBreak.mockRejectedValue(
        new Error("No ongoing break"),
      );

      await expect(controller.endBreak(endBreakDto, mockRequest)).rejects.toThrow(
        "No ongoing break",
      );
    });
  });

  describe("getTodayStatus", () => {
    const mockTodayStatusResponse: TodayStatusResponseDtoV2 = {
      status: AttendanceStatus.PRESENT,
      message: "Working",
      canCheckIn: false,
      canCheckOut: true,
      canStartBreak: true,
      canEndBreak: false,
      id: "507f1f77bcf86cd799439011",
      checkInTime: new Date("2026-01-14T03:30:00.000Z"),
      checkOutTime: null,
      totalWorkHours: 5.5,
      totalBreakHours: 0,
      netWorkHours: 5.5,
      breaks: [],
      activeBreak: null,
      notes: undefined,
      date: new Date("2026-01-14T00:00:00.000Z"),
    };

    it("should call service.getTodayStatus with correct parameters", async () => {
      const query: TodayStatusQueryDtoV2 = { date: "2026-01-14" };
      const expectedResponse = ApiResponseDto.success(
        mockTodayStatusResponse,
        "Status retrieved",
      );
      mockAttendanceService.getTodayStatus.mockResolvedValue(expectedResponse);

      const result = await controller.getTodayStatus(query, mockRequest);

      expect(service.getTodayStatus).toHaveBeenCalledWith(mockUserId, "2026-01-14");
      expect(result).toEqual(expectedResponse);
    });

    it("should return today status with action flags", async () => {
      const query: TodayStatusQueryDtoV2 = {};
      const expectedResponse = ApiResponseDto.success(
        mockTodayStatusResponse,
        "Status retrieved",
      );
      mockAttendanceService.getTodayStatus.mockResolvedValue(expectedResponse);

      const result = await controller.getTodayStatus(query, mockRequest);

      expect(result.data.canCheckIn).toBe(false);
      expect(result.data.canCheckOut).toBe(true);
      expect(result.data.canStartBreak).toBe(true);
      expect(result.data.canEndBreak).toBe(false);
    });

    it("should return not_checked_in status when no attendance exists", async () => {
      const notCheckedInResponse: TodayStatusResponseDtoV2 = {
        status: AttendanceStatus.NOT_CHECKED_IN,
        message: "No attendance record for this date",
        canCheckIn: true,
        canCheckOut: false,
        canStartBreak: false,
        canEndBreak: false,
        id: null,
        checkInTime: null,
        checkOutTime: null,
        totalWorkHours: 0,
        totalBreakHours: 0,
        netWorkHours: 0,
        breaks: [],
        activeBreak: null,
        date: new Date("2026-01-14T00:00:00.000Z"),
      };

      const query: TodayStatusQueryDtoV2 = { date: "2026-01-14" };
      const expectedResponse = ApiResponseDto.success(
        notCheckedInResponse,
        "Not checked in",
      );
      mockAttendanceService.getTodayStatus.mockResolvedValue(expectedResponse);

      const result = await controller.getTodayStatus(query, mockRequest);

      expect(result.data.status).toBe(AttendanceStatus.NOT_CHECKED_IN);
      expect(result.data.canCheckIn).toBe(true);
      expect(result.data.id).toBeNull();
    });

    it("should handle service errors", async () => {
      const query: TodayStatusQueryDtoV2 = { date: "2026-01-14" };
      mockAttendanceService.getTodayStatus.mockRejectedValue(
        new Error("Database error"),
      );

      await expect(controller.getTodayStatus(query, mockRequest)).rejects.toThrow(
        "Database error",
      );
    });

    it("should return status with active break information", async () => {
      const statusWithActiveBreak: TodayStatusResponseDtoV2 = {
        ...mockTodayStatusResponse,
        canStartBreak: false,
        canEndBreak: true,
        activeBreak: {
          startTime: new Date("2026-01-14T07:00:00.000Z"),
          endTime: undefined,
          type: "lunch",
          duration: 0,
        },
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: undefined,
            type: "lunch",
            duration: 0,
          },
        ],
      };

      const query: TodayStatusQueryDtoV2 = {};
      const expectedResponse = ApiResponseDto.success(
        statusWithActiveBreak,
        "Status retrieved",
      );
      mockAttendanceService.getTodayStatus.mockResolvedValue(expectedResponse);

      const result = await controller.getTodayStatus(query, mockRequest);

      expect(result.data.canEndBreak).toBe(true);
      expect(result.data.canStartBreak).toBe(false);
      expect(result.data.activeBreak).toBeDefined();
      expect(result.data.activeBreak?.type).toBe("lunch");
    });

    it("should return status after checkout with calculated hours", async () => {
      const checkedOutStatus: TodayStatusResponseDtoV2 = {
        ...mockTodayStatusResponse,
        checkOutTime: new Date("2026-01-14T12:30:00.000Z"),
        canCheckOut: false,
        canStartBreak: false,
        totalWorkHours: 9.0,
        netWorkHours: 8.5,
        totalBreakHours: 0.5,
      };

      const query: TodayStatusQueryDtoV2 = { date: "2026-01-14" };
      const expectedResponse = ApiResponseDto.success(
        checkedOutStatus,
        "Status retrieved",
      );
      mockAttendanceService.getTodayStatus.mockResolvedValue(expectedResponse);

      const result = await controller.getTodayStatus(query, mockRequest);

      expect(result.data.checkOutTime).toBeDefined();
      expect(result.data.canCheckOut).toBe(false);
      expect(result.data.totalWorkHours).toBe(9.0);
      expect(result.data.netWorkHours).toBe(8.5);
    });
  });

  describe("getAttendanceReport", () => {
    const mockReportResponse: AttendanceReportResponseDtoV2 = {
      users: [
        {
          _id: mockUserId,
          name: "John Doe",
          firstName: "John",
          lastName: "Doe",
          workEmail: "john@example.com",
          employeeId: "EMP001",
          attendanceStatus: { "14": "P", "15": "HD" },
          summary: {
            totalDays: 31,
            presentDays: 1.5,
            absentDays: 0.5,
            halfDays: 1,
            leaveDays: 0,
            totalWorkHours: 12,
            totalBreakHours: 1,
            netWorkHours: 11,
          },
        },
      ],
      holidays: [{ name: "New Year", date: new Date("2026-01-01"), isMandatory: true }],
      pagination: {
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      },
    };

    const mockAdminRequest: IAuthenticatedRequest = {
      user: {
        sub: mockUserId,
        workEmail: "admin@example.com",
        role: UserRole.ADMIN,
        organizationId: "507f1f77bcf86cd799439099",
      },
    };

    const mockEmployeeRequest: IAuthenticatedRequest = {
      user: {
        sub: mockUserId,
        workEmail: "employee@example.com",
        role: UserRole.EMPLOYEE,
        organizationId: "507f1f77bcf86cd799439099",
      },
    };

    it("should call service.getAttendanceReport with correct parameters for admin", async () => {
      const query: AttendanceReportQueryDtoV2 = {
        month: 1,
        year: 2026,
        page: 1,
        limit: 10,
      };
      const expectedResponse = ApiResponseDto.success(
        mockReportResponse,
        "Attendance report retrieved successfully",
      );
      mockAttendanceService.getAttendanceReport.mockResolvedValue(expectedResponse);

      const result = await controller.getAttendanceReport(query, mockAdminRequest);

      expect(service.getAttendanceReport).toHaveBeenCalledWith(query, {
        currentUserId: mockUserId,
        role: UserRole.ADMIN,
      });
      expect(result).toEqual(expectedResponse);
    });

    it("should return report with users and holidays", async () => {
      const query: AttendanceReportQueryDtoV2 = { month: 1, year: 2026 };
      const expectedResponse = ApiResponseDto.success(
        mockReportResponse,
        "Attendance report retrieved successfully",
      );
      mockAttendanceService.getAttendanceReport.mockResolvedValue(expectedResponse);

      const result = await controller.getAttendanceReport(query, mockAdminRequest);

      expect(result.data.users).toHaveLength(1);
      expect(result.data.users[0].name).toBe("John Doe");
      expect(result.data.holidays).toHaveLength(1);
      expect(result.data.pagination).toBeDefined();
    });

    it("should pass correct access control for non-admin users", async () => {
      const query: AttendanceReportQueryDtoV2 = { month: 1, year: 2026 };
      const expectedResponse = ApiResponseDto.success(
        mockReportResponse,
        "Attendance report retrieved successfully",
      );
      mockAttendanceService.getAttendanceReport.mockResolvedValue(expectedResponse);

      await controller.getAttendanceReport(query, mockEmployeeRequest);

      expect(service.getAttendanceReport).toHaveBeenCalledWith(query, {
        currentUserId: mockUserId,
        role: UserRole.EMPLOYEE,
      });
    });

    it("should handle service errors", async () => {
      const query: AttendanceReportQueryDtoV2 = { month: 1, year: 2026 };
      mockAttendanceService.getAttendanceReport.mockRejectedValue(
        new Error("Database error"),
      );

      await expect(
        controller.getAttendanceReport(query, mockAdminRequest),
      ).rejects.toThrow("Database error");
    });

    it("should return attendance status per day in response", async () => {
      const query: AttendanceReportQueryDtoV2 = { month: 1, year: 2026 };
      const expectedResponse = ApiResponseDto.success(
        mockReportResponse,
        "Attendance report retrieved successfully",
      );
      mockAttendanceService.getAttendanceReport.mockResolvedValue(expectedResponse);

      const result = await controller.getAttendanceReport(query, mockAdminRequest);

      expect(result.data.users[0].attendanceStatus["14"]).toBe("P");
      expect(result.data.users[0].attendanceStatus["15"]).toBe("HD");
    });

    it("should return summary statistics in response", async () => {
      const query: AttendanceReportQueryDtoV2 = { month: 1, year: 2026 };
      const expectedResponse = ApiResponseDto.success(
        mockReportResponse,
        "Attendance report retrieved successfully",
      );
      mockAttendanceService.getAttendanceReport.mockResolvedValue(expectedResponse);

      const result = await controller.getAttendanceReport(query, mockAdminRequest);

      const summary = result.data.users[0].summary;
      expect(summary.totalDays).toBe(31);
      expect(summary.presentDays).toBe(1.5);
      expect(summary.absentDays).toBe(0.5);
      expect(summary.totalWorkHours).toBe(12);
    });
  });
});
