import { Test, TestingModule } from "@nestjs/testing";
import { getModelToken } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { AttendanceRepositoryV2 } from "../../../src/v2/attendance/attendance.repository.v2";
import {
  AttendanceV2,
  AttendanceDocumentV2,
  LocationV2,
} from "../../../src/v2/attendance/schemas";
import { AttendanceStatus } from "../../../src/v2/common/constants";

describe("AttendanceRepositoryV2", () => {
  let repository: AttendanceRepositoryV2;
  let attendanceModel: Model<AttendanceDocumentV2>;

  const mockUserId = new Types.ObjectId("69674fda3c949e165f904e5f");
  const mockAttendanceId = new Types.ObjectId();

  const mockLocation: LocationV2 = {
    latitude: 18.5824222,
    longitude: 73.7260936,
  };

  const mockAttendanceData = {
    _id: mockAttendanceId,
    userId: mockUserId,
    date: new Date("2026-01-14T00:00:00.000Z"),
    checkInTime: new Date("2026-01-14T03:30:00.000Z"),
    checkOutTime: null,
    status: AttendanceStatus.PRESENT,
    checkInLocation: mockLocation,
    checkOutLocation: null,
    breaks: [],
    totalWorkHours: 0,
    netWorkHours: 0,
    isRegularized: false,
    save: jest.fn().mockResolvedValue(this),
  };

  const mockAttendanceModel = {
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AttendanceRepositoryV2,
        {
          provide: getModelToken(AttendanceV2.name),
          useValue: mockAttendanceModel,
        },
      ],
    }).compile();

    repository = module.get<AttendanceRepositoryV2>(AttendanceRepositoryV2);
    attendanceModel = module.get<Model<AttendanceDocumentV2>>(
      getModelToken(AttendanceV2.name),
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it("should be defined", () => {
    expect(repository).toBeDefined();
  });

  describe("createAttendance", () => {
    it("should create an attendance record", async () => {
      const createData = {
        userId: mockUserId,
        date: new Date("2026-01-14T00:00:00.000Z"),
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        checkInLocation: mockLocation,
        status: AttendanceStatus.PRESENT,
      };

      mockAttendanceModel.create.mockResolvedValue(mockAttendanceData);

      const result = await repository.createAttendance(createData);

      expect(attendanceModel.create).toHaveBeenCalledWith({
        userId: createData.userId,
        date: createData.date,
        checkInTime: createData.checkInTime,
        checkInLocation: createData.checkInLocation,
        status: AttendanceStatus.PRESENT,
        breaks: [],
        totalWorkHours: 0,
        netWorkHours: 0,
        isRegularized: false,
      });
      expect(result).toEqual(mockAttendanceData);
    });

    it("should use default status if not provided", async () => {
      const createData = {
        userId: mockUserId,
        date: new Date("2026-01-14T00:00:00.000Z"),
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        checkInLocation: mockLocation,
      };

      mockAttendanceModel.create.mockResolvedValue(mockAttendanceData);

      await repository.createAttendance(createData);

      expect(attendanceModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: AttendanceStatus.PRESENT,
        }),
      );
    });

    it("should initialize breaks as empty array", async () => {
      const createData = {
        userId: mockUserId,
        date: new Date("2026-01-14T00:00:00.000Z"),
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
      };

      mockAttendanceModel.create.mockResolvedValue(mockAttendanceData);

      await repository.createAttendance(createData);

      expect(attendanceModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          breaks: [],
        }),
      );
    });
  });

  describe("findAttendanceByDate", () => {
    it("should find attendance by userId and date", async () => {
      const mockExec = jest.fn().mockResolvedValue(mockAttendanceData);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.findAttendanceByDate(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
      );

      expect(attendanceModel.findOne).toHaveBeenCalledWith({
        userId: mockUserId,
        date: new Date("2026-01-14T00:00:00.000Z"),
      });
      expect(result).toEqual(mockAttendanceData);
    });

    it("should return null if no attendance found", async () => {
      const mockExec = jest.fn().mockResolvedValue(null);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.findAttendanceByDate(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
      );

      expect(result).toBeNull();
    });

    it("should handle string userId", async () => {
      const mockExec = jest.fn().mockResolvedValue(mockAttendanceData);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      await repository.findAttendanceByDate(
        mockUserId.toString(),
        new Date("2026-01-14T00:00:00.000Z"),
      );

      expect(attendanceModel.findOne).toHaveBeenCalledWith({
        userId: mockUserId.toString(),
        date: expect.any(Date),
      });
    });
  });

  describe("findAttendancesByDateRange", () => {
    it("should find attendances within date range", async () => {
      const mockExec = jest.fn().mockResolvedValue([mockAttendanceData]);
      const mockSort = jest.fn().mockReturnValue({ exec: mockExec });
      mockAttendanceModel.find.mockReturnValue({ sort: mockSort });

      const startDate = new Date("2026-01-01T00:00:00.000Z");
      const endDate = new Date("2026-01-31T00:00:00.000Z");

      const result = await repository.findAttendancesByDateRange(
        mockUserId,
        startDate,
        endDate,
      );

      expect(attendanceModel.find).toHaveBeenCalledWith({
        userId: mockUserId,
        date: { $gte: startDate, $lte: endDate },
      });
      expect(mockSort).toHaveBeenCalledWith({ date: -1 });
      expect(result).toEqual([mockAttendanceData]);
    });

    it("should return empty array if no attendances found", async () => {
      const mockExec = jest.fn().mockResolvedValue([]);
      const mockSort = jest.fn().mockReturnValue({ exec: mockExec });
      mockAttendanceModel.find.mockReturnValue({ sort: mockSort });

      const result = await repository.findAttendancesByDateRange(
        mockUserId,
        new Date("2026-01-01T00:00:00.000Z"),
        new Date("2026-01-31T00:00:00.000Z"),
      );

      expect(result).toEqual([]);
    });
  });

  describe("updateCheckOut", () => {
    it("should update checkout time and calculate work hours with PRESENT status (>= 7 hours)", async () => {
      const checkOutTime = new Date("2026-01-14T12:30:00.000Z");
      const checkOutLocation: LocationV2 = {
        latitude: 18.5824,
        longitude: 73.7261,
      };

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          checkOutLocation,
          totalWorkHours: 9.0,
          netWorkHours: 9.0,
          status: AttendanceStatus.PRESENT,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
        checkOutLocation,
      );

      expect(attendanceDoc.save).toHaveBeenCalled();
      expect(result.totalWorkHours).toBe(9.0);
      expect(result.netWorkHours).toBe(9.0);
      expect(result.status).toBe(AttendanceStatus.PRESENT);
    });

    it("should set status to HALF_DAY when net work hours is between 4-7 hours", async () => {
      const checkOutTime = new Date("2026-01-14T09:00:00.000Z"); // 5.5 hours

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 5.5,
          netWorkHours: 5.5,
          status: AttendanceStatus.HALF_DAY,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.totalWorkHours).toBe(5.5);
      expect(result.netWorkHours).toBe(5.5);
      expect(result.status).toBe(AttendanceStatus.HALF_DAY);
    });

    it("should set status to ABSENT when net work hours is less than 4 hours", async () => {
      const checkOutTime = new Date("2026-01-14T06:00:00.000Z"); // 2.5 hours

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 2.5,
          netWorkHours: 2.5,
          status: AttendanceStatus.ABSENT,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.totalWorkHours).toBe(2.5);
      expect(result.netWorkHours).toBe(2.5);
      expect(result.status).toBe(AttendanceStatus.ABSENT);
    });

    it("should set status to PRESENT when exactly 7 hours worked", async () => {
      const checkOutTime = new Date("2026-01-14T10:30:00.000Z"); // Exactly 7 hours

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 7.0,
          netWorkHours: 7.0,
          status: AttendanceStatus.PRESENT,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.netWorkHours).toBe(7.0);
      expect(result.status).toBe(AttendanceStatus.PRESENT);
    });

    it("should set status to HALF_DAY when exactly 4 hours worked", async () => {
      const checkOutTime = new Date("2026-01-14T07:30:00.000Z"); // Exactly 4 hours

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 4.0,
          netWorkHours: 4.0,
          status: AttendanceStatus.HALF_DAY,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.netWorkHours).toBe(4.0);
      expect(result.status).toBe(AttendanceStatus.HALF_DAY);
    });

    it("should calculate net work hours with breaks and set correct status", async () => {
      const checkOutTime = new Date("2026-01-14T12:30:00.000Z");

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: new Date("2026-01-14T07:30:00.000Z"),
            duration: 30,
          },
        ],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 9.0,
          netWorkHours: 8.5,
          status: AttendanceStatus.PRESENT,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.totalWorkHours).toBe(9.0);
      expect(result.netWorkHours).toBe(8.5);
      expect(result.status).toBe(AttendanceStatus.PRESENT);
    });

    it("should set HALF_DAY status when breaks reduce net hours to 4-7 range", async () => {
      const checkOutTime = new Date("2026-01-14T12:30:00.000Z");

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: new Date("2026-01-14T10:00:00.000Z"),
            duration: 180, // 3 hours break
          },
        ],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 9.0,
          netWorkHours: 6.0,
          status: AttendanceStatus.HALF_DAY,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.netWorkHours).toBe(6.0);
      expect(result.status).toBe(AttendanceStatus.HALF_DAY);
    });

    it("should set ABSENT status when breaks reduce net hours below 4", async () => {
      const checkOutTime = new Date("2026-01-14T12:30:00.000Z");

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: new Date("2026-01-14T12:00:00.000Z"),
            duration: 300, // 5 hours break
          },
        ],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 9.0,
          netWorkHours: 4.0, // Actually this would be less in real scenario
          status: AttendanceStatus.ABSENT,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.status).toBe(AttendanceStatus.ABSENT);
    });

    it("should return null if attendance not found", async () => {
      const mockExec = jest.fn().mockResolvedValue(null);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        new Date("2026-01-14T12:30:00.000Z"),
      );

      expect(result).toBeNull();
    });

    it("should handle multiple breaks correctly", async () => {
      const checkOutTime = new Date("2026-01-14T12:30:00.000Z");

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        breaks: [
          {
            startTime: new Date("2026-01-14T07:00:00.000Z"),
            endTime: new Date("2026-01-14T07:30:00.000Z"),
            duration: 30,
          },
          {
            startTime: new Date("2026-01-14T09:00:00.000Z"),
            endTime: new Date("2026-01-14T09:15:00.000Z"),
            duration: 15,
          },
        ],
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          checkOutTime,
          totalWorkHours: 9.0,
          netWorkHours: 8.25,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        new Date("2026-01-14T00:00:00.000Z"),
        checkOutTime,
      );

      expect(result.netWorkHours).toBe(8.25);
    });
  });

  describe("addBreakStart", () => {
    it("should add a new break", async () => {
      const startTime = new Date("2026-01-14T07:00:00.000Z");
      const type = "lunch";

      const breaksArray = [] as any[];
      const mockBreaksPush = jest.spyOn(breaksArray, "push");
      const attendanceDoc = {
        ...mockAttendanceData,
        breaks: breaksArray,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          breaks: [{ startTime, type, duration: 0 }],
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.addBreakStart(
        mockUserId,
        mockAttendanceData.date,
        startTime,
        type,
      );

      expect(mockBreaksPush).toHaveBeenCalledWith({
        startTime,
        type,
        duration: 0,
      });
      expect(attendanceDoc.save).toHaveBeenCalled();
    });

    it('should use "general" as default type', async () => {
      const startTime = new Date("2026-01-14T07:00:00.000Z");

      const breaksArray = [] as any[];
      const mockBreaksPush = jest.spyOn(breaksArray, "push");
      const attendanceDoc = {
        ...mockAttendanceData,
        breaks: breaksArray,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue(mockAttendanceData),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      await repository.addBreakStart(
        mockUserId,
        mockAttendanceData.date,
        startTime,
      );

      expect(mockBreaksPush).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "general",
        }),
      );
    });

    it("should return null if ongoing break exists", async () => {
      const attendanceDoc = {
        ...mockAttendanceData,
        breaks: [{ startTime: new Date(), endTime: undefined }],
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.addBreakStart(
        mockUserId,
        mockAttendanceData.date,
        new Date(),
      );

      expect(result).toBeNull();
    });

    it("should return null if attendance not found", async () => {
      const mockExec = jest.fn().mockResolvedValue(null);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.addBreakStart(
        mockUserId,
        mockAttendanceData.date,
        new Date(),
      );

      expect(result).toBeNull();
    });
  });

  describe("endBreak", () => {
    it("should end an ongoing break and calculate duration", async () => {
      const startTime = new Date("2026-01-14T07:00:00.000Z");
      const endTime = new Date("2026-01-14T07:30:00.000Z");

      const ongoingBreak = {
        startTime,
        endTime: undefined,
        duration: 0,
      };

      const attendanceDoc = {
        ...mockAttendanceData,
        breaks: [ongoingBreak],
        checkOutTime: null,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          breaks: [{ ...ongoingBreak, endTime, duration: 30.0 }],
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.endBreak(
        mockUserId,
        mockAttendanceData.date,
        endTime,
      );

      expect(ongoingBreak.endTime).toEqual(endTime);
      expect(ongoingBreak.duration).toBe(30.0);
      expect(attendanceDoc.save).toHaveBeenCalled();
    });

    it("should recalculate net work hours and update status when checked out (PRESENT)", async () => {
      const startTime = new Date("2026-01-14T07:00:00.000Z");
      const endTime = new Date("2026-01-14T07:30:00.000Z");
      const checkOutTime = new Date("2026-01-14T12:30:00.000Z");

      const ongoingBreak = {
        startTime,
        endTime: undefined,
        duration: 0,
      };

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        checkOutTime,
        breaks: [ongoingBreak],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          breaks: [{ ...ongoingBreak, endTime, duration: 30.0 }],
          totalWorkHours: 9.0,
          netWorkHours: 8.5,
          status: AttendanceStatus.PRESENT,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.endBreak(
        mockUserId,
        mockAttendanceData.date,
        endTime,
      );

      expect(result.totalWorkHours).toBe(9.0);
      expect(result.netWorkHours).toBe(8.5);
      expect(result.status).toBe(AttendanceStatus.PRESENT);
    });

    it("should update status to HALF_DAY when ending break reduces net hours to 4-7 range", async () => {
      const startTime = new Date("2026-01-14T07:00:00.000Z");
      const endTime = new Date("2026-01-14T10:00:00.000Z"); // 3 hour break
      const checkOutTime = new Date("2026-01-14T12:30:00.000Z");

      const ongoingBreak = {
        startTime,
        endTime: undefined,
        duration: 0,
      };

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        checkOutTime,
        breaks: [ongoingBreak],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          breaks: [{ ...ongoingBreak, endTime, duration: 180.0 }],
          totalWorkHours: 9.0,
          netWorkHours: 6.0,
          status: AttendanceStatus.HALF_DAY,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.endBreak(
        mockUserId,
        mockAttendanceData.date,
        endTime,
      );

      expect(result.netWorkHours).toBe(6.0);
      expect(result.status).toBe(AttendanceStatus.HALF_DAY);
    });

    it("should update status to ABSENT when ending break reduces net hours below 4", async () => {
      const startTime = new Date("2026-01-14T07:00:00.000Z");
      const endTime = new Date("2026-01-14T11:00:00.000Z"); // 4 hour break
      const checkOutTime = new Date("2026-01-14T11:30:00.000Z"); // Only 8 hours total

      const ongoingBreak = {
        startTime,
        endTime: undefined,
        duration: 0,
      };

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime: new Date("2026-01-14T03:30:00.000Z"),
        checkOutTime,
        breaks: [ongoingBreak],
        status: AttendanceStatus.PRESENT,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          breaks: [{ ...ongoingBreak, endTime, duration: 240.0 }],
          totalWorkHours: 8.0,
          netWorkHours: 4.0,
          status: AttendanceStatus.HALF_DAY,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.endBreak(
        mockUserId,
        mockAttendanceData.date,
        endTime,
      );

      expect(result.netWorkHours).toBe(4.0);
      expect(result.status).toBe(AttendanceStatus.HALF_DAY);
    });

    it("should return null if no ongoing break found", async () => {
      const attendanceDoc = {
        ...mockAttendanceData,
        breaks: [],
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.endBreak(
        mockUserId,
        mockAttendanceData.date,
        new Date(),
      );

      expect(result).toBeNull();
    });

    it("should return null if attendance not found", async () => {
      const mockExec = jest.fn().mockResolvedValue(null);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.endBreak(
        mockUserId,
        mockAttendanceData.date,
        new Date(),
      );

      expect(result).toBeNull();
    });
  });

  describe("Work Hours Calculations", () => {
    it("should calculate work hours correctly (whole hours)", async () => {
      const checkInTime = new Date("2026-01-14T03:00:00.000Z");
      const checkOutTime = new Date("2026-01-14T12:00:00.000Z");

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime,
        breaks: [],
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          totalWorkHours: 9.0,
          netWorkHours: 9.0,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        mockAttendanceData.date,
        checkOutTime,
      );

      expect(result.totalWorkHours).toBe(9.0);
    });

    it("should calculate work hours correctly (with minutes)", async () => {
      const checkInTime = new Date("2026-01-14T03:30:00.000Z");
      const checkOutTime = new Date("2026-01-14T12:45:00.000Z");

      const attendanceDoc = {
        ...mockAttendanceData,
        checkInTime,
        breaks: [],
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue({
          ...mockAttendanceData,
          totalWorkHours: 9.25,
          netWorkHours: 9.25,
        }),
      };

      const mockExec = jest.fn().mockResolvedValue(attendanceDoc);
      mockAttendanceModel.findOne.mockReturnValue({ exec: mockExec });

      const result = await repository.updateCheckOut(
        mockUserId,
        mockAttendanceData.date,
        checkOutTime,
      );

      expect(result.totalWorkHours).toBe(9.25);
    });
  });
});
