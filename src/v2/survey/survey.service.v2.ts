import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UpsertSurveyDto } from './dto/survey.dto.v2';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { SurveyRepositoryV2 } from './survey.repository.v2';
import {
  SurveyDocumentV2,
  SurveySubmissionDocumentV2,
  SurveySubmissionV2,
  SurveyV2,
} from './schemas';
import { FilterQuery, Types } from 'mongoose';
import {
  IMongoDateFilter,
  ISurveyAnswer,
  ISurveyLean,
  ISurveyProgress,
  ISurveyReportFilters,
} from './interfaces/survey.interface.v2';
import { ResponseFilterDto, SurveyFilterDto } from './dto/survey-filter.dto.v2';
import { SubmissionDto } from './dto/survey-submission.dto.v2';
import { MasterConfigServiceV2 } from '../master-config';

@Injectable()
export class SurveyServiceV2 {
  constructor(
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly repository: SurveyRepositoryV2,
    private readonly masterConfigService: MasterConfigServiceV2,
  ) {}

  async upsert(dto: UpsertSurveyDto, userId: string, organizationId: string | null) {
    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);

    if (start >= end) {
      throw new BadRequestException('Start time must be before end time.');
    }

    let finalAssigneeIds = dto.assignee.value;

    if (dto.assignee.type !== 'individual') {
      const resolvedIds = await this.repository.resolveAssigneeIds(
        dto.assignee.type,
        dto.assignee.value,
      );

      if (resolvedIds.length === 0) {
        throw new BadRequestException(`No users found for the selected ${dto.assignee.type}(s).`);
      }

      finalAssigneeIds = resolvedIds;
    }

    const payload = {
      ...dto,
      assignee: {
        ...dto.assignee,
        value: finalAssigneeIds,
      },
    };

    return this.repository.upsert(payload, userId, organizationId);
  }

  async getTemplateDropdown(organizationId: string | null) {
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;
    return this.repository.findTemplates(organizationIdObj);
  }

  async findAll(organizationId: string | null, filters: SurveyFilterDto) {
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;
    return this.repository.findAllSurveys(organizationIdObj, filters);
  }

  async toggleStatus(id: string): Promise<SurveyDocumentV2> {
    const survey = await this.repository.findById(id);

    if (!survey) {
      throw new NotFoundException('Survey not found');
    }

    if (survey.status === 'template') {
      throw new BadRequestException(`Cannot toggle status for a ${survey.status}.`);
    }

    const newStatus = survey.status === 'published' ? 'inactive' : 'published';

    const updatedSurvey = await this.repository.updateStatus(id, newStatus);

    if (!updatedSurvey) {
      throw new NotFoundException('Survey update failed');
    }

    return updatedSurvey;
  }

  async duplicate(id: string, newTitle: string, userId: string): Promise<SurveyDocumentV2> {
    const original = (await this.repository.findRawById(id)) as ISurveyLean | null;

    if (!original) {
      throw new NotFoundException('Source survey not found');
    }

    if (original.status !== 'template') {
      throw new BadRequestException('Only surveys marked as "template" can be duplicated.');
    }

    const {
      _id,
      __v,
      createdBy: _createdBy,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      ...rest
    } = original;

    const duplicateData: Partial<SurveyV2> = {
      ...rest,
      title: newTitle,
      createdBy: new Types.ObjectId(userId),
    };

    try {
      return await this.repository.create(duplicateData);
    } catch (error) {
      const mongoError = error as { code?: number };
      if (mongoError.code === 11000) {
        throw new BadRequestException(`A survey with the title "${newTitle}" already exists.`);
      }
      throw error;
    }
  }

  async saveProgress(
    userId: string,
    surveyId: string,
    progressData: SubmissionDto,
    organizationId?: string | null,
  ) {
    const cacheKey = `survey_progress:${surveyId}:${userId}`;

    const [inProgressStatusId, completedStatusId, cachedData] = await Promise.all([
      this.masterConfigService.getFilterIdByCode('in_progress', 'survey_status', organizationId),
      this.masterConfigService.getFilterIdByCode('completed', 'survey_status', organizationId),
      this.cacheManager.get<ISurveyProgress & { lastDbUpdate?: Date }>(cacheKey),
    ]);

    if (!inProgressStatusId) {
      throw new Error('Required MasterConfig "in_progress" status not found');
    }

    const existingDoc = !cachedData
      ? await this.repository.findResponseByKeys(surveyId, userId)
      : null;

    const currentStatus = cachedData?.status || existingDoc?.status;
    if (currentStatus?.toString() === completedStatusId?.toString()) {
      throw new ConflictException('Cannot update progress on a completed survey.');
    }

    const startTime = cachedData?.startTime || existingDoc?.startTime || new Date();
    const lastDbUpdate = cachedData?.lastDbUpdate ? new Date(cachedData.lastDbUpdate) : null;
    const now = new Date();

    const formattedAnswers: ISurveyAnswer[] = progressData.answers.map((ans) => ({
      questionId: new Types.ObjectId(ans.questionId),
      value: ans.value,
      numericValue: ans.numericValue,
      BooleanValue: ans.BooleanValue,
      dateValue: ans.dateValue ? new Date(ans.dateValue) : undefined,
      selectedOptionLabel: ans.selectedOptionLabel,
    }));

    const dataToStore: ISurveyProgress & { lastDbUpdate?: Date } = {
      surveyId: new Types.ObjectId(surveyId),
      userId: new Types.ObjectId(userId),
      status: inProgressStatusId,
      startTime: new Date(startTime),
      updatedAt: now,
      answers: formattedAnswers,
      lastDbUpdate: lastDbUpdate || now,
    };

    const tenMinutesInMs = 10 * 60 * 1000;
    const shouldSyncToDb =
      !lastDbUpdate || now.getTime() - lastDbUpdate.getTime() >= tenMinutesInMs;

    if (shouldSyncToDb) {
      dataToStore.lastDbUpdate = now;

      await Promise.all([
        this.cacheManager.set(cacheKey, dataToStore, 86400000),
        this.repository.upsertProgress(surveyId, userId, dataToStore),
      ]);
      return {
        message: 'Progress synchronized to DB and Cache',
        status: 'in-progress',
      };
    } else {
      await this.cacheManager.set(cacheKey, dataToStore, 86400000);
      return {
        message: 'Progress saved to Cache (DB sync throttled)',
        status: 'in-progress',
      };
    }
  }

  async saveAndExit(
    userId: string,
    surveyId: string,
    progressData: SubmissionDto,
    organizationId?: string | null,
  ) {
    const cacheKey = `survey_progress:${surveyId}:${userId}`;

    const [inProgressStatusId, completedStatusId, cachedData] = await Promise.all([
      this.masterConfigService.getFilterIdByCode('in_progress', 'survey_status', organizationId),
      this.masterConfigService.getFilterIdByCode('completed', 'survey_status', organizationId),
      this.cacheManager.get<ISurveyProgress>(cacheKey),
    ]);

    if (!inProgressStatusId) {
      throw new Error('Required MasterConfig "in_progress" status not found');
    }

    const existingDoc = await this.repository.findResponseByKeys(surveyId, userId);

    if (existingDoc?.status?.toString() === completedStatusId?.toString()) {
      throw new ConflictException('Cannot update progress on a completed survey.');
    }

    const startTime = cachedData?.startTime || existingDoc?.startTime || new Date();

    const formattedAnswers: ISurveyAnswer[] = progressData.answers.map((ans) => ({
      questionId: new Types.ObjectId(ans.questionId),
      value: ans.value,
      numericValue: ans.numericValue,
      BooleanValue: ans.BooleanValue,
      dateValue: ans.dateValue ? new Date(ans.dateValue) : undefined,
      selectedOptionLabel: ans.selectedOptionLabel,
    }));

    const dataToStore: ISurveyProgress = {
      surveyId: new Types.ObjectId(surveyId),
      userId: new Types.ObjectId(userId),
      status: inProgressStatusId,
      startTime: new Date(startTime),
      updatedAt: new Date(),
      answers: formattedAnswers,
    };

    // 5. Dual-write: Ensure DB is updated immediately on "Exit"
    await Promise.all([
      this.cacheManager.set(cacheKey, dataToStore, 86400000), // 24h TTL
      this.repository.upsertProgress(surveyId, userId, dataToStore),
    ]);

    return {
      message: 'Progress saved and synchronized successfully',
      status: 'in-progress',
    };
  }

  async submit(
    userId: string,
    surveyId: string,
    dto: SubmissionDto,
    organizationId?: string | null,
  ): Promise<SurveySubmissionDocumentV2> {
    const cacheKey = `survey_progress:${surveyId}:${userId}`;

    const [survey, completedStatusId, cachedProgress] = await Promise.all([
      this.repository.findById(surveyId),
      this.masterConfigService.getFilterIdByCode('completed', 'survey_status', organizationId),
      this.cacheManager.get<ISurveyProgress>(cacheKey),
    ]);

    if (!completedStatusId) {
      throw new Error('Required MasterConfig "completed" status not found');
    }

    if (!survey || survey.status !== 'published') {
      throw new BadRequestException('Survey is not currently open for responses');
    }

    const now = new Date();
    if (now < new Date(survey.startTime)) throw new BadRequestException('Survey has not started.');
    if (now > new Date(survey.endTime)) throw new BadRequestException('Deadline passed.');

    const existing = await this.repository.findResponseByUser(surveyId, userId);
    if (existing && existing.status.toString() === completedStatusId?.toString()) {
      throw new ConflictException('You have already submitted this survey.');
    }

    const requiredIds = survey.questions.filter((q) => q.isRequired).map((q) => q._id.toString());
    const answeredIds = dto.answers.map((a) => a.questionId.toString());
    const missing = requiredIds.filter((id) => !answeredIds.includes(id));

    if (missing.length > 0) {
      throw new BadRequestException(`Missing ${missing.length} required questions.`);
    }

    const formattedAnswers = dto.answers.map((ans) => ({
      questionId: new Types.ObjectId(ans.questionId),
      value: ans.value,
      numericValue: ans.numericValue,
      BooleanValue: ans.BooleanValue,
      dateValue: ans.dateValue ? new Date(ans.dateValue) : undefined,
      selectedOptionLabel: ans.selectedOptionLabel,
    }));

    const submissionData: Partial<SurveySubmissionV2> = {
      status: completedStatusId,
      answers: formattedAnswers,
      submittedAt: now,
      endTime: now,
      startTime: cachedProgress?.startTime || existing?.startTime || now,
    };

    const result = await this.repository.updateToCompleted(surveyId, userId, submissionData);

    await this.cacheManager.del(cacheKey);

    return result;
  }

  async getSurveyManagementStats(organizationId: string | null) {
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;
    return this.repository.getSurveyManagementStats(organizationIdObj);
  }

  async getResponsesStats(organizationId: string | null) {
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;
    return this.repository.getResponsesStats(organizationIdObj);
  }

  async getInsightStats(surveyId: string, organizationId?: string | null) {
    return this.repository.getInsightStats(surveyId, organizationId);
  }

  async getUserSurveyStats(userId: string, organizationId?: string | null) {
    return this.repository.getUserSurveyStats(userId, organizationId);
  }

  async findById(id: string) {
    return this.repository.findById(id);
  }

  async findUserSurveys(surveyId: string, status?: string, organizationId?: string | null) {
    return this.repository.findUserSurveys(surveyId, status, organizationId);
  }

  async delete(surveyId: string) {
    const [deletedSurvey] = await this.repository.deleteSurveyAndResponses(surveyId);

    if (!deletedSurvey) {
      throw new NotFoundException(`Survey with ID ${surveyId} not found`);
    }

    return {
      message: 'Survey and all associated responses deleted successfully',
      deletedSurveyId: surveyId,
    };
  }

  async findAllResponses(organizationId: string | null, filters: ResponseFilterDto) {
    const { search, status, page = 1, limit = 10 } = filters;
    const skip = (page - 1) * limit;

    const today = new Date();
    today.setUTCHours(23, 59, 59, 999);

    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    const query: FilterQuery<SurveyDocumentV2> = {
      startTime: { $lte: today },
      status: 'published',
    };

    if (search) {
      query.title = { $regex: search, $options: 'i' };
    }

    if (organizationIdObj) {
      query.organizationId = organizationIdObj;
    }

    const [completedId, inProgressId] = await Promise.all([
      this.masterConfigService.getFilterIdByCode('completed', 'survey_status', organizationId),
      this.masterConfigService.getFilterIdByCode('in_progress', 'survey_status', organizationId),
    ]);

    if (!completedId || !inProgressId) {
      throw new Error('Required survey status IDs are missing in MasterConfig.');
    }

    const result = await this.repository.findAllWithAggregatedSubmissions(
      query,
      completedId,
      inProgressId,
      skip,
      Number(limit),
      status,
    );

    const total = result[0]?.totalCount[0]?.count || 0;
    const data = result[0]?.paginatedData || [];

    return {
      data,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / limit),
    };
  }

  async getSurveyReport(surveyId: string, filters: ISurveyReportFilters) {
    const { status, fromDate, toDate, page = 1, limit = 10, search } = filters;

    const dateFilter: IMongoDateFilter = {};
    if (fromDate) dateFilter.$gte = new Date(fromDate);
    if (toDate) dateFilter.$lte = new Date(toDate);

    const skip = (page - 1) * limit;

    const result = await this.repository.getDetailedReport(
      surveyId,
      status,
      dateFilter,
      skip,
      Number(limit),
      search,
    );

    const total = result[0]?.totalCount[0]?.count || 0;
    const data = result[0]?.paginatedData || [];

    return {
      data,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / limit),
    };
  }

  async getResponseDetails(responseId: string) {
    const response = await this.repository.findResponseById(responseId);

    if (!response) {
      throw new NotFoundException(`Survey response with ID not found`);
    }

    const statusDisplayName = await this.masterConfigService.getDisplayNameById(
      response.status.toString(),
    );

    return {
      ...response,
      statusLabel: statusDisplayName ?? 'Unknown',
    };
  }

  async getSurveyForSubmission(surveyId: string, userId: string, organizationId?: string | null) {
    const now = new Date();

    const survey = await this.repository.findRawById(surveyId);
    if (!survey) throw new NotFoundException('Survey not found');

    const isAssigned = await this.validateUserAssignment(survey, userId);
    if (!isAssigned) throw new ForbiddenException('You are not assigned to this survey');

    if (now < new Date(survey.startTime)) {
      throw new BadRequestException('This survey has not started yet');
    }
    if (now > new Date(survey.endTime)) {
      throw new BadRequestException('Survey time is over');
    }

    const cacheKey = `survey_progress:${surveyId}:${userId}`;
    let progress = await this.cacheManager.get<ISurveyProgress>(cacheKey);

    if (!progress) {
      const dbSubmission = await this.repository.findResponseByKeys(surveyId, userId);
      if (dbSubmission) {
        const completedStatusId = await this.masterConfigService.getFilterIdByCode(
          'completed',
          'survey_status',
          organizationId,
        );

        if (dbSubmission.status?.toString() === completedStatusId?.toString()) {
          throw new BadRequestException('You have already submitted this survey.');
        }

        progress = {
          userId: new Types.ObjectId(userId),
          surveyId: dbSubmission.surveyId,
          status: dbSubmission.status,
          answers: dbSubmission.answers.map((ans) => ({
            ...ans,
            questionId: ans.questionId,
          })),
          startTime: dbSubmission.startTime,
          updatedAt: dbSubmission.updatedAt,
        };
      }
    }

    return {
      surveyId: surveyId,
      title: survey.title,
      description: survey.description,
      questions: survey.questions,
      answers: progress?.answers || [],
      startTime: survey.startTime,
      endTime: survey.endTime,
      status: progress?.status || '',
    };
  }

  private async validateUserAssignment(survey: SurveyV2, userId: string): Promise<boolean> {
    const assignedUserIds = survey.assignee?.value || [];
    return assignedUserIds.some((id) => String(id) === userId);
  }
}
