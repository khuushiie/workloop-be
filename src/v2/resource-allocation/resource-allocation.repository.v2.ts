import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { AnyBulkWriteOperation, FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { BulkWriteResult } from 'mongodb';
import {
  ResourceAllocationDocumentV2,
  ResourceAllocationV2,
} from './schemas/resource-allocation.schema.v2';
import { ProjectDocumentV2, ProjectV2 } from './schemas/project.schema.v2';
import { ProjectFiltersDtoV2, ProjectReportQueryDtoV2 } from './dto/project-filters.dto.v2';
import {
  CreateResourceAllocationDtoV2,
  ResourceAllocationQueryDtoV2,
  UpdateResourceAllocationDtoV2,
} from './dto/resource-allocation.dto.v2';
import { CreateProjectDtoV2, UpdateProjectDtoV2 } from './dto/project.dto.v2';

import {
  AllocationQueryFilter,
  Deadline,
  IResourceAllocation,
  LeanProject,
  ResourceAllocationWithProfile,
} from './interfaces';
import { UserDocumentV2, UserV2 } from '../users/schemas/user.schema.v2';
import { MasterConfigDocumentV2, MasterConfigV2 } from '../master-config';
import { Project } from 'src/resource/schemas/project.schema';

@Injectable()
export class ResourceRepositoryV2 {
  constructor(
    @InjectModel(ResourceAllocationV2.name)
    private resourceModel: Model<ResourceAllocationDocumentV2>,
    @InjectModel(ProjectV2.name)
    private projectModel: Model<ProjectDocumentV2>,
    @InjectModel(UserV2.name)
    private userModel: Model<UserDocumentV2>,
    @InjectModel(MasterConfigV2.name)
    private masterConfigModel: Model<MasterConfigDocumentV2>,
  ) {}

  async upsert(
    updateData: Partial<CreateResourceAllocationDtoV2>,
    organizationId: string,
    id?: Types.ObjectId,
  ): Promise<ResourceAllocationWithProfile | null> {
    const filter: FilterQuery<ResourceAllocationDocumentV2> = id
      ? { _id: id }
      : { _id: new Types.ObjectId() };
    if (Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    updateData = {
      ...updateData,
      ...(updateData.grade ? { grade: new Types.ObjectId(updateData.grade) } : {}),
    };

    const updatedDoc = await this.resourceModel
      .findOneAndUpdate(
        filter,
        { $set: updateData },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
        },
      )
      .exec();

    const matchStage: FilterQuery<ResourceAllocationDocumentV2> = {
      _id: updatedDoc._id,
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      matchStage.organizationId = new Types.ObjectId(organizationId);
    }

    const results = await this.resourceModel
      .aggregate<ResourceAllocationWithProfile>([
        { $match: matchStage },

        {
          $lookup: {
            from: 'user_profiles_v2',
            let: { rUserId: '$userId' },
            pipeline: [
              { $match: { $expr: { $eq: ['$userId', '$$rUserId'] } } },
              { $project: { firstName: 1, lastName: 1, _id: 0 } },
            ],
            as: 'profile',
          },
        },
        { $unwind: { path: '$profile', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: 'projects_v2',
            localField: 'projectId',
            foreignField: '_id',
            as: 'projectId',
          },
        },
        { $unwind: '$projectId' },

        {
          $addFields: {
            userId: {
              _id: '$userId',
              firstName: { $ifNull: ['$profile.firstName', null] },
              lastName: { $ifNull: ['$profile.lastName', null] },
            },
            name: {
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
          },
        },
        { $project: { profile: 0 } },
      ])
      .exec();

    return results[0] || null;
  }

  async bulkUpsert(
    allocations: (UpdateResourceAllocationDtoV2 & {
      organizationId?: Types.ObjectId;
    })[],
    organizationId?: string,
  ): Promise<Partial<BulkWriteResult>> {
    const operations: AnyBulkWriteOperation<ResourceAllocationV2>[] = [];

    for (const item of allocations) {
      const { id, ...updateData } = item;

      if (id && !Types.ObjectId.isValid(id)) {
        throw new BadRequestException(`Invalid Resource ID`);
      }

      const cleanData = {
        ...updateData,
        startDate: new Date(updateData.startDate),
        endDate: new Date(updateData.endDate),
        updatedAt: new Date(),
      };

      if (id) {
        const filter: FilterQuery<ResourceAllocationDocumentV2> = {
          _id: new Types.ObjectId(id),
        };
        if (organizationId && Types.ObjectId.isValid(organizationId)) {
          filter.organizationId = new Types.ObjectId(organizationId);
        }
        operations.push({
          updateOne: {
            filter,
            update: { $set: cleanData },
          },
        });
      } else {
        operations.push({
          insertOne: {
            document: {
              ...cleanData,
              createdAt: new Date(),
              userId: new Types.ObjectId(cleanData.userId),
              projectId: new Types.ObjectId(cleanData.projectId),
              ...(organizationId && Types.ObjectId.isValid(organizationId)
                ? { organizationId: new Types.ObjectId(organizationId) }
                : {}),
            } as ResourceAllocationV2,
          },
        });
      }
    }

    if (operations.length === 0) return { matchedCount: 0, modifiedCount: 0 };

    return this.resourceModel.bulkWrite(operations, { ordered: false });
  }

  async findAll(query: ResourceAllocationQueryDtoV2, organizationId?: string) {
    const {
      page = 1,
      limit = 10,
      search,
      role,
      userIds,
      designation,
      startDate,
      endDate,
      isAllocated,
    } = query;
    const skip = (page - 1) * limit;
    const today = new Date();

    const newStartDate = startDate ? new Date(startDate) : null;
    const newEndDate = endDate ? new Date(endDate) : null;

    if (newEndDate) {
      newEndDate.setUTCHours(23, 59, 59, 999);
    }

    today.setUTCHours(0, 0, 0, 0);

    const activeEmpStatusIds = await this.getFilterIdsByCode(
      'active',
      'employment_status',
      organizationId,
    );
    if (activeEmpStatusIds.length === 0) {
      throw new Error('Required configuration "active" not found');
    }

    const userMatch: FilterQuery<UserV2> = {
      status: { $in: activeEmpStatusIds },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      userMatch.organizationId = new Types.ObjectId(organizationId);
    }
    if (userIds?.length) {
      userMatch._id = { $in: userIds.map((id) => new Types.ObjectId(id)) };
    }
    if (designation) {
      userMatch.designation = new Types.ObjectId(designation);
    }

    const pipeline: PipelineStage[] = [
      { $match: userMatch },

      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: '_id',
          foreignField: 'userId',
          as: 'profile',
        },
      },
      { $unwind: { path: '$profile', preserveNullAndEmptyArrays: true } },

      {
        $lookup: {
          from: 'master_configs_v2',
          localField: 'designation',
          foreignField: '_id',
          as: 'designationDoc',
        },
      },
      {
        $unwind: { path: '$designationDoc', preserveNullAndEmptyArrays: true },
      },

      {
        $lookup: {
          from: 'resource_allocations_v2',
          let: { uId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$userId', '$$uId'] },
                    ...(organizationId && Types.ObjectId.isValid(organizationId)
                      ? [
                          {
                            $eq: ['$organizationId', new Types.ObjectId(organizationId)],
                          },
                        ]
                      : []),
                    ...(startDate && endDate
                      ? [{ $lte: ['$startDate', newEndDate] }, { $gte: ['$endDate', newStartDate] }]
                      : [{ $gte: ['$endDate', today] }]),
                    ...(role ? [{ $eq: ['$projectRole', role] }] : []),
                  ],
                },
              },
            },

            {
              $lookup: {
                from: 'projects_v2',
                localField: 'projectId',
                foreignField: '_id',
                as: 'projectInfo',
              },
            },
            { $unwind: '$projectInfo' },

            ...(search
              ? [
                  {
                    $match: {
                      $or: [
                        {
                          'projectInfo.name': { $regex: search, $options: 'i' },
                        },
                        {
                          'projectInfo.clientName': {
                            $regex: search,
                            $options: 'i',
                          },
                        },
                      ],
                    },
                  },
                ]
              : []),
          ],
          as: 'activeAllocations',
        },
      },

      ...(search || role ? [{ $match: { 'activeAllocations.0': { $exists: true } } }] : []),

      ...(typeof isAllocated === 'boolean'
        ? [
            {
              $match: {
                'activeAllocations.0': { $exists: isAllocated },
              },
            },
          ]
        : []),

      {
        $project: {
          _id: 1,
          organizationId: 1,
          name: {
            $concat: [
              { $ifNull: ['$profile.firstName', ''] },
              ' ',
              { $ifNull: ['$profile.lastName', ''] },
            ],
          },
          designation: { $ifNull: ['$designationDoc.displayName', 'N/A'] },
          projects: {
            $map: {
              input: '$activeAllocations',
              as: 'alloc',
              in: {
                projectName: '$$alloc.projectInfo.name',
                allocationPercentage: '$$alloc.allocationPercentage',
              },
            },
          },
          totalAllocationPercentage: {
            $sum: '$activeAllocations.allocationPercentage',
          },
        },
      },

      {
        $addFields: {
          availability: {
            $max: [0, { $subtract: [100, '$totalAllocationPercentage'] }],
          },
        },
      },

      { $sort: { name: 1 } },

      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [{ $skip: skip }, { $limit: limit }],
        },
      },
    ];

    const result = await this.userModel
      .aggregate(pipeline)
      .collation({ locale: 'en', strength: 2 })
      .exec();

    const finalData = result[0].data;
    const total = result[0].metadata[0]?.total || 0;

    return {
      data: finalData,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findAllocationsByUserId(
    userId: string,
    organizationId?: string,
  ): Promise<ResourceAllocationDocumentV2[]> {
    const matchStage: FilterQuery<ResourceAllocationDocumentV2> = {
      userId: new Types.ObjectId(userId),
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      matchStage.organizationId = new Types.ObjectId(organizationId);
    }

    return this.resourceModel
      .aggregate([
        { $match: matchStage },

        {
          $lookup: {
            from: 'projects_v2',
            localField: 'projectId',
            foreignField: '_id',
            as: 'projectId',
          },
        },
        { $unwind: { path: '$projectId', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'projectId.poc',
            foreignField: 'userId',
            as: 'projectId.pocProfile',
          },
        },
        {
          $unwind: {
            path: '$projectId.pocProfile',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'assignedBy',
            foreignField: 'userId',
            as: 'assignedByProfile',
          },
        },
        {
          $unwind: {
            path: '$assignedByProfile',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'projectRole',
            foreignField: '_id',
            as: 'roleConfig',
          },
        },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'grade',
            foreignField: '_id',
            as: 'gradeConfig',
          },
        },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'projectId.status',
            foreignField: '_id',
            as: 'statusConfig',
          },
        },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'projectId.priority',
            foreignField: '_id',
            as: 'priorityConfig',
          },
        },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'projectId.category',
            foreignField: '_id',
            as: 'categoryConfig',
          },
        },

        // 5. Unwind all new configs
        { $unwind: { path: '$roleConfig', preserveNullAndEmptyArrays: true } },
        { $unwind: { path: '$gradeConfig', preserveNullAndEmptyArrays: true } },
        {
          $unwind: { path: '$statusConfig', preserveNullAndEmptyArrays: true },
        },
        {
          $unwind: {
            path: '$priorityConfig',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $unwind: {
            path: '$categoryConfig',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $project: {
            _id: 1,
            userId: 1,
            startDate: 1,
            endDate: 1,
            allocationPercentage: 1,
            projectRole: {
              $ifNull: ['$roleConfig.displayName', '$projectRole'],
            },
            grade: { $ifNull: ['$gradeConfig.displayName', '$grade'] },
            projectId: {
              _id: '$projectId._id',
              name: '$projectId.name',
              billable: '$projectId.billable',
              clientName: '$projectId.clientName',
              status: {
                $ifNull: ['$statusConfig.displayName', '$projectId.status'],
              },
              priority: {
                $ifNull: ['$priorityConfig.displayName', '$projectId.priority'],
              },
              category: {
                $ifNull: ['$categoryConfig.displayName', '$projectId.category'],
              },
              poc: {
                _id: '$projectId.poc',
                firstName: '$projectId.pocProfile.firstName',
                lastName: '$projectId.pocProfile.lastName',
              },
            },
            assignedBy: {
              _id: '$assignedBy',
              firstName: '$assignedByProfile.firstName',
              lastName: '$assignedByProfile.lastName',
            },
          },
        },
        { $sort: { endDate: -1 } },
      ])
      .exec();
  }

  async deleteAllocation(
    id: string,
    organizationId?: string,
  ): Promise<ResourceAllocationDocumentV2 | null> {
    const filter: FilterQuery<ResourceAllocationDocumentV2> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    return this.resourceModel.findOneAndDelete(filter).exec();
  }

  async getStats(organizationId?: string): Promise<{
    totalProjects: number;
    totalEmployees: number;
    allocatedResources: number;
    avgAllocation: number;
  }> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const activeStatusIds = await this.getFilterIdsByCode(
      'active',
      'project_status',
      organizationId,
    );

    if (activeStatusIds.length === 0) {
      throw new Error('Required configuration "active" not found');
    }

    const activeEmpStatusIds = await this.getFilterIdsByCode(
      'active',
      'employment_status',
      organizationId,
    );
    if (activeEmpStatusIds.length === 0) {
      throw new Error('Required configuration "active" not found');
    }

    const projectCountFilter: FilterQuery<ProjectDocumentV2> = {
      status: { $in: activeStatusIds },
    };
    const userCountFilter: FilterQuery<UserDocumentV2> = {
      isSuperAdmin: false,
      status: { $in: activeEmpStatusIds },
    };
    const resourceMatchStage: FilterQuery<ResourceAllocationDocumentV2> = {
      endDate: { $gte: today },
    };

    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      const orgObjectId = new Types.ObjectId(organizationId);
      projectCountFilter.organizationId = orgObjectId;
      userCountFilter.organizationId = orgObjectId;
      resourceMatchStage.organizationId = orgObjectId;
    }

    const [totalProjects, totalEmployees, allocatedResourcesCount, totalAllocationResult] =
      await Promise.all([
        this.projectModel.countDocuments(projectCountFilter),

        this.userModel.countDocuments(userCountFilter).exec(),

        this.resourceModel
          .aggregate([
            { $match: resourceMatchStage },
            { $group: { _id: '$userId' } },
            { $count: 'count' },
          ])
          .then((res) => res[0]?.count || 0),

        this.resourceModel.aggregate([
          { $match: resourceMatchStage },
          {
            $group: {
              _id: null,
              totalSum: { $sum: '$allocationPercentage' },
            },
          },
        ]),
      ]);

    const totalSumPercentage = totalAllocationResult[0]?.totalSum || 0;

    const avgAllocation = totalEmployees > 0 ? totalSumPercentage / totalEmployees : 0;

    return {
      totalProjects,
      totalEmployees,
      allocatedResources: allocatedResourcesCount,
      avgAllocation,
    };
  }

  async getProjectStats(organizationId?: string): Promise<{
    totalProjects: number;
    currentProjects: number;
    completedProjects: number;
    billableProjects: number;
  }> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const activeStatusIds = await this.getFilterIdsByCode(
      'active',
      'project_status',
      organizationId,
    );

    if (activeStatusIds.length === 0) {
      throw new Error('Required configuration "active" not found');
    }

    const totalProjectsFilter: FilterQuery<ProjectDocumentV2> = {
      status: { $in: activeStatusIds },
    };
    const currentProjectsFilter: FilterQuery<ProjectDocumentV2> = {
      status: { $in: activeStatusIds },
      endDate: { $gte: today },
    };
    const completedProjectsFilter: FilterQuery<ProjectDocumentV2> = {
      $or: [{ endDate: { $lt: today } }],
    };
    const billableProjectsFilter: FilterQuery<ProjectDocumentV2> = {
      billable: true,
    };

    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      const orgObjectId = new Types.ObjectId(organizationId);
      totalProjectsFilter.organizationId = orgObjectId;
      currentProjectsFilter.organizationId = orgObjectId;
      completedProjectsFilter.organizationId = orgObjectId;
      billableProjectsFilter.organizationId = orgObjectId;
    }

    const [totalProjects, currentProjects, completedProjects, billableProjects] = await Promise.all(
      [
        this.projectModel.countDocuments(totalProjectsFilter),
        this.projectModel.countDocuments(currentProjectsFilter),
        this.projectModel.countDocuments(completedProjectsFilter),
        this.projectModel.countDocuments(billableProjectsFilter),
      ],
    );

    return {
      totalProjects,
      currentProjects,
      completedProjects,
      billableProjects,
    };
  }

  async getResourceAllocationData(
    start?: Date,
    end?: Date,
    userIds?: string[],
    search?: string,
    role?: Types.ObjectId,
    organizationId?: string,
  ) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const userMatch: FilterQuery<UserV2> = {
      isSuperAdmin: false,
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      userMatch.organizationId = new Types.ObjectId(organizationId);
    }
    if (userIds?.length) {
      userMatch._id = { $in: userIds.map((id) => new Types.ObjectId(id)) };
    }

    const allocationMatch: Record<string, unknown> = {
      $expr: { $eq: ['$userId', '$$uId'] },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      allocationMatch.organizationId = new Types.ObjectId(organizationId);
    }

    const filters: Record<string, unknown>[] = [];
    if (start) filters.push({ endDate: { $gte: start } });
    if (end) filters.push({ startDate: { $lte: end } });
    if (role) filters.push({ projectRole: role });

    if (filters.length > 0) {
      allocationMatch.$and = filters;
    }

    const activeStatusIds = await this.getFilterIdsByCode(
      'active',
      'project_status',
      organizationId,
    );
    if (activeStatusIds.length === 0) throw new Error('Active configuration not found');

    const inactiveStatusIds = await this.getFilterIdsByCode(
      'in-active',
      'project_status',
      organizationId,
    );
    if (inactiveStatusIds.length === 0) throw new Error('In-active configuration not found');

    return this.userModel
      .aggregate([
        { $match: userMatch },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: '_id',
            foreignField: 'userId',
            as: 'mainProfile',
          },
        },
        {
          $unwind: {
            path: '$mainProfile',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'reportingManager',
            foreignField: 'userId',
            pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
            as: 'reportingManagerInfo',
          },
        },
        {
          $unwind: {
            path: '$reportingManagerInfo',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $lookup: {
            from: 'resource_allocations_v2',
            let: { uId: '$_id' },
            pipeline: [
              { $match: allocationMatch },
              {
                $lookup: {
                  from: 'projects_v2',
                  localField: 'projectId',
                  foreignField: '_id',
                  as: 'project',
                },
              },
              { $unwind: '$project' },

              {
                $lookup: {
                  from: 'master_configs_v2',
                  localField: 'projectRole',
                  foreignField: '_id',
                  as: 'roleInfo',
                },
              },
              {
                $unwind: {
                  path: '$roleInfo',
                  preserveNullAndEmptyArrays: true,
                },
              },

              ...(search
                ? [
                    {
                      $match: {
                        $or: [
                          { 'project.name': { $regex: search, $options: 'i' } },
                          {
                            'project.clientName': {
                              $regex: search,
                              $options: 'i',
                            },
                          },
                        ],
                      },
                    },
                  ]
                : []),

              {
                $lookup: {
                  from: 'user_profiles_v2',
                  localField: 'project.poc',
                  foreignField: 'userId',
                  pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
                  as: 'pocInfo',
                },
              },
              {
                $unwind: { path: '$pocInfo', preserveNullAndEmptyArrays: true },
              },

              {
                $addFields: {
                  projectRoleName: {
                    $ifNull: ['$roleInfo.displayName', 'N/A'],
                  },
                  computedStatus: {
                    $switch: {
                      branches: [
                        {
                          case: { $in: ['$project.status', inactiveStatusIds] },
                          then: 'On-hold',
                        },
                        {
                          case: {
                            $and: [
                              { $in: ['$project.status', activeStatusIds] },
                              { $gte: ['$project.endDate', today] },
                            ],
                          },
                          then: 'Active',
                        },
                        {
                          case: {
                            $and: [
                              { $in: ['$project.status', activeStatusIds] },
                              { $lt: ['$project.endDate', today] },
                            ],
                          },
                          then: 'Completed',
                        },
                      ],
                      default: 'N/A',
                    },
                  },
                },
              },
              { $project: { roleInfo: 0 } },
            ],
            as: 'allocations',
          },
        },
        ...(search || role || start || end
          ? [{ $match: { 'allocations.0': { $exists: true } } }]
          : []),
        {
          $project: {
            organizationId: 1,
            firstName: '$mainProfile.firstName',
            lastName: '$mainProfile.lastName',
            reportingManagerInfo: 1,
            allocations: 1,
          },
        },
      ])
      .exec();
  }

  async getProjectAllocationData(query: ProjectReportQueryDtoV2, organizationId?: string) {
    const { search, domain, category, startDate, endDate, status, role } = query;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const projectMatch: FilterQuery<ProjectV2> = {};
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      projectMatch.organizationId = new Types.ObjectId(organizationId);
    }

    if (search) {
      projectMatch.$or = [
        { name: { $regex: search, $options: 'i' } },
        { clientName: { $regex: search, $options: 'i' } },
      ];
    }
    if (domain) projectMatch.domain = domain;
    if (category) projectMatch.category = category;
    if (status) projectMatch.status = status;

    const allocationFilters: AllocationQueryFilter[] = [];
    if (startDate) allocationFilters.push({ endDate: { $gte: startDate } });
    if (endDate) allocationFilters.push({ startDate: { $lte: endDate } });
    if (role) allocationFilters.push({ projectRole: role });

    return this.projectModel
      .aggregate([
        { $match: projectMatch },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'poc',
            foreignField: 'userId',
            pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
            as: 'pocInfo',
          },
        },
        { $unwind: { path: '$pocInfo', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'category',
            foreignField: '_id',
            as: 'categoryDoc',
          },
        },
        { $unwind: { path: '$categoryDoc', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'domain',
            foreignField: '_id',
            as: 'domainDoc',
          },
        },
        { $unwind: { path: '$domainDoc', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'status',
            foreignField: '_id',
            as: 'statusDoc',
          },
        },
        { $unwind: { path: '$statusDoc', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'resource_allocations_v2',
            let: { pId: '$_id' },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ['$projectId', '$$pId'] },
                  ...(organizationId && Types.ObjectId.isValid(organizationId)
                    ? { organizationId: new Types.ObjectId(organizationId) }
                    : {}),
                  ...(allocationFilters.length > 0 ? { $and: allocationFilters } : {}),
                },
              },
              {
                $lookup: {
                  from: 'user_profiles_v2',
                  localField: 'userId',
                  foreignField: 'userId',
                  pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
                  as: 'userInfo',
                },
              },
              { $unwind: '$userInfo' },

              {
                $lookup: {
                  from: 'master_configs_v2',
                  localField: 'projectRole',
                  foreignField: '_id',
                  as: 'roleConfig',
                },
              },
              {
                $unwind: {
                  path: '$roleConfig',
                  preserveNullAndEmptyArrays: true,
                },
              },

              {
                $addFields: {
                  roleDisplayName: '$roleConfig.displayName',
                },
              },
              { $project: { roleConfig: 0 } },
            ],
            as: 'resourceAllocations',
          },
        },

        ...(role || startDate || endDate
          ? [{ $match: { 'resourceAllocations.0': { $exists: true } } }]
          : []),

        {
          $project: {
            organizationId: 1,
            name: 1,
            clientName: 1,
            category: { $ifNull: ['$categoryDoc.displayName', 'N/A'] },
            domain: { $ifNull: ['$domainDoc.displayName', 'N/A'] },
            startDate: 1,
            endDate: 1,
            status: { $ifNull: ['$statusDoc.displayName', 'N/A'] },
            billable: 1,
            pocInfo: 1,
            resourceAllocations: 1,
          },
        },
      ])
      .exec();
  }

  async createProject(
    createProjectDto: CreateProjectDtoV2,
    organizationId: string,
  ): Promise<ProjectDocumentV2> {
    const newProject = new this.projectModel(createProjectDto);
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      newProject.organizationId = new Types.ObjectId(organizationId);
    }
    return newProject.save();
  }

  async findAllProject(
    filter: ProjectFiltersDtoV2,
    skip: number,
    limit: number,
    organizationId?: string,
  ): Promise<{ results: ProjectDocumentV2[]; total: number }> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const orgFilter: FilterQuery<ProjectDocumentV2> = { ...filter };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      orgFilter.organizationId = new Types.ObjectId(organizationId);
    }

    const result = await this.projectModel.aggregate([
      { $match: orgFilter },
      {
        $facet: {
          totalCount: [{ $count: 'count' }],
          data: [
            { $sort: { createdAt: -1 } },
            { $skip: skip },
            { $limit: limit },

            {
              $lookup: {
                from: 'user_profiles_v2',
                localField: 'poc',
                foreignField: 'userId',
                pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
                as: 'pocData',
              },
            },
            { $unwind: { path: '$pocData', preserveNullAndEmptyArrays: true } },

            {
              $lookup: {
                from: 'user_profiles_v2',
                localField: 'createdBy',
                foreignField: 'userId',
                pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
                as: 'creatorData',
              },
            },
            {
              $unwind: {
                path: '$creatorData',
                preserveNullAndEmptyArrays: true,
              },
            },

            {
              $lookup: {
                from: 'master_configs_v2',
                localField: 'domain',
                foreignField: '_id',
                as: 'domainDoc',
              },
            },
            {
              $lookup: {
                from: 'master_configs_v2',
                localField: 'status',
                foreignField: '_id',
                as: 'statusDoc',
              },
            },
            {
              $lookup: {
                from: 'master_configs_v2',
                localField: 'priority',
                foreignField: '_id',
                as: 'priorityDoc',
              },
            },
            {
              $lookup: {
                from: 'master_configs_v2',
                localField: 'category',
                foreignField: '_id',
                as: 'categoryDoc',
              },
            },
            {
              $unwind: { path: '$domainDoc', preserveNullAndEmptyArrays: true },
            },
            {
              $unwind: { path: '$statusDoc', preserveNullAndEmptyArrays: true },
            },
            {
              $unwind: {
                path: '$priorityDoc',
                preserveNullAndEmptyArrays: true,
              },
            },
            {
              $unwind: {
                path: '$categoryDoc',
                preserveNullAndEmptyArrays: true,
              },
            },

            {
              $lookup: {
                from: 'resource_allocations_v2',
                let: { projectId: '$_id' },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          { $eq: ['$projectId', '$$projectId'] },
                          ...(organizationId && Types.ObjectId.isValid(organizationId)
                            ? [
                                {
                                  $eq: ['$organizationId', new Types.ObjectId(organizationId)],
                                },
                              ]
                            : []),
                          { $gte: ['$endDate', today] },
                        ],
                      },
                    },
                  },

                  {
                    $lookup: {
                      from: 'user_profiles_v2',
                      localField: 'userId',
                      foreignField: 'userId',
                      pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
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
                    $lookup: {
                      from: 'master_configs_v2',
                      localField: 'projectRole',
                      foreignField: '_id',
                      as: 'roleInfo',
                    },
                  },
                  {
                    $unwind: {
                      path: '$roleInfo',
                      preserveNullAndEmptyArrays: true,
                    },
                  },
                ],
                as: 'rawResources',
              },
            },

            {
              $project: {
                organizationId: 1,
                name: 1,
                description: 1,
                clientName: 1,
                capacity: 1,
                startDate: 1,
                endDate: 1,
                domain: { $ifNull: ['$domainDoc.displayName', 'N/A'] },
                status: { $ifNull: ['$statusDoc.displayName', 'N/A'] },
                priority: { $ifNull: ['$priorityDoc.displayName', 'N/A'] },
                category: { $ifNull: ['$categoryDoc.displayName', 'N/A'] },
                billable: 1,
                createdAt: 1,
                updatedAt: 1,
                poc: {
                  firstName: '$pocData.firstName',
                  lastName: '$pocData.lastName',
                },

                createdBy: {
                  firstName: '$creatorData.firstName',
                  lastName: '$creatorData.lastName',
                },

                allocatedResources: {
                  $map: {
                    input: '$rawResources',
                    as: 'res',
                    in: {
                      firstName: '$$res.profile.firstName',
                      lastName: '$$res.profile.lastName',
                      role: '$$res.roleInfo.displayName',
                      allocationPercentage: '$$res.allocationPercentage',
                    },
                  },
                },
              },
            },
          ],
        },
      },
    ]);

    const results = result[0]?.data || [];
    const total = result[0]?.totalCount[0]?.count || 0;
    return { results, total };
  }

  async findByProjectId(id: string, organizationId?: string): Promise<ProjectDocumentV2 | null> {
    const matchStage: FilterQuery<ProjectDocumentV2> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      matchStage.organizationId = new Types.ObjectId(organizationId);
    }
    const projects = await this.projectModel
      .aggregate([
        { $match: matchStage },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'poc',
            foreignField: 'userId',
            as: 'pocProfile',
          },
        },
        { $unwind: { path: '$pocProfile', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'createdBy',
            foreignField: 'userId',
            as: 'creatorProfile',
          },
        },
        {
          $unwind: {
            path: '$creatorProfile',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'domain',
            foreignField: '_id',
            as: 'domainDoc',
          },
        },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'priority',
            foreignField: '_id',
            as: 'priorityDoc',
          },
        },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'category',
            foreignField: '_id',
            as: 'categoryDoc',
          },
        },
        {
          $lookup: {
            from: 'master_configs_v2',
            localField: 'status',
            foreignField: '_id',
            as: 'statusDoc',
          },
        },
        { $unwind: { path: '$domainDoc', preserveNullAndEmptyArrays: true } },
        { $unwind: { path: '$priorityDoc', preserveNullAndEmptyArrays: true } },
        { $unwind: { path: '$categoryDoc', preserveNullAndEmptyArrays: true } },
        { $unwind: { path: '$statusDoc', preserveNullAndEmptyArrays: true } },

        {
          $project: {
            organizationId: 1,
            name: 1,
            description: 1,
            clientName: 1,
            capacity: 1,
            startDate: 1,
            endDate: 1,
            billable: 1,
            createdAt: 1,
            inActiveReason: 1,

            domain: { $ifNull: ['$domainDoc.displayName', 'N/A'] },
            priority: { $ifNull: ['$priorityDoc.displayName', 'N/A'] },
            category: { $ifNull: ['$categoryDoc.displayName', 'N/A'] },
            status: { $ifNull: ['$statusDoc.displayName', '$status'] },

            poc: {
              _id: '$poc',
              firstName: '$pocProfile.firstName',
              lastName: '$pocProfile.lastName',
            },

            createdBy: {
              _id: '$createdBy',
              firstName: '$creatorProfile.firstName',
              lastName: '$creatorProfile.lastName',
            },
          },
        },
      ])
      .exec();

    return projects.length > 0 ? projects[0] : null;
  }

  async updateProject(id: string, data: UpdateProjectDtoV2, organizationId?: string) {
    const filter: FilterQuery<ProjectDocumentV2> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    return this.projectModel.findOneAndUpdate(filter, { $set: data }, { new: true }).exec();
  }

  async deleteProject(id: string, organizationId?: string): Promise<ProjectDocumentV2 | null> {
    const filter: FilterQuery<ProjectDocumentV2> = {
      _id: new Types.ObjectId(id),
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    return this.projectModel.findOneAndDelete(filter).exec();
  }

  async isNameDuplicate(
    name: string,
    organizationId?: string,
    excludeId?: string,
  ): Promise<boolean> {
    if (!name || !name.trim()) {
      return false;
    }

    const escapedName = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query: FilterQuery<Project> = {
      name: { $regex: new RegExp(`^${escapedName}$`, 'i') },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      query.organizationId = new Types.ObjectId(organizationId);
    }

    if (excludeId) {
      query._id = {
        $ne: typeof excludeId === 'string' ? new Types.ObjectId(excludeId) : excludeId,
      };
    }

    const result = await this.projectModel.exists(query).exec();
    return !!result;
  }

  async getProjectDropdown(
    organizationId?: string,
  ): Promise<{ label: string; value: Types.ObjectId }[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeStatusIds = await this.getFilterIdsByCode(
      'active',
      'project_status',
      organizationId,
    );
    if (activeStatusIds.length === 0) throw new Error('Active configuration not found');

    const filter: FilterQuery<ProjectDocumentV2> = {
      status: { $in: activeStatusIds },
      endDate: { $gte: today },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }

    const projects = await this.projectModel
      .find(filter)
      .select('name _id')
      .lean<LeanProject[]>()
      .exec();

    return projects.map((project) => ({
      label: project.name,
      value: project._id,
    }));
  }

  async hasAllocations(projectId: string, organizationId?: string): Promise<boolean> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const filter: FilterQuery<ResourceAllocationDocumentV2> = {
      projectId: new Types.ObjectId(projectId),
      endDate: { $gte: today },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }

    const count = await this.resourceModel.countDocuments(filter).exec();

    return count > 0;
  }

  async getUserCurrentTotalAllocation(
    userId: Types.ObjectId,
    excludeResourceId?: Types.ObjectId,
    organizationId?: string,
  ): Promise<number> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const filter: FilterQuery<ResourceAllocationV2> = {
      userId,
      endDate: { $gte: today },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }

    if (excludeResourceId) {
      filter._id = { $ne: new Types.ObjectId(excludeResourceId) };
    }

    const result = await this.resourceModel.aggregate([
      { $match: filter },
      { $group: { _id: null, total: { $sum: '$allocationPercentage' } } },
    ]);

    return result.length > 0 ? result[0].total : 0;
  }

  async getProjectDates(projectId: Types.ObjectId, organizationId?: string) {
    const filter: FilterQuery<ProjectDocumentV2> = { _id: projectId };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    return this.projectModel.findOne(filter).select('startDate endDate').lean().exec();
  }

  async findAllocatedResources(projectId: string, organizationId?: string) {
    const matchStage: FilterQuery<ResourceAllocationDocumentV2> = {
      projectId: new Types.ObjectId(projectId),
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      matchStage.organizationId = new Types.ObjectId(organizationId);
    }

    return this.resourceModel
      .aggregate([
        {
          $match: matchStage,
        },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: 'userId',
            foreignField: 'userId',
            as: 'userProfile',
          },
        },

        {
          $unwind: {
            path: '$userProfile',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $project: {
            _id: 1,
            projectId: 1,
            allocationPercentage: 1,
            startDate: 1,
            endDate: 1,
            projectRole: 1,
            grade: 1,
            userId: {
              _id: '$userId',
              firstName: '$userProfile.firstName',
              lastName: '$userProfile.lastName',
            },
          },
        },
      ])
      .exec();
  }

  async isValidEmployee(
    userId: Types.ObjectId | string,
    organizationId?: string,
  ): Promise<boolean> {
    const activeEmpStatusIds = await this.getFilterIdsByCode(
      'active',
      'employment_status',
      organizationId,
    );
    if (activeEmpStatusIds.length === 0) {
      throw new Error('Required configuration "active" not found');
    }

    const filter: FilterQuery<UserDocumentV2> = {
      _id: userId,
      status: { $in: activeEmpStatusIds },
      isSuperAdmin: false,
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }

    const user = await this.userModel.findOne(filter).select('_id').lean().exec();

    return !!user;
  }

  async getBasicStats(organizationId?: string) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const activeStatusIds = await this.getFilterIdsByCode(
      'active',
      'project_status',
      organizationId,
    );
    if (activeStatusIds.length === 0) throw new Error('Active configuration not found');

    const domainMatch: FilterQuery<ProjectDocumentV2> = {
      status: { $in: activeStatusIds },
      endDate: { $gte: today },
    };
    const billingMatch: FilterQuery<ProjectDocumentV2> = {};
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      const orgObjectId = new Types.ObjectId(organizationId);
      domainMatch.organizationId = orgObjectId;
      billingMatch.organizationId = orgObjectId;
    }

    const result = await this.projectModel.aggregate([
      {
        $facet: {
          domainStats: [
            {
              $match: domainMatch,
            },
            {
              $group: {
                _id: '$domain',
                count: { $sum: 1 },
              },
            },
          ],

          billingStats: [
            { $match: billingMatch },
            { $group: { _id: '$billable', count: { $sum: 1 } } },
          ],
        },
      },
    ]);

    return result[0] || { domainStats: [], billingStats: [] };
  }

  async getClassificationByMonth(organizationId?: string) {
    const matchStage: FilterQuery<ProjectDocumentV2> = {
      startDate: { $type: 'date' },
      endDate: { $type: 'date' },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      matchStage.organizationId = new Types.ObjectId(organizationId);
    }

    return this.projectModel.aggregate([
      {
        $match: matchStage,
      },
      {
        $addFields: {
          monthsDuration: {
            $add: [
              {
                $multiply: [
                  {
                    $subtract: [{ $year: '$endDate' }, { $year: '$startDate' }],
                  },
                  12,
                ],
              },
              { $subtract: [{ $month: '$endDate' }, { $month: '$startDate' }] },
              1,
            ],
          },
        },
      },
      {
        $addFields: {
          monthOffsets: { $range: [0, '$monthsDuration'] },
        },
      },
      { $unwind: '$monthOffsets' },
      {
        $addFields: {
          activeMonthDate: {
            $dateAdd: {
              startDate: '$startDate',
              unit: 'month',
              amount: '$monthOffsets',
            },
          },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: '$activeMonthDate' },
            month: { $month: '$activeMonthDate' },
            priority: '$priority',
          },
          count: { $sum: 1 },
        },
      },
      {
        $sort: {
          '_id.year': 1,
          '_id.month': 1,
        },
      },
    ]);
  }

  async getStatusDisplayName(statusId: Types.ObjectId, organizationId?: string): Promise<string> {
    const filter: FilterQuery<MasterConfigDocumentV2> = { _id: statusId };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const config = await this.masterConfigModel.findOne(filter).select('displayName').lean().exec();

    return config?.displayName || 'N/A';
  }

  async getFilterIdsByCode(
    filterCode: string,
    categoryCode: string,
    organizationId?: string,
  ): Promise<Types.ObjectId[]> {
    const filter: FilterQuery<MasterConfigDocumentV2> = {
      filterCode,
      categoryCode,
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const configs = await this.masterConfigModel.find(filter).select('_id').lean().exec();

    return configs.map((c) => c._id as Types.ObjectId);
  }

  async getUpcomingDeadlines(organizationId?: string) {
    const activeStatusIds = await this.getFilterIdsByCode(
      'active',
      'project_status',
      organizationId,
    );

    if (activeStatusIds.length === 0) {
      throw new Error('Required configuration "active" not found');
    }

    const filter: FilterQuery<ProjectDocumentV2> = {
      status: { $in: activeStatusIds },
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }

    return this.projectModel
      .find(filter)
      .select('name startDate endDate')
      .sort({ endDate: 1 })
      .lean<Deadline[]>();
  }

  async getTeamSizesAndRoles(organizationId?: string) {
    const today = new Date();

    const matchStage: FilterQuery<ProjectDocumentV2> = {};
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      matchStage.organizationId = new Types.ObjectId(organizationId);
    }

    return this.projectModel.aggregate([
      { $match: matchStage },
      {
        $lookup: {
          from: 'resource_allocations_v2',
          let: { pId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$projectId', '$$pId'] },
                    { $gte: ['$endDate', today] },
                    ...(organizationId && Types.ObjectId.isValid(organizationId)
                      ? [
                          {
                            $eq: ['$organizationId', new Types.ObjectId(organizationId)],
                          },
                        ]
                      : []),
                  ],
                },
              },
            },

            {
              $lookup: {
                from: 'user_profiles_v2',
                localField: 'userId',
                foreignField: 'userId',
                pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
                as: 'userProfile',
              },
            },
            {
              $unwind: {
                path: '$userProfile',
                preserveNullAndEmptyArrays: true,
              },
            },

            {
              $lookup: {
                from: 'master_configs_v2',
                localField: 'projectRole',
                foreignField: '_id',
                as: 'roleInfo',
              },
            },
            {
              $unwind: { path: '$roleInfo', preserveNullAndEmptyArrays: true },
            },
          ],
          as: 'allocations',
        },
      },

      {
        $project: {
          _id: 1,
          organizationId: 1,
          name: 1,
          capacity: 1,
          currentTotalAllocation: { $size: '$allocations' },
          teamDetails: {
            $map: {
              input: '$allocations',
              as: 'alloc',
              in: {
                role: { $ifNull: ['$$alloc.roleInfo.displayName', 'N/A'] },
                percentage: '$$alloc.allocationPercentage',
                userId: '$$alloc.userId',
                fullName: {
                  $trim: {
                    input: {
                      $concat: [
                        {
                          $ifNull: ['$$alloc.userProfile.firstName', 'Unknown'],
                        },
                        ' ',
                        { $ifNull: ['$$alloc.userProfile.lastName', ''] },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
      },
    ]);
  }

  async findOverlappingProjectAllocation(
    userId: Types.ObjectId,
    projectId: Types.ObjectId,
    startDate: Date,
    endDate: Date,
    organizationId?: string,
    excludeId?: Types.ObjectId,
  ) {
    const query: FilterQuery<IResourceAllocation> = {
      userId,
      projectId,
      $and: [{ startDate: { $lt: endDate } }, { endDate: { $gt: startDate } }],
    };
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      query.organizationId = new Types.ObjectId(organizationId);
    }

    if (excludeId) {
      query._id = { $ne: new Types.ObjectId(excludeId) };
    }

    return this.resourceModel.findOne(query).lean();
  }
}
