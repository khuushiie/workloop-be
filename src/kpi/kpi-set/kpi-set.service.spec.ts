import { Test, TestingModule } from "@nestjs/testing";
import { getModelToken } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { KpiSetService } from "./kpi-set.service";
import { KpiSet, TimeLineType } from "../schemas/kpi-set.schema";
import { Kpi } from "../schemas/kpi.schema";

describe("KpiSetService", () => {
  let service: KpiSetService;
  let kpiSetModel: Model<KpiSet>;
  let kpiModel: Model<Kpi>;

  const mockKpiSetModel = {
    create: jest.fn(),
    find: jest.fn(),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
  };

  const mockKpiModel = {
    find: jest.fn(),
  };

  const mockKpiId1 = new Types.ObjectId();
  const mockKpiId2 = new Types.ObjectId();
  const mockKpiId3 = new Types.ObjectId();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KpiSetService,
        {
          provide: getModelToken(KpiSet.name),
          useValue: mockKpiSetModel,
        },
        {
          provide: getModelToken(Kpi.name),
          useValue: mockKpiModel,
        },
      ],
    }).compile();

    service = module.get<KpiSetService>(KpiSetService);
    kpiSetModel = module.get<Model<KpiSet>>(getModelToken(KpiSet.name));
    kpiModel = module.get<Model<Kpi>>(getModelToken(Kpi.name));

    jest.clearAllMocks();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("create", () => {
    const validCreateDto = {
      code: "WEEK_SET_1",
      name: "Weekly Performance Set",
      description: "Weekly KPI tracking",
      timeline: "WEEKLY",
      kpis: [
        mockKpiId1.toString(),
        mockKpiId2.toString(),
        mockKpiId3.toString(),
      ],
    };

    it("should throw BadRequestException if less than 1 KPI", async () => {
      const dto = { ...validCreateDto, kpis: [] };
      await expect(service.create(dto)).rejects.toThrow(
        "Set must have at least 1 KPI",
      );
    });

    it("should throw BadRequestException if more than 20 KPIs", async () => {
      const manyKpis = Array(21).fill(new Types.ObjectId().toString());
      const dto = { ...validCreateDto, kpis: manyKpis };
      await expect(service.create(dto)).rejects.toThrow(
        "Set cannot have more than 20 KPIs",
      );
    });

    it("should throw BadRequestException if KPIs not found", async () => {
      mockKpiModel.find.mockResolvedValue([
        { _id: mockKpiId1, isActive: true },
        // Only 1 KPI found, but 3 requested
      ]);

      await expect(service.create(validCreateDto)).rejects.toThrow(
        "One or more KPIs not found or inactive",
      );
    });

    it("should throw BadRequestException if set code already exists", async () => {
      mockKpiModel.find.mockResolvedValue([
        { _id: mockKpiId1, isActive: true },
        { _id: mockKpiId2, isActive: true },
        { _id: mockKpiId3, isActive: true },
      ]);

      mockKpiSetModel.findOne.mockResolvedValue({ code: "WEEK_SET_1" });

      await expect(service.create(validCreateDto)).rejects.toThrow(
        "Set code 'WEEK_SET_1' already exists",
      );
    });

    it("should create set successfully with any number of KPIs (1-20)", async () => {
      mockKpiModel.find.mockResolvedValue([
        { _id: mockKpiId1, isActive: true },
        { _id: mockKpiId2, isActive: true },
        { _id: mockKpiId3, isActive: true },
      ]);

      mockKpiSetModel.findOne.mockResolvedValue(null);

      const savedSet = {
        ...validCreateDto,
        _id: new Types.ObjectId(),
        points: 1,
        isActive: true,
        save: jest.fn().mockResolvedValue(true),
      };

      mockKpiSetModel.create = jest.fn().mockImplementation(() => savedSet);

      const result = await service.create(validCreateDto);

      expect(result).toBeDefined();
      expect(mockKpiModel.find).toHaveBeenCalled();
    });

    it("should allow WEEKLY set with 5 KPIs (not restricted to 3)", async () => {
      const fiveKpis = [
        mockKpiId1.toString(),
        mockKpiId2.toString(),
        mockKpiId3.toString(),
        new Types.ObjectId().toString(),
        new Types.ObjectId().toString(),
      ];

      const dto = { ...validCreateDto, kpis: fiveKpis };

      mockKpiModel.find.mockResolvedValue(
        fiveKpis.map((id) => ({ _id: new Types.ObjectId(id), isActive: true })),
      );

      mockKpiSetModel.findOne.mockResolvedValue(null);

      const savedSet = {
        ...dto,
        _id: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(true),
      };

      mockKpiSetModel.create = jest.fn().mockImplementation(() => savedSet);

      await expect(service.create(dto)).resolves.toBeDefined();
    });

    it("should allow MONTHLY set with 10 KPIs (not restricted to 1)", async () => {
      const tenKpis = Array(10)
        .fill(null)
        .map(() => new Types.ObjectId().toString());

      const dto = { ...validCreateDto, timeline: "MONTHLY", kpis: tenKpis };

      mockKpiModel.find.mockResolvedValue(
        tenKpis.map((id) => ({ _id: new Types.ObjectId(id), isActive: true })),
      );

      mockKpiSetModel.findOne.mockResolvedValue(null);

      const savedSet = {
        ...dto,
        _id: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(true),
      };

      mockKpiSetModel.create = jest.fn().mockImplementation(() => savedSet);

      await expect(service.create(dto)).resolves.toBeDefined();
    });
  });

  describe("findAll", () => {
    it("should return active sets by default", async () => {
      const mockSets = [
        { _id: new Types.ObjectId(), name: "Set 1", isActive: true },
      ];

      mockKpiSetModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockSets),
      });

      const result = await service.findAll();

      expect(result).toEqual(mockSets);
      expect(mockKpiSetModel.find).toHaveBeenCalledWith({ isActive: true });
    });

    it("should filter by timeline type", async () => {
      const mockSets = [
        {
          _id: new Types.ObjectId(),
          name: "Set 1",
          timeline: TimeLineType.WEEKLY,
        },
      ];

      mockKpiSetModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockSets),
      });

      await service.findAll({ timelineType: TimeLineType.WEEKLY });

      expect(mockKpiSetModel.find).toHaveBeenCalledWith({
        timeline: TimeLineType.WEEKLY,
        isActive: true,
      });
    });
  });

  describe("update", () => {
    const setId = new Types.ObjectId().toString();

    it("should throw BadRequestException for invalid set ID", async () => {
      await expect(
        service.update("invalid-id", { name: "Updated" }),
      ).rejects.toThrow(BadRequestException);
    });

    it("should validate KPI count when updating KPIs", async () => {
      const tooManyKpis = Array(21).fill(new Types.ObjectId().toString());

      mockKpiSetModel.findById.mockResolvedValue({ kpis: [] });

      await expect(
        service.update(setId, { kpis: tooManyKpis }),
      ).rejects.toThrow("Set cannot have more than 20 KPIs");
    });

    it("should update set successfully", async () => {
      const updateDto = { name: "Updated Set Name" };

      const updatedSet = {
        _id: new Types.ObjectId(setId),
        ...updateDto,
      };

      mockKpiSetModel.findByIdAndUpdate.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(updatedSet),
      });

      const result = await service.update(setId, updateDto);

      expect(result).toEqual(updatedSet);
    });

    it("should throw NotFoundException if set not found", async () => {
      mockKpiSetModel.findByIdAndUpdate.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(service.update(setId, { name: "Updated" })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("delete", () => {
    it("should soft delete set by setting isActive to false", async () => {
      const setId = new Types.ObjectId().toString();
      const deletedSet = { _id: new Types.ObjectId(setId), isActive: false };

      mockKpiSetModel.findByIdAndUpdate.mockResolvedValue(deletedSet);

      await expect(service.delete(setId)).resolves.not.toThrow();
      expect(mockKpiSetModel.findByIdAndUpdate).toHaveBeenCalledWith(
        setId,
        { isActive: false },
        { new: true },
      );
    });

    it("should throw NotFoundException if set not found", async () => {
      mockKpiSetModel.findByIdAndUpdate.mockResolvedValue(null);

      await expect(
        service.delete(new Types.ObjectId().toString()),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe("getSetsbyTimeline", () => {
    it("should group sets by timeline type", async () => {
      const mockSets = [
        { _id: new Types.ObjectId(), timeline: TimeLineType.WEEKLY },
        { _id: new Types.ObjectId(), timeline: TimeLineType.MONTHLY },
        { _id: new Types.ObjectId(), timeline: TimeLineType.YEARLY },
      ];

      jest.spyOn(service, "findAll").mockResolvedValue(mockSets as any);

      const result = await service.getSetsbyTimeline();

      expect(result.weekly).toHaveLength(1);
      expect(result.monthly).toHaveLength(1);
      expect(result.yearly).toHaveLength(1);
    });
  });
});
