import { Test, TestingModule } from "@nestjs/testing";
import { SurveyController } from "./survey.controller";
import { SurveyService } from "./survey.service";

describe("SurveyController", () => {
  let controller: SurveyController;
  let service: SurveyService;

  const mockSurveyService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findByStatus: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const createDto = {
    title: "Test Survey",
    description: "Survey description",
    survey_json: { q1: "Question 1", q2: "Question 2" },
    startDate: new Date("2025-10-15"),
    endDate: new Date("2025-10-20"),
    anonymity: true,
    isActive: true,
    status: "draft",
  };

  const updateDto = {
    title: "Updated Survey",
    description: "Updated description",
    surveyJson: { q1: "Updated Q1", q2: "Updated Q2" },
    startDate: new Date("2025-10-16"),
    endDate: new Date("2025-10-21"),
    anonymity: false,
    isActive: false,
    status: "published",
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SurveyController],
      providers: [{ provide: SurveyService, useValue: mockSurveyService }],
    }).compile();

    controller = module.get<SurveyController>(SurveyController);
    service = module.get<SurveyService>(SurveyService);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("create", () => {
    it("should create a survey", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyService.create.mockResolvedValue(result);

      expect(await controller.create(createDto)).toEqual(result);
      expect(mockSurveyService.create).toHaveBeenCalledWith(createDto);
    });
  });

  describe("findAll", () => {
    it("should return all surveys when no status is provided", async () => {
      const result = [{ _id: "1", ...createDto }];
      mockSurveyService.findAll.mockResolvedValue(result);

      expect(await controller.findAll()).toEqual({
        success: true,
        message: "Surveys fetched successfully",
        data: result,
      });
      expect(mockSurveyService.findAll).toHaveBeenCalled();
    });

    it("should return surveys filtered by status", async () => {
      const result = [{ _id: "2", ...createDto, status: "active" }];
      mockSurveyService.findByStatus.mockResolvedValue(result);

      expect(await controller.findAll("active")).toEqual({
        success: true,
        message: "Surveys fetched successfully",
        data: result,
      });
      expect(mockSurveyService.findByStatus).toHaveBeenCalledWith("active");
    });
  });

  describe("findOne", () => {
    it("should return a single survey by id", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyService.findOne.mockResolvedValue(result);

      expect(await controller.findOne("1")).toEqual(result);
      expect(mockSurveyService.findOne).toHaveBeenCalledWith("1");
    });
  });

  describe("update", () => {
    it("should update a survey", async () => {
      const result = { _id: "1", ...updateDto };
      mockSurveyService.update.mockResolvedValue(result);

      expect(await controller.update("1", updateDto)).toEqual(result);
      expect(mockSurveyService.update).toHaveBeenCalledWith("1", updateDto);
    });
  });

  describe("remove", () => {
    it("should remove a survey", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyService.remove.mockResolvedValue(result);

      expect(await controller.remove("1")).toEqual(result);
      expect(mockSurveyService.remove).toHaveBeenCalledWith("1");
    });
  });
});
