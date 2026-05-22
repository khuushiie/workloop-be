import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';

import {
  AddressType,
  BankDetailsDocumentV2,
  BankDetailsV2,
  EducationDocumentV2,
  EducationV2,
  EmergencyContactDocumentV2,
  EmergencyContactV2,
  EmploymentInfoDocumentV2,
  EmploymentInfoV2,
  PreviousEmploymentDocumentV2,
  PreviousEmploymentV2,
  SalaryStructureDocumentV2,
  SalaryStructureV2,
  UserAddressDocumentV2,
  UserAddressV2,
  UserDocumentV2,
  UserProfileDocumentV2,
  UserProfileV2,
  UserRole,
  UserV2,
} from './schemas';
import { RoleDocumentV2, RoleV2 } from '../rbac/schemas';
import { MasterConfigRepositoryV2 } from '../master-config/master-config.repository.v2';
import { PaginationOptions, PopulateOptions, UserFilterQuery } from './interfaces';
import { AttendanceDocumentV2, AttendanceV2 } from '../attendance/schemas';

export interface CreateUserData {
  user: Partial<UserV2>;
  profile: Partial<UserProfileV2>;
  address?: Partial<UserAddressV2>;
  emergencyContact?: Partial<EmergencyContactV2>;
  bankDetails?: Partial<BankDetailsV2>;
  employmentInfo?: Partial<EmploymentInfoV2>;
  education?: Partial<EducationV2>[];
  previousEmployments?: Partial<PreviousEmploymentV2>[];
}

export interface BirthdayUser {
  userId: string;
  workEmail: string;
  firstName: string;
  lastName: string;
}

export interface AbsentUserForReminder {
  userId: string;
  workEmail: string;
  firstName: string;
  lastName: string;
}

export interface ManagerDetailForReminder {
  userId: string;
  firstName: string;
  lastName: string;
  email?: string;
  workEmail: string;
}

export interface UserInfo {
  userId: string;
  workEmail: string;
  firstName: string;
  lastName: string;
  joinDate: Date | null;
}

export interface CreateUserResult {
  user: UserDocumentV2;
  profile: UserProfileDocumentV2;
  address?: UserAddressDocumentV2;
  emergencyContact?: EmergencyContactDocumentV2;
  bankDetails?: BankDetailsDocumentV2;
  employmentInfo?: EmploymentInfoDocumentV2;
  education?: EducationDocumentV2[];
  previousEmployments?: PreviousEmploymentDocumentV2[];
}

@Injectable()
export class UsersRepositoryV2 extends BaseRepository<UserDocumentV2> {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(UserV2.name) private userModel: Model<UserDocumentV2>,
    @InjectModel(UserProfileV2.name)
    private profileModel: Model<UserProfileDocumentV2>,
    @InjectModel(UserAddressV2.name)
    private addressModel: Model<UserAddressDocumentV2>,
    @InjectModel(EmergencyContactV2.name)
    private emergencyContactModel: Model<EmergencyContactDocumentV2>,
    @InjectModel(BankDetailsV2.name)
    private bankDetailsModel: Model<BankDetailsDocumentV2>,
    @InjectModel(EmploymentInfoV2.name)
    private employmentInfoModel: Model<EmploymentInfoDocumentV2>,
    @InjectModel(SalaryStructureV2.name)
    private salaryStructureModel: Model<SalaryStructureDocumentV2>,
    @InjectModel(EducationV2.name)
    private educationModel: Model<EducationDocumentV2>,
    @InjectModel(PreviousEmploymentV2.name)
    private previousEmploymentModel: Model<PreviousEmploymentDocumentV2>,
    @InjectModel(RoleV2.name)
    private roleModel: Model<RoleDocumentV2>,
    @Inject(forwardRef(() => MasterConfigRepositoryV2))
    @InjectModel(AttendanceV2.name)
    private attendanceModel: Model<AttendanceDocumentV2>,
    private readonly masterConfigRepository: MasterConfigRepositoryV2,
  ) {
    super(userModel);
  }

  /** Resolve employment_status filter code(s) to ObjectId(s).
   *  When organizationId is provided, returns the single matching ID for that org.
   *  When omitted (SuperAdmin cross-org), returns IDs from ALL orgs so no users are missed.
   */
  private async resolveEmploymentStatusIds(
    codes: string[],
    organizationId?: string,
  ): Promise<Types.ObjectId[]> {
    const ids: Types.ObjectId[] = [];
    for (const code of codes) {
      const configs = await this.masterConfigRepository.findAllByCategoryAndFilterCode(
        'employment_status',
        code.trim().toLowerCase(),
        organizationId,
        true,
      );
      for (const config of configs) {
        if (config._id != null) ids.push(new Types.ObjectId(String(config._id)));
      }
    }
    return ids;
  }

  /** Build a Mongo filter value from resolved status IDs: single ObjectId, { $in: [...] }, or undefined. */
  private statusFilter(
    ids: Types.ObjectId[],
  ): Types.ObjectId | { $in: Types.ObjectId[] } | undefined {
    if (ids.length === 0) return undefined;
    return ids.length === 1 ? ids[0] : { $in: ids };
  }

  /**
   * Start a new MongoDB session for transactions
   */
  async startSession(): Promise<ClientSession> {
    return this.connection.startSession();
  }

  /**
   * Create user with all related data in a single transaction
   * If any operation fails, all changes are rolled back
   */
  async createUserWithRelations(data: CreateUserData): Promise<CreateUserResult> {
    const session = await this.startSession();
    session.startTransaction();

    try {
      // 1. Create User
      const [user] = await this.userModel.create([data.user], { session });
      if (!user) {
        throw new Error('Failed to create user');
      }

      const userId = user._id;

      // 2. Create Profile (required)
      const profileData = { ...data.profile, userId };
      const [profile] = await this.profileModel.create([profileData], {
        session,
      });
      if (!profile) {
        throw new Error('Failed to create user profile');
      }

      // 3. Create Address (optional)
      let address: UserAddressDocumentV2 | undefined;
      if (data.address && this.hasValidData(data.address)) {
        const addressData = { ...data.address, userId };
        const [createdAddress] = await this.addressModel.create([addressData], {
          session,
        });
        address = createdAddress;
      }

      // 4. Create Emergency Contact (optional)
      let emergencyContact: EmergencyContactDocumentV2 | undefined;
      if (data.emergencyContact && this.hasValidData(data.emergencyContact)) {
        const contactData = { ...data.emergencyContact, userId };
        const [createdContact] = await this.emergencyContactModel.create([contactData], {
          session,
        });
        emergencyContact = createdContact;
      }

      // 5. Create Bank Details (optional)
      let bankDetails: BankDetailsDocumentV2 | undefined;
      if (data.bankDetails && this.hasValidData(data.bankDetails)) {
        const bankData = { ...data.bankDetails, userId };
        const [createdBank] = await this.bankDetailsModel.create([bankData], {
          session,
        });
        bankDetails = createdBank;
      }

      // 6. Create Employment Info (optional)
      let employmentInfo: EmploymentInfoDocumentV2 | undefined;
      if (data.employmentInfo && this.hasValidData(data.employmentInfo)) {
        const empInfoData = { ...data.employmentInfo, userId };
        const [createdEmpInfo] = await this.employmentInfoModel.create([empInfoData], { session });
        employmentInfo = createdEmpInfo;
      }

      // 7. Create Education records (optional array)
      let education: EducationDocumentV2[] | undefined;
      if (data.education && data.education.length > 0) {
        const validEducation = data.education.filter((edu) => this.hasValidData(edu));
        if (validEducation.length > 0) {
          const eduData = validEducation.map((edu) => ({ ...edu, userId }));
          education = await this.educationModel.create(eduData, { session });
        }
      }

      // 8. Create Previous Employment records (optional array)
      let previousEmployments: PreviousEmploymentDocumentV2[] | undefined;
      if (data.previousEmployments && data.previousEmployments.length > 0) {
        const validPrevEmp = data.previousEmployments.filter((emp) => this.hasValidData(emp));
        if (validPrevEmp.length > 0) {
          const prevEmpData = validPrevEmp.map((emp) => ({ ...emp, userId }));
          previousEmployments = await this.previousEmploymentModel.create(prevEmpData, { session });
        }
      }

      // Commit transaction
      await session.commitTransaction();

      return {
        user,
        profile,
        address,
        emergencyContact,
        bankDetails,
        employmentInfo,
        education,
        previousEmployments,
      };
    } catch (error) {
      // Rollback transaction on any error
      await session.abortTransaction();
      throw error;
    } finally {
      void session.endSession();
    }
  }

  /**
   * Check if an object has any valid (non-empty) data
   */
  private hasValidData(obj: Record<string, unknown>): boolean {
    return Object.values(obj).some((value) => {
      if (value === null || value === undefined) return false;
      if (typeof value === 'string') return value.trim().length > 0;
      if (typeof value === 'number') return true;
      if (value instanceof Date) return true;
      if (value instanceof Types.ObjectId) return true;
      return true;
    });
  }

  /** Filter to exclude SuperAdmin from any multi-user list (tables, dropdowns, reports). */
  private static readonly EXCLUDE_SUPER_ADMIN: FilterQuery<UserDocumentV2> = {
    role: { $ne: UserRole.SUPER_ADMIN },
  };

  async findUsers(
    filter: UserFilterQuery,
    options?: PaginationOptions & PopulateOptions,
    filterByUserIds?: string[],
  ): Promise<{ data: UserDocumentV2[]; total: number }> {
    // Build the final filter (SuperAdmin is always excluded from list responses)
    const baseFilter = { ...filter } as FilterQuery<UserDocumentV2>;
    if (filter.organizationId != null) {
      baseFilter.organizationId = this.toObjectIdStrict(String(filter.organizationId));
    }
    const finalFilter: FilterQuery<UserDocumentV2> = {
      ...baseFilter,
      $and: [
        ...(Array.isArray(baseFilter.$and) ? baseFilter.$and : []),
        UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
      ],
    };

    // If filtering by specific user IDs (from profile search)
    if (filterByUserIds && filterByUserIds.length > 0) {
      const objectIds = filterByUserIds.map((id) => this.toObjectIdStrict(id));
      finalFilter._id = { $in: objectIds };
    }

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 10;
    const sortBy = options?.sortBy ?? 'fullName';
    const sortOrder = options?.sortOrder === 'asc' ? 1 : -1;
    const skip = (page - 1) * limit;

    // When sorting by fullName, use aggregation (fullName is from user_profiles_v2)
    if (sortBy === 'fullName') {
      return this.findUsersSortedByFullName(finalFilter, skip, limit, sortOrder);
    }

    return this.findAll(finalFilter, {
      page,
      limit,
      sortBy,
      sortOrder: options?.sortOrder,
      populate: options?.populate,
    });
  }

  /**
   * Find users with sort by fullName (firstName + lastName from profile) via aggregation
   */
  private async findUsersSortedByFullName(
    filter: FilterQuery<UserDocumentV2>,
    skip: number,
    limit: number,
    fullNameSortOrder: 1 | -1,
  ): Promise<{ data: UserDocumentV2[]; total: number }> {
    const profileCollection = this.profileModel.collection.name;
    const facetResult = await this.userModel
      .aggregate<{
        count: Array<{ total: number }>;
        data: UserDocumentV2[];
      }>([
        { $match: filter },
        {
          $lookup: {
            from: profileCollection,
            localField: '_id',
            foreignField: 'userId',
            as: 'profile',
          },
        },
        {
          $addFields: {
            fullName: {
              $trim: {
                input: {
                  $let: {
                    vars: { p: { $arrayElemAt: ['$profile', 0] } },
                    in: {
                      $concat: [
                        { $ifNull: ['$$p.firstName', ''] },
                        ' ',
                        { $ifNull: ['$$p.lastName', ''] },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
        {
          $facet: {
            count: [{ $count: 'total' }],
            data: [
              { $sort: { fullName: fullNameSortOrder } },
              { $skip: skip },
              { $limit: limit },
              {
                $lookup: {
                  from: 'master_configs_v2',
                  localField: 'status',
                  foreignField: '_id',
                  as: 'statusDoc',
                },
              },
              {
                $set: {
                  status: { $arrayElemAt: ['$statusDoc', 0] },
                },
              },
              { $project: { statusDoc: 0, profile: 0, fullName: 0 } },
            ],
          },
        },
      ])
      .exec();

    const first = facetResult[0];
    const total = first?.count?.[0]?.total ?? 0;
    const data = (first?.data ?? []) as UserDocumentV2[];
    return { data, total };
  }

  /**
   * Search profiles by name or employeeId.
   * @param criteria.organizationId - When set (e.g. for Admin), restrict to profiles whose user belongs to this organization
   */
  async searchProfiles(criteria: {
    name?: string;
    employeeId?: string;
    organizationId?: string;
  }): Promise<UserProfileDocumentV2[]> {
    const { organizationId } = criteria;
    const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    if (organizationId) {
      // Use aggregation: join with users to filter by organizationId
      const pipeline: PipelineStage[] = [
        {
          $lookup: {
            from: this.userModel.collection.name,
            localField: 'userId',
            foreignField: '_id',
            as: '_user',
          },
        },
        { $unwind: { path: '$_user', preserveNullAndEmptyArrays: false } },
        {
          $match: {
            '_user.organizationId': this.toObjectIdStrict(organizationId),
          },
        },
      ];

      const profileFilter: Record<string, unknown> = {};
      if (criteria.name?.trim()) {
        const escapedName = escapeRegex(criteria.name);
        const nameRegex = new RegExp(escapedName, 'i');
        profileFilter.$or = [
          { firstName: nameRegex },
          { lastName: nameRegex },
          {
            $expr: {
              $regexMatch: {
                input: {
                  $trim: {
                    input: {
                      $concat: [
                        { $ifNull: ['$firstName', ''] },
                        ' ',
                        { $ifNull: ['$lastName', ''] },
                      ],
                    },
                  },
                },
                regex: escapedName,
                options: 'i',
              },
            },
          },
        ];
      }
      if (criteria.employeeId?.trim()) {
        profileFilter.employeeId = new RegExp(escapeRegex(criteria.employeeId), 'i');
      }
      if (Object.keys(profileFilter).length > 0) {
        pipeline.push({ $match: profileFilter });
      }

      pipeline.push({ $project: { _user: 0 } });

      const result = await this.profileModel.aggregate(pipeline).exec();
      return result as UserProfileDocumentV2[];
    }

    // No organizationId: search across all orgs with firstName/lastName/fullName fix
    const orConditions: FilterQuery<UserProfileDocumentV2>[] = [];

    if (criteria.name?.trim()) {
      const escapedName = escapeRegex(criteria.name);
      const nameRegex = new RegExp(escapedName, 'i');
      orConditions.push(
        { firstName: nameRegex },
        { lastName: nameRegex },
        {
          $expr: {
            $regexMatch: {
              input: {
                $trim: {
                  input: {
                    $concat: [{ $ifNull: ['$firstName', ''] }, ' ', { $ifNull: ['$lastName', ''] }],
                  },
                },
              },
              regex: escapedName,
              options: 'i',
            },
          },
        },
      );
    }

    if (criteria.employeeId?.trim()) {
      orConditions.push({
        employeeId: new RegExp(escapeRegex(criteria.employeeId), 'i'),
      });
    }

    if (orConditions.length === 0) return [];
    return this.profileModel.find({ $or: orConditions }).exec();
  }

  async findUserById(
    id: string | Types.ObjectId,
    options?: PopulateOptions,
  ): Promise<UserDocumentV2 | null> {
    if (options?.populate) {
      return this.findByIdWithPopulate(id, options.populate);
    }
    return this.findById(id);
  }

  /**
   * Check if user exists and has active employment status.
   * @param activeStatusId - ObjectId of employment_status config with filterCode 'active' (from MasterConfig).
   */
  async isActiveUser(
    userId: string | Types.ObjectId,
    activeStatusId?: Types.ObjectId,
  ): Promise<boolean> {
    const filter: FilterQuery<UserDocumentV2> = { _id: userId };
    if (activeStatusId) filter.status = activeStatusId;
    const user = await this.userModel.findOne(filter).select('_id').lean().exec();
    return !!user;
  }

  async isActiveRole(roleId: string | Types.ObjectId): Promise<boolean> {
    const role = await this.roleModel
      .findOne({
        _id: roleId,
        isActive: true,
      })
      .select('_id')
      .lean()
      .exec();
    return !!role;
  }

  async updateUser(
    id: string | Types.ObjectId,
    data: Partial<UserV2>,
  ): Promise<UserDocumentV2 | null> {
    return this.updateById(id, { $set: data });
  }

  async emailExists(email: string | null | undefined): Promise<boolean> {
    const trimmed = email?.trim();
    if (!trimmed) return false;
    const normalizedEmail = trimmed.toLowerCase();
    return this.exists({
      $or: [{ email: normalizedEmail }, { workEmail: normalizedEmail }],
    });
  }

  /**
   * Find user ID by workEmail within organization.
   * Used for bulk upload manager resolution (reporting/functional manager).
   */
  async findUserIdByWorkEmailAndOrg(
    workEmail: string,
    organizationId: string,
  ): Promise<string | null> {
    const trimmed = workEmail?.trim()?.toLowerCase();
    if (!trimmed) return null;

    const doc = await this.userModel
      .findOne({
        workEmail: trimmed,
        organizationId: this.toObjectIdStrict(organizationId),
      })
      .select('_id')
      .lean()
      .exec();

    return doc?._id ? (doc._id as Types.ObjectId).toString() : null;
  }

  /**
   * Return set of workEmails that already exist in DB (any org).
   * Used for bulk upload pre-validation.
   */
  async findExistingWorkEmails(workEmails: string[]): Promise<Set<string>> {
    if (workEmails.length === 0) return new Set();
    const normalized = workEmails.map((e) => e?.trim()?.toLowerCase()).filter(Boolean);
    if (normalized.length === 0) return new Set();

    const docs = await this.userModel
      .find({ workEmail: { $in: normalized } })
      .select('workEmail')
      .lean()
      .exec();

    return new Set(docs.map((d) => (d.workEmail as string).toLowerCase()));
  }

  /**
   * Return set of employeeIds that already exist in the given organization.
   * Used for bulk upload pre-validation.
   */
  async findExistingEmployeeIdsInOrg(
    employeeIds: string[],
    organizationId: string,
  ): Promise<Set<string>> {
    if (employeeIds.length === 0 || !organizationId) return new Set();
    const trimmed = employeeIds.map((e) => e?.trim()).filter(Boolean);
    if (trimmed.length === 0) return new Set();

    const orgObjectId = this.toObjectIdStrict(organizationId);
    const pipeline: PipelineStage[] = [
      { $match: { employeeId: { $in: trimmed } } },
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: '_user',
        },
      },
      { $unwind: { path: '$_user', preserveNullAndEmptyArrays: false } },
      { $match: { '_user.organizationId': orgObjectId } },
      { $project: { employeeId: 1 } },
    ];
    const result = await this.profileModel.aggregate(pipeline).exec();
    return new Set(
      (result as { employeeId?: string }[])
        .map((r) => r.employeeId?.trim())
        .filter((id): id is string => Boolean(id)),
    );
  }

  async findProfileByUserId(
    userId: string | Types.ObjectId,
  ): Promise<UserProfileDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(userId);
    return this.profileModel.findOne({ userId: objectId }).exec();
  }

  async findProfileByEmployeeId(
    employeeId: string,
    organizationId?: string,
  ): Promise<UserProfileDocumentV2 | null> {
    if (!organizationId) {
      return this.profileModel.findOne({ employeeId }).exec();
    }
    const pipeline: PipelineStage[] = [
      { $match: { employeeId } },
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: '_user',
        },
      },
      { $unwind: { path: '$_user', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          '_user.organizationId': new Types.ObjectId(organizationId),
        },
      },
      { $project: { _user: 0 } },
      { $limit: 1 },
    ];
    const result = await this.profileModel.aggregate(pipeline).exec();
    return (result[0] as UserProfileDocumentV2) ?? null;
  }

  async findProfilesByUserIds(
    userIds: (string | Types.ObjectId)[],
  ): Promise<UserProfileDocumentV2[]> {
    const objectIds = userIds
      .filter((id) => {
        if (id instanceof Types.ObjectId) return true;
        return typeof id === 'string' && Types.ObjectId.isValid(id);
      })
      .map((id) => (id instanceof Types.ObjectId ? id : new Types.ObjectId(id as string)));
    if (objectIds.length === 0) return [];
    return this.profileModel.find({ userId: { $in: objectIds } }).exec();
  }

  /**
   * Returns the subset of given user IDs that have active employment status.
   * Used e.g. to filter leaderboard to active employees only.
   */
  async findActiveUserIdsFromList(userIds: (string | Types.ObjectId)[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const activeIds = await this.resolveEmploymentStatusIds(['active']);
    if (activeIds.length === 0)
      return new Set(userIds.map((id) => this.toObjectIdStrict(id).toString()));
    const objectIds = userIds.map((id) => this.toObjectIdStrict(id));
    const docs = await this.userModel
      .find({ _id: { $in: objectIds }, status: this.statusFilter(activeIds) })
      .select('_id')
      .lean()
      .exec();
    return new Set(docs.map((d) => d._id.toString()));
  }

  /**
   * Returns user IDs sorted by profile firstName, then lastName (ascending).
   * Excludes SuperAdmin and inactive employees. Used e.g. to fill leaderboard to minimum 5 when few or no scores exist.
   */
  async findUserIdsSortedByName(
    limit: number,
    excludeUserIds?: (string | Types.ObjectId)[],
  ): Promise<Array<{ _id: Types.ObjectId }>> {
    const profileCollection = this.profileModel.collection.name;
    const match: FilterQuery<UserDocumentV2> = {
      role: { $ne: UserRole.SUPER_ADMIN },
    };
    const activeIds = await this.resolveEmploymentStatusIds(['active']);
    const activeFilter = this.statusFilter(activeIds);
    if (activeFilter) match.status = activeFilter;
    if (excludeUserIds?.length) {
      const excludeIds = excludeUserIds.map((id) => this.toObjectIdStrict(id));
      match._id = { $nin: excludeIds };
    }
    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: profileCollection,
          localField: '_id',
          foreignField: 'userId',
          as: 'profile',
        },
      },
      {
        $addFields: {
          firstName: {
            $let: {
              vars: { p: { $arrayElemAt: ['$profile', 0] } },
              in: { $ifNull: ['$$p.firstName', ''] },
            },
          },
          lastName: {
            $let: {
              vars: { p: { $arrayElemAt: ['$profile', 0] } },
              in: { $ifNull: ['$$p.lastName', ''] },
            },
          },
        },
      },
      { $sort: { firstName: 1, lastName: 1 } },
      { $limit: limit },
      { $project: { _id: 1 } },
    ];
    return this.userModel.aggregate(pipeline).exec();
  }

  /**
   * Returns a map of userId -> department display name for the given user IDs.
   * Used e.g. for leaderboard to show department without loading full user docs.
   */
  async findDepartmentDisplayNamesByUserIds(
    userIds: (string | Types.ObjectId)[],
  ): Promise<Map<string, string>> {
    const result = await this.findDepartmentAndDesignationByUserIds(userIds);
    const map = new Map<string, string>();
    result.forEach((v, k) => map.set(k, v.department));
    return map;
  }

  /**
   * Returns a map of userId -> { department, position } (display names from master_configs_v2).
   * Uses aggregation $lookup so department and designation resolve reliably.
   */
  async findDepartmentAndDesignationByUserIds(
    userIds: (string | Types.ObjectId)[],
  ): Promise<Map<string, { department: string; position: string; departmentId?: string }>> {
    const objectIds = userIds
      .filter((id) => {
        if (id instanceof Types.ObjectId) return true;
        return typeof id === 'string' && Types.ObjectId.isValid(id);
      })
      .map((id) => (id instanceof Types.ObjectId ? id : new Types.ObjectId(id as string)));
    if (objectIds.length === 0) return new Map();
    const masterConfigCollection = 'master_configs_v2';
    const result = await this.userModel
      .aggregate<{
        _id: Types.ObjectId;
        department?: Types.ObjectId;
        departmentDisplayName?: string;
        designationDisplayName?: string;
      }>([
        { $match: { _id: { $in: objectIds } } },
        { $project: { department: 1, designation: 1 } },
        {
          $lookup: {
            from: masterConfigCollection,
            let: { deptId: '$department' },
            pipeline: [
              { $match: { $expr: { $eq: ['$_id', '$$deptId'] } } },
              { $limit: 1 },
              { $project: { displayName: 1 } },
            ],
            as: '_dept',
          },
        },
        {
          $lookup: {
            from: masterConfigCollection,
            let: { desigId: '$designation' },
            pipeline: [
              { $match: { $expr: { $eq: ['$_id', '$$desigId'] } } },
              { $limit: 1 },
              { $project: { displayName: 1 } },
            ],
            as: '_desig',
          },
        },
        {
          $project: {
            _id: 1,
            department: 1,
            departmentDisplayName: { $arrayElemAt: ['$_dept.displayName', 0] },
            designationDisplayName: {
              $arrayElemAt: ['$_desig.displayName', 0],
            },
          },
        },
      ])
      .exec();
    const map = new Map<string, { department: string; position: string; departmentId?: string }>();
    for (const r of result) {
      const uid = r._id?.toString();
      if (uid != null) {
        const departmentId = r.department?.toString();
        map.set(uid, {
          department: r.departmentDisplayName ?? '',
          position: r.designationDisplayName ?? '',
          ...(departmentId ? { departmentId } : {}),
        });
      }
    }
    return map;
  }

  async updateProfile(
    userId: string | Types.ObjectId,
    data: Partial<UserProfileV2>,
  ): Promise<UserProfileDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(userId);
    return this.profileModel
      .findOneAndUpdate({ userId: objectId }, { $set: data }, { new: true })
      .exec();
  }

  async findAddressByUserId(
    userId: string | Types.ObjectId,
    addressType: string = AddressType.CURRENT,
  ): Promise<UserAddressDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(userId);
    return this.addressModel.findOne({ userId: objectId, addressType }).exec();
  }

  async findAddressesByUserId(userId: string | Types.ObjectId): Promise<UserAddressDocumentV2[]> {
    const objectId = this.toObjectIdStrict(userId);
    return this.addressModel.find({ userId: objectId }).exec();
  }

  async upsertAddress(
    userId: string | Types.ObjectId,
    data: Partial<UserAddressV2>,
    addressType: string = AddressType.CURRENT,
  ): Promise<UserAddressDocumentV2> {
    const objectId = this.toObjectIdStrict(userId);
    return this.addressModel
      .findOneAndUpdate(
        { userId: objectId, addressType },
        { $set: { ...data, userId: objectId, addressType } },
        { new: true, upsert: true },
      )
      .exec() as Promise<UserAddressDocumentV2>;
  }

  async findEmergencyContactByUserId(
    userId: string | Types.ObjectId,
  ): Promise<EmergencyContactDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(userId);
    return this.emergencyContactModel.findOne({ userId: objectId }).exec();
  }

  async upsertEmergencyContact(
    userId: string | Types.ObjectId,
    data: Partial<EmergencyContactV2>,
  ): Promise<EmergencyContactDocumentV2> {
    const objectId = this.toObjectIdStrict(userId);
    return this.emergencyContactModel
      .findOneAndUpdate(
        { userId: objectId },
        { $set: { ...data, userId: objectId } },
        { new: true, upsert: true },
      )
      .exec() as Promise<EmergencyContactDocumentV2>;
  }

  async findBankDetailsByUserId(
    userId: string | Types.ObjectId,
  ): Promise<BankDetailsDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(userId);
    return this.bankDetailsModel.findOne({ userId: objectId }).exec();
  }

  async upsertBankDetails(
    userId: string | Types.ObjectId,
    data: Partial<BankDetailsV2>,
  ): Promise<BankDetailsDocumentV2> {
    const objectId = this.toObjectIdStrict(userId);
    return this.bankDetailsModel
      .findOneAndUpdate(
        { userId: objectId },
        { $set: { ...data, userId: objectId } },
        { new: true, upsert: true },
      )
      .exec() as Promise<BankDetailsDocumentV2>;
  }

  async findBankDetailsByUserIds(
    userIds: (string | Types.ObjectId)[],
  ): Promise<BankDetailsDocumentV2[]> {
    const objectIds = userIds.map((id) => this.toObjectIdStrict(id));
    return this.bankDetailsModel.find({ userId: { $in: objectIds } }).exec();
  }

  async createEmploymentInfo(data: Partial<EmploymentInfoV2>): Promise<EmploymentInfoDocumentV2> {
    const employmentInfo = new this.employmentInfoModel(data);
    return employmentInfo.save();
  }

  async findEmploymentInfoByUserId(
    userId: string | Types.ObjectId,
  ): Promise<EmploymentInfoDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(userId);
    return this.employmentInfoModel
      .findOne({ userId: objectId })
      .populate('employmentType')
      .populate('workMode')
      .exec();
  }

  async updateEmploymentInfo(
    userId: string | Types.ObjectId,
    data: Partial<EmploymentInfoV2>,
  ): Promise<EmploymentInfoDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(userId);
    return this.employmentInfoModel
      .findOneAndUpdate({ userId: objectId }, { $set: data }, { new: true })
      .populate('employmentType')
      .populate('workMode')
      .exec();
  }

  /**
   * Find employment info for multiple users (bulk fetch for list API)
   */
  async findEmploymentInfoByUserIds(
    userIds: (string | Types.ObjectId)[],
  ): Promise<EmploymentInfoDocumentV2[]> {
    const objectIds = userIds.map((id) => this.toObjectIdStrict(id));
    return this.employmentInfoModel.find({ userId: { $in: objectIds } }).exec();
  }

  async findEmploymentInfoByEmploymentType(
    employmentTypeId: Types.ObjectId,
  ): Promise<EmploymentInfoDocumentV2[]> {
    return this.employmentInfoModel.find({ employmentType: employmentTypeId }).exec();
  }

  async createEducation(data: Partial<EducationV2>): Promise<EducationDocumentV2> {
    const education = new this.educationModel(data);
    return education.save();
  }

  async findEducationByUserId(userId: string | Types.ObjectId): Promise<EducationDocumentV2[]> {
    const objectId = this.toObjectIdStrict(userId);
    return this.educationModel
      .find({ userId: objectId })
      .populate({
        path: 'discipline',
        select: 'displayName',
        model: 'MasterConfigV2',
      })
      .sort({ startDate: -1 })
      .exec();
  }

  async updateEducation(
    id: string | Types.ObjectId,
    data: Partial<EducationV2>,
  ): Promise<EducationDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(id);
    return this.educationModel.findByIdAndUpdate(objectId, { $set: data }, { new: true }).exec();
  }

  async deleteEducationByUserId(userId: string | Types.ObjectId): Promise<number> {
    const objectId = this.toObjectIdStrict(userId);
    const result = await this.educationModel.deleteMany({ userId: objectId }).exec();
    return result.deletedCount ?? 0;
  }

  async createPreviousEmployment(
    data: Partial<PreviousEmploymentV2>,
  ): Promise<PreviousEmploymentDocumentV2> {
    const prevEmployment = new this.previousEmploymentModel(data);
    return prevEmployment.save();
  }

  async findPreviousEmploymentsByUserId(
    userId: string | Types.ObjectId,
  ): Promise<PreviousEmploymentDocumentV2[]> {
    const objectId = this.toObjectIdStrict(userId);
    return this.previousEmploymentModel
      .find({ userId: objectId })
      .populate({
        path: 'designation',
        select: 'displayName',
        model: 'MasterConfigV2',
      })
      .sort({ startDate: -1 })
      .exec();
  }

  async updatePreviousEmployment(
    id: string | Types.ObjectId,
    data: Partial<PreviousEmploymentV2>,
  ): Promise<PreviousEmploymentDocumentV2 | null> {
    const objectId = this.toObjectIdStrict(id);
    return this.previousEmploymentModel
      .findByIdAndUpdate(objectId, { $set: data }, { new: true })
      .exec();
  }

  async deletePreviousEmploymentsByUserId(userId: string | Types.ObjectId): Promise<number> {
    const objectId = this.toObjectIdStrict(userId);
    const result = await this.previousEmploymentModel.deleteMany({ userId: objectId }).exec();
    return result.deletedCount ?? 0;
  }

  async deleteAllUserData(userId: string | Types.ObjectId): Promise<boolean> {
    const objectId = this.toObjectIdStrict(userId);

    const results = await Promise.all([
      this.profileModel.deleteMany({ userId: objectId }),
      this.addressModel.deleteMany({ userId: objectId }),
      this.emergencyContactModel.deleteMany({ userId: objectId }),
      this.bankDetailsModel.deleteMany({ userId: objectId }),
      this.employmentInfoModel.deleteMany({ userId: objectId }),
      this.salaryStructureModel.deleteMany({ userId: objectId }),
      this.educationModel.deleteMany({ userId: objectId }),
      this.previousEmploymentModel.deleteMany({ userId: objectId }),
      this.userModel.findByIdAndDelete(objectId),
    ]);

    return results[8] !== null;
  }

  /**
   * Get users for filter/dropdown with configurable options
   *
   * @param options.includeInactive - If true, includes inactive users. Default: false (only active users)
   * @param options.select - Fields to select from User model. Always includes '_id'.
   * @returns Array of lean user objects with selected fields
   *
   * @example
   * // Get only IDs of active users
   * findUsersForFilter({ select: ['_id'] })
   *
   * // Get IDs and emails of all users (including inactive)
   * findUsersForFilter({ includeInactive: true, select: ['_id', 'email'] })
   *
   * // Get IDs, email, and status of active users
   * findUsersForFilter({ select: ['_id', 'email', 'status'] })
   */
  async findUsersForFilter(options: {
    includeInactive?: boolean;
    select: (keyof UserV2 | '_id')[];
    userIds?: string[]; // Optional: filter to only these user IDs (for access control)
    organizationId?: string;
  }): Promise<Array<{ _id: Types.ObjectId } & Partial<UserV2>>> {
    const { includeInactive = false, select, userIds, organizationId } = options;

    const filter: FilterQuery<UserDocumentV2> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
    };
    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }
    if (!includeInactive) {
      const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
      const activeFilter = this.statusFilter(activeIds);
      if (activeFilter) filter.status = activeFilter;
    }

    if (userIds && userIds.length > 0) {
      filter._id = { $in: userIds.map((id) => this.toObjectIdStrict(id)) };
    }

    const selectFields = select.includes('_id') ? select : ['_id', ...select];

    const users = await this.userModel
      .find(filter)
      .select(selectFields.join(' '))
      .sort({ workEmail: 1 })
      .lean()
      .exec();

    return users as unknown as Array<{ _id: Types.ObjectId } & Partial<UserV2>>;
  }

  /**
   * Find direct reportees (users who have this manager as reporting or functional manager)
   * @param managerId - The manager's user ID
   * @param options.includeFunctional - Include users where this manager is their functional manager (default: true)
   * @param options.organizationId - When set (e.g. for Admin), restrict reportees to users in this organization
   */
  async findDirectReportees(
    managerId: string | Types.ObjectId,
    options: { includeFunctional?: boolean; organizationId?: string } = {},
  ): Promise<string[]> {
    const { includeFunctional = true, organizationId } = options;
    const managerObjectId = this.toObjectIdStrict(managerId);
    const managerIdStr = managerObjectId.toString();

    const orConditions: FilterQuery<UserDocumentV2>[] = [
      { reportingManagerId: managerObjectId },
      { reportingManagerId: managerIdStr },
    ];

    if (includeFunctional) {
      orConditions.push(
        { functionalManagerId: managerObjectId },
        { functionalManagerId: managerIdStr },
      );
    }

    const matchFilter: FilterQuery<UserDocumentV2> = {
      $and: [{ $or: orConditions }, UsersRepositoryV2.EXCLUDE_SUPER_ADMIN],
    };
    if (organizationId) {
      matchFilter.organizationId = this.toObjectIdStrict(organizationId);
    }

    const reportees = await this.userModel.find(matchFilter).select('_id').lean().exec();

    return reportees.map((user) => user._id.toString());
  }

  /**
   * Get reportee ObjectIds (excluding self)
   * Returns only reportees as ObjectIds, used for filtering queries
   * @param managerId - The manager's user ID
   * @param options.includeFunctional - Include users where this manager is their functional manager (default: true)
   * @param options.organizationId - When set (e.g. for Admin), restrict reportees to users in this organization
   */
  async findReporteeObjectIds(
    managerId: string | Types.ObjectId,
    options: { includeFunctional?: boolean; organizationId?: string } = {},
  ): Promise<Types.ObjectId[]> {
    const reportees = await this.findDirectReportees(managerId, options);
    return reportees.map((reporteeId) => this.toObjectIdStrict(reporteeId));
  }

  /**
   * Get user IDs (ObjectIds) that belong to the given department.
   * Used for filtering timesheets (and similar) by department.
   */
  async findUserIdsByDepartment(departmentId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const users = await this.userModel
      .find({ department: departmentId })
      .select('_id')
      .lean()
      .exec();
    return users.map((u) => u._id as Types.ObjectId);
  }

  /**
   * Check if a user is a functional manager (has anyone reporting to them as functional manager)
   */
  async isFunctionalManager(userId: string | Types.ObjectId): Promise<boolean> {
    const objectId = this.toObjectIdStrict(userId);
    const userIdStr = objectId.toString();

    const count = await this.userModel
      .countDocuments({
        $or: [{ functionalManagerId: objectId }, { functionalManagerId: userIdStr }],
      })
      .exec();

    return count > 0;
  }

  /**yes
   * Check if a user is a reporting manager (has anyone reporting to them directly)
   */
  async isReportingManager(userId: string | Types.ObjectId): Promise<boolean> {
    const objectId = this.toObjectIdStrict(userId);
    const userIdStr = objectId.toString();

    const count = await this.userModel
      .countDocuments({
        $or: [{ reportingManagerId: objectId }, { reportingManagerId: userIdStr }],
      })
      .exec();

    return count > 0;
  }

  /**
   * Count total employees (excluding SuperAdmin). Used for emp-stats.
   * @param organizationId - When set, count only users in this organization.
   */
  async countTotalEmployees(organizationId?: string): Promise<number> {
    const filter: FilterQuery<UserDocumentV2> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
    };
    if (organizationId) filter.organizationId = this.toObjectIdStrict(organizationId);
    return this.userModel.countDocuments(filter).exec();
  }

  /**
   * Count employees with active employment status (excluding SuperAdmin). Used for emp-stats.
   * @param organizationId - When set, count only users in this organization.
   */
  async countActiveEmployees(organizationId?: string): Promise<number> {
    const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
    const activeFilter = this.statusFilter(activeIds);
    if (!activeFilter) return 0;
    const filter: FilterQuery<UserDocumentV2> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
      status: activeFilter,
    };
    if (organizationId) filter.organizationId = this.toObjectIdStrict(organizationId);
    return this.userModel.countDocuments(filter).exec();
  }

  /**
   * Count employees created in the current month (excluding SuperAdmin). Used for emp-stats.
   * @param organizationId - When set, count only users in this organization.
   */
  async countNewEmployeesThisMonth(organizationId?: string): Promise<number> {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const endOfMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999),
    );
    const filter: FilterQuery<UserDocumentV2> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
      createdAt: { $gte: startOfMonth, $lte: endOfMonth },
    };
    if (organizationId) filter.organizationId = this.toObjectIdStrict(organizationId);
    return this.userModel.countDocuments(filter).exec();
  }

  /**
   * Count employees whose joining date (employment_info.joinDate) is in the current month (UTC).
   * Excludes SuperAdmin users.
   * @param organizationId - When set, count only users in this organization.
   */
  async countNewEmployeesByJoinDateThisMonth(organizationId?: string): Promise<number> {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const endOfMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999),
    );
    const userMatch: Record<string, unknown> = {
      'user.role': { $ne: UserRole.SUPER_ADMIN },
    };
    if (organizationId) userMatch['user.organizationId'] = this.toObjectIdStrict(organizationId);
    const result = await this.employmentInfoModel
      .aggregate([
        {
          $match: {
            joinDate: { $gte: startOfMonth, $lte: endOfMonth },
          },
        },
        {
          $lookup: {
            from: this.userModel.collection.name,
            localField: 'userId',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: '$user' },
        { $match: userMatch },
        { $count: 'count' },
      ])
      .exec();
    return result[0]?.count ?? 0;
  }

  /**
   * Find users by IDs with profile data for report
   * Returns users with essential fields for attendance report
   */
  async findUsersByIdsForReport(
    userIds: string[],
    options?: { search?: string; statuses?: string; department?: string },
  ): Promise<{ users: UserDocumentV2[]; total: number }> {
    const filter: FilterQuery<UserDocumentV2> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
    };

    if (userIds.length > 0) {
      const objectIds = userIds.map((id) => this.toObjectIdStrict(id));
      filter._id = { $in: objectIds };
    }

    if (options?.statuses) {
      const statusList = options.statuses.split(',').map((s) => s.trim().toLowerCase());
      const statusIds = await this.resolveEmploymentStatusIds(statusList);
      if (statusIds.length > 0) filter.status = { $in: statusIds };
    }

    if (options?.department) {
      filter.department = this.toObjectIdStrict(options.department);
    }

    const total = await this.userModel.countDocuments(filter).exec();
    const users = await this.userModel
      .find(filter)
      .select('_id email workEmail status department designation')
      .lean()
      .exec();

    return { users: users as UserDocumentV2[], total };
  }

  /**
   * Find all non-super-admin users for report (when admin/super admin is accessing).
   * Supports search by firstName, lastName, fullName, employeeId and sort by name (firstName, lastName).
   * @param options.organizationId - When set, scope to this organization.
   */
  async findAllUsersForReport(
    organizationId?: string,
    options?: {
      search?: string;
      statuses?: string;
      department?: string;
      page?: number;
      limit?: number;
      includeUserIds?: string[]; // Additional user IDs to include regardless of status
      sortBy?: 'name' | 'createdAt'; // Sort by profile firstName+lastName or by createdAt
    },
  ): Promise<{ users: UserDocumentV2[]; total: number }> {
    const filter: FilterQuery<UserDocumentV2> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (options?.statuses) {
      const parts = options.statuses
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const statusIds: Types.ObjectId[] = [];
      for (const part of parts) {
        if (Types.ObjectId.isValid(part) && part.length === 24) {
          statusIds.push(new Types.ObjectId(part));
        } else {
          const resolved = await this.resolveEmploymentStatusIds(
            [part.toLowerCase()],
            organizationId,
          );
          statusIds.push(...resolved);
        }
      }
      if (statusIds.length > 0) filter.status = { $in: statusIds };
    } else {
      const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
      const activeFilter = this.statusFilter(activeIds);
      if (activeFilter) filter.status = activeFilter;
    }

    if (options?.department) {
      filter.department = this.toObjectIdStrict(options.department);
    }

    // Handle search by full name, first name, last name, or employeeId via profile lookup
    let filterByUserIds: string[] | undefined;
    if (options?.search && options.search.trim() !== '') {
      const searchTerm = options.search.trim();
      // Escape regex special chars so search is literal (e.g. "O'Brien" doesn't break)
      const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nameRegex = new RegExp(escaped, 'i');
      const employeeIdRegex = new RegExp(escaped, 'i');

      const matchingProfiles = await this.profileModel
        .find({
          $or: [
            { firstName: nameRegex },
            { lastName: nameRegex },
            {
              $expr: {
                $regexMatch: {
                  input: {
                    $trim: {
                      input: {
                        $concat: [
                          { $ifNull: ['$firstName', ''] },
                          ' ',
                          { $ifNull: ['$lastName', ''] },
                        ],
                      },
                    },
                  },
                  regex: escaped,
                  options: 'i',
                },
              },
            },
            { employeeId: employeeIdRegex },
          ],
        })
        .select('userId')
        .lean()
        .exec();

      filterByUserIds = matchingProfiles.map((p) => p.userId.toString());

      // If no profiles match, return empty result
      if (filterByUserIds.length === 0) {
        return { users: [], total: 0 };
      }
    }

    // When status filter is selected: only status + other filters apply (filter stays as-is above).
    // When status is NOT selected: add "users with attendance this month" so e.g. inactive user A
    // with attendance is still shown along with others.
    if (
      options?.includeUserIds &&
      options.includeUserIds.length > 0 &&
      !options?.statuses?.trim()
    ) {
      const attendanceUserIds = options.includeUserIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));

      // Save filters before modifying
      const statusFilter = filter.status;
      const departmentFilter = filter.department;
      const roleFilter = filter.role;

      // When search is applied (filterByUserIds), restrict both branches to users matching search
      const searchObjectIds = filterByUserIds?.length
        ? filterByUserIds
            .filter((id) => Types.ObjectId.isValid(id))
            .map((id) => new Types.ObjectId(id))
        : [];
      const attendanceAndSearchIds =
        filterByUserIds?.length && searchObjectIds.length
          ? attendanceUserIds.filter((oid) => searchObjectIds.some((sid) => sid.equals(oid)))
          : attendanceUserIds;

      const orConditions: FilterQuery<UserDocumentV2>[] = [
        {
          role: roleFilter,
          status: statusFilter,
          ...(departmentFilter ? { department: departmentFilter } : {}),
          ...(searchObjectIds?.length ? { _id: { $in: searchObjectIds } } : {}),
        }, // Users matching default status (e.g. active) + other filters
        {
          role: roleFilter,
          _id: {
            $in: filterByUserIds?.length ? attendanceAndSearchIds : attendanceUserIds,
          },
          ...(departmentFilter ? { department: departmentFilter } : {}),
        }, // Users with attendance this month (e.g. inactive user A still shown)
      ];

      filter.$or = orConditions;
      // Remove individual filters since we're using $or
      delete filter.status;
      delete filter.department;
    } else if (filterByUserIds) {
      // Only search filter, no includeUserIds
      const objectIds = filterByUserIds
        .filter((id) => Types.ObjectId.isValid(id))
        .map((id) => new Types.ObjectId(id));
      filter._id = { $in: objectIds };
    }

    const sortByName = options?.sortBy === 'name';
    // Check if pagination was explicitly requested (both page and limit provided)
    const shouldPaginate = options?.page !== undefined && options?.limit !== undefined;
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 10;
    const skip = (page - 1) * limit;

    if (sortByName) {
      // Sort by profile firstName, lastName via aggregation
      const profileCollection = this.profileModel.collection.name;
      const pipeline: PipelineStage[] = [
        { $match: filter },
        {
          $lookup: {
            from: profileCollection,
            localField: '_id',
            foreignField: 'userId',
            as: '_profile',
          },
        },
        { $addFields: { _p: { $arrayElemAt: ['$_profile', 0] } } },
        {
          $addFields: {
            _firstName: { $ifNull: ['$_p.firstName', ''] },
            _lastName: { $ifNull: ['$_p.lastName', ''] },
          },
        },
        { $sort: { _firstName: 1, _lastName: 1 } },
        {
          $facet: {
            total: [{ $count: 'count' }],
            data: shouldPaginate
              ? [
                  { $skip: skip },
                  { $limit: limit },
                  {
                    $project: {
                      _id: 1,
                      email: 1,
                      workEmail: 1,
                      status: 1,
                      department: 1,
                      designation: 1,
                    },
                  },
                ]
              : [
                  {
                    $project: {
                      _id: 1,
                      email: 1,
                      workEmail: 1,
                      status: 1,
                      department: 1,
                      designation: 1,
                    },
                  },
                ],
          },
        },
      ];
      const result = await this.userModel.aggregate(pipeline).exec();
      const total = result[0]?.total?.[0]?.count ?? 0;
      const users = (result[0]?.data ?? []) as UserDocumentV2[];
      return { users, total };
    }

    const total = await this.userModel.countDocuments(filter).exec();
    let query = this.userModel
      .find(filter)
      .select('_id email workEmail status department designation')
      .sort({ createdAt: -1 });

    // Only apply pagination if explicitly requested
    if (shouldPaginate) {
      query = query.skip(skip).limit(limit);
    }

    const users = await query.lean().exec();
    return { users: users as UserDocumentV2[], total };
  }

  /**
   * Paginated users with profile, role, department, and manager names.
   * Excludes SuperAdmin users. Used for Access Right Management → Users tab.
   * When organizationId is provided, only users in that org are returned.
   */
  async findUsersWithRoles(options: {
    page?: number;
    limit?: number;
    search?: string;
    organizationId?: string;
  }): Promise<{ data: Record<string, unknown>[]; total: number }> {
    const noPagination = options.page === 0 && options.limit === 0;
    const page = noPagination ? 1 : Math.max(1, options.page ?? 1);
    const limit = noPagination ? 0 : Math.max(1, options.limit ?? 10);
    const skip = (page - 1) * limit;

    const profileCollection = this.profileModel.collection.name;
    const rolesCollection = 'roles_v2';
    const masterConfigCollection = 'master_configs_v2';

    const matchStage: Record<string, unknown> = {
      role: { $ne: UserRole.SUPER_ADMIN },
    };
    if (options.organizationId) {
      matchStage.organizationId = new Types.ObjectId(options.organizationId);
    }

    // Build pipeline
    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      // Lookup profile
      {
        $lookup: {
          from: profileCollection,
          localField: '_id',
          foreignField: 'userId',
          as: '_profile',
        },
      },
      { $addFields: { _p: { $arrayElemAt: ['$_profile', 0] } } },
      // Compute fullname for search and output
      {
        $addFields: {
          _fullname: {
            $trim: {
              input: {
                $concat: [
                  { $ifNull: [{ $toString: '$_p.firstName' }, ''] },
                  ' ',
                  { $ifNull: [{ $toString: '$_p.lastName' }, ''] },
                ],
              },
            },
          },
        },
      },
    ];

    // Optional text search on name, employeeId, or workEmail
    if (options.search?.trim()) {
      const regex = options.search.trim();
      pipeline.push({
        $match: {
          $or: [
            { _fullname: { $regex: regex, $options: 'i' } },
            { '_p.employeeId': { $regex: regex, $options: 'i' } },
            { workEmail: { $regex: regex, $options: 'i' } },
          ],
        },
      });
    }

    // Lookup role name
    pipeline.push(
      {
        $lookup: {
          from: rolesCollection,
          localField: 'roleId',
          foreignField: '_id',
          as: '_role',
        },
      },
      { $addFields: { _r: { $arrayElemAt: ['$_role', 0] } } },
    );

    // Lookup department displayName
    pipeline.push(
      {
        $lookup: {
          from: masterConfigCollection,
          localField: 'department',
          foreignField: '_id',
          as: '_dept',
        },
      },
      { $addFields: { _d: { $arrayElemAt: ['$_dept', 0] } } },
    );

    // Lookup reporting manager profile
    pipeline.push(
      {
        $lookup: {
          from: profileCollection,
          localField: 'reportingManagerId',
          foreignField: 'userId',
          as: '_rmProfile',
        },
      },
      { $addFields: { _rm: { $arrayElemAt: ['$_rmProfile', 0] } } },
    );

    // Lookup functional manager profile
    pipeline.push(
      {
        $lookup: {
          from: profileCollection,
          localField: 'functionalManagerId',
          foreignField: 'userId',
          as: '_fmProfile',
        },
      },
      { $addFields: { _fm: { $arrayElemAt: ['$_fmProfile', 0] } } },
    );

    // Facet: count + paginated data (when limit is 0, return full record set)
    const dataStages: PipelineStage.FacetPipelineStage[] = [
      { $sort: { _fullname: 1 as 1 | -1 } },
      ...(limit > 0 ? [{ $skip: skip }, { $limit: limit }] : []),
      {
        $project: {
          _id: 0,
          id: { $toString: '$_id' },
          fullname: '$_fullname',
          workEmail: '$workEmail',
          employeeId: '$_p.employeeId',
          department: { $ifNull: ['$_d.displayName', null] },
          roleId: {
            $cond: [{ $ifNull: ['$roleId', false] }, { $toString: '$roleId' }, null],
          },
          role: { $ifNull: ['$_r.name', null] },
          status: '$status',
          reportingManager: {
            $cond: [
              { $ifNull: ['$reportingManagerId', false] },
              { $toString: '$reportingManagerId' },
              null,
            ],
          },
          reportingManagerName: {
            $cond: [
              { $ifNull: ['$_rm', false] },
              {
                $trim: {
                  input: {
                    $concat: [
                      { $ifNull: [{ $toString: '$_rm.firstName' }, ''] },
                      ' ',
                      { $ifNull: [{ $toString: '$_rm.lastName' }, ''] },
                    ],
                  },
                },
              },
              null,
            ],
          },
          functionalManager: {
            $cond: [
              { $ifNull: ['$functionalManagerId', false] },
              { $toString: '$functionalManagerId' },
              null,
            ],
          },
          functionalManagerName: {
            $cond: [
              { $ifNull: ['$_fm', false] },
              {
                $trim: {
                  input: {
                    $concat: [
                      { $ifNull: [{ $toString: '$_fm.firstName' }, ''] },
                      ' ',
                      { $ifNull: [{ $toString: '$_fm.lastName' }, ''] },
                    ],
                  },
                },
              },
              null,
            ],
          },
        },
      },
    ];
    pipeline.push({
      $facet: {
        count: [{ $count: 'total' }],
        data: dataStages,
      },
    });

    const [result] = await this.userModel.aggregate(pipeline as PipelineStage[]).exec();
    const total = result?.count?.[0]?.total ?? 0;
    const data = result?.data ?? [];

    return { data, total };
  }

  /**
   * Get display info (workEmail, fullName) for given user IDs.
   * fullName is built from user_profiles_v2 firstName + lastName; workEmail from users_v2.
   */
  async findUserDisplayInfo(
    userIds: string[],
  ): Promise<Array<{ userId: string; workEmail: string; fullName: string }>> {
    if (userIds.length === 0) return [];
    const objectIds = userIds.map((id) => this.toObjectIdStrict(id));
    const pipeline: PipelineStage[] = [
      { $match: { _id: { $in: objectIds } } },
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
        $project: {
          userId: { $toString: '$_id' },
          workEmail: { $ifNull: ['$workEmail', ''] },
          fullName: {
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
            $cond: [{ $eq: ['$fullName', ''] }, '$workEmail', '$fullName'],
          },
        },
      },
    ];
    const result = await this.userModel.aggregate(pipeline).exec();
    return result as Array<{
      userId: string;
      workEmail: string;
      fullName: string;
    }>;
  }

  /**
   * Get reporting and functional manager IDs for given user IDs.
   * Used to enrich list responses (timesheet, etc.) with manager id/name.
   */
  async findManagerIdsByUserIds(userIds: string[]): Promise<
    Array<{
      userId: string;
      reportingManagerId?: string;
      functionalManagerId?: string;
    }>
  > {
    if (userIds.length === 0) return [];
    const objectIds = userIds.map((id) => this.toObjectIdStrict(id));
    const users = await this.userModel
      .find({ _id: { $in: objectIds } })
      .select('_id reportingManagerId functionalManagerId')
      .lean()
      .exec();
    return users.map((u) => ({
      userId: u._id.toString(),
      reportingManagerId: u.reportingManagerId?.toString(),
      functionalManagerId: u.functionalManagerId?.toString(),
    }));
  }

  /**
   * Get active users (excluding SuperAdmin) with profile name, employeeId, and workEmail.
   * For dashboard active-status API.
   * @param organizationId - When set, scope to this organization.
   */
  async findActiveUsersWithProfileAndEmail(organizationId?: string): Promise<
    Array<{
      userId: string;
      workEmail: string;
      fullName: string;
      employeeId?: string;
    }>
  > {
    const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
    const activeFilter = this.statusFilter(activeIds);
    if (!activeFilter) return [];
    const matchFilter: Record<string, unknown> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
      status: activeFilter,
    };
    if (organizationId) matchFilter.organizationId = this.toObjectIdStrict(organizationId);
    const pipeline: PipelineStage[] = [
      {
        $match: matchFilter,
      },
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
        $project: {
          userId: { $toString: '$_id' },
          workEmail: { $ifNull: ['$workEmail', ''] },
          fullName: {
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
          employeeId: '$profile.employeeId',
        },
      },
      {
        $addFields: {
          fullName: {
            $cond: [{ $eq: ['$fullName', ''] }, '$workEmail', '$fullName'],
          },
        },
      },
      { $sort: { fullName: 1 } },
    ];
    const result = await this.userModel.aggregate(pipeline).exec();
    return result as Array<{
      userId: string;
      workEmail: string;
      fullName: string;
      employeeId?: string;
    }>;
  }

  /**
   * Get active users who joined in the current month (UTC).
   * Returns name, workEmail, employeeId from profile + user.
   * @param organizationId - When set, scope to this organization.
   */
  async findMonthJoiners(
    organizationId?: string,
  ): Promise<Array<{ name: string; workEmail: string; employeeId?: string }>> {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const endOfMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999),
    );
    const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
    const activeFilter = this.statusFilter(activeIds);
    if (!activeFilter) return [];
    const userMatch: Record<string, unknown> = {
      'user.role': { $ne: UserRole.SUPER_ADMIN },
      'user.status': activeFilter,
    };
    if (organizationId) userMatch['user.organizationId'] = this.toObjectIdStrict(organizationId);
    const pipeline: PipelineStage[] = [
      {
        $match: {
          joinDate: { $gte: startOfMonth, $lte: endOfMonth },
        },
      },
      {
        $lookup: {
          from: this.userModel.collection.name,
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      {
        $match: userMatch,
      },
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
          workEmail: { $ifNull: ['$user.workEmail', ''] },
          employeeId: '$profile.employeeId',
        },
      },
      {
        $addFields: {
          name: { $cond: [{ $eq: ['$name', ''] }, '$workEmail', '$name'] },
        },
      },
      { $sort: { name: 1 } },
    ];
    const result = await this.employmentInfoModel.aggregate(pipeline).exec();
    return result as Array<{
      name: string;
      workEmail: string;
      employeeId?: string;
    }>;
  }

  /**
   * Get active users whose birthday (profile.dob) falls on the given date (month-day match).
   * @param organizationId - When set, scope to this organization.
   */
  async findBirthdaysOnDate(
    date: Date,
    organizationId?: string,
  ): Promise<
    Array<{
      userId: string;
      name: string;
      workEmail: string;
      employeeId?: string;
    }>
  > {
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
    const activeFilter = this.statusFilter(activeIds);
    if (!activeFilter) return [];
    const matchFilter: Record<string, unknown> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
      status: activeFilter,
    };
    if (organizationId) matchFilter.organizationId = this.toObjectIdStrict(organizationId);
    const pipeline: PipelineStage[] = [
      {
        $match: matchFilter,
      },
      {
        $lookup: {
          from: 'user_profiles_v2',
          localField: '_id',
          foreignField: 'userId',
          as: 'profile',
        },
      },
      { $unwind: '$profile' },
      {
        $match: {
          'profile.dob': { $ne: null, $exists: true },
          $expr: {
            $and: [
              { $eq: [{ $month: '$profile.dob' }, month] },
              { $eq: [{ $dayOfMonth: '$profile.dob' }, day] },
            ],
          },
        },
      },
      {
        $project: {
          userId: { $toString: '$_id' },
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
          workEmail: { $ifNull: ['$workEmail', ''] },
          employeeId: '$profile.employeeId',
        },
      },
      {
        $addFields: {
          name: { $cond: [{ $eq: ['$name', ''] }, '$workEmail', '$name'] },
        },
      },
      { $sort: { name: 1 } },
    ];
    const result = await this.userModel.aggregate(pipeline).exec();
    return result as Array<{
      userId: string;
      name: string;
      workEmail: string;
      employeeId?: string;
    }>;
  }

  /**
   * Get active users whose work anniversary (employment_info.joinDate) falls on the given date (month-day match).
   * Returns name, workEmail, employeeId, joinDate, yearsOfService.
   * @param organizationId - When set, scope to this organization.
   */
  async findAnniversariesOnDate(
    date: Date,
    organizationId?: string,
  ): Promise<
    Array<{
      userId: string;
      name: string;
      workEmail: string;
      employeeId?: string;
      joinDate: Date;
      yearsOfService: number;
    }>
  > {
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
    const activeFilter = this.statusFilter(activeIds);
    if (!activeFilter) return [];
    const userMatch: Record<string, unknown> = {
      'user.role': { $ne: UserRole.SUPER_ADMIN },
      'user.status': activeFilter,
    };
    if (organizationId) userMatch['user.organizationId'] = this.toObjectIdStrict(organizationId);
    const pipeline: PipelineStage[] = [
      {
        $match: {
          $expr: {
            $and: [
              { $eq: [{ $month: '$joinDate' }, month] },
              { $eq: [{ $dayOfMonth: '$joinDate' }, day] },
              {
                $lte: [
                  '$joinDate',
                  {
                    $dateSubtract: {
                      startDate: '$$NOW',
                      unit: 'year',
                      amount: 1,
                    },
                  },
                ],
              },
            ],
          },
        },
      },
      {
        $lookup: {
          from: this.userModel.collection.name,
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      {
        $match: userMatch,
      },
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
          userId: { $toString: '$userId' },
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
          workEmail: { $ifNull: ['$user.workEmail', ''] },
          employeeId: '$profile.employeeId',
          joinDate: '$joinDate',
          yearsOfService: {
            $subtract: [{ $year: new Date() }, { $year: '$joinDate' }],
          },
        },
      },
      {
        $addFields: {
          name: { $cond: [{ $eq: ['$name', ''] }, '$workEmail', '$name'] },
        },
      },
      { $sort: { name: 1 } },
    ];
    const result = await this.employmentInfoModel.aggregate(pipeline).exec();
    return result as Array<{
      userId: string;
      name: string;
      workEmail: string;
      employeeId?: string;
      joinDate: Date;
      yearsOfService: number;
    }>;
  }

  /**
   * Return IDs of all non-deleted users that belong to a given organization.
   */
  async getUserIdsByOrganization(organizationId: string): Promise<string[]> {
    const docs = await this.userModel
      .find({ organizationId: new Types.ObjectId(organizationId), deletedAt: null }, { _id: 1 })
      .lean()
      .exec();
    return docs.map((d) => (d._id as Types.ObjectId).toString());
  }

  /**
   * Find the first admin user
   * Used for workflow fallback when no manager is assigned
   */
  async findFirstAdmin(): Promise<UserDocumentV2 | null> {
    const activeIds = await this.resolveEmploymentStatusIds(['active']);
    const filter: FilterQuery<UserDocumentV2> = {
      role: { $in: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
    };
    const activeFilter = this.statusFilter(activeIds);
    if (activeFilter) filter.status = activeFilter;
    return this.userModel
      .findOne(filter)
      .select('_id email workEmail')
      .lean()
      .exec() as Promise<UserDocumentV2 | null>;
  }

  async findAllAbsentUsers(targetDate: Date): Promise<AbsentUserForReminder[]> {
    const startOfDay = new Date(targetDate);
    startOfDay.setUTCHours(0, 0, 0, 0);

    const endOfDay = new Date(targetDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const usersToRemind = await this.userModel
      .aggregate([
        {
          $match: {
            role: { $nin: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
          },
        },

        {
          $lookup: {
            from: this.attendanceModel.collection.name,
            localField: '_id',
            foreignField: 'userId',
            as: 'attendanceRecord',
            pipeline: [
              {
                $match: {
                  date: { $gte: startOfDay, $lte: endOfDay },
                },
              },
            ],
          },
        },

        {
          $match: {
            $or: [
              { attendanceRecord: { $size: 0 } },
              { 'attendanceRecord.0.status': { $ne: 'present' } },
            ],
          },
        },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: '_id',
            foreignField: 'userId',
            as: 'userProfileV2',
          },
        },

        {
          $project: {
            _id: 0,
            userId: '$_id',
            workEmail: 1,
            firstName: { $arrayElemAt: ['$userProfileV2.firstName', 0] },
            lastName: { $arrayElemAt: ['$userProfileV2.lastName', 0] },
          },
        },
      ])
      .exec();

    return (usersToRemind ?? []).map(
      (u: { userId?: unknown; workEmail?: string; firstName?: string; lastName?: string }) => ({
        userId: (u.userId ?? u)?.toString?.() ?? String(u.userId ?? u),
        workEmail: u.workEmail ?? '',
        firstName: u.firstName ?? '',
        lastName: u.lastName ?? '',
      }),
    );
  }

  async findManagerDetails(): Promise<ManagerDetailForReminder[]> {
    const managerDetails = await this.userModel
      .aggregate([
        {
          $project: {
            _id: 0,
            managerIds: {
              $filter: {
                input: ['$functionalManagerId', '$reportingManagerId'],
                as: 'id',
                cond: { $ne: ['$$id', null] },
              },
            },
          },
        },
        { $unwind: '$managerIds' },
        {
          $group: {
            _id: '$managerIds', // Unique Manager ID
          },
        },

        {
          $lookup: {
            from: 'users_v2',
            localField: '_id',
            foreignField: '_id',
            as: 'managerUser',
          },
        },
        { $unwind: { path: '$managerUser', preserveNullAndEmptyArrays: true } },

        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: '_id',
            foreignField: 'userId',
            as: 'managerProfile',
          },
        },
        {
          $unwind: {
            path: '$managerProfile',
            preserveNullAndEmptyArrays: true,
          },
        },

        {
          $project: {
            _id: 0,
            userId: '$_id',
            firstName: '$managerProfile.firstName',
            lastName: '$managerProfile.lastName',
            email: '$managerUser.email',
            workEmail: '$managerUser.workEmail',
          },
        },
      ])
      .exec();

    return (managerDetails ?? []).map(
      (u: {
        userId?: unknown;
        workEmail?: string;
        email?: string;
        firstName?: string;
        lastName?: string;
      }) => ({
        userId: (u.userId ?? u)?.toString?.() ?? String(u.userId ?? u),
        workEmail: u.workEmail ?? '',
        email: u.email,
        firstName: u.firstName ?? '',
        lastName: u.lastName ?? '',
      }),
    );
  }

  async findUsersWithBirthdayToday(): Promise<BirthdayUser[]> {
    const today = new Date();
    const month = today.getUTCMonth() + 1;
    const day = today.getUTCDate();

    const results = await this.userModel
      .aggregate([
        {
          $lookup: {
            from: 'user_profiles_v2',
            localField: '_id',
            foreignField: 'userId',
            as: 'profile',
          },
        },

        { $unwind: '$profile' },

        {
          $match: {
            $expr: {
              $and: [
                { $eq: [{ $month: { $toDate: '$profile.dob' } }, month] },
                { $eq: [{ $dayOfMonth: { $toDate: '$profile.dob' } }, day] },
              ],
            },
          },
        },

        {
          $project: {
            _id: 0,
            userId: '$_id',
            workEmail: 1,
            firstName: '$profile.firstName',
            lastName: '$profile.lastName',
          },
        },
      ])
      .exec();

    return results as BirthdayUser[];
  }

  async findUsersInfo(): Promise<UserInfo[]> {
    const results = await this.userModel
      .aggregate([
        {
          $match: {
            role: { $nin: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
          },
        },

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
            from: 'employment_info_v2',
            localField: '_id',
            foreignField: 'userId',
            as: 'employment',
          },
        },
        { $unwind: { path: '$employment', preserveNullAndEmptyArrays: true } },

        {
          $project: {
            _id: 0,
            userId: '$_id',
            workEmail: 1,
            firstName: '$profile.firstName',
            lastName: '$profile.lastName',
            joinDate: { $ifNull: ['$employment.joinDate', null] },
          },
        },
      ])
      .exec();

    return results as UserInfo[];
  }

  async findNewUserOnboardingInfo(userId: string): Promise<{
    firstName: string;
    lastName: string;
    workEmail: string;
    employeeId: string;
    joinDate: string;
  } | null> {
    const objectId = this.toObjectIdStrict(userId);
    const results = await this.userModel
      .aggregate([
        { $match: { _id: objectId } },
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
            from: 'employment_info_v2',
            localField: '_id',
            foreignField: 'userId',
            as: 'employment',
          },
        },
        { $unwind: { path: '$employment', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            firstName: { $ifNull: ['$profile.firstName', ''] },
            lastName: { $ifNull: ['$profile.lastName', ''] },
            workEmail: { $ifNull: ['$workEmail', ''] },
            employeeId: { $ifNull: ['$profile.employeeId', ''] },
            joinDate: { $ifNull: ['$employment.joinDate', ''] },
          },
        },
      ])
      .exec();

    return results[0] ?? null;
  }

  async findAllActiveWorkEmails(organizationId: string, excludeUserId?: string): Promise<string[]> {
    const activeIds = await this.resolveEmploymentStatusIds(['active'], organizationId);
    const activeFilter = this.statusFilter(activeIds);
    if (!activeFilter) return [];

    const matchFilter: Record<string, unknown> = {
      ...UsersRepositoryV2.EXCLUDE_SUPER_ADMIN,
      status: activeFilter,
      organizationId: this.toObjectIdStrict(organizationId),
    };

    if (excludeUserId) {
      matchFilter._id = { $ne: this.toObjectIdStrict(excludeUserId) };
    }

    const users = await this.userModel.find(matchFilter).select('workEmail').lean().exec();

    return users.map((u) => u.workEmail?.trim()).filter((email): email is string => !!email);
  }

  /**
   * Fetch multiple users by their IDs (Bulk Read)
   */
  async findManyByIds(userIds: string[]): Promise<UserDocumentV2[]> {
    const objectIds = userIds.map((id) => this.toObjectIdStrict(id));
    return this.userModel.find({ _id: { $in: objectIds } }).exec();
  }

  /**
   * Update role information for multiple users at once (Bulk Write)
   */
  async updateManyRolesBulk(
    userIds: string[],
    roleId: string,
    roleType: string,
    session?: ClientSession,
  ): Promise<void> {
    const objectIds = userIds.map((id) => this.toObjectIdStrict(id));

    await this.userModel
      .updateMany(
        { _id: { $in: objectIds } },
        {
          $set: {
            roleId: this.toObjectIdStrict(roleId),
            role: roleType,
          },
        },
        { session },
      )
      .exec();
  }
}
