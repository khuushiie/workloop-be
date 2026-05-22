import { Test, TestingModule } from "@nestjs/testing";
import { SurveyResponseController } from "./survey_response.controller";
import { SurveyResponseService } from "./survey_response.service";
import { CreateSurveyResponseDto } from "./dto/create-survey_response.dto";
import { UpdateSurveyResponseDto } from "./dto/update-survey_response.dto";
import { Types } from "mongoose";

describe("SurveyResponseController", () => {
  let controller: SurveyResponseController;
  let service: SurveyResponseService;

  const mockSurveyResponseService = {
    create: jest.fn(),
    findAll: jest.fn(),
    getUserSurveyResponse: jest.fn(),
    findResponsesByUserId: jest.fn(),
    getSurveyResponsesFromSurveyOrUser: jest.fn(),
    findResponsesBySurveyId: jest.fn(),
  };

  const userId = new Types.ObjectId();
  const surveyId = new Types.ObjectId();

  const createDto: CreateSurveyResponseDto = {
    user: userId as any,
    survey: surveyId as any,
    responses: [
      {
        questionId: "q1",
        type: "text" as any,
        answer: "Sample answer",
      },
    ],
  };

  const updateDto: UpdateSurveyResponseDto = {
    responses: [
      {
        questionId: "q1",
        type: "text" as any,
        answer: "Updated answer",
      },
    ],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SurveyResponseController],
      providers: [
        { provide: SurveyResponseService, useValue: mockSurveyResponseService },
      ],
    }).compile();

    controller = module.get<SurveyResponseController>(SurveyResponseController);
    service = module.get<SurveyResponseService>(SurveyResponseService);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("create", () => {
    it("should create a survey response", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyResponseService.create.mockResolvedValue(result);

      expect(await controller.create(createDto)).toEqual(result);
      expect(mockSurveyResponseService.create).toHaveBeenCalledWith(createDto);
    });
  });

  describe("findAll", () => {
    it("should return all survey responses", async () => {
      const result = [{ _id: "1", ...createDto }];
      mockSurveyResponseService.findAll.mockResolvedValue(result);

      expect(await controller.findAll()).toEqual(result);
      expect(mockSurveyResponseService.findAll).toHaveBeenCalled();
    });
  });

  describe("getUserSurveyResponse", () => {
    it("should return a survey response for a user and survey", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyResponseService.getUserSurveyResponse.mockResolvedValue(result);

      expect(
        await controller.getUserSurveyResponse(
          surveyId.toHexString(),
          userId.toHexString(),
        ),
      ).toEqual(result);
      expect(
        mockSurveyResponseService.getUserSurveyResponse,
      ).toHaveBeenCalledWith(surveyId.toHexString(), userId.toHexString());
    });
  });

  describe("getResponsesByUser", () => {
    it("should return survey responses for a user", async () => {
      const result = [{ _id: "1", ...createDto }];
      mockSurveyResponseService.findResponsesByUserId.mockResolvedValue(result);

      expect(await controller.getResponsesByUser(userId.toHexString())).toEqual(
        result,
      );
      expect(
        mockSurveyResponseService.findResponsesByUserId,
      ).toHaveBeenCalledWith(userId.toHexString());
    });
  });

  describe("getSurveyResponsesFromSurveyOrUser", () => {
    it("should return survey responses for userId and surveyId", async () => {
      const result = [{ _id: "1", ...createDto }];
      mockSurveyResponseService.getSurveyResponsesFromSurveyOrUser.mockResolvedValue(
        result,
      );

      expect(
        await controller.getSurveyResponsesFromSurveyOrUser(
          userId.toHexString(),
          surveyId.toHexString(),
        ),
      ).toEqual(result);
      expect(
        mockSurveyResponseService.getSurveyResponsesFromSurveyOrUser,
      ).toHaveBeenCalledWith(userId.toHexString(), surveyId.toHexString());
    });

    it("should handle errors", async () => {
      mockSurveyResponseService.getSurveyResponsesFromSurveyOrUser.mockRejectedValue(
        new Error("Failed"),
      );

      const res = await controller.getSurveyResponsesFromSurveyOrUser(
        userId.toHexString(),
        surveyId.toHexString(),
      );
      expect(res).toEqual({
        success: false,
        message: "Failed",
        data: [],
      });
    });
  });

  describe("findOne", () => {
    it("should return survey responses by surveyId", async () => {
      const result = [{ _id: "1", ...createDto }];
      mockSurveyResponseService.findResponsesBySurveyId.mockResolvedValue(
        result,
      );

      expect(await controller.findOne(surveyId.toHexString())).toEqual(result);
      expect(
        mockSurveyResponseService.findResponsesBySurveyId,
      ).toHaveBeenCalledWith(surveyId.toHexString());
    });
  });
});
