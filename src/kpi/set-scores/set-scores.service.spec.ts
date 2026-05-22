import { Test, TestingModule } from "@nestjs/testing";
import { getModelToken } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { SetScoresService } from "./set-scores.service";
import { SetScore } from "../schemas/set-score.schema";
import { KpiSet } from "../schemas/kpi-set.schema";

describe("SetScoresService", () => {
  let service: SetScoresService;
  let setScoreModel: Model<SetScore>;
  let kpiSetModel: Model<KpiSet>;

  const mockSetScoreModel = {
    create: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    findByIdAndDelete: jest.fn(),
    updateOne: jest.fn(),
    aggregate: jest.fn(),
    exec: jest.fn(),
  };

  const mockKpiSetModel = {
    findById: jest.fn(),
  };

  const mockUserId = new Types.ObjectId();
  const mockSetId = new Types.ObjectId();
  const mockKpi1Id = new Types.ObjectId();
  const mockKpi2Id = new Types.ObjectId();
  const mockKpi3Id = new Types.ObjectId();

  const mockKpiSet = {
    _id: mockSetId,
    name: "Weekly Performance Set",
    code: "WEEK_SET_1",
    timeline: "WEEKLY",
    isActive: true,
    points: 1,
    kpis: [
      { _id: mockKpi1Id, name: "KPI 1", code: "KPI1" },
      { _id: mockKpi2Id, name: "KPI 2", code: "KPI2" },
      { _id: mockKpi3Id, name: "KPI 3", code: "KPI3" },
    ],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SetScoresService,
        {
          provide: getModelToken(SetScore.name),
          useValue: mockSetScoreModel,
        },
        {
          provide: getModelToken(KpiSet.name),
          useValue: mockKpiSetModel,
        },
      ],
    }).compile();

    service = module.get<SetScoresService>(SetScoresService);
    setScoreModel = module.get<Model<SetScore>>(getModelToken(SetScore.name));
    kpiSetModel = module.get<Model<KpiSet>>(getModelToken(KpiSet.name));

    // Reset mocks
    jest.clearAllMocks();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("createOrUpdateSetScore", () => {
    const validDto = {
      userId: mockUserId.toString(),
      setId: mockSetId.toString(),
      period: "WEEKLY",
      periodStart: new Date("2025-01-06"),
      periodEnd: new Date("2025-01-12"),
      kpiCompletionStatus: {
        [mockKpi1Id.toString()]: { isCompleted: true },
        [mockKpi2Id.toString()]: { isCompleted: true },
        [mockKpi3Id.toString()]: { isCompleted: true },
      },
      comment: "Great work this week!",
    };

    it("should throw BadRequestException for invalid userId", async () => {
      const dto = { ...validDto, userId: "invalid-id" };
      await expect(service.createOrUpdateSetScore(dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should throw BadRequestException for invalid setId", async () => {
      const dto = { ...validDto, setId: "invalid-id" };
      await expect(service.createOrUpdateSetScore(dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should throw BadRequestException if comment is empty", async () => {
      const dto = { ...validDto, comment: "" };
      await expect(service.createOrUpdateSetScore(dto)).rejects.toThrow(
        "Comment is required for set scoring",
      );
    });

    it("should throw NotFoundException if set is not found", async () => {
      mockKpiSetModel.findById.mockReturnValue({
        populate: jest.fn().mockResolvedValue(null),
      });

      await expect(service.createOrUpdateSetScore(validDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should throw BadRequestException if KPI is missing from completion status", async () => {
      mockKpiSetModel.findById.mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockKpiSet),
      });

      const incompleteDto = {
        ...validDto,
        kpiCompletionStatus: {
          [mockKpi1Id.toString()]: { isCompleted: true },
          // Missing KPI 2 and KPI 3
        },
      };

      await expect(
        service.createOrUpdateSetScore(incompleteDto),
      ).rejects.toThrow(BadRequestException);
    });

    it("should calculate points as 1 when all KPIs are completed", async () => {
      mockKpiSetModel.findById.mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockKpiSet),
      });

      mockSetScoreModel.findOne.mockResolvedValue(null);

      const savedScore = {
        ...validDto,
        pointsEarned: 1,
        save: jest.fn().mockResolvedValue(true),
      };

      mockSetScoreModel.create = jest.fn().mockImplementation(() => savedScore);

      const result = await service.createOrUpdateSetScore(validDto);

      expect(result.pointsEarned).toBe(1);
    });

    it("should calculate points as 0 when not all KPIs are completed", async () => {
      mockKpiSetModel.findById.mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockKpiSet),
      });

      mockSetScoreModel.findOne.mockResolvedValue(null);

      const partialDto = {
        ...validDto,
        kpiCompletionStatus: {
          [mockKpi1Id.toString()]: { isCompleted: true },
          [mockKpi2Id.toString()]: { isCompleted: false },
          [mockKpi3Id.toString()]: { isCompleted: true },
        },
      };

      const savedScore = {
        ...partialDto,
        pointsEarned: 0,
        save: jest.fn().mockResolvedValue(true),
      };

      mockSetScoreModel.create = jest.fn().mockImplementation(() => savedScore);

      const result = await service.createOrUpdateSetScore(partialDto);

      expect(result.pointsEarned).toBe(0);
    });

    it("should update existing score if already exists for the period", async () => {
      mockKpiSetModel.findById.mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockKpiSet),
      });

      const existingScore = {
        _id: new Types.ObjectId(),
        userId: mockUserId,
        setId: mockSetId,
        periodStart: validDto.periodStart,
        pointsEarned: 0,
        comment: "Old comment",
        kpiCompletionStatus: new Map(),
        save: jest.fn().mockResolvedValue(true),
      };

      mockSetScoreModel.findOne.mockResolvedValue(existingScore);

      await service.createOrUpdateSetScore(validDto);

      expect(existingScore.save).toHaveBeenCalled();
      expect(existingScore.pointsEarned).toBe(1);
      expect(existingScore.comment).toBe("Great work this week!");
    });
  });

  describe("getUserSetScores", () => {
    it("should throw BadRequestException for invalid userId", async () => {
      await expect(service.getUserSetScores("invalid-id")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should return user set scores with filters", async () => {
      const mockScores = [
        {
          _id: new Types.ObjectId(),
          userId: mockUserId,
          setId: mockSetId,
          pointsEarned: 1,
        },
      ];

      mockSetScoreModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockScores),
      });

      const result = await service.getUserSetScores(mockUserId.toString(), {
        setId: mockSetId.toString(),
      });

      expect(result).toEqual(mockScores);
      expect(mockSetScoreModel.find).toHaveBeenCalled();
    });
  });

  describe("getUserScoreHistory", () => {
    it("should throw BadRequestException for invalid userId", async () => {
      await expect(service.getUserScoreHistory("invalid-id")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should return formatted score history with KPI statuses", async () => {
      const mockScores = [
        {
          _id: new Types.ObjectId(),
          userId: mockUserId,
          setId: {
            _id: mockSetId,
            name: "Weekly Set",
            code: "WEEK_1",
            timeline: "WEEKLY",
            kpis: [
              { _id: mockKpi1Id, name: "KPI 1", code: "KPI1" },
              { _id: mockKpi2Id, name: "KPI 2", code: "KPI2" },
            ],
          },
          period: "WEEKLY",
          periodStart: new Date("2025-01-06"),
          periodEnd: new Date("2025-01-12"),
          pointsEarned: 1,
          comment: "Good job",
          kpiCompletionStatus: {
            [mockKpi1Id.toString()]: { isCompleted: true },
            [mockKpi2Id.toString()]: { isCompleted: true },
          },
        },
      ];

      mockSetScoreModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockScores),
      });

      const result = await service.getUserScoreHistory(mockUserId.toString());

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty("kpiStatuses");
      expect(result[0].kpiStatuses).toHaveLength(2);
      expect(result[0].completionRate).toBe(100);
    });

    it("should calculate completion rate correctly for partial completion", async () => {
      const mockScores = [
        {
          _id: new Types.ObjectId(),
          userId: mockUserId,
          setId: {
            _id: mockSetId,
            name: "Weekly Set",
            code: "WEEK_1",
            timeline: "WEEKLY",
            kpis: [
              { _id: mockKpi1Id, name: "KPI 1", code: "KPI1" },
              { _id: mockKpi2Id, name: "KPI 2", code: "KPI2" },
              { _id: mockKpi3Id, name: "KPI 3", code: "KPI3" },
            ],
          },
          period: "WEEKLY",
          periodStart: new Date("2025-01-06"),
          periodEnd: new Date("2025-01-12"),
          pointsEarned: 0,
          comment: "Needs improvement",
          kpiCompletionStatus: {
            [mockKpi1Id.toString()]: { isCompleted: true },
            [mockKpi2Id.toString()]: { isCompleted: false },
            [mockKpi3Id.toString()]: { isCompleted: true },
          },
        },
      ];

      mockSetScoreModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockScores),
      });

      const result = await service.getUserScoreHistory(mockUserId.toString());

      expect(result[0].completionRate).toBeCloseTo(66.67, 1);
    });
  });

  describe("getAllSetScores", () => {
    it("should return all set scores with filters", async () => {
      const mockScores = [
        { _id: new Types.ObjectId(), userId: mockUserId, pointsEarned: 1 },
      ];

      mockSetScoreModel.find.mockReturnValue({
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockScores),
      });

      const result = await service.getAllSetScores({ limit: 10, skip: 0 });

      expect(result).toEqual(mockScores);
    });
  });

  describe("deleteSetScore", () => {
    it("should throw BadRequestException for invalid score ID", async () => {
      await expect(service.deleteSetScore("invalid-id")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("should throw NotFoundException if score not found", async () => {
      mockSetScoreModel.findByIdAndDelete.mockResolvedValue(null);

      await expect(
        service.deleteSetScore(new Types.ObjectId().toString()),
      ).rejects.toThrow(NotFoundException);
    });

    it("should delete score successfully", async () => {
      const mockScore = { _id: new Types.ObjectId() };
      mockSetScoreModel.findByIdAndDelete.mockResolvedValue(mockScore);

      await expect(
        service.deleteSetScore(mockScore._id.toString()),
      ).resolves.not.toThrow();
    });
  });
});
