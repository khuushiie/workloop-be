import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { UserDocumentV2, UserRole, UserV2 } from '../users/schemas';
import {
  AssignmentStatusV2,
  KpiSetAssignmentDocumentV2,
  KpiSetAssignmentV2,
  TimelineType,
} from './schemas';

/**
 * KPI Set Assignment Repository V2
 * Handles data access for KPI set assignments
 */
@Injectable()
export class KpiSetAssignmentRepositoryV2 extends BaseRepository<KpiSetAssignmentDocumentV2> {
  constructor(
    @InjectModel(KpiSetAssignmentV2.name)
    assignmentModel: Model<KpiSetAssignmentDocumentV2>,
    @InjectModel(UserV2.name)
    private readonly userModel: Model<UserDocumentV2>,
  ) {
    super(assignmentModel);
  }

  /**
   * Find user assignments with populated set and KPI details
   */
  async findUserAssignmentsWithDetails(
    userId: string,
    status?: AssignmentStatusV2,
    organizationId?: string,
  ): Promise<KpiSetAssignmentDocumentV2[]> {
    const filter: FilterQuery<KpiSetAssignmentDocumentV2> = {
      userId: this.toObjectIdStrict(userId),
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (status) {
      filter.status = status;
    }

    return this.model
      .find(filter)
      .populate({
        path: 'setId',
        populate: {
          path: 'kpiIds',
          match: { isDeleted: { $ne: true } },
        },
      })
      .sort({ assignedDate: -1 })
      .exec();
  }

  /**
   * Get paginated assignments with user and set details
   * This is a complex aggregation query
   * @param allowedUserIds - When provided, only users in this list are included (for role-based KPI scoring)
   */
  async getPaginatedAssignmentsWithUserDetails(params: {
    page: number;
    limit: number;
    search?: string;
    department?: string;
    status?: AssignmentStatusV2;
    allowedUserIds?: string[];
    reportingManagerId?: string;
    functionalManagerId?: string;
    organizationId?: string;
  }): Promise<{
    data: Record<string, unknown>[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const {
      page,
      limit,
      search,
      department,
      status,
      allowedUserIds,
      reportingManagerId,
      functionalManagerId,
      organizationId,
    } = params;
    const skip = (page - 1) * limit;

    const allowedObjectIds: Types.ObjectId[] | undefined =
      allowedUserIds && allowedUserIds.length > 0
        ? allowedUserIds
            .map((id) => this.toObjectId(id))
            .filter((id): id is Types.ObjectId => id != null)
        : allowedUserIds?.length === 0
          ? []
          : undefined;

    const userMatch: Record<string, unknown> = {};
    if (department) userMatch.department = this.toObjectIdStrict(department);
    if (reportingManagerId && this.toObjectId(reportingManagerId))
      userMatch.reportingManagerId = this.toObjectId(reportingManagerId);
    if (functionalManagerId && this.toObjectId(functionalManagerId))
      userMatch.functionalManagerId = this.toObjectId(functionalManagerId);

    const assignmentLookupMatch: Record<string, unknown> = {
      $expr: { $eq: ['$userId', '$$userId'] },
    };
    if (status) assignmentLookupMatch.status = status;
    if (organizationId)
      assignmentLookupMatch.organizationId = this.toObjectIdStrict(organizationId);

    // Start from users so all active users appear; left-join assignments (may be empty)
    const userMatchBase: Record<string, unknown> = {
      role: { $ne: UserRole.SUPER_ADMIN },
    };
    if (organizationId) userMatchBase.organizationId = this.toObjectIdStrict(organizationId);
    const activeStatusMatch: Record<string, unknown> = {
      categoryCode: 'employment_status',
      filterCode: 'active',
      isActive: true,
    };
    if (organizationId) {
      activeStatusMatch.organizationId = this.toObjectIdStrict(organizationId);
    }
    const pipeline: PipelineStage[] = [
      { $match: userMatchBase },
      {
        $lookup: {
          from: 'master_configs_v2',
          let: {},
          pipeline: [{ $match: activeStatusMatch }, { $limit: 1 }, { $project: { _id: 1 } }],
          as: 'activeStatusDoc',
        },
      },
      {
        $match: {
          $expr: {
            $eq: ['$status', { $arrayElemAt: ['$activeStatusDoc._id', 0] }],
          },
        },
      },
      { $project: { activeStatusDoc: 0 } },
      ...(allowedObjectIds !== undefined ? [{ $match: { _id: { $in: allowedObjectIds } } }] : []),
      ...(Object.keys(userMatch).length > 0 ? [{ $match: userMatch }] : []),
      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: '_id',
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
      ...(search
        ? [
            {
              $match: {
                $or: [
                  { 'profile.firstName': { $regex: search, $options: 'i' } },
                  { 'profile.lastName': { $regex: search, $options: 'i' } },
                  {
                    $expr: {
                      $regexMatch: {
                        input: {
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
                        regex: search,
                        options: 'i',
                      },
                    },
                  },
                  { workEmail: { $regex: search, $options: 'i' } },
                  { 'profile.employeeId': { $regex: search, $options: 'i' } },
                ],
              },
            },
          ]
        : []),
      {
        $lookup: {
          from: 'kpi_set_assignments_v2',
          let: { userId: '$_id' },
          pipeline: [
            { $match: assignmentLookupMatch },
            {
              $project: {
                assignmentId: '$_id',
                setId: 1,
                status: 1,
                assignedDate: 1,
                assignedBy: 1,
              },
            },
          ],
          as: 'assignments',
        },
      },
      {
        $lookup: {
          from: 'master_configs_v2',
          localField: 'department',
          foreignField: '_id',
          as: '_dept',
        },
      },
      {
        $addFields: {
          _deptDoc: { $arrayElemAt: ['$_dept', 0] },
        },
      },
      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'reportingManagerId',
          foreignField: 'userId',
          as: '_rmProfile',
        },
      },
      {
        $addFields: {
          _rmDoc: { $arrayElemAt: ['$_rmProfile', 0] },
        },
      },
      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: 'functionalManagerId',
          foreignField: 'userId',
          as: '_fmProfile',
        },
      },
      {
        $addFields: {
          _fmDoc: { $arrayElemAt: ['$_fmProfile', 0] },
        },
      },
      {
        $lookup: {
          from: 'kpi_sets_v2',
          localField: 'assignments.setId',
          foreignField: '_id',
          as: 'sets',
        },
      },
      {
        $addFields: {
          _sortFirstName: { $ifNull: ['$profile.firstName', ''] },
          _sortLastName: { $ifNull: ['$profile.lastName', ''] },
          _fullNameTrim: {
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
      {
        $addFields: {
          fullName: {
            $cond: [{ $eq: ['$_fullNameTrim', ''] }, '$workEmail', '$_fullNameTrim'],
          },
        },
      },
      {
        $sort: { _sortFirstName: 1, _sortLastName: 1, workEmail: 1 },
      },
      {
        $project: {
          userId: '$_id',
          fullName: 1,
          email: '$workEmail',
          workEmail: '$workEmail',
          employeeId: '$profile.employeeId',
          department: '$department',
          departmentName: '$_deptDoc.displayName',
          position: '$position',
          reportingManagerId: {
            $cond: [
              { $ifNull: ['$reportingManagerId', false] },
              { $toString: '$reportingManagerId' },
              null,
            ],
          },
          reportingManagerName: {
            $cond: [
              { $ifNull: ['$_rmDoc', false] },
              {
                $trim: {
                  input: {
                    $concat: [
                      { $ifNull: ['$_rmDoc.firstName', ''] },
                      ' ',
                      { $ifNull: ['$_rmDoc.lastName', ''] },
                    ],
                  },
                },
              },
              null,
            ],
          },
          functionalManagerId: {
            $cond: [
              { $ifNull: ['$functionalManagerId', false] },
              { $toString: '$functionalManagerId' },
              null,
            ],
          },
          functionalManagerName: {
            $cond: [
              { $ifNull: ['$_fmDoc', false] },
              {
                $trim: {
                  input: {
                    $concat: [
                      { $ifNull: ['$_fmDoc.firstName', ''] },
                      ' ',
                      { $ifNull: ['$_fmDoc.lastName', ''] },
                    ],
                  },
                },
              },
              null,
            ],
          },
          assignments: 1,
          sets: 1,
        },
      },
    ];

    const countPipeline: PipelineStage[] = [...pipeline, { $count: 'total' }];
    const countResult = await this.userModel.aggregate(countPipeline).exec();
    const total = countResult.length > 0 ? countResult[0].total : 0;

    pipeline.push({ $skip: skip }, { $limit: limit });

    const data = await this.userModel.aggregate(pipeline).exec();

    // Post-process to merge assignment and set details
    const processedData = data.map((item: Record<string, unknown>) => {
      const assignments = (item.assignments as Record<string, unknown>[]) || [];
      const sets = (item.sets as Record<string, unknown>[]) || [];
      const assignedSets = assignments.map((assignment: Record<string, unknown>) => {
        const set = sets.find(
          (s: Record<string, unknown>) =>
            (s._id as { toString: () => string }).toString() ===
            (assignment.setId as { toString: () => string }).toString(),
        );
        return {
          assignmentId: (assignment.assignmentId as { toString: () => string }).toString(),
          setId: (assignment.setId as { toString: () => string }).toString(),
          setCode: (set?.code as string) || '',
          setName: (set?.name as string) || '',
          timeline: (set?.timeline as string) || '',
          status: assignment.status,
          assignedDate: assignment.assignedDate,
          kpiCount: (set?.kpiIds as unknown[])?.length || 0,
        };
      });

      const totalActiveSets = assignedSets.filter(
        (s) => s.status === AssignmentStatusV2.ACTIVE,
      ).length;
      const totalInactiveSets = assignedSets.filter(
        (s) => s.status === AssignmentStatusV2.INACTIVE,
      ).length;

      return {
        userId: (item.userId as { toString: () => string }).toString(),
        fullName: typeof item.fullName === 'string' ? item.fullName.trim() : '',
        email: item.email,
        workEmail: (item.workEmail as string) ?? item.email,
        employeeId: item.employeeId,
        department: item.department,
        departmentName: (item.departmentName as string) ?? null,
        position: item.position,
        reportingManagerId: (item.reportingManagerId as string) ?? null,
        reportingManagerName:
          (typeof item.reportingManagerName === 'string'
            ? item.reportingManagerName.trim()
            : item.reportingManagerName) ?? null,
        functionalManagerId: (item.functionalManagerId as string) ?? null,
        functionalManagerName:
          (typeof item.functionalManagerName === 'string'
            ? item.functionalManagerName.trim()
            : item.functionalManagerName) ?? null,
        assignedSets,
        totalActiveSets,
        totalInactiveSets,
      };
    });

    return {
      data: processedData,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get assignment statistics
   */
  async getAssignmentStats(filters?: {
    department?: string;
    timeline?: TimelineType;
    organizationId?: string;
  }): Promise<{
    totalUsers: number;
    usersWithAssignments: number;
    usersWithoutAssignments: number;
    totalAssignments: number;
    activeAssignments: number;
    inactiveAssignments: number;
    assignmentsByTimeline: Record<string, number>;
    assignmentsByDepartment: Array<{
      department: string;
      userCount: number;
      assignmentCount: number;
    }>;
    topAssignedSets: Array<{
      setId: string;
      setName: string;
      assignedToCount: number;
    }>;
    recentAssignments: Array<{
      userId: string;
      fullName: string;
      setName: string;
      assignedDate: Date;
    }>;
  }> {
    // Get total users count
    const totalUsersResult = await this.model.db
      .collection('users_v2')
      .countDocuments(filters?.department ? { department: filters.department } : {});

    // Get users with assignments
    const assignmentFilter: FilterQuery<KpiSetAssignmentDocumentV2> = {
      status: AssignmentStatusV2.ACTIVE,
    };
    if (filters?.organizationId) {
      assignmentFilter.organizationId = this.toObjectIdStrict(filters.organizationId);
    }
    const usersWithAssignments = await this.model.distinct('userId', assignmentFilter).exec();

    // Get total assignments
    const assignmentStats = await this.model
      .aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            active: {
              $sum: {
                $cond: [{ $eq: ['$status', AssignmentStatusV2.ACTIVE] }, 1, 0],
              },
            },
            inactive: {
              $sum: {
                $cond: [{ $eq: ['$status', AssignmentStatusV2.INACTIVE] }, 1, 0],
              },
            },
          },
        },
      ])
      .exec();

    const totalAssignments = assignmentStats[0]?.total || 0;
    const activeAssignments = assignmentStats[0]?.active || 0;
    const inactiveAssignments = assignmentStats[0]?.inactive || 0;

    // Get assignments by timeline
    const timelineStats = await this.model
      .aggregate([
        {
          $match: { status: AssignmentStatusV2.ACTIVE },
        },
        {
          $lookup: {
            from: 'kpi_sets_v2',
            localField: 'setId',
            foreignField: '_id',
            as: 'set',
          },
        },
        {
          $unwind: '$set',
        },
        ...(filters?.timeline ? [{ $match: { 'set.timeline': filters.timeline } }] : []),
        {
          $group: {
            _id: '$set.timeline',
            count: { $sum: 1 },
          },
        },
      ])
      .exec();

    const assignmentsByTimeline: Record<string, number> = {};
    timelineStats.forEach((stat) => {
      assignmentsByTimeline[stat._id] = stat.count;
    });

    // Get assignments by department
    const departmentStats = await this.model
      .aggregate([
        {
          $match: { status: AssignmentStatusV2.ACTIVE },
        },
        {
          $lookup: {
            from: 'users_v2',
            localField: 'userId',
            foreignField: '_id',
            as: 'user',
          },
        },
        {
          $unwind: '$user',
        },
        ...(filters?.department ? [{ $match: { 'user.department': filters.department } }] : []),
        {
          $group: {
            _id: '$user.department',
            userCount: { $addToSet: '$userId' },
            assignmentCount: { $sum: 1 },
          },
        },
        {
          $project: {
            department: '$_id',
            userCount: { $size: '$userCount' },
            assignmentCount: 1,
          },
        },
        {
          $sort: { assignmentCount: -1 },
        },
        {
          $limit: 10,
        },
      ])
      .exec();

    const assignmentsByDepartment = departmentStats.map((stat) => ({
      department: stat.department || 'Unknown',
      userCount: stat.userCount,
      assignmentCount: stat.assignmentCount,
    }));

    // Get top assigned sets
    const topSets = await this.model
      .aggregate([
        {
          $match: { status: AssignmentStatusV2.ACTIVE },
        },
        {
          $group: {
            _id: '$setId',
            count: { $sum: 1 },
          },
        },
        {
          $sort: { count: -1 },
        },
        {
          $limit: 5,
        },
        {
          $lookup: {
            from: 'kpi_sets_v2',
            localField: '_id',
            foreignField: '_id',
            as: 'set',
          },
        },
        {
          $unwind: '$set',
        },
        {
          $project: {
            setId: '$_id',
            setName: '$set.name',
            assignedToCount: '$count',
          },
        },
      ])
      .exec();

    const topAssignedSets = topSets.map((set) => ({
      setId: set.setId.toString(),
      setName: set.setName,
      assignedToCount: set.assignedToCount,
    }));

    // Get recent assignments
    const recentAssignments = await this.model
      .find({ status: AssignmentStatusV2.ACTIVE })
      .sort({ assignedDate: -1 })
      .limit(5)
      .populate('userId', 'firstName lastName')
      .populate('setId', 'name')
      .exec();

    const recentAssignmentsList = recentAssignments.map(
      (assignment: KpiSetAssignmentDocumentV2) => {
        const userId = assignment.userId as unknown as {
          _id: { toString: () => string };
          firstName?: string;
          lastName?: string;
        };
        const setId = assignment.setId as unknown as { name?: string };
        const fullName = `${userId.firstName ?? ''} ${userId.lastName ?? ''}`.trim();
        return {
          userId: userId._id.toString(),
          fullName,
          setName: setId.name ?? '',
          assignedDate: assignment.assignedDate ?? new Date(),
        };
      },
    );

    return {
      totalUsers: totalUsersResult,
      usersWithAssignments: usersWithAssignments.length,
      usersWithoutAssignments: totalUsersResult - usersWithAssignments.length,
      totalAssignments,
      activeAssignments,
      inactiveAssignments,
      assignmentsByTimeline,
      assignmentsByDepartment,
      topAssignedSets,
      recentAssignments: recentAssignmentsList,
    };
  }

  /**
   * Check if user already has an active assignment for a set
   */
  async hasActiveAssignment(
    userId: string,
    setId: string,
    organizationId?: string,
  ): Promise<boolean> {
    const filter: FilterQuery<KpiSetAssignmentDocumentV2> = {
      userId: this.toObjectIdStrict(userId),
      setId: this.toObjectIdStrict(setId),
      status: AssignmentStatusV2.ACTIVE,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    return this.exists(filter);
  }

  /**
   * Count assignments by set ID
   */
  async countBySetId(setId: string, status?: AssignmentStatusV2): Promise<number> {
    const filter: FilterQuery<KpiSetAssignmentDocumentV2> = {
      setId: this.toObjectIdStrict(setId),
    };

    if (status) {
      filter.status = status;
    }

    return this.model.countDocuments(filter).exec();
  }

  /**
   * Count distinct users that have at least one active assignment
   */
  async countDistinctActiveAssignedUsers(organizationId?: string): Promise<number> {
    const filter: FilterQuery<KpiSetAssignmentDocumentV2> = {
      status: AssignmentStatusV2.ACTIVE,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    const userIds = await this.model.distinct('userId', filter).exec();
    return userIds.length;
  }
}
