import { Injectable } from "@nestjs/common";
import { CreateSurveyResponseDto } from "./dto/create-survey_response.dto";
import { UpdateSurveyResponseDto } from "./dto/update-survey_response.dto";
import { InjectModel } from "@nestjs/mongoose";
import { SurveyResponse } from "./entities/survey_response.entity";
import { Model } from "mongoose";

@Injectable()
export class SurveyResponseService {
  constructor(
    @InjectModel(SurveyResponse.name)
    private surveyResponseModel: Model<SurveyResponse>,
  ) {}

  async create(createSurveyResponseDto: CreateSurveyResponseDto) {
    try {
      const surveyResponse = await this.surveyResponseModel.create(
        createSurveyResponseDto,
      );
      surveyResponse.save();
    } catch (error) {
      throw new Error("Error Submitting Survey Response");
    }
  }

  async findAll() {
    try {
      const surveyResponses = await this.surveyResponseModel
        .find({})
        .sort({ createdAt: -1 });
      if (surveyResponses.length == 0) {
        return {
          message: "No Survey Responses Found",
        };
      }
      return {
        message: "Survey Responses Fetched Successfully",
        data: surveyResponses,
      };
    } catch (error) {
      throw new Error("Error Fetching Survey Responses " + error.message);
    }
  }

  async findOne(id: string) {
    try {
      const survey = await this.surveyResponseModel.findOne({ _id: id });
      if (!survey) {
        return { success: false, message: "Survey response not found" };
      }
      return {
        success: true,
        message: "Survey response fetched successfully",
        data: survey,
      };
    } catch (error) {
      throw new Error(`Failed to find survey with the survey id ${id}`);
    }
  }

  async findResponsesByUserId(userId: string) {
    try {
      const responses = await this.surveyResponseModel
        .find({ user: userId })
        .sort({ createdAt: -1 })
        .exec();
      if (responses.length > 0) {
        return {
          success: true,
          data: responses,
        };
      }
      return {
        success: true,
        data: [],
        message: "No survey responses found for this user.",
      };
    } catch (error) {
      throw new Error(
        "Error fetching survey responses for user: " + error.message,
      );
    }
  }

  async findResponsesBySurveyId(surveyId: string) {
    try {
      const surveyResponses = await this.surveyResponseModel
        .find({ survey: surveyId })
        .sort({ createdAt: -1 })
        .populate("survey", "title description")
        .populate({
          path: "user",
          select: "username email",
          options: { strictPopulate: false }, // if user is not available ( in case of anonymity )
        })
        .exec();

      if (!surveyResponses || surveyResponses.length === 0) {
        return { message: "No responses found for this survey", data: [] };
      }

      return {
        message: "Survey responses fetched successfully",
        data: surveyResponses,
      };
    } catch (error) {
      console.error("Error fetching survey responses:", error);
      throw new Error("Failed to fetch survey responses");
    }
  }

  async getUserSurveyResponse(surveyId: string, userId: string) {
    try {
      const response = await this.surveyResponseModel
        .findOne({ survey: surveyId, user: userId })
        .sort({ createdAt: -1 })
        .populate("survey", "title description")
        .populate({
          path: "user",
          select: "username email",
          options: { strictPopulate: false }, // in case user is anonymity
        })
        .exec();

      if (!response) {
        return {
          success: false,
          message: "No response found for this user and survey.",
        };
      }

      return { success: true, data: response };
    } catch (error) {
      throw new Error(
        `No Response Found For This UserID: ${userId} And The Survey: ${surveyId}`,
      );
    }
  }

  async getSurveyResponsesFromSurveyOrUser(userId?: string, surveyId?: string) {
    try {
      if (userId && surveyId) {
        const response = await this.surveyResponseModel
          .findOne({ survey: surveyId, user: userId })
          .sort({ createdAt: -1 })
          .populate("survey", "title description")
          .populate({
            path: "user",
            select: "username email",
            options: { strictPopulate: false },
          })
          .exec();

        return {
          success: true,
          data: response ? [response] : [],
          message: response
            ? "Response found for this user and survey."
            : "No response found for this user and survey.",
        };
      } else if (userId) {
        const responses = await this.surveyResponseModel
          .find({ user: userId })
          .sort({ createdAt: -1 })
          .populate("user", "name email")
          .populate("survey", "title description startDate endDate")
          .exec();

        return {
          success: true,
          data: responses || [],
          message:
            responses.length > 0
              ? "Responses found for this user."
              : "No responses found for this user.",
        };
      } else if (surveyId) {
        const responses = await this.surveyResponseModel
          .find({ survey: surveyId })
          .sort({ createdAt: -1 })
          .populate("user", "name email")
          .populate("survey", "title description startDate endDate")
          .exec();

        return {
          success: true,
          data: responses || [],
          message:
            responses.length > 0
              ? "Responses found for this survey."
              : "No responses found for this survey.",
        };
      } else {
        const allResponses = await this.surveyResponseModel
          .find({})
          .sort({ createdAt: -1 })
          .populate("user", "name email")
          .populate("survey", "title description startDate endDate")
          .exec();

        return {
          success: true,
          data: allResponses || [],
          message:
            allResponses.length > 0
              ? "All survey responses fetched."
              : "No responses found.",
        };
      }
    } catch (error) {
      throw new Error(
        `Failed to fetch responses for userId: ${userId}, surveyId: ${surveyId}. Details: ${error.message}`,
      );
    }
  }
}
