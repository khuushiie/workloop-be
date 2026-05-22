import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { SurveyDocumentV2, SurveyV2 } from './schemas/survey.schema.v2';
import { SurveyResponseDto, UpsertSurveyDto } from './dto/survey.dto.v2';
import { SurveyStatsResponseDto } from './dto/survey-stats.dto.v2';
import { SurveyFilterDto } from './dto/survey-filter.dto.v2';
import { SurveySubmissionDocumentV2, SurveySubmissionV2 } from './schemas';
import { UserDocumentV2, UserV2 } from '../users';
import { IMongoDateFilter, ISurvey, ISurveyProgress } from './interfaces/survey.interface.v2';
import { MasterConfigServiceV2 } from '../master-config';

@Injectable()
export class SurveyRepositoryV2 {
  constructor(
    @InjectModel(SurveyV2.name)
    private readonly surveyModel: Model<SurveyDocumentV2>,
    @InjectModel(SurveySubmissionV2.name)
    private readonly submissionModel: Model<SurveySubmissionDocumentV2>,
    @InjectModel(UserV2.name)
    private readonly userModel: Model<UserDocumentV2>,
    private readonly masterConfigService: MasterConfigServiceV2,
  ) {}

  async upsert(
    dto: UpsertSurveyDto,
    userId: string,
    organizationId: string | null,
  ): Promise<SurveyDocumentV2> {
    const { id, assignee, title, ...data } = dto;
    const userObjectId = new Types.ObjectId(userId);
    const organizationIdObj = organizationId ? new Types.ObjectId(organizationId) : null;

    if (title) {
      const isDuplicate = await this.isDuplicateTitle(title, id);
      if (isDuplicate) {
        throw new BadRequestException(`A survey with title already exists.`);
      }
    }

    const assigneePayload = {
      type: assignee.type,
      value: assignee.value.map((val) => new Types.ObjectId(val)),
    };

    if (id) {
      const updatedDoc = await this.surveyModel
        .findOneAndUpdate(
          { _id: new Types.ObjectId(id), organizationId: organizationIdObj },
          {
            $set: {
              title,
              ...data,
              assignee: assigneePayload,
              updatedBy: userObjectId,
            },
          },
          { new: true, runValidators: true },
        )
        .exec();

      if (!updatedDoc) throw new NotFoundException('Survey not found');
      return updatedDoc;
    }

    const newSurvey = new this.surveyModel({
      title,
      ...data,
      assignee: assigneePayload,
      createdBy: userObjectId,
      updatedBy: userObjectId,
      organizationId: organizationIdObj,
    });

    return newSurvey.save();
  }

  async isDuplicateTitle(title: string, excludeId?: string): Promise<boolean> {
    const query: FilterQuery<SurveyDocumentV2> = {
      title: { $regex: new RegExp(`^${title}$`, 'i') },
      status: { $ne: 'inactive' },
    };

    if (excludeId) {
      query._id = { $ne: new Types.ObjectId(excludeId) };
    }

    const existing = await this.surveyModel.findOne(query).lean().exec();
    return !!existing;
  }

  async findTemplates(organizationId: Types.ObjectId | null) {
    const matchQuery: FilterQuery<SurveyDocumentV2> = {};

    if (organizationId) {
      matchQuery.organizationId = organizationId;
    }

    return this.surveyModel
      .find({ status: 'template', ...matchQuery })
      .select('title _id')
      .sort({ title: 1 })
      .lean()
      .exec();
  }

  async findById(id: string): Promise<ISurvey | null> {
    const pipeline = [
      {
        $match: { _id: new Types.ObjectId(id) },
      },
      {
        $lookup: {
          from: 'users_profiles_v2',
          localField: 'createdBy',
          foreignField: 'userId',
          as: 'profile',
        },
      },
      {
        $unwind: {
          path: '$profile',
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          _id: 1,
          title: 1,
          description: 1,
          questions: 1,
          startTime: 1,
          endTime: 1,
          status: 1,
          assignee: 1,
          createdBy: {
            $trim: {
              input: {
                $concat: ['$profile.firstName', ' ', '$profile.lastName'],
              },
            },
          },
        },
      },
    ];

    const result = await this.surveyModel.aggregate<ISurvey>(pipeline).exec();
    const survey = result[0];
    return survey ? survey : null;
  }

  async updateStatus(id: string, newStatus: string): Promise<SurveyDocumentV2 | null> {
    return this.surveyModel
      .findByIdAndUpdate(
        id,
        { $set: { status: newStatus } },
        {
          new: true,
          runValidators: true,
        },
      )
      .exec();
  }

  async getSurveyManagementStats(
    organizationId: Types.ObjectId | null,
  ): Promise<SurveyStatsResponseDto> {
    const matchQuery: FilterQuery<SurveyDocumentV2> = {};

    if (organizationId) {
      matchQuery.organizationId = organizationId;
    }

    const stats = await this.surveyModel.aggregate([
      {
        $match: matchQuery,
      },
      {
        $facet: {
          countsByStatus: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
      {
        $project: {
          published: {
            $let: {
              vars: {
                item: {
                  $filter: {
                    input: '$countsByStatus',
                    as: 's',
                    cond: { $eq: ['$$s._id', 'published'] },
                  },
                },
              },
              in: { $ifNull: [{ $arrayElemAt: ['$$item.count', 0] }, 0] },
            },
          },
          templates: {
            $let: {
              vars: {
                item: {
                  $filter: {
                    input: '$countsByStatus',
                    as: 's',
                    cond: { $eq: ['$$s._id', 'template'] },
                  },
                },
              },
              in: { $ifNull: [{ $arrayElemAt: ['$$item.count', 0] }, 0] },
            },
          },
          drafts: {
            $let: {
              vars: {
                item: {
                  $filter: {
                    input: '$countsByStatus',
                    as: 's',
                    cond: { $eq: ['$$s._id', 'draft'] },
                  },
                },
              },
              in: { $ifNull: [{ $arrayElemAt: ['$$item.count', 0] }, 0] },
            },
          },
        },
      },
      {
        $project: {
          published: 1,
          templates: 1,
          drafts: 1,
          totalSurveys: { $add: ['$published', '$templates', '$drafts'] },
        },
      },
    ]);

    return stats[0] || { totalSurveys: 0, published: 0, templates: 0, drafts: 0 };
  }

  async findRawById(id: string): Promise<SurveyV2 | null> {
    return this.surveyModel.findById(id).lean().exec();
  }

  async create(data: Partial<SurveyV2>): Promise<SurveyDocumentV2> {
    const newSurvey = new this.surveyModel(data);
    return newSurvey.save();
  }

  async findAllSurveys(
    organizationId: Types.ObjectId | null,
    filters: SurveyFilterDto,
  ): Promise<{ data: SurveyResponseDto[]; total: number }> {
    const { search, status, fromDate, toDate, page = 1, limit = 10, sortBy, sortOrder } = filters;

    const pipeline: PipelineStage[] = [];

    const matchQuery: FilterQuery<SurveyDocumentV2> = {};
    if (search) matchQuery.title = { $regex: search, $options: 'i' };
    if (organizationId) matchQuery.organizationId = organizationId;
    if (status) matchQuery.status = status;
    if (fromDate || toDate) {
      matchQuery.createdAt = {};
      if (fromDate) matchQuery.createdAt.$gte = new Date(fromDate);
      if (toDate) matchQuery.createdAt.$lte = new Date(toDate);
    }

    pipeline.push({ $match: matchQuery });

    pipeline.push(
      {
        $lookup: {
          from: 'users_profiles_v2', // Match your actual collection name
          localField: 'createdBy',
          foreignField: 'userId',
          as: 'profile',
        },
      },
      { $unwind: { path: '$profile', preserveNullAndEmptyArrays: true } },
    );

    const sortField = sortBy || 'createdAt';
    const direction = sortOrder === 'asc' ? 1 : -1;
    pipeline.push({ $sort: { [sortField]: direction } });

    pipeline.push({
      $facet: {
        metadata: [{ $count: 'total' }],
        data: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              _id: 1,
              title: 1,
              description: 1,
              questions: 1,
              status: 1,
              startTime: 1,
              endTime: 1,
              createdAt: 1,
              createdBy: {
                $trim: {
                  input: {
                    $concat: ['$profile.firstName', ' ', '$profile.lastName'],
                  },
                },
              },
            },
          },
        ],
      },
    });

    const result = await this.surveyModel.aggregate(pipeline).exec();

    const data = result[0]?.data || [];
    const total = result[0]?.metadata[0]?.total || 0;

    return { data, total };
  }

  async updateToCompleted(
    surveyId: string,
    userId: string,
    data: Partial<SurveySubmissionV2>,
  ): Promise<SurveySubmissionDocumentV2> {
    return this.submissionModel
      .findOneAndUpdate(
        {
          surveyId: new Types.ObjectId(surveyId),
          userId: new Types.ObjectId(userId),
        },
        {
          $set: data,
        },
        {
          new: true,
          upsert: true,
          runValidators: true,
        },
      )
      .exec();
  }

  async findResponseByUser(
    surveyId: string,
    userId: string,
  ): Promise<SurveySubmissionDocumentV2 | null> {
    return this.submissionModel
      .findOne({
        surveyId: new Types.ObjectId(surveyId),
        userId: new Types.ObjectId(userId),
      })
      .exec();
  }

  async resolveAssigneeIds(type: string, values: string[]): Promise<string[]> {
    const filterMap: Record<string, string> = {
      department: 'department',
      designation: 'designation',
      role: 'role',
    };

    const field = filterMap[type];
    if (!field) return [];

    const users = await this.userModel.find({ [field]: { $in: values } }, { _id: 1 }).lean();

    return users.map((user) => user._id.toString());
  }

  async upsertProgress(
    surveyId: string,
    userId: string,
    data: Partial<SurveySubmissionV2> | ISurveyProgress,
  ) {
    return this.submissionModel.findOneAndUpdate(
      {
        surveyId: new Types.ObjectId(surveyId),
        userId: new Types.ObjectId(userId),
      },
      {
        $set: { ...data },
      },
      { upsert: true, new: true },
    );
  }

  async deleteSurveyAndResponses(surveyId: string) {
    const sId = new Types.ObjectId(surveyId);

    return Promise.all([
      this.surveyModel.findByIdAndDelete(sId),
      this.submissionModel.deleteMany({ surveyId: sId }),
    ]);
  }

  async getResponsesStats(organizationId: Types.ObjectId | null) {
    const current = new Date();
    current.toISOString();

    const endToday = new Date();
    endToday.setUTCHours(23, 59, 59, 999);

    const baseFilter: FilterQuery<SurveyDocumentV2> = {
      status: 'published',
    };

    if (organizationId) {
      baseFilter.organizationId = organizationId;
    }

    let completedCount = 0;
    let activeCount = 0;

    const surveys = await this.surveyModel.find({
      ...baseFilter,
      startTime: { $lte: endToday },
    });

    for (const survey of surveys) {
      if (survey.endTime <= current) {
        completedCount++;
      } else {
        activeCount++;
      }
    }

    return {
      totalSurveys: surveys?.length,
      activeSurveys: activeCount,
      completedSurveys: completedCount,
    };
  }

  async getInsightStats(surveyId: string, organizationId?: string | null) {
    const surveyObjectId = new Types.ObjectId(surveyId);

    const survey = await this.surveyModel.findById(surveyObjectId).lean().exec();
    if (!survey) {
      throw new NotFoundException('Survey not found');
    }

    const completedStatusId = await this.masterConfigService.getFilterIdByCode(
      'completed',
      'survey_status',
      organizationId,
    );

    if (!completedStatusId) {
      throw new Error('Required MasterConfig "completed" status not found');
    }

    const inProgressStatusId = await this.masterConfigService.getFilterIdByCode(
      'in_progress',
      'survey_status',
      organizationId,
    );

    if (!inProgressStatusId) {
      throw new Error('Required MasterConfig "in_progress" status not found');
    }

    const assignedUserIds = survey.assignee?.value || [];
    const totalAssigned = assignedUserIds.length;

    const submissions = await this.submissionModel
      .find({
        surveyId: surveyObjectId,
      })
      .select('userId status')
      .lean()
      .exec();

    const completedCount = submissions.filter(
      (s) => s.status.toString() === completedStatusId?.toString(),
    ).length;

    const pendingCount = submissions.filter(
      (s) => s.status.toString() === inProgressStatusId?.toString(),
    ).length;

    const userIdsWithSubmissions = new Set(submissions.map((s) => s?.userId?.toString() ?? ''));
    const notStartedCount = assignedUserIds.filter(
      (userId) => !userIdsWithSubmissions.has(userId?.toString() ?? ''),
    ).length;

    return {
      totalAssigned,
      completed: completedCount,
      pending: pendingCount,
      notStarted: notStartedCount,
    };
  }

  async getUserSurveyStats(userId: string, organizationId?: string | null) {
    const userObjectId = new Types.ObjectId(userId);
    const today = new Date();
    today.setUTCHours(23, 59, 59, 999);
    const current = new Date();

    const completedStatusId = await this.masterConfigService.getFilterIdByCode(
      'completed',
      'survey_status',
      organizationId,
    );

    if (!completedStatusId) {
      throw new Error('Required MasterConfig "completed" status not found');
    }

    const inProgressStatusId = await this.masterConfigService.getFilterIdByCode(
      'in_progress',
      'survey_status',
      organizationId,
    );

    if (!inProgressStatusId) {
      throw new Error('Required MasterConfig "in_progress" status not found');
    }

    const assignedSurveys = await this.surveyModel
      .find({
        status: 'published',
        'assignee.value': userObjectId,
        startTime: { $lte: today },
      })
      .select('_id endTime')
      .lean()
      .exec();

    const assignedSurveyIds = assignedSurveys.map((s) => s._id);

    const userSubmissions = await this.submissionModel
      .find({
        surveyId: { $in: assignedSurveyIds },
        userId: userObjectId,
      })
      .select('surveyId status')
      .lean()
      .exec();

    const surveyEndTimeMap = new Map(
      assignedSurveys.map((s) => [s._id.toString(), new Date(s.endTime)]),
    );

    const completedCount = userSubmissions.filter(
      (s) => s.status.toString() === completedStatusId.toString(),
    ).length;

    const inProgressCount = userSubmissions.filter((s) => {
      const statusMatch = s.status.toString() === inProgressStatusId.toString();
      const surveyEndTime = surveyEndTimeMap.get(s.surveyId.toString());

      const isNotExpired = surveyEndTime && surveyEndTime >= current;

      return statusMatch && isNotExpired;
    }).length;

    const submittedSurveyIds = new Set(userSubmissions.map((s) => s.surveyId.toString()));

    const pendingCount = assignedSurveys.filter((survey) => {
      const isSubmitted = submittedSurveyIds.has(survey._id.toString());
      const isNotExpired = new Date(survey.endTime) >= current;

      return !isSubmitted && isNotExpired;
    }).length;

    return {
      totalAssigned: assignedSurveyIds.length,
      completed: completedCount,
      inProgress: inProgressCount,
      pending: pendingCount,
    };
  }

  async findUserSurveys(userId: string, status?: string, organizationId?: string | null) {
    const userObjectId = new Types.ObjectId(userId);
    const today = new Date();
    today.setUTCHours(23, 59, 59, 999);

    const completedStatusId = await this.masterConfigService.getFilterIdByCode(
      'completed',
      'survey_status',
      organizationId,
    );

    if (!completedStatusId) {
      throw new Error('Required MasterConfig "completed" status not found');
    }

    const completedDisplayName = await this.masterConfigService.getDisplayNameById(
      completedStatusId.toString(),
    );

    const assignedSurveys = await this.surveyModel
      .find({
        status: 'published',
        'assignee.value': userObjectId,
        startTime: { $lte: today },
      })
      .lean()
      .exec();

    const current = new Date();

    const surveyIds = assignedSurveys.map((s) => s._id);

    const userSubmissions = await this.submissionModel
      .find({
        surveyId: { $in: surveyIds },
        userId: userObjectId,
      })
      .lean()
      .exec();

    const surveyList = await Promise.all(
      assignedSurveys.map(async (survey) => {
        const submission = userSubmissions.find(
          (sub) => sub.surveyId.toString() === survey._id.toString(),
        );

        const isPastDue = new Date(survey.endTime) <= current;
        let userStatus = 'Pending';
        if (submission && submission.status) {
          userStatus =
            (await this.masterConfigService.getDisplayNameById(submission.status.toString())) ??
            'Pending';
        }

        if (isPastDue && userStatus !== completedDisplayName) {
          return null;
        }

        return {
          survey_id: survey._id,
          title: survey.title,
          description: survey.description,
          startTime: survey.startTime,
          endTime: survey.endTime,
          totalQuestionNo: survey.questions?.length ?? 0,
          status: userStatus,
          response_id: submission?._id ?? '',
        };
      }),
    );

    let filteredList = surveyList.filter((s): s is NonNullable<typeof s> => s !== null);

    if (status) {
      filteredList = filteredList.filter((s) => s.status === status);
    }

    return filteredList;
  }

  async findAllWithAggregatedSubmissions(
    query: FilterQuery<SurveyDocumentV2>,
    completedId: Types.ObjectId,
    inProgressId: Types.ObjectId,
    skip: number,
    limit: number,
    statusFilter?: string,
  ) {
    const today = new Date();
    today.toISOString();

    return this.surveyModel.aggregate([
      { $match: query },

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'assignee.value',
          foreignField: 'userId',
          as: 'assignedUserProfiles',
        },
      },

      {
        $lookup: {
          from: 'survey_submissions_v2',
          localField: '_id',
          foreignField: 'surveyId',
          as: 'surveySubmissions',
        },
      },

      {
        $project: {
          surveyId: '$_id',
          title: 1,
          description: 1,
          startTime: 1,
          endTime: 1,
          assignedTo: {
            $map: {
              input: '$assignedUserProfiles',
              as: 'p',
              in: {
                $concat: [
                  { $ifNull: ['$$p.firstName', ''] },
                  ' ',
                  { $ifNull: ['$$p.lastName', ''] },
                ],
              },
            },
          },
          surveyLifeCycleStatus: {
            $cond: [{ $lt: ['$endTime', today] }, 'Completed', 'Active'],
          },
          responsesProgress: {
            completed: {
              $size: {
                $filter: {
                  input: '$surveySubmissions',
                  as: 's',
                  cond: { $eq: ['$$s.status', completedId] },
                },
              },
            },
            inProgress: {
              $size: {
                $filter: {
                  input: '$surveySubmissions',
                  as: 's',
                  cond: { $eq: ['$$s.status', inProgressId] },
                },
              },
            },
            pending: {
              $subtract: [
                { $size: { $ifNull: ['$assignee.value', []] } },
                { $size: { $setUnion: ['$surveySubmissions.userId'] } },
              ],
            },
          },
        },
      },
      ...(statusFilter
        ? [
            {
              $match: {
                surveyLifeCycleStatus: {
                  $regex: new RegExp(statusFilter, 'i'),
                },
              },
            },
          ]
        : []),

      {
        $facet: {
          paginatedData: [{ $skip: skip }, { $limit: limit }],
          totalCount: [{ $count: 'count' }],
        },
      },
    ]);
  }

  async findResponseById(responseId: string): Promise<SurveySubmissionDocumentV2 | null> {
    const [result] = await this.submissionModel.aggregate([
      { $match: { _id: new Types.ObjectId(responseId) } },

      {
        $lookup: {
          from: 'surveys_v2',
          localField: 'surveyId',
          foreignField: '_id',
          as: 'survey',
        },
      },
      { $unwind: { path: '$survey', preserveNullAndEmptyArrays: true } },

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'userId',
          foreignField: 'userId',
          as: 'profile',
        },
      },
      { $unwind: { path: '$profile', preserveNullAndEmptyArrays: true } },

      {
        $project: {
          _id: 1,
          submittedAt: 1,
          startTime: 1,
          endTime: 1,
          status: 1,
          surveyTitle: '$survey.title',
          surveyDescription: '$survey.description',
          employeeName: {
            $trim: {
              input: {
                $concat: [
                  { $ifNull: ['$profile.firstName', ''] },
                  ' ',
                  { $ifNull: ['$profile.lastName', ''] },
                ],
              },
            },
          },
          EmpID: '$profile.employeeId',

          answers: {
            $map: {
              input: '$answers',
              as: 'ans',
              in: {
                $mergeObjects: [
                  '$$ans',
                  {
                    questionDetails: {
                      $arrayElemAt: [
                        {
                          $filter: {
                            input: '$survey.questions',
                            cond: { $eq: ['$$this._id', '$$ans.questionId'] },
                          },
                        },
                        0,
                      ],
                    },
                  },
                ],
              },
            },
          },
        },
      },
    ]);

    return result || null;
  }

  async findResponseByKeys(surveyId: string, userId: string) {
    return this.submissionModel
      .findOne({
        surveyId: new Types.ObjectId(surveyId),
        userId: new Types.ObjectId(userId),
      })
      .lean()
      .exec();
  }

  async getDetailedReport(
    surveyId: string,
    statusFilter?: string,
    dateFilter?: IMongoDateFilter,
    skip: number = 0,
    limit: number = 10,
    search?: string,
  ) {
    const sId = new Types.ObjectId(surveyId);

    return this.surveyModel.aggregate([
      { $match: { _id: sId } },
      { $unwind: '$assignee.value' },

      {
        $lookup: {
          from: 'users_v2',
          localField: 'assignee.value',
          foreignField: '_id',
          as: 'userAccount',
        },
      },
      { $unwind: '$userAccount' },

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'assignee.value',
          foreignField: 'userId',
          as: 'employee',
        },
      },
      { $unwind: '$employee' },

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'userAccount.reportingManagerId',
          foreignField: 'userId',
          as: 'reportingManagerProfile',
        },
      },
      {
        $unwind: {
          path: '$reportingManagerProfile',
          preserveNullAndEmptyArrays: true,
        },
      },

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'userAccount.functionalManagerId',
          foreignField: 'userId',
          as: 'functionalManagerProfile',
        },
      },
      {
        $unwind: {
          path: '$functionalManagerProfile',
          preserveNullAndEmptyArrays: true,
        },
      },

      {
        $lookup: {
          from: 'survey_submissions_v2',
          let: { uId: '$assignee.value', sId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [{ $eq: ['$userId', '$$uId'] }, { $eq: ['$surveyId', '$$sId'] }],
                },
              },
            },
          ],
          as: 'submission',
        },
      },
      { $unwind: { path: '$submission', preserveNullAndEmptyArrays: true } },

      {
        $lookup: {
          from: 'master_configs_v2',
          localField: 'submission.status',
          foreignField: '_id',
          as: 'statusInfo',
        },
      },
      { $unwind: { path: '$statusInfo', preserveNullAndEmptyArrays: true } },

      {
        $project: {
          _id: 0,
          userId: '$assignee.value',
          surveyId: '$_id',
          title: '$title',
          employeeName: {
            $ifNull: [
              {
                $concat: [
                  { $ifNull: ['$employee.firstName', ''] },
                  ' ',
                  { $ifNull: ['$employee.lastName', ''] },
                ],
              },
              'N/A',
            ],
          },
          employeeId: '$employee.employeeId',
          reportingManager: {
            $ifNull: [
              {
                $concat: [
                  { $ifNull: ['$reportingManagerProfile.firstName', ''] },
                  ' ',
                  { $ifNull: ['$reportingManagerProfile.lastName', ''] },
                ],
              },
              'N/A',
            ],
          },
          functionalManager: {
            $ifNull: [
              {
                $concat: [
                  { $ifNull: ['$functionalManagerProfile.firstName', ''] },
                  ' ',
                  { $ifNull: ['$functionalManagerProfile.lastName', ''] },
                ],
              },
              'N/A',
            ],
          },
          submittedAt: '$submission.endTime',
          startTime: '$submission.startTime',
          responseId: '$submission._id',
          currentStatus: {
            $cond: [
              { $not: ['$submission'] },
              'pending',
              { $ifNull: [{ $toLower: '$statusInfo.displayName' }, 'N/A'] },
            ],
          },
        },
      },

      {
        $match: {
          ...(statusFilter ? { currentStatus: statusFilter } : {}),
          ...(Object.keys(dateFilter ?? {}).length > 0 ? { submittedAt: dateFilter } : {}),
          ...(search ? { employeeName: { $regex: search, $options: 'i' } } : {}),
        },
      },

      {
        $facet: {
          paginatedData: [{ $skip: skip }, { $limit: limit }],
          totalCount: [{ $count: 'count' }],
        },
      },
    ]);
  }
}
