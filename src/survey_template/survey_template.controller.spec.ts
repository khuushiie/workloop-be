import { Test, TestingModule } from "@nestjs/testing";
import { SurveyTemplateController } from "./survey_template.controller";
import { SurveyTemplateService } from "./survey_template.service";
import { CreateSurveyTemplateDto } from "./dto/create-survey_template.dto";
import { UpdateSurveyTemplateDto } from "./dto/update-survey_template.dto";

describe("SurveyTemplateController", () => {
  let controller: SurveyTemplateController;
  let service: SurveyTemplateService;

  const mockSurveyTemplateService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const createDto: CreateSurveyTemplateDto = {
    title: "Template 1",
    description: "Template description",
    type: "feedback",
    survey_json: { q1: "Question 1", q2: "Question 2" },
    created_by: "64f12b0c1234567890abcdef", // string ID for test
  };

  const updateDto: UpdateSurveyTemplateDto = {
    title: "Updated Template",
    description: "Updated description",
    type: "feedback",
    survey_json: { q1: "Updated Q1", q2: "Updated Q2" },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SurveyTemplateController],
      providers: [
        { provide: SurveyTemplateService, useValue: mockSurveyTemplateService },
      ],
    }).compile();

    controller = module.get<SurveyTemplateController>(SurveyTemplateController);
    service = module.get<SurveyTemplateService>(SurveyTemplateService);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("create", () => {
    it("should create a survey template", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyTemplateService.create.mockResolvedValue(result);

      expect(await controller.create(createDto)).toEqual(result);
      expect(mockSurveyTemplateService.create).toHaveBeenCalledWith(createDto);
    });
  });

  describe("findAll", () => {
    it("should return all survey templates", async () => {
      const result = [{ _id: "1", ...createDto }];
      mockSurveyTemplateService.findAll.mockResolvedValue(result);

      expect(await controller.findAll()).toEqual(result);
      expect(mockSurveyTemplateService.findAll).toHaveBeenCalled();
    });
  });

  describe("findOne", () => {
    it("should return a survey template by id", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyTemplateService.findOne.mockResolvedValue(result);

      expect(await controller.findOne("1")).toEqual(result);
      expect(mockSurveyTemplateService.findOne).toHaveBeenCalledWith("1");
    });
  });

  describe("update", () => {
    it("should update a survey template", async () => {
      const result = { _id: "1", ...updateDto };
      mockSurveyTemplateService.update.mockResolvedValue(result);

      expect(await controller.update("1", updateDto)).toEqual(result);
      expect(mockSurveyTemplateService.update).toHaveBeenCalledWith(
        "1",
        updateDto,
      );
    });
  });

  describe("remove", () => {
    it("should remove a survey template", async () => {
      const result = { _id: "1", ...createDto };
      mockSurveyTemplateService.remove.mockResolvedValue(result);

      expect(await controller.remove("1")).toEqual(result);
      expect(mockSurveyTemplateService.remove).toHaveBeenCalledWith("1");
    });
  });
});
