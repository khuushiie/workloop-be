import { Test, TestingModule } from "@nestjs/testing";
import { getModelToken } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { SetAssignmentService } from "./set-assignment.service";
import {
  SetAssignment,
  AssignmentStatus,
} from "../schemas/set-assignment.schema";
import { KpiSet } from "../schemas/kpi-set.schema";

describe("SetAssignmentService", () => {
  let service: SetAssignmentService;
  let setAssignmentModel: Model<SetAssignment>;
  let kpiSetModel: Model<KpiSet>;

  const mockSetAssignmentModel = {
    findOne: jest.fn(),
    find: jest.fn(),
    findById: jest.fn(),
    insertMany: jest.fn(),
    updateMany: jest.fn(),
    save: jest.fn(),
  };

  const mockKpiSetModel = {
    findById: jest.fn(),
    find: jest.fn(),
  };

  const mockUserId = new Types.ObjectId();
  const mockSetId = new Types.ObjectId();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SetAssignmentService,
        {
          provide: getModelToken(SetAssignment.name),
          useValue: mockSetAssignmentModel,
        },
        {
          provide: getModelToken(KpiSet.name),
          useValue: mockKpiSetModel,
        },
      ],
    }).compile();

    service = module.get<SetAssignmentService>(SetAssignmentService);
    setAssignmentModel = module.get<Model<SetAssignment>>(
      getModelToken(SetAssignment.name),
    );
    kpiSetModel = module.get<Model<KpiSet>>(getModelToken(KpiSet.name));

    jest.clearAllMocks();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("assignSetToUser", () => {
    const validDto = {
      userId: mockUserId.toString(),
      setId: mockSetId.toString(),
    };

    it("should throw BadRequestException for invalid IDs", async () => {
      const dto = { userId: "invalid", setId: mockSetId.toString() };
      await expect(service.assignSetToUser(dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should throw BadRequestException if set not found or inactive", async () => {
      mockKpiSetModel.findById.mockResolvedValue(null);
      await expect(service.assignSetToUser(validDto)).rejects.toThrow(
        "Set not found or inactive",
      );
    });

    it("should throw BadRequestException if user already has set assigned", async () => {
      mockKpiSetModel.findById.mockResolvedValue({
        _id: mockSetId,
        isActive: true,
      });
      mockSetAssignmentModel.findOne.mockResolvedValue({
        _id: new Types.ObjectId(),
      });

      await expect(service.assignSetToUser(validDto)).rejects.toThrow(
        "User already has this set assigned",
      );
    });

    it("should assign set to user successfully", async () => {
      mockKpiSetModel.findById.mockResolvedValue({
        _id: mockSetId,
        isActive: true,
      });
      mockSetAssignmentModel.findOne.mockResolvedValue(null);

      const savedAssignment = {
        userId: mockUserId,
        setId: mockSetId,
        status: AssignmentStatus.ACTIVE,
        assignedDate: expect.any(Date),
        save: jest.fn().mockResolvedValue(true),
      };

      // Mock the model constructor
      (mockSetAssignmentModel as any).mockImplementation(() => savedAssignment);

      const result = await service.assignSetToUser(validDto);

      expect(result).toBeDefined();
    });
  });

  describe("bulkAssignSets", () => {
    const validDto = {
      userIds: [mockUserId.toString()],
      setIds: [mockSetId.toString()],
      assignmentMode: "add" as const,
    };

    it("should throw BadRequestException for no valid user IDs", async () => {
      const dto = { ...validDto, userIds: ["invalid-id"] };
      await expect(service.bulkAssignSets(dto)).rejects.toThrow(
        "No valid user IDs provided",
      );
    });

    it("should throw BadRequestException for no valid set IDs", async () => {
      const dto = { ...validDto, setIds: ["invalid-id"] };
      await expect(service.bulkAssignSets(dto)).rejects.toThrow(
        "No valid set IDs provided",
      );
    });

    it("should throw BadRequestException if sets not found", async () => {
      mockKpiSetModel.find.mockResolvedValue([]);
      await expect(service.bulkAssignSets(validDto)).rejects.toThrow(
        "One or more sets not found or inactive",
      );
    });

    it("should assign sets in add mode and skip duplicates", async () => {
      mockKpiSetModel.find.mockResolvedValue([
        { _id: mockSetId, isActive: true },
      ]);
      mockSetAssignmentModel.findOne.mockResolvedValue({
        _id: new Types.ObjectId(),
      }); // Existing
      mockSetAssignmentModel.insertMany.mockResolvedValue([]);

      const result = await service.bulkAssignSets(validDto);

      expect(result.skipped).toBe(1);
      expect(result.created).toBe(0);
    });

    it("should assign sets in replace mode", async () => {
      const replaceDto = { ...validDto, assignmentMode: "replace" as const };

      mockKpiSetModel.find.mockResolvedValue([
        { _id: mockSetId, isActive: true },
      ]);
      mockSetAssignmentModel.updateMany.mockResolvedValue({ modifiedCount: 1 });
      mockSetAssignmentModel.insertMany.mockResolvedValue([
        { _id: new Types.ObjectId() },
      ]);

      const result = await service.bulkAssignSets(replaceDto);

      expect(mockSetAssignmentModel.updateMany).toHaveBeenCalled();
      expect(result.created).toBe(1);
    });
  });

  describe("getUserAssignments", () => {
    it("should throw BadRequestException for invalid user ID", async () => {
      await expect(service.getUserAssignments("invalid-id")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should get active assignments by default", async () => {
      const mockAssignments = [
        { _id: new Types.ObjectId(), status: AssignmentStatus.ACTIVE },
      ];

      mockSetAssignmentModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockAssignments),
      });

      const result = await service.getUserAssignments(mockUserId.toString());

      expect(result).toEqual(mockAssignments);
      expect(mockSetAssignmentModel.find).toHaveBeenCalledWith({
        userId: mockUserId,
        status: AssignmentStatus.ACTIVE,
      });
    });

    it("should filter by status", async () => {
      const mockAssignments = [
        { _id: new Types.ObjectId(), status: AssignmentStatus.INACTIVE },
      ];

      mockSetAssignmentModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockAssignments),
      });

      await service.getUserAssignments(
        mockUserId.toString(),
        AssignmentStatus.INACTIVE,
      );

      expect(mockSetAssignmentModel.find).toHaveBeenCalledWith({
        userId: mockUserId,
        status: AssignmentStatus.INACTIVE,
      });
    });
  });

  describe("removeAssignment", () => {
    it("should throw BadRequestException for invalid assignment ID", async () => {
      await expect(service.removeAssignment("invalid-id")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should throw NotFoundException if assignment not found", async () => {
      mockSetAssignmentModel.findById.mockResolvedValue(null);
      await expect(
        service.removeAssignment(new Types.ObjectId().toString()),
      ).rejects.toThrow(NotFoundException);
    });

    it("should throw BadRequestException if already inactive", async () => {
      const inactiveAssignment = {
        _id: new Types.ObjectId(),
        status: AssignmentStatus.INACTIVE,
      };
      mockSetAssignmentModel.findById.mockResolvedValue(inactiveAssignment);

      await expect(
        service.removeAssignment(inactiveAssignment._id.toString()),
      ).rejects.toThrow("Assignment is already inactive");
    });

    it("should remove assignment successfully", async () => {
      const activeAssignment = {
        _id: new Types.ObjectId(),
        status: AssignmentStatus.ACTIVE,
        save: jest.fn().mockResolvedValue(true),
      };
      mockSetAssignmentModel.findById.mockResolvedValue(activeAssignment);

      const result = await service.removeAssignment(
        activeAssignment._id.toString(),
      );

      expect(activeAssignment.status).toBe(AssignmentStatus.INACTIVE);
      expect(activeAssignment.save).toHaveBeenCalled();
    });
  });

  describe("removeBulkAssignments", () => {
    it("should throw BadRequestException for no valid IDs", async () => {
      await expect(
        service.removeBulkAssignments(["invalid-id"]),
      ).rejects.toThrow("No valid assignment IDs provided");
    });

    it("should remove multiple assignments", async () => {
      const assignmentIds = [
        new Types.ObjectId().toString(),
        new Types.ObjectId().toString(),
      ];

      mockSetAssignmentModel.updateMany.mockResolvedValue({ modifiedCount: 2 });

      const result = await service.removeBulkAssignments(assignmentIds);

      expect(result.removedCount).toBe(2);
      expect(mockSetAssignmentModel.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          status: AssignmentStatus.ACTIVE,
        }),
        { $set: { status: AssignmentStatus.INACTIVE } },
      );
    });
  });
});
