import { Test, TestingModule } from "@nestjs/testing";
import { Types } from "mongoose";
import { SetScoresController } from "./set-scores.controller";
import { SetScoresService } from "./set-scores.service";

describe("SetScoresController", () => {
  let controller: SetScoresController;
  let service: SetScoresService;

  const mockSetScoresService = {
    createOrUpdateSetScore: jest.fn(),
    getUserSetScores: jest.fn(),
    getUserScoreHistory: jest.fn(),
    getSetScoresForPeriod: jest.fn(),
    getAllSetScores: jest.fn(),
    deleteSetScore: jest.fn(),
  };

  const mockUserId = new Types.ObjectId();
  const mockSetId = new Types.ObjectId();
  const mockScorerId = new Types.ObjectId();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SetScoresController],
      providers: [
        {
          provide: SetScoresService,
          useValue: mockSetScoresService,
        },
      ],
    }).compile();

    controller = module.get<SetScoresController>(SetScoresController);
    service = module.get<SetScoresService>(SetScoresService);

    jest.clearAllMocks();
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("createSetScore", () => {
    const createDto = {
      userId: mockUserId.toString(),
      setId: mockSetId.toString(),
      period: "WEEKLY",
      periodStart: new Date("2025-01-06"),
      periodEnd: new Date("2025-01-12"),
      kpiCompletionStatus: {
        kpi1: { isCompleted: true },
        kpi2: { isCompleted: true },
      },
      comment: "Great work!",
    };

    it("should create set score with scoredBy from request", async () => {
      const mockRequest = {
        user: { id: mockScorerId.toString() },
      };

      const expectedScore = {
        ...createDto,
        scoredBy: mockScorerId,
      };

      mockSetScoresService.createOrUpdateSetScore.mockResolvedValue(
        expectedScore,
      );

      const result = await controller.createSetScore(createDto, mockRequest);

      expect(service.createOrUpdateSetScore).toHaveBeenCalledWith({
        ...createDto,
        scoredBy: mockScorerId.toString(),
      });
      expect(result).toEqual(expectedScore);
    });

    it("should not override scoredBy if already provided", async () => {
      const dtoWithScorer = {
        ...createDto,
        scoredBy: "existing-scorer-id",
      };

      const mockRequest = {
        user: { id: mockScorerId.toString() },
      };

      mockSetScoresService.createOrUpdateSetScore.mockResolvedValue(
        dtoWithScorer,
      );

      await controller.createSetScore(dtoWithScorer, mockRequest);

      expect(service.createOrUpdateSetScore).toHaveBeenCalledWith(
        dtoWithScorer,
      );
    });
  });

  describe("getUserSetScores", () => {
    it("should get user set scores without filters", async () => {
      const mockScores = [{ _id: new Types.ObjectId(), pointsEarned: 1 }];
      mockSetScoresService.getUserSetScores.mockResolvedValue(mockScores);

      const result = await controller.getUserSetScores(mockUserId.toString());

      expect(service.getUserSetScores).toHaveBeenCalledWith(
        mockUserId.toString(),
        {},
      );
      expect(result).toEqual(mockScores);
    });

    it("should get user set scores with filters", async () => {
      const mockScores = [{ _id: new Types.ObjectId(), pointsEarned: 1 }];
      mockSetScoresService.getUserSetScores.mockResolvedValue(mockScores);

      const result = await controller.getUserSetScores(
        mockUserId.toString(),
        mockSetId.toString(),
        "2025-01-01",
        "2025-01-31",
        "MONTHLY",
      );

      expect(service.getUserSetScores).toHaveBeenCalledWith(
        mockUserId.toString(),
        {
          setId: mockSetId.toString(),
          periodStart: new Date("2025-01-01"),
          periodEnd: new Date("2025-01-31"),
          period: "MONTHLY",
        },
      );
      expect(result).toEqual(mockScores);
    });
  });

  describe("getUserScoreHistory", () => {
    it("should get user score history without setId filter", async () => {
      const mockHistory = [
        {
          setName: "Weekly Set",
          period: "Weekly",
          kpiStatuses: [],
          completionRate: 100,
        },
      ];

      mockSetScoresService.getUserScoreHistory.mockResolvedValue(mockHistory);

      const result = await controller.getUserScoreHistory(
        mockUserId.toString(),
      );

      expect(service.getUserScoreHistory).toHaveBeenCalledWith(
        mockUserId.toString(),
        undefined,
      );
      expect(result).toEqual(mockHistory);
    });

    it("should get user score history with setId filter", async () => {
      const mockHistory = [
        {
          setName: "Weekly Set",
          period: "Weekly",
          kpiStatuses: [],
          completionRate: 100,
        },
      ];

      mockSetScoresService.getUserScoreHistory.mockResolvedValue(mockHistory);

      const result = await controller.getUserScoreHistory(
        mockUserId.toString(),
        mockSetId.toString(),
      );

      expect(service.getUserScoreHistory).toHaveBeenCalledWith(
        mockUserId.toString(),
        mockSetId.toString(),
      );
      expect(result).toEqual(mockHistory);
    });
  });

  describe("getSetScoresForPeriod", () => {
    it("should throw error if required params are missing", async () => {
      await expect(
        controller.getSetScoresForPeriod(undefined, "2025-01-01", "2025-01-31"),
      ).rejects.toThrow();
    });

    it("should get set scores for period", async () => {
      const mockScores = [{ _id: new Types.ObjectId(), pointsEarned: 1 }];
      mockSetScoresService.getSetScoresForPeriod.mockResolvedValue(mockScores);

      const result = await controller.getSetScoresForPeriod(
        mockSetId.toString(),
        "2025-01-01",
        "2025-01-31",
      );

      expect(service.getSetScoresForPeriod).toHaveBeenCalledWith(
        mockSetId.toString(),
        new Date("2025-01-01"),
        new Date("2025-01-31"),
      );
      expect(result).toEqual(mockScores);
    });
  });

  describe("getAllSetScores", () => {
    it("should get all set scores without filters", async () => {
      const mockScores = [{ _id: new Types.ObjectId(), pointsEarned: 1 }];
      mockSetScoresService.getAllSetScores.mockResolvedValue(mockScores);

      const result = await controller.getAllSetScores();

      expect(service.getAllSetScores).toHaveBeenCalledWith({});
      expect(result).toEqual(mockScores);
    });

    it("should get all set scores with filters", async () => {
      const mockScores = [{ _id: new Types.ObjectId(), pointsEarned: 1 }];
      mockSetScoresService.getAllSetScores.mockResolvedValue(mockScores);

      const result = await controller.getAllSetScores(
        mockUserId.toString(),
        mockSetId.toString(),
        "2025-01-01",
        "2025-01-31",
        "MONTHLY",
        "10",
        "0",
      );

      expect(service.getAllSetScores).toHaveBeenCalledWith({
        userId: mockUserId.toString(),
        setId: mockSetId.toString(),
        periodStart: new Date("2025-01-01"),
        periodEnd: new Date("2025-01-31"),
        period: "MONTHLY",
        limit: 10,
        skip: 0,
      });
      expect(result).toEqual(mockScores);
    });
  });

  describe("deleteSetScore", () => {
    it("should delete set score", async () => {
      const scoreId = new Types.ObjectId().toString();
      mockSetScoresService.deleteSetScore.mockResolvedValue(undefined);

      const result = await controller.deleteSetScore(scoreId);

      expect(service.deleteSetScore).toHaveBeenCalledWith(scoreId);
      expect(result).toEqual({ message: "Set score deleted successfully" });
    });
  });
});
