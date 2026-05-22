import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { CreateSurveyDto } from "./dto/create-survey.dto";
import { UpdateSurveyDto } from "./dto/update-survey.dto";
import { InjectModel } from "@nestjs/mongoose";
import { Survey } from "./entities/survey.entity";
import { Model, FilterQuery } from "mongoose";
import { QuerySurveyDto, SortOrder } from './dto/query-survey.dto';

@Injectable()
export class SurveyService {
  constructor(@InjectModel(Survey.name) private surveyModel: Model<Survey>) {}

  async create(createSurveyDto: CreateSurveyDto) {
    try {
      const { id, userIds, ...restOfData } = createSurveyDto;
    
      const surveyData = {
        ...restOfData,
        assignedTo: userIds 
      };
    
      if (id) {
        const result = await this.surveyModel.findOneAndUpdate(
          { _id: id },
          { $set: surveyData },
          { new: true }
        );
        
        if (!result) {
          throw new Error('Survey not found');
        }
      
        return { message: 'Survey Updated Successfully', data: result };
      } else {
        const survey = await this.surveyModel.create(surveyData);
        return { message: 'Survey Created Successfully', data: survey.toObject  () };
      }
    } catch (error) {
      throw new HttpException(
        `Failed while upserting survey: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  async findAll() {
    try {
      return await this.surveyModel
        .find()
        .sort({ createdAt: -1 })
        .lean()
        .exec();
    } catch (error) {
      throw new Error(`Failed to find surveys: ${error.message}`);
    }
  }

  async findByStatus(status: string) {
    try {
      const surveys = await this.surveyModel
        .find({ status })
        .sort({ createdAt: -1 })
        .lean()
        .exec();
      return surveys;
    } catch (error) {
      throw new Error(`Error finding surveys with status ${status}`);
    }
  }

  async findMySurvey(userId: string) {
    try {
      const surveys = await this.surveyModel
        .find({
          assignedTo: { $in: [userId] }, 
          status: 'published',
        })
        .sort({ createdAt: -1 })
        .lean()
        .exec();

      return {
        message: "My Assigned Surveys Fetched Successfully",
        data: surveys,
      };
    } catch (error) {
      console.error("Error fetching user surveys:", error);
      throw new Error(`Error finding the users surveys`);
    }
  }

  async findOne(id: string) {
    try {
      const survey = await this.surveyModel.findById({ _id: id });
      return {
        message: "Survey Fetched Successfully For SurveyID",
        data: survey,
      };
    } catch (error) {
      console.error("Error fetching survey:", error);
      throw new Error(`Failed to find survey with the survey id ${id}`);
    }
  }

  async update(id: string, updateSurveyDto: UpdateSurveyDto) {
    try {
      const survey = await this.surveyModel.findByIdAndUpdate(
        id,
        updateSurveyDto,
        { new: true },
      );
      if (!survey) {
        throw new Error(`Failed to update survey with id ${id}`);
      }
      return {
        message: "Survey Updated Successfully",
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
      const survey = await this.surveyModel.findByIdAndDelete(id);
      if (!survey) {
        throw new Error(`Failed to remove survey with id ${id}`);
      }
      return {
        message: "Survey Removed Successfully",
        data: survey,
      };
    } catch (error) {
      throw new Error(
        `Failed to remove survey with id ${id}: ${error.message}`,
      );
    }
  }

  async findAllWithPagination(queryDto: QuerySurveyDto) {
    try {
      const {
        page = 1,
        limit = 10,
        search,
        status,
        fromDate,
        toDate,
        sortBy = 'createdAt',
        sortOrder = SortOrder.DESC,
      } = queryDto;

      const skip = (page - 1) * limit;
      const filter: FilterQuery<Survey> = {};

      // Search filter (title or description)
      if (search) {
        filter.$or = [
          { title: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } },
        ];
      }

      // Status filter
      if (status) {
        filter.status = status;
      }

      // Date range filter
      if (fromDate || toDate) {
        filter.startDate = {};
        if (fromDate) {
          filter.startDate.$gte = new Date(fromDate);
        }
        if (toDate) {
          filter.startDate.$lte = new Date(toDate);
        }
      }

      // Build sort object
      const sort: Record<string, 1 | -1> = {
        [sortBy]: sortOrder === SortOrder.ASC ? 1 : -1,
      };

      const [data, total] = await Promise.all([
        this.surveyModel
          .find(filter)
          .sort(sort)
          .skip(skip)
          .limit(limit)
          .lean()
          .exec(),
        this.surveyModel.countDocuments(filter),
      ]);

      return {
        success: true,
        message: 'Surveys fetched successfully',
        data,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      throw new HttpException(
        `Failed to fetch surveys: ${error.message}`,
        HttpStatus.BAD_REQUEST
      );
    }
  }

  async toggleActive(id: string) {
    try {
      const survey = await this.surveyModel.findById(id);
      if (!survey) {
        throw new HttpException(
          `Survey with id ${id} not found`,
          HttpStatus.NOT_FOUND
        );
      }

      survey.isActive = !survey.isActive;
      await survey.save();

      return {
        message: `Survey ${survey.isActive ? 'activated' : 'deactivated'} successfully`,
        data: survey.toObject(),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        `Failed to toggle survey status: ${error.message}`,
        HttpStatus.BAD_REQUEST
      );
    }
  }

  async getStats() {
    try {
      const [total, active, draft, published] = await Promise.all([
        this.surveyModel.countDocuments(),
        this.surveyModel.countDocuments({ isActive: true }),
        this.surveyModel.countDocuments({ status: 'draft' }),
        this.surveyModel.countDocuments({ status: 'published' }),
      ]);

      return {
        success: true,
        data: {
          total,
          active,
          draft,
          published,
        },
      };
    } catch (error) {
      throw new HttpException(
        `Failed to fetch survey stats: ${error.message}`,
        HttpStatus.BAD_REQUEST
      );
    }
  }
}
