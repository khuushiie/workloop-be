import { Injectable } from '@nestjs/common';
import { CreateSurveyTemplateDto } from './dto/create-survey_template.dto';
import { UpdateSurveyTemplateDto } from './dto/update-survey_template.dto';
import { InjectModel } from '@nestjs/mongoose';
import { SurveyTemplate } from './entities/survey_template.entity';
import { Model } from 'mongoose';
 
@Injectable()
export class SurveyTemplateService {
  constructor(@InjectModel(SurveyTemplate.name) private surveyTemplateModel: Model<SurveyTemplate>) { };
 
  async create(createSurveyTemplateDto: CreateSurveyTemplateDto) {
    try {
      const survey = await this.surveyTemplateModel.create(
        createSurveyTemplateDto,
      );
      await survey.save();
      return {
        message: "Survey Template Created Successfully",
        data: survey,
      };
    } catch (error) {
      throw new Error(`Failed to create survey template: ${error.message}`);
    }
  }
 
  async findAll() {
    try {
      const templates = await this.surveyTemplateModel.find({}).sort({ createdAt: -1 });
      return {
        success: true,
        message: "Survey Templates Fetched Successfully",
        data: templates
      };
    } catch (error) {
      throw new Error(`Failed to find survey templates: ${error.message}`);
    }
  }
 
  async findOne(id: string) {
    try {
      const survey = await this.surveyTemplateModel.findOne({ _id: id });
      if (!survey) {
        return {
          success: false,
          message: "Survey Template Not Found",
          data: null
        };
      }
      return {
        success: true,
        message: "Survey Template Fetched Successfully",
        data: survey
      };
    } catch (error) {
      throw new Error(
        `Failed to find survey Template with the survey id ${id}`,
      );
    }
  }
 
  async update(id: string, updateSurveyTemplateDto: UpdateSurveyTemplateDto) {
    try {
      const survey = await this.surveyTemplateModel.findByIdAndUpdate(
        id,
        updateSurveyTemplateDto,
        { new: true },
      );
      if (!survey) {
        throw new Error(`Failed to update survey with id ${id}`);
      }
      return {
        message: "Survey Template Updated Successfully",
        data: survey,
      };
    } catch (error) {
      throw new Error(
        `Failed to update survey with id ${id}: ${error.message}`,
      );
    }
  }
 
  async remove(id: string) {
    try {
      const survey = await this.surveyTemplateModel.findByIdAndDelete(id);
      if (!survey) {
        throw new Error(`Failed to remove survey template with id ${id}`);
      }
      return {
        message: "Survey Template Removed Successfully",
        data: survey,
      };
    } catch (error) {
      throw new Error(
        `Failed to remove survey template with id ${id}: ${error.message}`,
      );
    }
  }
}