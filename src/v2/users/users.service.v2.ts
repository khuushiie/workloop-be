import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ClientSession, Types } from 'mongoose';
import * as ExcelJS from 'exceljs';
import { CreateUserData, CreateUserResult, UsersRepositoryV2 } from './users.repository.v2';
import { PaginationOptions, PopulateOptions, UserFilterQuery } from './interfaces';
import {
  ActiveUsersStatusResponseDtoV2,
  ActiveUserStatusType,
  CelebrationsResponseDtoV2,
  CreateUserDtoV2,
  CurrentUserMeDtoV2,
  DashboardStatsDtoV2,
  EmpStatsDtoV2,
  UpdateUserDtoV2,
  UserDashboardStatsDtoV2,
  UserDetailDtoV2,
  UserFilterItemDtoV2,
  UserListItemDtoV2,
  UserQueryDtoV2,
  UserStatsDtoV2,
} from './dto';
import { AddressType, UserRole } from './schemas';
import {
  computeFullName,
  getStatusString,
  mapUsersToListItems,
  mapUserToDetail,
  UserListDataMaps,
} from './mappers';
import { ApiResponseDto, PaginationMeta } from '../common/dto';
import { MasterConfigCategoryCode, MasterConfigServiceV2 } from '../master-config';
import { LeaveRepositoryV2 } from '../leave/leave.repository.v2';
import { TimesheetRepositoryV2 } from '../timesheet/timesheet.repository.v2';
import { AttendanceRepositoryV2 } from '../attendance/attendance.repository.v2';
import {
  PermissionCheckServiceV2,
  RoleRepositoryV2,
  RoleType,
  UserPermissionRepositoryV2,
} from '../rbac';
import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
import { FilesServiceV2 } from '../files/files.service.v2';
import { LicensesServiceV2 } from '../billing/licenses.service.v2';
import { TemplateMailerServiceV2 } from '../email/template-mailer.service.v2';

/**
 * Regex pattern for valid 24-character hex string (MongoDB ObjectId format)
 */
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * User context from JWT for access control
 */
export interface UserContext {
  sub: string;
  workEmail: string;
  role: string;
  organizationId: string | null;
}

/**
 * Raw paginated data structure for interceptor to wrap
 */
export interface PaginatedData<T> {
  data: T[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

@Injectable()
export class UsersServiceV2 {
  private readonly logger = new Logger(UsersServiceV2.name);

  constructor(
    private readonly usersRepository: UsersRepositoryV2,
    @Inject(forwardRef(() => MasterConfigServiceV2))
    private readonly masterConfigService: MasterConfigServiceV2,
    @Inject(forwardRef(() => LeaveRepositoryV2))
    private readonly leaveRepository: LeaveRepositoryV2,
    @Inject(forwardRef(() => TimesheetRepositoryV2))
    private readonly timesheetRepository: TimesheetRepositoryV2,
    @Inject(forwardRef(() => AttendanceRepositoryV2))
    private readonly attendanceRepository: AttendanceRepositoryV2,
    private readonly filesService: FilesServiceV2,
    private readonly userPermissionRepository: UserPermissionRepositoryV2,
    private readonly permissionCheckService: PermissionCheckServiceV2,
    @Inject(forwardRef(() => OrganizationRepositoryV2))
    private readonly organizationRepository: OrganizationRepositoryV2,
    @Inject(forwardRef(() => LicensesServiceV2))
    private readonly licensesService: LicensesServiceV2,
    @Inject(forwardRef(() => RoleRepositoryV2))
    private readonly roleRepository: RoleRepositoryV2,
    @Inject(forwardRef(() => TemplateMailerServiceV2))
    private readonly templateMailerService: TemplateMailerServiceV2,
  ) {}

  /**
   * Create a new user with all related data in a single transaction
   * If any operation fails, all changes are rolled back
   * @param organizationId - Caller's org (from req.user.organizationId). SuperAdmin may pass null; user.organizationId from DTO or context.
   */
  async createUser(
    dto: CreateUserDtoV2,
    organizationId?: string | null,
    options?: { bulkUpload?: boolean },
  ): Promise<ApiResponseDto<CreateUserResult>> {
    const effectiveOrgId =
      dto.organizationId != null ? dto.organizationId : (organizationId ?? undefined);
    if (effectiveOrgId) {
      await this.checkUserQuota(effectiveOrgId);
    }

    // Validate unique constraints before starting transaction (scope to same org as user will get)
    await this.validateUniqueConstraints(dto, effectiveOrgId);

    // Resolve status: master config ObjectId (employment_status) or default to active
    let statusId: Types.ObjectId | undefined;
    if (dto.status) {
      const valid = await this.masterConfigService.isActiveMasterConfig(
        dto.status,
        effectiveOrgId,
        'employment_status',
      );
      if (!valid) {
        throw new NotFoundException(
          'Status master config not found or not active (employment_status).',
        );
      }
      statusId = this.toObjectId(dto.status) ?? undefined;
    } else {
      statusId =
        (await this.masterConfigService.getEmploymentStatusId('active', effectiveOrgId)) ??
        undefined;
    }
    if (!statusId) {
      throw new NotFoundException(
        'Employment status not found in master config. Ensure employment_status (e.g. active) is seeded.',
      );
    }

    // Resolve role from roleId when provided (sync users_v2.role with roles_v2.type)
    const roleForUser =
      dto.roleId != null && dto.roleId !== ''
        ? ((await this.resolveRoleTypeFromRoleId(dto.roleId)) as UserRole)
        : UserRole.EMPLOYEE;

    // Build user data structure (organizationId: DTO override, else context, else null)
    const userData = this.buildUserData(dto, statusId, organizationId, roleForUser);

    // Create all records in a single transaction
    const result = await this.usersRepository.createUserWithRelations(userData);

    // Create permanent address if provided
    if (dto.permanentAddress) {
      const userId = result.user._id as Types.ObjectId;
      await this.usersRepository.upsertAddress(
        userId,
        {
          street: dto.permanentAddress.street,
          city: dto.permanentAddress.city,
          state: dto.permanentAddress.state,
          zipCode: dto.permanentAddress.zipCode,
          country: dto.permanentAddress.country,
        },
        AddressType.PERMANENT,
      );
    }

    // Sync roleId to user_permissions_v2 so RBAC effective permissions work
    const roleId = result.user.roleId ?? userData.user.roleId;
    if (roleId) {
      const userId = (result.user._id as Types.ObjectId).toString();
      const roleIdStr = typeof roleId === 'string' ? roleId : (roleId as Types.ObjectId).toString();
      await this.userPermissionRepository.assignRole(userId, roleIdStr);
      this.permissionCheckService.invalidateUser(userId);
    }

    const newUserId = (result.user._id as Types.ObjectId).toString();
    const orgId = effectiveOrgId;

    if (!options?.bulkUpload) {
      // Fire-and-forget: send welcome email to the new joiner
      this.templateMailerService.sendWelcomeNewJoinerEmail(newUserId).catch((err) => {
        this.logger.error(`Failed to send welcome email for ${newUserId}`, err);
      });

      // Fire-and-forget: announce the new joiner to all employees
      if (orgId) {
        this.templateMailerService.sendNewJoinerAnnouncementEmail(newUserId, orgId).catch((err) => {
          this.logger.error(`Failed to send new joiner announcement for ${newUserId}`, err);
        });
      }
    }

    return ApiResponseDto.success(result, 'User created successfully');
  }

  /**
   * Check organization user quota before creating a new user.
   * Throws BadRequestException if current user count >= userLimit.
   */
  private async checkUserQuota(organizationId: string): Promise<void> {
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) return;

    const userLimit = (org as { userLimit?: number | null }).userLimit;
    if (userLimit == null || typeof userLimit !== 'number') return;

    const currentCount = await this.organizationRepository.countTotalUsersInOrg(organizationId);
    if (currentCount >= userLimit) {
      throw new BadRequestException(
        'User limit reached. Please request additional seats for your organization.',
      );
    }
  }

  /**
   * Validate unique constraints and references before transaction
   */
  private async validateUniqueConstraints(
    dto: CreateUserDtoV2,
    organizationId?: string,
  ): Promise<void> {
    // Check email uniqueness (only when email is provided)
    if (dto.email) {
      const emailExists = await this.usersRepository.emailExists(dto.email);
      if (emailExists) {
        throw new ConflictException('Email already exists');
      }
    }

    // Check work email uniqueness (workEmail is required)
    const workEmailExists = await this.usersRepository.emailExists(dto.workEmail);
    if (workEmailExists) {
      throw new ConflictException('Work email already exists');
    }

    // Check employee ID uniqueness
    if (dto.employeeId) {
      const profileExists = await this.usersRepository.findProfileByEmployeeId(
        dto.employeeId,
        organizationId,
      );
      if (profileExists) {
        throw new ConflictException(`Employee ID '${dto.employeeId}' already exists`);
      }
    }

    // Resolve active status ID for validation
    const activeStatusId = await this.masterConfigService.getEmploymentStatusId(
      'active',
      organizationId,
    );

    // Validate reporting manager is an active user
    if (dto.reportingManager) {
      const isActiveReportingManager = await this.usersRepository.isActiveUser(
        dto.reportingManager,
        activeStatusId ?? undefined,
      );
      if (!isActiveReportingManager) {
        throw new NotFoundException('Reporting manager not found or is not an active user');
      }
    }

    // Validate functional manager is an active user
    if (dto.functionalManager) {
      const isActiveFunctionalManager = await this.usersRepository.isActiveUser(
        dto.functionalManager,
        activeStatusId ?? undefined,
      );
      if (!isActiveFunctionalManager) {
        throw new NotFoundException('Functional manager not found or is not an active user');
      }
    }

    // Validate roleId is an active role
    if (dto.roleId) {
      const isActiveRole = await this.usersRepository.isActiveRole(dto.roleId);
      if (!isActiveRole) {
        throw new NotFoundException('Role not found or is not active');
      }
    }

    // Validate department exists in MasterConfig
    if (dto.department) {
      const isValidDepartment = await this.masterConfigService.isActiveMasterConfig(
        dto.department,
        organizationId,
        'department',
      );
      if (!isValidDepartment) {
        throw new NotFoundException('Department not found or is not active in MasterConfig');
      }
    }

    // Validate designation exists in MasterConfig
    if (dto.designation) {
      const isValidDesignation = await this.masterConfigService.isActiveMasterConfig(
        dto.designation,
        organizationId,
        'designation',
      );
      if (!isValidDesignation) {
        throw new NotFoundException('Designation not found or is not active in MasterConfig');
      }
    }

    // Validate gender exists in MasterConfig (categoryCode: gender)
    if (dto.gender) {
      const isValidGender = await this.masterConfigService.isActiveMasterConfig(
        dto.gender,
        organizationId,
        'gender',
      );
      if (!isValidGender) {
        throw new NotFoundException('Gender not found or is not active in MasterConfig');
      }
    }
  }

  /**
   * Generate default password from firstName
   * Format: firstName@123
   */
  private generateDefaultPassword(firstName?: string): string {
    const name = firstName?.trim() || 'user';
    return `${name}@123`;
  }

  /**
   * Extract master config ID from a ref that may be ObjectId, string, or populated document.
   * Use before calling masterConfigService.findById() when the ref might be populated.
   */
  private getMasterConfigIdFromRef(ref: unknown): string | null {
    if (ref == null) return null;
    if (typeof ref === 'string' && OBJECT_ID_REGEX.test(ref)) return ref;
    if (typeof ref === 'object' && ref !== null) {
      const id = (ref as { _id?: unknown })._id ?? (ref as { id?: unknown }).id;
      if (id != null) return String(id);
    }
    return null;
  }

  /**
   * Resolve role type from roleId. Returns the role's type (Admin, HR, Manager, Employee, etc.)
   * or UserRole.EMPLOYEE if role has no type. Used to sync users_v2.role with roles_v2.type.
   */
  private async resolveRoleTypeFromRoleId(roleId: string | Types.ObjectId): Promise<string> {
    const role = await this.roleRepository.findById(roleId);
    if (!role?.type) return UserRole.EMPLOYEE;
    return role.type as string;
  }

  /**
   * Convert a string to ObjectId if it's a valid 24-character hex string
   * Returns undefined for invalid or empty values
   */
  private toObjectId(value: string | undefined | null): Types.ObjectId | undefined {
    if (!value) return undefined;
    if (typeof value === 'string' && OBJECT_ID_REGEX.test(value)) {
      return new Types.ObjectId(value);
    }
    return undefined;
  }

  /**
   * Build complete user data from DTO
   * @param statusId - ObjectId of employment_status master config (e.g. active)
   * @param contextOrganizationId - Caller's org (SuperAdmin can override via dto.organizationId)
   * @param resolvedRole - Pre-resolved role type (from roleId when provided); used to sync with roles_v2.type
   */
  private buildUserData(
    dto: CreateUserDtoV2,
    statusId: Types.ObjectId,
    contextOrganizationId?: string | null,
    resolvedRole?: UserRole | string,
  ): CreateUserData {
    // Auto-generate password as firstName@123
    const password = this.generateDefaultPassword(dto.firstName);

    const emailValue = dto.email?.trim();
    const organizationId =
      dto.organizationId != null
        ? (this.toObjectId(dto.organizationId) ?? undefined)
        : contextOrganizationId != null
          ? (this.toObjectId(contextOrganizationId) ?? undefined)
          : undefined;

    const roleValue = (resolvedRole ?? UserRole.EMPLOYEE) as UserRole;

    return {
      // User core data (password will be hashed by the schema pre-save hook)
      // Only set email when provided and non-empty; omit when null/empty to avoid duplicate key on null
      user: {
        ...(emailValue ? { email: emailValue.toLowerCase() } : {}),
        workEmail: dto.workEmail.toLowerCase(),
        password,
        role: roleValue,
        status: statusId,
        ...(organizationId != null ? { organizationId } : {}),
        roleId: this.toObjectId(dto.roleId),
        reportingManagerId: this.toObjectId(dto.reportingManager),
        functionalManagerId: this.toObjectId(dto.functionalManager),
        department: this.toObjectId(dto.department),
        designation: this.toObjectId(dto.designation),
      },

      // Profile data
      profile: {
        employeeId: dto.employeeId,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        gender: this.toObjectId(dto.gender),
        bloodGroup: dto.bloodGroup,
        UAN: dto.uanNumber,
        Aadhaar: dto.aadharCardNo,
        PAN: dto.panCardNo,
        dob: dto.dob ? new Date(dto.dob) : undefined,
        profilePic: dto.profilePic,
        motherName: dto.motherName,
        fatherName: dto.fatherName,
      },

      // Current Address (optional)
      address: dto.address
        ? {
            addressType: AddressType.CURRENT,
            street: dto.address.street,
            city: dto.address.city,
            state: dto.address.state,
            zipCode: dto.address.zipCode,
            country: dto.address.country,
          }
        : undefined,

      // Emergency Contact (optional)
      emergencyContact: dto.emergencyContact
        ? {
            name: dto.emergencyContact.name,
            relationshipId: dto.emergencyContact.relationshipId
              ? this.toObjectId(dto.emergencyContact.relationshipId)
              : undefined,
            phone: dto.emergencyContact.phone,
          }
        : undefined,

      // Bank Details (optional)
      bankDetails: dto.bankDetails
        ? {
            accountHolderName: dto.bankDetails.accountHolderName,
            accountNumber: dto.bankDetails.accountNumber,
            ifscCode: dto.bankDetails.ifscCode,
            bankName: dto.bankDetails.bankName,
            branchName: dto.bankDetails.branchName,
          }
        : undefined,

      // Employment Info (optional but joinDate is required)
      employmentInfo: {
        joinDate: dto.joinDate ? new Date(dto.joinDate) : undefined,
        workLocation: dto.workLocation,
        // employmentType and workMode are MasterConfig ObjectIds
        employmentType: this.toObjectId(dto.employmentType),
        workMode: this.toObjectId(dto.workMode),
      },

      // Education (optional array)
      education: dto.educationDetails
        ?.filter((edu) => edu.institutionName?.trim())
        .map((edu) => ({
          institutionName: edu.institutionName,
          discipline: new Types.ObjectId(edu.discipline),
          startDate: edu.startDate as unknown as Date,
          endDate: edu.endDate as unknown as Date,
          grade: edu.grade,
          percentage: edu.percentage,
          explainBreaks: edu.explainBreaks?.trim() || undefined,
        })),

      // Previous Employments (optional array)
      previousEmployments: dto.previousEmployments
        ?.filter((emp) => emp.employerName?.trim())
        .map((emp) => ({
          employerName: emp.employerName,
          designation: new Types.ObjectId(emp.designation),
          startDate: emp.startDate as unknown as Date,
          endDate: emp.endDate as unknown as Date,
          annualCTC: emp.annualCTC,
          reasonForLeaving: emp.breakReason,
        })),
    };
  }

  /**
   * Helper to create pagination metadata
   */
  private createPaginationMeta(total: number, page: number, limit: number): PaginationMeta {
    const totalPages = Math.ceil(total / limit);
    return {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    };
  }

  /**
   * Get employee stats: totalEmployees, activeEmployees, departments (active count from master config), newThisMonth.
   * Used by GET /v2/users/emp-stats.
   * @param organizationId - When set, stats are scoped to this organization (SuperAdmin passes undefined for all).
   */
  async getEmpStats(organizationId?: string | null): Promise<ApiResponseDto<EmpStatsDtoV2>> {
    const orgId = organizationId ?? undefined;
    const [totalEmployees, activeEmployees, departmentConfigs, newThisMonth] = await Promise.all([
      this.usersRepository.countTotalEmployees(orgId),
      this.usersRepository.countActiveEmployees(orgId),
      this.masterConfigService.findByCategoryCode('department', orgId, true),
      this.usersRepository.countNewEmployeesThisMonth(orgId),
    ]);
    const data: EmpStatsDtoV2 = {
      totalEmployees,
      activeEmployees,
      departments: departmentConfigs.length,
      newThisMonth,
    };
    return ApiResponseDto.success(data, 'Employee stats retrieved successfully');
  }

  /**
   * Get user stats for dashboard: total employees, active employees, total active departments (master config), new employees this month (by joining date).
   * Used by GET /v2/users/stats.
   * @param organizationId - When set, stats are scoped to this organization.
   */
  async getStats(organizationId?: string | null): Promise<ApiResponseDto<UserStatsDtoV2>> {
    const orgId = organizationId ?? undefined;
    const [totalEmployees, activeEmployees, departmentConfigs, newEmployeesThisMonth] =
      await Promise.all([
        this.usersRepository.countTotalEmployees(orgId),
        this.usersRepository.countActiveEmployees(orgId),
        this.masterConfigService.findByCategoryCode('department', orgId, true),
        this.usersRepository.countNewEmployeesByJoinDateThisMonth(orgId),
      ]);
    const data: UserStatsDtoV2 = {
      totalEmployees,
      activeEmployees,
      totalActiveDepartments: departmentConfigs.length,
      newEmployeesThisMonth,
    };
    return ApiResponseDto.success(data, 'Stats retrieved successfully');
  }

  /**
   * Get dashboard stats: active employees count, pending leave count, pending timesheet count.
   * Pending leave/timesheet include all pending statuses (pending_l1, pending, pending_l2, submitted, pending_admin; for timesheet also draft).
   * Used by GET /v2/users/dashboard/stats.
   * @param organizationId - When set, scope all counts to this organization. null = all records (SuperAdmin).
   */
  async getDashboardStats(
    organizationId?: string | null,
  ): Promise<ApiResponseDto<DashboardStatsDtoV2>> {
    const orgId = organizationId ?? undefined;
    const orgIdObj = organizationId ? new Types.ObjectId(organizationId) : null;
    const [activeEmployees, pendingLeave, pendingTimesheet] = await Promise.all([
      this.usersRepository.countActiveEmployees(orgId),
      this.leaveRepository.countAllPendingLeaveRequests(orgIdObj),
      this.timesheetRepository.countAllPendingTimesheets(orgId ?? null),
    ]);
    const data: DashboardStatsDtoV2 = {
      activeEmployees,
      pendingLeave,
      pendingTimesheet,
    };
    return ApiResponseDto.success(data, 'Dashboard stats retrieved successfully');
  }

  /**
   * Get admin dashboard stats (admin-only). Leave balance is for the admin user only;
   * timesheet hours this month, leave approved count, and pending timesheet requests are org-scoped when organizationId is set.
   * Used by GET /v2/users/dashboard/admin-stats.
   * @param user - Authenticated user context
   * @param organizationId - When set, scope timesheet/leave counts to this organization. null = all records (SuperAdmin).
   */
  async getAdminDashboardStats(
    user: UserContext,
    organizationId?: string | null,
  ): Promise<ApiResponseDto<UserDashboardStatsDtoV2>> {
    const leaveTypes = await this.masterConfigService.findByCategoryCode(
      'leave_type',
      user.organizationId ?? undefined,
      true,
    );
    const leaveBalancePromises = leaveTypes.map((lt) =>
      this.leaveRepository.getLeaveBalance(user.sub, (lt._id as Types.ObjectId).toString()),
    );
    const leaveBalances = await Promise.all(leaveBalancePromises);
    const leaveBalance = leaveBalances.reduce((sum, b) => sum + b.available, 0);

    const orgIdObj = organizationId ? new Types.ObjectId(organizationId) : null;
    const [timesheetHoursThisMonth, leaveApprovedThisQuarter, pendingTimesheetAll] =
      await Promise.all([
        this.timesheetRepository.getThisMonthHours({}, orgIdObj),
        this.leaveRepository.countAllApprovedLeaveRequestsInCurrentQuarter(orgIdObj),
        this.timesheetRepository.countAllPendingTimesheets(organizationId ?? null),
      ]);

    const data: UserDashboardStatsDtoV2 = {
      leaveBalance,
      timesheetHoursThisMonth,
      leaveApproved: leaveApprovedThisQuarter,
      pendingTimesheetRequests: pendingTimesheetAll,
    };
    return ApiResponseDto.success(data, 'Admin dashboard stats retrieved successfully');
  }

  /**
   * Get all active users with current attendance status for today (UTC).
   * Status: not_checked_in | checked_in | on_break | checked_out.
   * @param organizationId - When set, scope to this organization.
   */
  async getActiveUsersStatus(
    organizationId?: string | null,
  ): Promise<ApiResponseDto<ActiveUsersStatusResponseDtoV2>> {
    const orgId = organizationId ?? undefined;
    const activeUsers = await this.usersRepository.findActiveUsersWithProfileAndEmail(orgId);
    const userIds = activeUsers.map((u) => u.userId);
    if (userIds.length === 0) {
      const data: ActiveUsersStatusResponseDtoV2 = {
        users: [],
        counts: {
          not_checked_in: 0,
          checked_in: 0,
          on_break: 0,
          checked_out: 0,
        },
      };
      return ApiResponseDto.success(data, 'Active users status retrieved');
    }

    const now = new Date();
    const today = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
    );
    const attendanceRecords = await this.attendanceRepository.findAttendanceByUserIdsAndDateRange(
      userIds,
      today,
      today,
    );

    const attendanceByUserId = new Map<string, (typeof attendanceRecords)[0]>();
    for (const rec of attendanceRecords) {
      const uid = rec.userId?.toString?.() ?? '';
      if (uid) attendanceByUserId.set(uid, rec);
    }

    const counts = {
      not_checked_in: 0,
      checked_in: 0,
      on_break: 0,
      checked_out: 0,
    };

    const users: ActiveUsersStatusResponseDtoV2['users'] = activeUsers.map((u) => {
      const att = attendanceByUserId.get(u.userId);
      let status: ActiveUserStatusType = 'not_checked_in';
      if (att) {
        if (att.checkOutTime) {
          status = 'checked_out';
        } else {
          const hasActiveBreak = att.breaks?.some((b) => !b.endTime);
          status = hasActiveBreak ? 'on_break' : 'checked_in';
        }
      }
      counts[status] += 1;
      return {
        userId: u.userId,
        name: u.fullName,
        employeeId: u.employeeId,
        email: u.workEmail,
        status,
      };
    });

    const data: ActiveUsersStatusResponseDtoV2 = {
      users,
      counts,
    };
    return ApiResponseDto.success(data, 'Active users status retrieved');
  }

  /**
   * Get month joiners (current month UTC) and birthdays/anniversaries for a given date.
   * date defaults to today (UTC) if not provided.
   * @param organizationId - When set, scope to this organization.
   */
  async getCelebrations(
    dateStr?: string,
    organizationId?: string | null,
  ): Promise<ApiResponseDto<CelebrationsResponseDtoV2>> {
    let date: Date;
    if (dateStr) {
      const parts = dateStr.split('-').map(Number);
      const y = parts[0];
      const m = parts[1];
      const d = parts[2];
      if (
        y === undefined ||
        m === undefined ||
        d === undefined ||
        Number.isNaN(y) ||
        Number.isNaN(m) ||
        Number.isNaN(d) ||
        m < 1 ||
        m > 12 ||
        d < 1 ||
        d > 31
      ) {
        throw new BadRequestException('Invalid date format. Use YYYY-MM-DD.');
      }
      date = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    } else {
      const now = new Date();
      date = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
      );
    }
    const orgId = organizationId ?? undefined;

    const [monthJoiners, birthdays, anniversaries] = await Promise.all([
      this.usersRepository.findMonthJoiners(orgId),
      this.usersRepository.findBirthdaysOnDate(date, orgId),
      this.usersRepository.findAnniversariesOnDate(date, orgId),
    ]);

    const data: CelebrationsResponseDtoV2 = {
      monthJoiners,
      birthdays,
      anniversaries: anniversaries.map((a) => ({
        userId: a.userId,
        name: a.name,
        workEmail: a.workEmail,
        employeeId: a.employeeId,
        joinDate: new Date(a.joinDate).toISOString(),
        yearsOfService: a.yearsOfService,
      })),
    };
    return ApiResponseDto.success(data, 'Celebrations retrieved');
  }

  /**
   * Check if user is an admin (Admin or SuperAdmin role)
   */
  private isAdminUser(user?: UserContext): boolean {
    if (!user) return false;
    return user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
  }

  /**
   * True if user can see all users in filter dropdown:
   * Admin/SuperAdmin role, HR role, or user's department is HR (by display name).
   */
  private async canSeeAllUsersForFilter(user?: UserContext): Promise<boolean> {
    if (!user) return false;
    if (
      user.role === UserRole.ADMIN ||
      user.role === UserRole.SUPER_ADMIN ||
      user.role === UserRole.HR
    ) {
      return true;
    }
    const deptMap = await this.usersRepository.findDepartmentAndDesignationByUserIds([user.sub]);
    const deptInfo = deptMap.get(user.sub);
    const departmentName = deptInfo?.department?.trim().toUpperCase() ?? '';
    return departmentName === 'HR';
  }

  /**
   * Get direct reportee IDs for a user (reporting and optionally functional manager).
   * @param options.organizationId - When set (e.g. for Admin), restrict to reportees in this organization
   */
  async getDirectReporteeIds(
    userId: string,
    options: {
      includeFunctional?: boolean;
      organizationId?: string | null;
    } = {},
  ): Promise<string[]> {
    return this.usersRepository.findDirectReportees(userId, {
      includeFunctional: options.includeFunctional,
      organizationId: options.organizationId ?? undefined,
    });
  }

  /**
   * Get user IDs (strings) that belong to the given department.
   * Used for filtering timesheets by department.
   */
  async getUserIdListByDepartment(departmentId: string): Promise<string[]> {
    const objectId = this.toObjectId(departmentId);
    if (!objectId) return [];
    const ids = await this.usersRepository.findUserIdsByDepartment(objectId);
    return ids.map((id) => id.toString());
  }

  /**
   * Get display info (workEmail, fullName) for given user IDs.
   * Used by timesheet (and others) to enrich list responses.
   */
  async getDisplayInfoForUserIds(
    userIds: string[],
  ): Promise<Map<string, { fullName: string; workEmail: string }>> {
    if (userIds.length === 0) return new Map();
    const list = await this.usersRepository.findUserDisplayInfo(userIds);
    const map = new Map<string, { fullName: string; workEmail: string }>();
    for (const row of list) {
      map.set(row.userId, {
        fullName: row.fullName ?? '',
        workEmail: row.workEmail ?? '',
      });
    }
    return map;
  }

  /**
   * Get reporting and functional manager id/name for given user IDs.
   * Used by timesheet (and others) to enrich list responses.
   */
  async getManagerInfoForUserIds(userIds: string[]): Promise<
    Map<
      string,
      {
        reportingManagerId?: string;
        reportingManagerName?: string;
        functionalManagerId?: string;
        functionalManagerName?: string;
      }
    >
  > {
    if (userIds.length === 0) return new Map();
    const rows = await this.usersRepository.findManagerIdsByUserIds(userIds);
    const managerIds = new Set<string>();
    for (const row of rows) {
      if (row.reportingManagerId) managerIds.add(row.reportingManagerId);
      if (row.functionalManagerId) managerIds.add(row.functionalManagerId);
    }
    const profiles =
      managerIds.size > 0
        ? await this.usersRepository.findProfilesByUserIds(Array.from(managerIds))
        : [];
    const nameByUserId = new Map<string, string>();
    for (const p of profiles) {
      const uid = p.userId.toString();
      const fullName = [p.firstName ?? '', p.lastName ?? ''].filter(Boolean).join(' ').trim();
      nameByUserId.set(uid, fullName || '');
    }
    const result = new Map<
      string,
      {
        reportingManagerId?: string;
        reportingManagerName?: string;
        functionalManagerId?: string;
        functionalManagerName?: string;
      }
    >();
    for (const row of rows) {
      result.set(row.userId, {
        reportingManagerId: row.reportingManagerId,
        reportingManagerName: row.reportingManagerId
          ? nameByUserId.get(row.reportingManagerId)
          : undefined,
        functionalManagerId: row.functionalManagerId,
        functionalManagerName: row.functionalManagerId
          ? nameByUserId.get(row.functionalManagerId)
          : undefined,
      });
    }
    return result;
  }

  /**
   * Update a user's roleId (for RBAC / user-access).
   */
  async updateUserRole(userId: string, roleId: string, roleType: RoleType): Promise<void> {
    const update: { roleId: Types.ObjectId; role: RoleType } = {
      roleId: new Types.ObjectId(roleId),
      role: roleType,
    };
    update.role = roleType;
    await this.usersRepository.updateById(userId, {
      $set: update,
    });
  }

  /**
   * Get reportee IDs for a user (direct reports - both functional and reporting)
   * @param organizationId - When set (e.g. for Admin), restrict to reportees in this organization
   */
  private async getReporteeIds(userId: string, organizationId?: string | null): Promise<string[]> {
    return this.getDirectReporteeIds(userId, {
      organizationId: organizationId ?? undefined,
    });
  }

  /**
   * Find all users with filtering and pagination
   * Returns comprehensive user data including profile, bank details, employment info, etc.
   * Response is wrapped by global ResponseInterceptor
   *
   * Access Control:
   * - Admin/SuperAdmin: Can see all users by default, or only reportees if reporteesOnly=true
   * - Other roles: Can only see their direct reportees
   */
  async findAllUsers(
    query: UserQueryDtoV2,
    user?: UserContext,
  ): Promise<PaginatedData<UserListItemDtoV2>> {
    const filter: UserFilterQuery = {};

    if (query.role) {
      filter.role = query.role;
    }

    if (query.status) {
      const valid = await this.masterConfigService.isActiveMasterConfig(
        query.status,
        user?.organizationId ?? undefined,
        'employment_status',
      );
      if (valid) filter.status = this.toObjectId(query.status) ?? undefined;
    }

    if (query.email) {
      filter.email = query.email;
    }

    if (query.department) {
      filter.department = this.toObjectId(query.department) ?? query.department;
    }

    if (query.designation) {
      filter.designation = this.toObjectId(query.designation) ?? query.designation;
    }

    // Multi-tenant: scope to caller's organization when set (SuperAdmin has null)
    if (user?.organizationId != null) {
      filter.organizationId = this.toObjectId(user.organizationId) ?? user.organizationId;
    }

    // Pagination options (default: sort by work email A–Z)
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    // Employment type lives on employment_infos_v2, not users_v2.
    // Pre-filter: find user IDs whose employment info matches the given type.
    let employmentTypeUserIds: string[] | undefined;
    if (query.employmentType) {
      const empTypeId = this.toObjectId(query.employmentType);
      if (empTypeId) {
        const matchingEmpInfos =
          await this.usersRepository.findEmploymentInfoByEmploymentType(empTypeId);
        employmentTypeUserIds = matchingEmpInfos.map((e) => e.userId.toString());
        if (employmentTypeUserIds.length === 0) {
          return {
            data: [],
            pagination: this.createPaginationMeta(0, page, limit),
          };
        }
      }
    }
    const options: PaginationOptions & PopulateOptions = {
      page,
      limit,
      sortBy: query.sortBy ?? 'fullName',
      sortOrder: query.sortOrder ?? 'asc',
      populate: ['status'], // required so list items get correct status (active/inactive) from master config
    };

    // Determine if we should filter by reportees
    const isAdmin = this.isAdminUser(user);
    const shouldFilterByReportees = !isAdmin || query.reporteesOnly === true;

    // Get allowed user IDs based on access control
    let allowedUserIds: string[] | undefined;
    if (shouldFilterByReportees && user) {
      const reporteeIds = await this.getReporteeIds(user.sub, user.organizationId);
      // Include self in the list
      allowedUserIds = [user.sub, ...reporteeIds];

      // If no reportees and user is not in the list, return empty
      if (allowedUserIds.length === 0) {
        return {
          data: [],
          pagination: this.createPaginationMeta(0, page, limit),
        };
      }
    }

    // If filtering by name or employeeId, first find matching profiles
    let filterByUserIds: string[] | undefined;
    if (query.name || query.employeeId) {
      const matchingProfiles = await this.usersRepository.searchProfiles({
        name: query.name,
        employeeId: query.employeeId,
        organizationId: user?.organizationId ?? undefined,
      });
      filterByUserIds = matchingProfiles.map((p) => p.userId.toString());

      // If no profiles match, return empty result
      if (filterByUserIds.length === 0) {
        return {
          data: [],
          pagination: this.createPaginationMeta(0, page, limit),
        };
      }

      // Intersect with allowed user IDs if access control is in effect
      if (allowedUserIds) {
        const allowedSet = new Set(allowedUserIds);
        filterByUserIds = filterByUserIds.filter((id) => allowedSet.has(id));
        if (filterByUserIds.length === 0) {
          return {
            data: [],
            pagination: this.createPaginationMeta(0, page, limit),
          };
        }
      }
    } else if (allowedUserIds) {
      // No name/employeeId filter, but access control is in effect
      filterByUserIds = allowedUserIds;
    }

    // Intersect with employment type user IDs if filtering by employment type
    if (employmentTypeUserIds) {
      if (filterByUserIds) {
        const empTypeSet = new Set(employmentTypeUserIds);
        filterByUserIds = filterByUserIds.filter((id) => empTypeSet.has(id));
        if (filterByUserIds.length === 0) {
          return {
            data: [],
            pagination: this.createPaginationMeta(0, page, limit),
          };
        }
      } else {
        filterByUserIds = employmentTypeUserIds;
      }
    }

    // Get users from repository
    const { data: users, total } = await this.usersRepository.findUsers(
      filter,
      options,
      filterByUserIds,
    );

    // If no users, return empty
    if (users.length === 0) {
      return {
        data: [],
        pagination: this.createPaginationMeta(total, page, limit),
      };
    }

    // Collect all IDs needed for lookups
    const userIds = users.map((user) => user._id?.toString() ?? user.id);

    // Collect manager IDs (reporting and functional)
    const managerIds = new Set<string>();
    users.forEach((user) => {
      if (user.reportingManagerId) managerIds.add(user.reportingManagerId.toString());
      if (user.functionalManagerId) managerIds.add(user.functionalManagerId.toString());
    });

    // Collect department and designation IDs
    const departmentIds = new Set<string>();
    const designationIds = new Set<string>();
    users.forEach((user) => {
      if (user.department) departmentIds.add(user.department.toString());
      if (user.designation) designationIds.add(user.designation.toString());
    });

    // Fetch all related data in parallel
    const [
      profiles,
      bankDetails,
      employmentInfos,
      managerProfiles,
      allDepartments,
      allDesignations,
      allEmploymentTypes,
    ] = await Promise.all([
      this.usersRepository.findProfilesByUserIds(userIds),
      this.usersRepository.findBankDetailsByUserIds(userIds),
      this.usersRepository.findEmploymentInfoByUserIds(userIds),
      managerIds.size > 0
        ? this.usersRepository.findProfilesByUserIds(Array.from(managerIds))
        : Promise.resolve([]),
      this.masterConfigService.findByCategoryCode(
        'department',
        user?.organizationId ?? undefined,
        false,
      ),
      this.masterConfigService.findByCategoryCode(
        'designation',
        user?.organizationId ?? undefined,
        false,
      ),
      this.masterConfigService.findByCategoryCode(
        'employment_type',
        user?.organizationId ?? undefined,
        false,
      ),
    ]);

    const masterConfigs = [...allDepartments, ...allDesignations, ...allEmploymentTypes];

    // Build data maps for the mapper
    const dataMaps: UserListDataMaps = {
      profiles: new Map(profiles.map((p) => [p.userId.toString(), p])),
      bankDetails: new Map(bankDetails.map((b) => [b.userId.toString(), b])),
      employmentInfos: new Map(employmentInfos.map((e) => [e.userId.toString(), e])),
      managerNames: new Map(
        managerProfiles.map((p) => {
          const fullName = (p.firstName || '') + (p.lastName ? ' ' + p.lastName : '') || 'Unknown';
          return [p.userId.toString(), fullName.trim()];
        }),
      ),
      departmentNames: new Map(
        masterConfigs
          .filter((c) => c.categoryCode === 'department')
          .map((c) => {
            const id = c._id?.toString() ?? String(c._id);
            return [id, c.displayName];
          }),
      ),
      designationNames: new Map(
        masterConfigs
          .filter((c) => c.categoryCode === 'designation')
          .map((c) => {
            const id = c._id?.toString() ?? String(c._id);
            return [id, c.displayName];
          }),
      ),
      employmentTypeNames: new Map(
        masterConfigs
          .filter((c) => c.categoryCode === 'employment_type')
          .map((c) => {
            const id = c._id?.toString() ?? String(c._id);
            return [id, c.displayName];
          }),
      ),
    };

    // Map to response DTOs
    const mappedUsers = mapUsersToListItems(users, dataMaps);

    return {
      data: mappedUsers,
      pagination: this.createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Find current user (me) - slim response with manager names only.
   * Does not return full user detail; use findUserById for that.
   */
  async findCurrentUser(userId: string): Promise<ApiResponseDto<{ user: CurrentUserMeDtoV2 }>> {
    const user = await this.usersRepository.findUserById(userId, {
      populate: ['status'],
    });
    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }
    const profile = await this.usersRepository.findProfileByUserId(userId);
    const managerIds: string[] = [];
    if (user.reportingManagerId) managerIds.push(user.reportingManagerId.toString());
    if (user.functionalManagerId) managerIds.push(user.functionalManagerId.toString());
    let reportingManagerName: string | undefined;
    let functionalManagerName: string | undefined;
    if (managerIds.length > 0) {
      const profiles = await this.usersRepository.findProfilesByUserIds(managerIds);
      const idToName = new Map<string, string>();
      for (const p of profiles) {
        const id = p.userId?.toString();
        if (id) idToName.set(id, computeFullName(p));
      }
      if (user.reportingManagerId) {
        reportingManagerName = idToName.get(user.reportingManagerId.toString()) ?? undefined;
      }
      if (user.functionalManagerId) {
        functionalManagerName = idToName.get(user.functionalManagerId.toString()) ?? undefined;
      }
    }
    const userPayload: CurrentUserMeDtoV2 = {
      id: user._id?.toString() ?? userId,
      fullName: computeFullName(profile),
      email: user.email,
      workEmail: user.workEmail,
      role: user.role,
      profilePic: profile?.profilePic,
      status: getStatusString(user),
      isFirstLogin: user.isFirstLogin,
      roleId: user.roleId?.toString(),
      reportingManagerId: user.reportingManagerId?.toString(),
      functionalManagerId: user.functionalManagerId?.toString(),
      reportingManagerName,
      functionalManagerName,
      organizationId: (user as { organizationId?: unknown }).organizationId?.toString?.() ?? null,
    };

    const orgId = userPayload.organizationId;
    if (orgId) {
      const allRecords = await this.organizationRepository.findWeekOffHistoryByOrg(orgId);
      const latestRecord = allRecords[0];
      let orgDoc: Awaited<ReturnType<typeof this.organizationRepository.findById>> | null = null;
      if (latestRecord) {
        userPayload.weekOffConfig = {
          rules: latestRecord.rules,
          label: latestRecord.label,
          effectiveFrom:
            latestRecord.effectiveFrom instanceof Date
              ? latestRecord.effectiveFrom.toISOString()
              : String(latestRecord.effectiveFrom),
        };
      } else {
        orgDoc = await this.organizationRepository.findById(orgId);
        userPayload.weekOffConfig = orgDoc?.weekOffConfig
          ? {
              rules: orgDoc.weekOffConfig.rules,
              label: orgDoc.weekOffConfig.label,
            }
          : null;
      }

      if (!orgDoc) {
        orgDoc = await this.organizationRepository.findById(orgId);
      }
      if (orgDoc?.locationConfig) {
        userPayload.locationConfig = {
          enforceOfficeCheckin: orgDoc.locationConfig.enforceOfficeCheckin ?? false,
          latitude: orgDoc.locationConfig.latitude ?? null,
          longitude: orgDoc.locationConfig.longitude ?? null,
          allowedRadiusMeters: orgDoc.locationConfig.allowedRadiusMeters ?? 100,
        };
      } else {
        userPayload.locationConfig = null;
      }
    }

    return ApiResponseDto.success({ user: userPayload }, 'Current user retrieved successfully');
  }

  /**
   * Find user by ID
   * @param callerOrganizationId - When set, return 404 if target user is in a different org
   */
  async findUserById(
    id: string,
    options?: PopulateOptions,
    callerOrganizationId?: string | null,
  ): Promise<ApiResponseDto<UserDetailDtoV2>> {
    const userDetail = await this.getUserDetailById(id, options, callerOrganizationId);
    return ApiResponseDto.success(userDetail, 'User retrieved successfully');
  }

  /**
   * Get user detail DTO by ID (internal helper without wrapping)
   * @param callerOrganizationId - When set, throw 404 if target user's org does not match
   */
  private async getUserDetailById(
    id: string,
    options?: PopulateOptions,
    callerOrganizationId?: string | null,
  ): Promise<UserDetailDtoV2> {
    const user = await this.usersRepository.findUserById(id, options);

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }
    if (callerOrganizationId != null) {
      const targetOrgId = (
        user as { organizationId?: Types.ObjectId }
      ).organizationId?.toString?.();
      if (targetOrgId !== callerOrganizationId) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }
    }

    const managerIds: string[] = [];
    if (user.reportingManagerId) managerIds.push(user.reportingManagerId.toString());
    if (user.functionalManagerId) managerIds.push(user.functionalManagerId.toString());

    // Fetch emergency contact first so we can resolve relationshipId
    const emergencyContact = await this.usersRepository.findEmergencyContactByUserId(id);

    const userOrgId = (user as { organizationId?: Types.ObjectId }).organizationId?.toString();

    // Fetch all related data in parallel (including master config names, manager names, organization)
    const [
      profile,
      address,
      bankDetails,
      employmentInfo,
      educations,
      previousEmployments,
      departmentConfig,
      designationConfig,
      managerProfiles,
      relationshipConfig,
      organization,
      roleDoc,
    ] = await Promise.all([
      this.usersRepository.findProfileByUserId(id),
      this.usersRepository.findAddressByUserId(id, AddressType.CURRENT),
      this.usersRepository.findBankDetailsByUserId(id),
      this.usersRepository.findEmploymentInfoByUserId(id),
      this.usersRepository.findEducationByUserId(id),
      this.usersRepository.findPreviousEmploymentsByUserId(id),
      user.department ? this.masterConfigService.findById(user.department) : Promise.resolve(null),
      user.designation
        ? this.masterConfigService.findById(user.designation)
        : Promise.resolve(null),
      managerIds.length > 0
        ? this.usersRepository.findProfilesByUserIds(managerIds)
        : Promise.resolve([]),
      emergencyContact?.relationshipId
        ? this.masterConfigService.findById(emergencyContact.relationshipId)
        : Promise.resolve(null),
      userOrgId ? this.organizationRepository.findById(userOrgId) : Promise.resolve(null),
      user.roleId ? this.roleRepository.findById(user.roleId) : Promise.resolve(null),
    ]);

    const permanentAddress = await this.usersRepository.findAddressByUserId(
      id,
      AddressType.PERMANENT,
    );

    const managerNames = new Map<string, string>();
    for (const p of managerProfiles) {
      const uid = p.userId?.toString();
      if (uid) {
        managerNames.set(
          uid,
          [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || 'Unknown',
        );
      }
    }

    // Resolve status, gender, and employment type/mode display names (refs may be populated – pass ID only)
    const statusId = this.getMasterConfigIdFromRef(user.status);
    const genderId = this.getMasterConfigIdFromRef(profile?.gender);
    const employmentTypeId = this.getMasterConfigIdFromRef(employmentInfo?.employmentType);
    const workModeId = this.getMasterConfigIdFromRef(employmentInfo?.workMode);
    const [statusConfig, genderConfig, employmentTypeConfig, workModeConfig] = await Promise.all([
      statusId ? this.masterConfigService.findById(statusId) : Promise.resolve(null),
      genderId ? this.masterConfigService.findById(genderId) : Promise.resolve(null),
      employmentTypeId
        ? this.masterConfigService.findById(employmentTypeId)
        : Promise.resolve(null),
      workModeId ? this.masterConfigService.findById(workModeId) : Promise.resolve(null),
    ]);

    const detail = mapUserToDetail(user, {
      profile,
      address,
      permanentAddress,
      emergencyContact,
      bankDetails,
      employmentInfo,
      educations,
      previousEmployments,
      departmentName: departmentConfig?.displayName,
      designationName: designationConfig?.displayName,
      reportingManagerName: user.reportingManagerId
        ? managerNames.get(user.reportingManagerId.toString())
        : undefined,
      functionalManagerName: user.functionalManagerId
        ? managerNames.get(user.functionalManagerId.toString())
        : undefined,
      relationshipName: relationshipConfig?.displayName,
      statusName: statusConfig?.displayName,
      genderName: genderConfig?.displayName,
      employmentTypeName: employmentTypeConfig?.displayName,
      workModeName: workModeConfig?.displayName,
      organizationName: organization?.name ?? null,
      roleName: roleDoc?.name ?? null,
    });
    if (detail.profilePic) {
      detail.profilePic =
        (await this.filesService.getSignedUrlForProfileUrl(detail.profilePic)) ?? detail.profilePic;
    }
    return detail;
  }

  async updateUser(
    id: string,
    dto: UpdateUserDtoV2,
    callerOrganizationId?: string | null,
  ): Promise<ApiResponseDto<UserDetailDtoV2>> {
    // Check if user exists
    const existingUser = await this.usersRepository.findUserById(id);
    if (!existingUser) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }
    const existingOrgId = (
      existingUser as { organizationId?: Types.ObjectId }
    ).organizationId?.toString?.();
    if (callerOrganizationId != null) {
      if (existingOrgId !== callerOrganizationId) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }
    }

    // Employee ID and master-config checks must be scoped to the user's org (SuperAdmin has no caller org)
    const orgForValidation = callerOrganizationId ?? existingOrgId ?? undefined;

    // Validate unique constraints for changed values
    await this.validateUpdateConstraints(id, dto, existingUser, orgForValidation);

    // Update user core data
    await this.updateUserCore(id, dto, callerOrganizationId ?? undefined);

    // Sync roleId to user_permissions_v2 when role is updated (RBAC effective permissions)
    if (dto.roleId != null && dto.roleId !== '') {
      const roleIdStr =
        typeof dto.roleId === 'string' ? dto.roleId : (dto.roleId as Types.ObjectId).toString();
      await this.userPermissionRepository.assignRole(id, roleIdStr);
      this.permissionCheckService.invalidateUser(id);
    }

    // Update profile data
    await this.updateUserProfile(id, dto);

    // Update current address
    if (dto.address) {
      await this.upsertAddress(id, dto.address, AddressType.CURRENT);
    }

    // Update permanent address
    if (dto.permanentAddress) {
      await this.upsertAddress(id, dto.permanentAddress, AddressType.PERMANENT);
    }

    // Update emergency contact
    if (dto.emergencyContact) {
      await this.upsertEmergencyContact(id, dto.emergencyContact);
    }

    // Update bank details
    if (dto.bankDetails) {
      await this.upsertBankDetails(id, dto.bankDetails);
    }

    // Update employment info
    await this.updateEmploymentInfoFromDto(id, dto, callerOrganizationId ?? undefined);

    // Update education records (upsert)
    if (dto.educationDetails) {
      await this.upsertEducationRecords(id, dto.educationDetails);
    }

    // Update previous employment records (upsert)
    if (dto.previousEmployments) {
      await this.upsertPreviousEmploymentRecords(id, dto.previousEmployments);
    }

    // Return updated user details
    const userDetail = await this.getUserDetailById(id, undefined, callerOrganizationId);
    return ApiResponseDto.success(userDetail, 'User updated successfully');
  }

  /**
   * Validate unique constraints for update (skip if value unchanged)
   */
  private async validateUpdateConstraints(
    userId: string,
    dto: UpdateUserDtoV2,
    existingUser: import('./schemas').UserDocumentV2,
    organizationId?: string,
  ): Promise<void> {
    if (dto.email && dto.email.toLowerCase() !== existingUser?.email?.toLowerCase()) {
      const emailExists = await this.usersRepository.emailExists(dto.email);
      if (emailExists) {
        throw new ConflictException('Email already exists');
      }
    }

    // Check work email uniqueness (if changed)
    if (dto.workEmail && dto.workEmail.toLowerCase() !== existingUser.workEmail?.toLowerCase()) {
      const workEmailExists = await this.usersRepository.emailExists(dto.workEmail);
      if (workEmailExists) {
        throw new ConflictException('Work email already exists');
      }
    }

    // Check employee ID uniqueness (if changed)
    if (dto.employeeId) {
      const existingProfile = await this.usersRepository.findProfileByUserId(userId);
      if (existingProfile?.employeeId !== dto.employeeId) {
        const profileWithSameEmpId = await this.usersRepository.findProfileByEmployeeId(
          dto.employeeId,
          organizationId,
        );
        if (profileWithSameEmpId && profileWithSameEmpId.userId.toString() !== userId) {
          throw new ConflictException(`Employee ID '${dto.employeeId}' already exists`);
        }
      }
    }

    const activeStatusId = await this.masterConfigService.getEmploymentStatusId(
      'active',
      organizationId,
    );

    // Validate reporting manager
    if (dto.reportingManager) {
      const isActiveReportingManager = await this.usersRepository.isActiveUser(
        dto.reportingManager,
        activeStatusId ?? undefined,
      );
      if (!isActiveReportingManager) {
        throw new NotFoundException('Reporting manager not found or is not an active user');
      }
    }

    // Validate functional manager
    if (dto.functionalManager) {
      const isActiveFunctionalManager = await this.usersRepository.isActiveUser(
        dto.functionalManager,
        activeStatusId ?? undefined,
      );
      if (!isActiveFunctionalManager) {
        throw new NotFoundException('Functional manager not found or is not an active user');
      }
    }

    // Validate role
    if (dto.roleId) {
      const isActiveRole = await this.usersRepository.isActiveRole(dto.roleId);
      if (!isActiveRole) {
        throw new NotFoundException('Role not found or is not active');
      }
    }

    // Validate department
    if (dto.department) {
      const isValidDepartment = await this.masterConfigService.isActiveMasterConfig(
        dto.department,
        organizationId,
        'department',
      );
      if (!isValidDepartment) {
        throw new NotFoundException('Department not found or is not active in MasterConfig');
      }
    }

    // Validate designation
    if (dto.designation) {
      const isValidDesignation = await this.masterConfigService.isActiveMasterConfig(
        dto.designation,
        organizationId,
        'designation',
      );
      if (!isValidDesignation) {
        throw new NotFoundException('Designation not found or is not active in MasterConfig');
      }
    }

    // Validate gender (categoryCode: gender)
    if (dto.gender) {
      const isValidGender = await this.masterConfigService.isActiveMasterConfig(
        dto.gender,
        organizationId,
        'gender',
      );
      if (!isValidGender) {
        throw new NotFoundException('Gender not found or is not active in MasterConfig');
      }
    }
  }

  /**
   * Update user core fields.
   * status: accepts master config ID (employment_status) or filter code (active/inactive/terminated); validated and saved as ObjectId.
   * role: when roleId is provided, derived from role.type (Admin, HR, Manager, Employee) and synced to user table.
   */
  private async updateUserCore(
    userId: string,
    dto: UpdateUserDtoV2,
    organizationId?: string,
  ): Promise<void> {
    const updateData: Record<string, unknown> = {};

    updateData.email = dto?.email?.trim()?.toLowerCase() ?? undefined;
    updateData.workEmail = dto?.workEmail?.trim()?.toLowerCase() ?? undefined;
    if (dto.roleId != null && dto.roleId !== '') {
      updateData.role = await this.resolveRoleTypeFromRoleId(dto.roleId);
    }
    if (dto.status) {
      let statusId: Types.ObjectId | undefined;
      if (OBJECT_ID_REGEX.test(String(dto.status).trim())) {
        const valid = await this.masterConfigService.isActiveMasterConfig(
          dto.status,
          organizationId,
          'employment_status',
        );
        if (valid) statusId = this.toObjectId(dto.status) ?? undefined;
        else
          throw new NotFoundException(
            'Status master config not found or not active (employment_status)',
          );
      } else {
        statusId =
          (await this.masterConfigService.getEmploymentStatusId(dto.status, organizationId)) ??
          undefined;
        if (!statusId)
          throw new NotFoundException(
            'Employment status not found. Use a valid master config ID or filter code (active/inactive/terminated).',
          );
      }
      if (statusId) updateData.status = statusId;
    }
    updateData.roleId = dto.roleId;
    updateData.reportingManagerId = dto.reportingManager;
    updateData.functionalManagerId = dto?.functionalManager ?? undefined;
    updateData.department = dto?.department ?? undefined;
    updateData.designation = dto?.designation ?? undefined;

    if (Object.keys(updateData).length > 0) {
      await this.usersRepository.updateUser(userId, updateData);
    }
  }

  /**
   * Update user profile fields
   */
  private async updateUserProfile(userId: string, dto: UpdateUserDtoV2): Promise<void> {
    const updateData: Record<string, unknown> = {};

    updateData.employeeId = dto?.employeeId ?? undefined;
    updateData.firstName = dto?.firstName ?? undefined;
    updateData.lastName = dto?.lastName ?? undefined;
    updateData.phone = dto?.phone ?? undefined;
    updateData.gender = this.toObjectId(dto?.gender ?? undefined);
    updateData.bloodGroup = dto?.bloodGroup ?? undefined;
    updateData.UAN = dto?.uanNumber ?? undefined;
    updateData.Aadhaar = dto?.aadharCardNo ?? undefined;
    updateData.PAN = dto?.panCardNo ?? undefined;
    updateData.dob = dto?.dob ?? undefined;
    updateData.profilePic = dto?.profilePic ?? undefined;
    updateData.motherName = dto?.motherName ?? undefined;
    updateData.fatherName = dto?.fatherName ?? undefined;

    if (Object.keys(updateData).length > 0) {
      await this.usersRepository.updateProfile(userId, updateData);
    }
  }

  /**
   * Upsert address (create if not exists, update if exists)
   */
  private async upsertAddress(
    userId: string,
    addressDto: UpdateUserDtoV2['address'],
    addressType: string = AddressType.CURRENT,
  ): Promise<void> {
    if (!addressDto) return;

    await this.usersRepository.upsertAddress(
      userId,
      {
        street: addressDto.street,
        city: addressDto.city,
        state: addressDto.state,
        zipCode: addressDto.zipCode,
        country: addressDto.country,
      },
      addressType,
    );
  }

  /**
   * Upsert emergency contact
   */
  private async upsertEmergencyContact(
    userId: string,
    contactDto: UpdateUserDtoV2['emergencyContact'],
  ): Promise<void> {
    if (!contactDto) return;

    await this.usersRepository.upsertEmergencyContact(userId, {
      name: contactDto.name,
      relationshipId: contactDto.relationshipId
        ? this.toObjectId(contactDto.relationshipId)
        : undefined,
      phone: contactDto.phone,
    });
  }

  /**
   * Upsert bank details
   */
  private async upsertBankDetails(
    userId: string,
    bankDto: UpdateUserDtoV2['bankDetails'],
  ): Promise<void> {
    if (!bankDto) return;

    await this.usersRepository.upsertBankDetails(userId, {
      accountHolderName: bankDto.accountHolderName,
      accountNumber: bankDto.accountNumber,
      ifscCode: bankDto.ifscCode,
      bankName: bankDto.bankName,
      branchName: bankDto.branchName,
    });
  }

  /**
   * Update employment info from DTO.
   * employmentType and workMode: master config IDs; validated and saved as ObjectIds.
   */
  private async updateEmploymentInfoFromDto(
    userId: string,
    dto: UpdateUserDtoV2,
    organizationId?: string,
  ): Promise<void> {
    const updateData: Record<string, unknown> = {};

    if (dto.joinDate) updateData.joinDate = dto.joinDate;
    if (dto.workLocation) updateData.workLocation = dto.workLocation;
    if (dto.employmentType) {
      if (!OBJECT_ID_REGEX.test(String(dto.employmentType).trim())) {
        throw new NotFoundException(
          'Employment type must be a valid master config ID (employment_type).',
        );
      }
      const valid = await this.masterConfigService.isActiveMasterConfig(
        dto.employmentType,
        organizationId,
        'employment_type',
      );
      if (!valid)
        throw new NotFoundException('Employment type master config not found or not active.');
      updateData.employmentType = this.toObjectId(dto.employmentType);
    }
    if (dto.workMode) {
      if (!OBJECT_ID_REGEX.test(String(dto.workMode).trim())) {
        throw new NotFoundException('Work mode must be a valid master config ID (work_mode).');
      }
      const valid = await this.masterConfigService.isActiveMasterConfig(
        dto.workMode,
        organizationId,
        'work_mode',
      );
      if (!valid) throw new NotFoundException('Work mode master config not found or not active.');
      updateData.workMode = this.toObjectId(dto.workMode);
    }

    if (Object.keys(updateData).length > 0) {
      const existingInfo = await this.usersRepository.findEmploymentInfoByUserId(userId);
      if (existingInfo) {
        await this.usersRepository.updateEmploymentInfo(userId, updateData);
      } else {
        await this.usersRepository.createEmploymentInfo({
          ...updateData,
          userId,
        } as never);
      }
    }
  }

  /**
   * Replace education records: delete all for user, then create from DTO.
   * Avoids duplicates when the frontend does not send ids.
   */
  private async upsertEducationRecords(
    userId: string,
    educationDtos: UpdateUserDtoV2['educationDetails'],
  ): Promise<void> {
    if (!educationDtos || educationDtos.length === 0) return;

    await this.usersRepository.deleteEducationByUserId(userId);

    for (const edu of educationDtos) {
      const institutionName = edu.institutionName && String(edu.institutionName).trim();
      const hasData =
        institutionName ||
        (edu.discipline && String(edu.discipline).trim()) ||
        edu.startDate ||
        edu.endDate ||
        (edu.grade && String(edu.grade).trim()) ||
        edu.percentage !== undefined ||
        (edu.explainBreaks && String(edu.explainBreaks).trim());
      if (!hasData) continue;
      if (!institutionName) {
        throw new BadRequestException('Each education entry must include an institution name.');
      }

      const eduData: Record<string, unknown> = {
        userId,
        institutionName,
      };
      if (edu.discipline) eduData.discipline = String(edu.discipline).trim();
      if (edu.startDate) eduData.startDate = edu.startDate as unknown as Date;
      if (edu.endDate) eduData.endDate = edu.endDate as unknown as Date;
      if (edu.grade) eduData.grade = String(edu.grade).trim();
      if (edu.percentage !== undefined) eduData.percentage = edu.percentage;
      if (edu.explainBreaks !== undefined && String(edu.explainBreaks).trim())
        eduData.explainBreaks = String(edu.explainBreaks).trim();

      await this.usersRepository.createEducation(eduData as never);
    }
  }

  /**
   * Upsert previous employment records
   */
  private async upsertPreviousEmploymentRecords(
    userId: string,
    employmentDtos: UpdateUserDtoV2['previousEmployments'],
  ): Promise<void> {
    if (!employmentDtos || employmentDtos.length === 0) return;

    await this.usersRepository.deletePreviousEmploymentsByUserId(userId);

    for (const emp of employmentDtos) {
      const employerName = emp.employerName && String(emp.employerName).trim();
      const hasData =
        employerName ||
        emp.designation ||
        emp.startDate ||
        emp.endDate ||
        emp.annualCTC !== undefined ||
        (emp.breakReason && String(emp.breakReason).trim());
      if (!hasData) continue;
      if (!employerName) {
        throw new BadRequestException(
          'Each previous employment entry must include an employer name.',
        );
      }

      const empData: Record<string, unknown> = {
        userId,
        employerName,
      };
      if (emp.designation) empData.designation = String(emp.designation).trim();
      if (emp.startDate) empData.startDate = emp.startDate as unknown as Date;
      if (emp.endDate) empData.endDate = emp.endDate as unknown as Date;
      if (emp.annualCTC !== undefined) empData.annualCTC = emp.annualCTC;
      if (emp.breakReason) empData.reasonForLeaving = String(emp.breakReason).trim();

      await this.usersRepository.createPreviousEmployment(empData as never);
    }
  }

  /**
   * Delete user and all related data permanently
   * @param callerOrganizationId - When set, return 404 if target user is in a different org
   * @param retainLicense - When true (default), purchased seat count is unchanged. When false,
   *   one license is released (userLimit − 1) if still at or above the plan minimum purchased seats.
   * @param performedByUserId - User ID of who performed the delete (subscription history / audit).
   */
  async deleteUser(
    id: string,
    callerOrganizationId?: string | null,
    retainLicense: boolean = true,
    performedByUserId?: string | null,
  ): Promise<ApiResponseDto<{ deleted: boolean }>> {
    // Check if user exists
    const user = await this.usersRepository.findUserById(id);
    if (!user) {
      throw new NotFoundException(`User not found`);
    }
    const targetOrgId = (user as { organizationId?: Types.ObjectId }).organizationId?.toString?.();
    if (callerOrganizationId != null && targetOrgId !== callerOrganizationId) {
      throw new NotFoundException(`User not found`);
    }

    console.log('targetOrgId', targetOrgId);
    console.log('retainLicense', retainLicense);

    if (targetOrgId && !retainLicense) {
      await this.licensesService.ensureCanReleaseOneLicense(targetOrgId);
    }

    const deleted = await this.usersRepository.deleteAllUserData(id);

    if (targetOrgId) {
      if (retainLicense) {
        try {
          const auditUserId =
            performedByUserId && OBJECT_ID_REGEX.test(performedByUserId) ? performedByUserId : id;
          await this.licensesService.logEmployeeDeletedRetain(targetOrgId, auditUserId, id);
        } catch (err) {
          console.error('[UsersService] License audit failed after user delete:', err);
        }
      } else {
        await this.licensesService.releaseOneLicenseAfterEmployeeDelete(
          targetOrgId,
          performedByUserId ?? null,
          id,
        );
      }
    }

    return ApiResponseDto.success({ deleted }, 'User deleted successfully');
  }

  /**
   * Paginated users with role, department and manager names.
   * When organizationId is provided, only users in that org are returned.
   */
  async findUsersWithRoles(options: {
    page?: number;
    limit?: number;
    search?: string;
    organizationId?: string;
  }): Promise<{ data: Record<string, unknown>[]; total: number }> {
    return this.usersRepository.findUsersWithRoles(options);
  }

  /**
   * Get users for filter/dropdown purposes with minimal data (id and fullName)
   * Used for dropdowns, selects, and filter components that need minimal data
   * No pagination - returns all matching users
   *
   * Access Control:
   * - Admin/SuperAdmin/HR (role) or user's department is HR: Can see all users by default, or only reportees if reporteesOnly=true
   * - Other roles: Can only see their direct reportees
   *
   * @param includeInactive - If true, includes inactive users. Default: false (only active users)
   * @param reporteesOnly - If true, returns only reportees even for admins/HR. Default: false
   * @param user - Current user context for access control
   */
  async getUsersForFilter(
    includeInactive = false,
    reporteesOnly = false,
    user?: UserContext,
    organizationId?: string,
  ): Promise<UserFilterItemDtoV2[]> {
    // Admin/SuperAdmin, HR role, or HR department can see all users unless reporteesOnly=true
    const canSeeAll = await this.canSeeAllUsersForFilter(user);
    const shouldFilterByReportees = !canSeeAll || reporteesOnly;

    // SuperAdmin (no org on JWT) can pass an explicit organizationId to scope results;
    // non-SuperAdmin users are always scoped to their own org regardless of the param.
    const effectiveOrgId = user?.organizationId ?? organizationId ?? undefined;

    let allowedUserIds: string[] | undefined;
    if (shouldFilterByReportees && user) {
      const reporteeIds = await this.getReporteeIds(user.sub, user.organizationId);
      // Include self in the list
      allowedUserIds = [user.sub, ...reporteeIds];
    }

    const users = await this.usersRepository.findUsersForFilter({
      includeInactive,
      select: ['_id'],
      userIds: allowedUserIds,
      organizationId: effectiveOrgId,
    });

    if (users.length === 0) {
      return [];
    }

    const profiles = await this.usersRepository.findProfilesByUserIds(users.map((u) => u._id));

    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    return users.map((u) => {
      const id = u._id.toString();
      const profile = profileMap.get(id);
      const fullName = (profile?.get('fullName') as string) || 'Unknown';
      const empCode = (profile?.get('empCode') as string) || 'Unknown';
      return { id, fullName, empCode };
    });
  }

  /**
   * Get ALL active users in the caller's organization with id and fullName.
   * No reportee filtering — returns every active user in the org.
   * Used for participant pickers (e.g. game booking) where any employee can be selected.
   */
  async getAllOrgUsersForFilter(
    user?: UserContext,
    organizationId?: string,
  ): Promise<UserFilterItemDtoV2[]> {
    const effectiveOrgId = user?.organizationId ?? organizationId ?? undefined;

    const users = await this.usersRepository.findUsersForFilter({
      includeInactive: false,
      select: ['_id'],
      organizationId: effectiveOrgId,
    });

    if (users.length === 0) return [];

    const profiles = await this.usersRepository.findProfilesByUserIds(users.map((u) => u._id));
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    return users.map((u) => {
      const id = u._id.toString();
      const profile = profileMap.get(id);
      const fullName = (profile?.get('fullName') as string) || 'Unknown';
      const empCode = (profile?.get('employeeId') as string) || 'Unknown';
      return { id, empCode, fullName };
    });
  }

  /**
   * Update role information for multiple users at once
   */
  async updateManyUserRoles(
    userIds: string[],
    roleId: string,
    roleType: RoleType,
    session?: ClientSession,
  ): Promise<void> {
    await this.usersRepository.updateManyRolesBulk(userIds, roleId, roleType, session);
  }

  /** Bulk upload template column headers (order matters for parsing) */
  private static readonly BULK_TEMPLATE_HEADERS = [
    'Work Email',
    'Employee Id',
    'First Name',
    'Last Name',
    'Phone',
    'Date of Birth',
    'Gender',
    'Department',
    'Designation',
    'Join Date',
    'Status',
    'Role',
    'Employment Type',
    'Emergency Contact Name',
    'Emergency Contact Phone',
    'Emergency Contact Relationship',
  ] as const;

  /** Marker prefix for error annotation rows — skipped during re-upload parsing */
  private static readonly BULK_ERROR_MARKER = '[BULK_UPLOAD_ERROR]';

  private buildBulkUploadUserSummaryMessage(
    created: number,
    failed: number,
    totalRows: number,
  ): string {
    if (totalRows === 0) {
      return 'No rows were processed.';
    }
    if (failed === 0) {
      return `All ${created} employee${created === 1 ? '' : 's'} were imported successfully.`;
    }
    if (created === 0) {
      return 'No employees could be imported. Check required columns, match reference values exactly, and ensure work emails and employee IDs are unique. Then try again.';
    }
    return `Imported ${created} of ${totalRows} row${totalRows === 1 ? '' : 's'}. ${failed} row${failed === 1 ? '' : 's'} could not be imported—fix your file using the template and try again, or add employees individually.`;
  }

  /**
   * Generate and return bulk user upload template as Excel buffer.
   * Includes headers, example row, and reference tables with allowed values (org-scoped).
   */
  async downloadBulkTemplate(organizationId: string | null): Promise<Buffer> {
    if (!organizationId) {
      throw new BadRequestException(
        'Organization context is required to download the bulk user template.',
      );
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Bulk User Upload');

    const headers = [...UsersServiceV2.BULK_TEMPLATE_HEADERS];
    const headerRow = sheet.addRow(headers);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE0E0E0' },
      };
    });

    sheet.columns = [
      { width: 50 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 18 },
      { width: 16 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 30 },
    ];

    sheet.addRow([
      'john.doe@company.com',
      'EMP001',
      'John',
      'Doe',
      '9876543210',
      '1990-05-15',
      'Male',
      'Engineering',
      'Engineer',
      '2026-01-15',
      'Active',
      'Employee',
      'Permanent',
      'Jane Doe',
      '9123450011',
      'Spouse',
    ]);

    for (let i = 0; i < 10; i++) {
      sheet.addRow([]);
    }

    let _refStartRow = 13;
    const refCategories: Array<{
      categoryCode: MasterConfigCategoryCode;
      label: string;
    }> = [
      {
        categoryCode: MasterConfigCategoryCode.EMPLOYMENT_STATUS,
        label: 'Status',
      },
      { categoryCode: MasterConfigCategoryCode.GENDER, label: 'Gender' },
      {
        categoryCode: MasterConfigCategoryCode.DEPARTMENT,
        label: 'Department',
      },
      {
        categoryCode: MasterConfigCategoryCode.DESIGNATION,
        label: 'Designation',
      },
      {
        categoryCode: MasterConfigCategoryCode.EMPLOYMENT_TYPE,
        label: 'Employment Type',
      },
      {
        categoryCode: MasterConfigCategoryCode.RELATIONSHIP,
        label: 'Emergency Contact Relationship',
      },
    ];

    for (const { categoryCode, label } of refCategories) {
      const opts = await this.masterConfigService.findByCategoryCode(
        categoryCode,
        organizationId,
        true,
      );
      const labels = opts
        .map((o) => (o as { displayName?: string }).displayName || '')
        .filter(Boolean);
      sheet.addRow([`${label} (use exact value):`, labels.join(', ')]);
      _refStartRow++;
    }

    sheet.addRow([]);
    const roleOpts = await this.roleRepository.findAllRoles(true, organizationId);
    const roleNames = roleOpts.map((r) => r.name).filter(Boolean);
    sheet.addRow(['Role (use exact value):', roleNames.join(', ')]);

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as unknown as Buffer;
  }

  /**
   * Generate an Excel workbook containing only the failed rows from a bulk upload,
   * with field-wise error annotations and correction hints placed in the same column
   * as the field they refer to. Error/hint/separator rows are prefixed with
   * BULK_ERROR_MARKER so they are automatically skipped on re-upload.
   */
  private async generateBulkUploadErrorExcel(
    failedRows: Array<{
      parsedRow: {
        workEmail: string;
        employeeId: string;
        firstName: string;
        lastName: string;
        phone: string;
        dateOfBirth: string;
        gender: string;
        department: string;
        designation: string;
        joinDate: string;
        status: string;
        role: string;
        employmentType: string;
        emergencyContactName: string;
        emergencyContactPhone: string;
        emergencyContactRelationship: string;
      };
      fieldErrors: Array<{ field: string; message: string }>;
    }>,
    allowedValuesMap: Record<string, string[]>,
    summary: { totalRows: number; created: number; failed: number },
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Upload Errors');
    const MARKER = UsersServiceV2.BULK_ERROR_MARKER;
    const headers = [...UsersServiceV2.BULK_TEMPLATE_HEADERS];

    sheet.columns = [
      { width: 50 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 18 },
      { width: 18 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 18 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 25 },
      { width: 30 },
    ];

    const headerRow = sheet.addRow(headers);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF4472C4' },
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin' },
        bottom: { style: 'thin' },
        left: { style: 'thin' },
        right: { style: 'thin' },
      };
    });

    const dataFill: ExcelJS.Fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFF8E1' },
    };
    const errorFill: ExcelJS.Fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFCDD2' },
    };
    const hintFill: ExcelJS.Fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE3F2FD' },
    };
    const separatorFill: ExcelJS.Fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' },
    };
    const thinBorder: Partial<ExcelJS.Borders> = {
      bottom: { style: 'thin', color: { argb: 'FFBDBDBD' } },
    };

    const fieldHints: Record<string, string> = {
      'Work Email': 'Must be a valid, unique email address',
      'Employee Id': 'Must be unique within the organization',
      Phone: 'Enter a valid phone number',
      'Date of Birth': 'Format: YYYY-MM-DD (e.g., 1990-05-15)',
      'Join Date': 'Format: YYYY-MM-DD (e.g., 2024-01-15)',
      'Emergency Contact Phone': 'Enter a valid phone number',
    };

    for (const { parsedRow: p, fieldErrors } of failedRows) {
      const dataValues = [
        p.workEmail,
        p.employeeId,
        p.firstName,
        p.lastName,
        p.phone,
        p.dateOfBirth,
        p.gender,
        p.department,
        p.designation,
        p.joinDate,
        p.status,
        p.role,
        p.employmentType,
        p.emergencyContactName,
        p.emergencyContactPhone,
        p.emergencyContactRelationship,
      ];
      const dataRow = sheet.addRow(dataValues);
      dataRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = dataFill;
        cell.border = thinBorder;
      });

      const errorValues: string[] = headers.map((h, idx) => {
        if (idx === 0) return '';
        const msgs = fieldErrors.filter((e) => e.field === h).map((e) => e.message);
        return msgs.length ? `⚠ ${msgs.join('; ')}` : '';
      });
      const workEmailMsgs = fieldErrors.filter((e) => e.field === headers[0]).map((e) => e.message);
      errorValues[0] = workEmailMsgs.length
        ? `${MARKER} ⚠ ERRORS — Work Email: ${workEmailMsgs.join('; ')}`
        : `${MARKER} ⚠ ERRORS`;
      const errorRow = sheet.addRow(errorValues);
      errorRow.eachCell({ includeEmpty: true }, (cell) => {
        const hasError = String(cell.value ?? '').includes('⚠');
        cell.fill = hasError
          ? errorFill
          : {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFFCE4EC' },
            };
        cell.font = { bold: hasError, color: { argb: 'FFC62828' }, size: 10 };
        cell.alignment = { wrapText: true, vertical: 'top' };
      });

      const hintValues: string[] = headers.map((h, idx) => {
        if (idx === 0) return '';
        const hasFieldError = fieldErrors.some((e) => e.field === h);
        if (!hasFieldError) return '';
        const allowed = allowedValuesMap[h];
        if (allowed?.length) return `Allowed: ${allowed.join(', ')}`;
        return fieldHints[h] ?? '';
      });
      const workEmailHint = workEmailMsgs.length ? (fieldHints['Work Email'] ?? '') : '';
      hintValues[0] = workEmailHint
        ? `${MARKER} ✓ HINTS — Work Email: ${workEmailHint}`
        : `${MARKER} ✓ CORRECTION HINTS`;
      const hintRow = sheet.addRow(hintValues);
      hintRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = hintFill;
        cell.font = { italic: true, color: { argb: 'FF1565C0' }, size: 10 };
        cell.alignment = { wrapText: true, vertical: 'top' };
      });

      const sepValues = headers.map((_, i) => (i === 0 ? MARKER : ''));
      const sepRow = sheet.addRow(sepValues);
      sepRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = separatorFill;
      });
      sepRow.height = 6;
    }

    sheet.addRow([]);

    const refCategories: Array<{
      categoryCode: MasterConfigCategoryCode;
      label: string;
    }> = [
      {
        categoryCode: MasterConfigCategoryCode.EMPLOYMENT_STATUS,
        label: 'Status',
      },
      { categoryCode: MasterConfigCategoryCode.GENDER, label: 'Gender' },
      {
        categoryCode: MasterConfigCategoryCode.DEPARTMENT,
        label: 'Department',
      },
      {
        categoryCode: MasterConfigCategoryCode.DESIGNATION,
        label: 'Designation',
      },
      {
        categoryCode: MasterConfigCategoryCode.EMPLOYMENT_TYPE,
        label: 'Employment Type',
      },
      {
        categoryCode: MasterConfigCategoryCode.RELATIONSHIP,
        label: 'Emergency Contact Relationship',
      },
    ];
    for (const { label } of refCategories) {
      const vals = allowedValuesMap[label] ?? [];
      if (vals.length) {
        sheet.addRow([`${label} (use exact value):`, vals.join(', ')]);
      }
    }
    const roleVals = allowedValuesMap['Role'] ?? [];
    if (roleVals.length) {
      sheet.addRow([]);
      sheet.addRow(['Role (use exact value):', roleVals.join(', ')]);
    }

    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.columns = [{ width: 30 }, { width: 50 }];
    summarySheet.addRow(['Bulk Upload Error Report', '']);
    summarySheet.getRow(1).font = { bold: true, size: 14 };
    summarySheet.addRow([]);
    summarySheet.addRow(['Generated', new Date().toISOString()]);
    summarySheet.addRow(['Total Rows Processed', summary.totalRows]);
    summarySheet.addRow(['Successfully Created', summary.created]);
    summarySheet.addRow(['Failed', summary.failed]);
    summarySheet.addRow([]);
    summarySheet.addRow(['Instructions', '']);
    summarySheet.getRow(summarySheet.rowCount).font = { bold: true, size: 12 };
    summarySheet.addRow(['1.', 'Go to the "Upload Errors" sheet.']);
    summarySheet.addRow(['2.', 'Review the data rows (yellow) and their errors (red) below.']);
    summarySheet.addRow(['3.', 'Correct the values in the data rows directly.']);
    summarySheet.addRow([
      '4.',
      'Do NOT delete the red/blue/gray annotation rows — they are ignored automatically on re-upload.',
    ]);
    summarySheet.addRow([
      '5.',
      'Save the file and re-upload it using the same bulk upload feature.',
    ]);
    summarySheet.addRow([
      '6.',
      'Allowed values for each field are shown in the "Upload Errors" sheet below the error rows.',
    ]);

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as unknown as Buffer;
  }

  /**
   * Bulk create users from uploaded Excel file.
   * Pre-validates all rows with field-level errors using pre-fetched masterconfig
   * options. On any failures, returns an Excel error report as a downloadable file.
   */
  async bulkUploadUsers(
    fileBuffer: Buffer,
    organizationId: string | null,
  ): Promise<{
    totalRows: number;
    created: number;
    failed: number;
    message: string;
    errorFileBuffer?: Buffer;
  }> {
    if (!organizationId) {
      throw new BadRequestException('Organization context is required for bulk user upload.');
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(fileBuffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new BadRequestException('Excel file has no worksheets.');
    }

    // ── Parse rows (skip header, reference rows, and error annotation rows) ──
    const rows: unknown[][] = [];
    sheet.eachRow((row, rowNum) => {
      if (rowNum === 1) return;
      const values: unknown[] = [];
      row.eachCell({ includeEmpty: true }, (cell, colNum) => {
        const c = cell as { text?: string; value?: unknown };
        const val = c.value;
        if (val != null && typeof val === 'object' && !(val instanceof Date)) {
          values[colNum - 1] = c.text ?? '';
        } else {
          values[colNum - 1] = val ?? '';
        }
      });
      const firstCol = String(values[0] ?? '').trim();
      if (firstCol.includes('(use exact value):')) return;
      if (firstCol.startsWith(UsersServiceV2.BULK_ERROR_MARKER)) return;
      const hasData = values.some((v) => v != null && String(v).toString().trim() !== '');
      if (hasData) rows.push(values);
    });

    if (rows.length === 0) {
      throw new BadRequestException('No data rows found in the Excel file.');
    }

    const getVal = (row: unknown[], idx: number): string => String(row[idx] ?? '').trim();

    const parseDate = (val: unknown): string => {
      if (val == null) return '';
      if (typeof val === 'number') {
        if (val > 0) {
          const d = new Date((val - 25569) * 86400 * 1000);
          return d.toISOString().slice(0, 10);
        }
        return '';
      }
      const s = String(val).trim();
      if (!s) return '';
      const num = Number(s);
      if (!Number.isNaN(num) && num > 0) {
        const d = new Date((num - 25569) * 86400 * 1000);
        return d.toISOString().slice(0, 10);
      }
      const pd = new Date(s);
      if (!Number.isNaN(pd.getTime())) {
        return pd.toISOString().slice(0, 10);
      }
      return s;
    };

    type ParsedBulkRow = {
      rowIndex: number;
      workEmail: string;
      employeeId: string;
      firstName: string;
      lastName: string;
      phone: string;
      dateOfBirth: string;
      gender: string;
      department: string;
      designation: string;
      joinDate: string;
      status: string;
      role: string;
      employmentType: string;
      emergencyContactName: string;
      emergencyContactPhone: string;
      emergencyContactRelationship: string;
    };

    const parsed: ParsedBulkRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as unknown[];
      parsed.push({
        rowIndex: i + 2,
        workEmail: getVal(row, 0),
        employeeId: getVal(row, 1),
        firstName: getVal(row, 2),
        lastName: getVal(row, 3),
        phone: getVal(row, 4),
        dateOfBirth: parseDate(row[5]),
        gender: getVal(row, 6),
        department: getVal(row, 7),
        designation: getVal(row, 8),
        joinDate: parseDate(row[9]),
        status: getVal(row, 10),
        role: getVal(row, 11),
        employmentType: getVal(row, 12),
        emergencyContactName: getVal(row, 13),
        emergencyContactPhone: getVal(row, 14),
        emergencyContactRelationship: getVal(row, 15),
      });
    }

    // ── Pre-fetch all masterconfig options and roles for validation + allowed values ──
    const [
      genderOpts,
      departmentOpts,
      designationOpts,
      statusOpts,
      employmentTypeOpts,
      relationshipOpts,
      roleOpts,
    ] = await Promise.all([
      this.masterConfigService.findByCategoryCode(
        MasterConfigCategoryCode.GENDER,
        organizationId,
        true,
      ),
      this.masterConfigService.findByCategoryCode(
        MasterConfigCategoryCode.DEPARTMENT,
        organizationId,
        true,
      ),
      this.masterConfigService.findByCategoryCode(
        MasterConfigCategoryCode.DESIGNATION,
        organizationId,
        true,
      ),
      this.masterConfigService.findByCategoryCode(
        MasterConfigCategoryCode.EMPLOYMENT_STATUS,
        organizationId,
        true,
      ),
      this.masterConfigService.findByCategoryCode(
        MasterConfigCategoryCode.EMPLOYMENT_TYPE,
        organizationId,
        true,
      ),
      this.masterConfigService.findByCategoryCode(
        MasterConfigCategoryCode.RELATIONSHIP,
        organizationId,
        true,
      ),
      this.roleRepository.findAllRoles(true, organizationId),
    ]);

    const toIdMap = (opts: Array<{ _id: unknown; displayName?: string }>) => {
      const m = new Map<string, string>();
      for (const o of opts) {
        const name = (o as { displayName?: string }).displayName ?? '';
        if (name) m.set(name.toLowerCase(), String(o._id));
      }
      return m;
    };
    const genderMap = toIdMap(genderOpts);
    const departmentMap = toIdMap(departmentOpts);
    const designationMap = toIdMap(designationOpts);
    const statusMap = toIdMap(statusOpts);
    const employmentTypeMap = toIdMap(employmentTypeOpts);
    const relationshipMap = toIdMap(relationshipOpts);
    const roleMap = new Map<string, string>();
    for (const r of roleOpts) {
      if (r.name) roleMap.set(r.name.toLowerCase(), r.id);
    }

    const allowedValuesMap: Record<string, string[]> = {
      Gender: genderOpts
        .map((o) => (o as { displayName?: string }).displayName ?? '')
        .filter(Boolean),
      Department: departmentOpts
        .map((o) => (o as { displayName?: string }).displayName ?? '')
        .filter(Boolean),
      Designation: designationOpts
        .map((o) => (o as { displayName?: string }).displayName ?? '')
        .filter(Boolean),
      Status: statusOpts
        .map((o) => (o as { displayName?: string }).displayName ?? '')
        .filter(Boolean),
      Role: roleOpts.map((r) => r.name).filter(Boolean),
      'Employment Type': employmentTypeOpts
        .map((o) => (o as { displayName?: string }).displayName ?? '')
        .filter(Boolean),
      'Emergency Contact Relationship': relationshipOpts
        .map((o) => (o as { displayName?: string }).displayName ?? '')
        .filter(Boolean),
    };

    // ── Duplicate detection within the file ──
    const emailCounts = new Map<string, number>();
    const empIdCounts = new Map<string, number>();
    for (const p of parsed) {
      if (p.workEmail)
        emailCounts.set(
          p.workEmail.toLowerCase(),
          (emailCounts.get(p.workEmail.toLowerCase()) ?? 0) + 1,
        );
      if (p.employeeId) empIdCounts.set(p.employeeId, (empIdCounts.get(p.employeeId) ?? 0) + 1);
    }

    // ── Check existing emails / employee IDs in DB ──
    const allEmails = parsed.filter((p) => p.workEmail).map((p) => p.workEmail);
    const allEmpIds = parsed.filter((p) => p.employeeId).map((p) => p.employeeId);
    const [existingEmails, existingEmpIds] = await Promise.all([
      allEmails.length
        ? this.usersRepository.findExistingWorkEmails(allEmails)
        : Promise.resolve(new Set<string>()),
      allEmpIds.length
        ? this.usersRepository.findExistingEmployeeIdsInOrg(allEmpIds, organizationId)
        : Promise.resolve(new Set<string>()),
    ]);

    // ── Field-level validation for every row ──
    type FieldError = { field: string; message: string };
    const rowErrorsMap = new Map<number, FieldError[]>();
    const resolvedIdsMap = new Map<
      number,
      {
        genderId: string;
        departmentId: string;
        designationId: string;
        statusId?: string;
        roleId: string;
        employmentTypeId?: string;
        relationshipId?: string;
      }
    >();

    for (const p of parsed) {
      const errs: FieldError[] = [];

      if (!p.workEmail) errs.push({ field: 'Work Email', message: 'Work Email is required.' });
      if (!p.employeeId)
        errs.push({
          field: 'Employee Id',
          message: 'Employee Id is required.',
        });
      if (!p.phone) errs.push({ field: 'Phone', message: 'Phone number is required.' });
      if (!p.dateOfBirth)
        errs.push({
          field: 'Date of Birth',
          message: 'Date of Birth is required.',
        });
      if (!p.gender) errs.push({ field: 'Gender', message: 'Gender is required.' });
      if (!p.department) errs.push({ field: 'Department', message: 'Department is required.' });
      if (!p.designation)
        errs.push({
          field: 'Designation',
          message: 'Designation is required.',
        });
      if (!p.joinDate) errs.push({ field: 'Join Date', message: 'Join Date is required.' });
      if (!p.emergencyContactName)
        errs.push({
          field: 'Emergency Contact Name',
          message: 'Emergency Contact Name is required.',
        });
      if (!p.emergencyContactPhone)
        errs.push({
          field: 'Emergency Contact Phone',
          message: 'Emergency Contact Phone is required.',
        });

      if (p.workEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.workEmail)) {
        errs.push({
          field: 'Work Email',
          message: `"${p.workEmail}" is not a valid email address.`,
        });
      }
      if (p.dateOfBirth && Number.isNaN(new Date(p.dateOfBirth).getTime())) {
        errs.push({
          field: 'Date of Birth',
          message: `"${p.dateOfBirth}" is not a valid date. Use YYYY-MM-DD format.`,
        });
      }
      if (p.joinDate && Number.isNaN(new Date(p.joinDate).getTime())) {
        errs.push({
          field: 'Join Date',
          message: `"${p.joinDate}" is not a valid date. Use YYYY-MM-DD format.`,
        });
      }

      if (p.workEmail && existingEmails.has(p.workEmail.toLowerCase())) {
        errs.push({
          field: 'Work Email',
          message: `"${p.workEmail}" already exists in the system.`,
        });
      }
      if (p.employeeId && existingEmpIds.has(p.employeeId)) {
        errs.push({
          field: 'Employee Id',
          message: `"${p.employeeId}" already exists in this organization.`,
        });
      }
      if (p.workEmail && (emailCounts.get(p.workEmail.toLowerCase()) ?? 0) > 1) {
        errs.push({
          field: 'Work Email',
          message: `Duplicate work email found in this file: "${p.workEmail}".`,
        });
      }
      if (p.employeeId && (empIdCounts.get(p.employeeId) ?? 0) > 1) {
        errs.push({
          field: 'Employee Id',
          message: `Duplicate employee ID found in this file: "${p.employeeId}".`,
        });
      }

      if (p.gender && !genderMap.has(p.gender.toLowerCase())) {
        errs.push({
          field: 'Gender',
          message: `"${p.gender}" is not a recognized Gender value.`,
        });
      }
      if (p.department && !departmentMap.has(p.department.toLowerCase())) {
        errs.push({
          field: 'Department',
          message: `"${p.department}" is not a recognized Department.`,
        });
      }
      if (p.designation && !designationMap.has(p.designation.toLowerCase())) {
        errs.push({
          field: 'Designation',
          message: `"${p.designation}" is not a recognized Designation.`,
        });
      }
      if (p.status && !statusMap.has(p.status.toLowerCase())) {
        errs.push({
          field: 'Status',
          message: `"${p.status}" is not a recognized Status value.`,
        });
      }
      if (p.employmentType?.trim() && !employmentTypeMap.has(p.employmentType.toLowerCase())) {
        errs.push({
          field: 'Employment Type',
          message: `"${p.employmentType}" is not a recognized Employment Type.`,
        });
      }
      if (
        p.emergencyContactRelationship?.trim() &&
        !relationshipMap.has(p.emergencyContactRelationship.toLowerCase())
      ) {
        errs.push({
          field: 'Emergency Contact Relationship',
          message: `"${p.emergencyContactRelationship}" is not a recognized Relationship.`,
        });
      }

      const roleLabel = (p.role ?? '').trim();
      if (!roleLabel) {
        errs.push({ field: 'Role', message: 'Role is required.' });
      } else if (!roleMap.has(roleLabel.toLowerCase())) {
        errs.push({
          field: 'Role',
          message: `"${roleLabel}" is not an active role for this organization.`,
        });
      }

      if (errs.length > 0) {
        rowErrorsMap.set(p.rowIndex, errs);
      } else {
        resolvedIdsMap.set(p.rowIndex, {
          genderId: genderMap.get(p.gender.toLowerCase())!,
          departmentId: departmentMap.get(p.department.toLowerCase())!,
          designationId: designationMap.get(p.designation.toLowerCase())!,
          statusId: p.status ? statusMap.get(p.status.toLowerCase()) : undefined,
          roleId: roleMap.get(roleLabel.toLowerCase())!,
          employmentTypeId: p.employmentType?.trim()
            ? employmentTypeMap.get(p.employmentType.toLowerCase())
            : undefined,
          relationshipId: p.emergencyContactRelationship?.trim()
            ? relationshipMap.get(p.emergencyContactRelationship.toLowerCase())
            : undefined,
        });
      }
    }

    const toCreate = parsed.filter((p) => !rowErrorsMap.has(p.rowIndex));

    if (toCreate.length > 0) {
      const currentCount = await this.organizationRepository.countTotalUsersInOrg(organizationId);
      const org = await this.organizationRepository.findById(organizationId);
      const userLimit = (org as { userLimit?: number | null })?.userLimit;
      if (
        userLimit != null &&
        typeof userLimit === 'number' &&
        currentCount + toCreate.length > userLimit
      ) {
        throw new BadRequestException(
          `User limit reached. Cannot add ${toCreate.length} users. Current: ${currentCount}, Limit: ${userLimit}.`,
        );
      }

      // TODO: Use LicensesServiceV2 for centralized license check and license terminology.
      // Uncomment below to replace the block above. Ensures consistency with Billing & Licenses UI.
      //
      // const licenseSummary = await this.licensesService.getLicenseSummary(organizationId);
      // if (toCreate.length > licenseSummary.availableLicenses) {
      //   throw new BadRequestException(
      //     `License limit reached. You have ${licenseSummary.totalLicenses} licenses, ` +
      //       `${licenseSummary.usedLicenses} are in use. Cannot add ${toCreate.length} users. ` +
      //       `Please add more licenses via Billing & Licenses.`,
      //   );
      // }
    }

    // ── Create valid rows ──
    let created = 0;
    const todayJoinerUserIds: string[] = [];

    if (toCreate.length > 0) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const outcomes = await Promise.allSettled(
        toCreate.map(async (p) => {
          const ids = resolvedIdsMap.get(p.rowIndex)!;
          const dto: CreateUserDtoV2 = {
            workEmail: p.workEmail,
            employeeId: p.employeeId,
            firstName: p.firstName || undefined,
            lastName: p.lastName || undefined,
            phone: p.phone,
            dob: p.dateOfBirth,
            gender: ids.genderId,
            department: ids.departmentId,
            designation: ids.designationId,
            joinDate: p.joinDate,
            status: ids.statusId,
            roleId: ids.roleId,
            employmentType: ids.employmentTypeId,
            emergencyContact: {
              name: p.emergencyContactName,
              phone: p.emergencyContactPhone,
              relationshipId: ids.relationshipId,
            },
          };
          const result = await this.createUser(dto, organizationId, {
            bulkUpload: true,
          });
          return { result, joinDate: p.joinDate };
        }),
      );

      outcomes.forEach((outcome, idx) => {
        const p = toCreate[idx];
        if (!p) return;
        if (outcome.status === 'fulfilled') {
          created++;
          const { result, joinDate } = outcome.value;
          if (joinDate && result.data?.user?._id) {
            const jd = new Date(joinDate);
            jd.setHours(0, 0, 0, 0);
            if (jd.getTime() === today.getTime()) {
              todayJoinerUserIds.push((result.data.user._id as Types.ObjectId).toString());
            }
          }
        } else {
          const err = outcome.reason as Error;
          const msg = err?.message || String(outcome.reason);
          rowErrorsMap.set(p.rowIndex, [
            { field: 'Work Email', message: `Creation failed: ${msg}` },
          ]);
        }
      });

      // Fire-and-forget: send emails only for employees joining today
      if (todayJoinerUserIds.length > 0) {
        for (const userId of todayJoinerUserIds) {
          this.templateMailerService.sendWelcomeNewJoinerEmail(userId).catch((err) => {
            this.logger.error(`Bulk: failed to send welcome email for ${userId}`, err);
          });
          this.templateMailerService
            .sendNewJoinerAnnouncementEmail(userId, organizationId)
            .catch((err) => {
              this.logger.error(`Bulk: failed to send announcement for ${userId}`, err);
            });
        }
        this.logger.log(
          `Bulk upload: triggered welcome + announcement emails for ${todayJoinerUserIds.length} joiner(s) with today's join date.`,
        );
      }
    }

    const failed = rowErrorsMap.size;

    if (failed > 0) {
      this.logger.warn(
        `Bulk user upload finished: ${created} created, ${failed} failed (${parsed.length} data rows).`,
      );

      const failedRowsData = parsed
        .filter((p) => rowErrorsMap.has(p.rowIndex))
        .map((p) => ({
          parsedRow: p,
          fieldErrors: rowErrorsMap.get(p.rowIndex)!,
        }));

      const errorFileBuffer = await this.generateBulkUploadErrorExcel(
        failedRowsData,
        allowedValuesMap,
        { totalRows: parsed.length, created, failed },
      );

      return {
        totalRows: parsed.length,
        created,
        failed,
        message: this.buildBulkUploadUserSummaryMessage(created, failed, parsed.length),
        errorFileBuffer,
      };
    }

    return {
      totalRows: parsed.length,
      created,
      failed: 0,
      message: this.buildBulkUploadUserSummaryMessage(created, 0, parsed.length),
    };
  }

  async downloadEmployeeExcel(
    filters: {
      name?: string;
      status?: string;
      department?: string;
      employmentType?: string;
    },
    user?: UserContext,
  ): Promise<Buffer> {
    try {
      const filter: UserFilterQuery = {};

      if (filters.status) {
        const valid = await this.masterConfigService.isActiveMasterConfig(
          filters.status,
          user?.organizationId ?? undefined,
          'employment_status',
        );
        if (valid) filter.status = this.toObjectId(filters.status) ?? undefined;
      }

      if (filters.department) {
        filter.department = this.toObjectId(filters.department) ?? filters.department;
      }

      if (user?.organizationId != null) {
        filter.organizationId = this.toObjectId(user.organizationId) ?? user.organizationId;
      }

      const options: PaginationOptions & PopulateOptions = {
        page: 1,
        limit: 10000,
        sortBy: 'fullName',
        sortOrder: 'asc',
        populate: ['status'],
      };

      const isAdmin = this.isAdminUser(user);

      let filterByUserIds: string[] | undefined;

      if (!isAdmin && user) {
        const reporteeIds = await this.getReporteeIds(user.sub, user.organizationId);
        filterByUserIds = [user.sub, ...reporteeIds];
        if (filterByUserIds.length === 0) {
          return await this.generateEmployeeExcelBuffer([], filters);
        }
      }

      if (filters.name) {
        const matchingProfiles = await this.usersRepository.searchProfiles({
          name: filters.name,
          organizationId: user?.organizationId ?? undefined,
        });
        const matchedIds = matchingProfiles.map((p) => p.userId.toString());
        if (matchedIds.length === 0) {
          return await this.generateEmployeeExcelBuffer([], filters);
        }
        if (filterByUserIds) {
          const allowedSet = new Set(filterByUserIds);
          filterByUserIds = matchedIds.filter((id) => allowedSet.has(id));
          if (filterByUserIds.length === 0) {
            return await this.generateEmployeeExcelBuffer([], filters);
          }
        } else {
          filterByUserIds = matchedIds;
        }
      }

      if (filters.employmentType) {
        const empTypeId = this.toObjectId(filters.employmentType);
        if (empTypeId) {
          const matchingEmpInfos =
            await this.usersRepository.findEmploymentInfoByEmploymentType(empTypeId);
          const empTypeUserIds = matchingEmpInfos.map((e) => e.userId.toString());
          if (empTypeUserIds.length === 0) {
            return await this.generateEmployeeExcelBuffer([], filters);
          }
          if (filterByUserIds) {
            const empTypeSet = new Set(empTypeUserIds);
            filterByUserIds = filterByUserIds.filter((id) => empTypeSet.has(id));
            if (filterByUserIds.length === 0) {
              return await this.generateEmployeeExcelBuffer([], filters);
            }
          } else {
            filterByUserIds = empTypeUserIds;
          }
        }
      }

      const { data: users } = await this.usersRepository.findUsers(
        filter,
        options,
        filterByUserIds,
      );

      if (users.length === 0) {
        return await this.generateEmployeeExcelBuffer([], filters);
      }

      const userIds = users.map((u) => u._id?.toString() ?? u.id);

      const managerIds = new Set<string>();
      users.forEach((u) => {
        if (u.reportingManagerId) managerIds.add(u.reportingManagerId.toString());
        if (u.functionalManagerId) managerIds.add(u.functionalManagerId.toString());
      });

      const [
        profiles,
        employmentInfos,
        managerProfiles,
        allDepartments,
        allDesignations,
        allEmploymentTypes,
        allGenders,
      ] = await Promise.all([
        this.usersRepository.findProfilesByUserIds(userIds),
        this.usersRepository.findEmploymentInfoByUserIds(userIds),
        managerIds.size > 0
          ? this.usersRepository.findProfilesByUserIds(Array.from(managerIds))
          : Promise.resolve([]),
        this.masterConfigService.findByCategoryCode(
          'department',
          user?.organizationId ?? undefined,
          false,
        ),
        this.masterConfigService.findByCategoryCode(
          'designation',
          user?.organizationId ?? undefined,
          false,
        ),
        this.masterConfigService.findByCategoryCode(
          'employment_type',
          user?.organizationId ?? undefined,
          false,
        ),
        this.masterConfigService.findByCategoryCode(
          'gender',
          user?.organizationId ?? undefined,
          false,
        ),
      ]);

      const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));
      const employmentMap = new Map(employmentInfos.map((e) => [e.userId.toString(), e]));
      const managerNameMap = new Map(
        managerProfiles.map((p) => {
          const fullName = (p.firstName || '') + (p.lastName ? ' ' + p.lastName : '') || 'Unknown';
          return [p.userId.toString(), fullName.trim()];
        }),
      );
      const departmentNameMap = new Map(
        allDepartments
          .filter((c) => c.categoryCode === 'department')
          .map((c) => [c._id?.toString() ?? String(c._id), c.displayName]),
      );
      const designationNameMap = new Map(
        allDesignations
          .filter((c) => c.categoryCode === 'designation')
          .map((c) => [c._id?.toString() ?? String(c._id), c.displayName]),
      );
      const employmentTypeNameMap = new Map(
        allEmploymentTypes
          .filter((c) => c.categoryCode === 'employment_type')
          .map((c) => [c._id?.toString() ?? String(c._id), c.displayName]),
      );
      const genderNameMap = new Map(
        allGenders
          .filter((c) => c.categoryCode === 'gender')
          .map((c) => [c._id?.toString() ?? String(c._id), c.displayName]),
      );

      const rows = users.map((u) => {
        const userId = u._id?.toString() ?? u.id;
        const profile = profileMap.get(userId);
        const empInfo = employmentMap.get(userId);
        const departmentId = u.department?.toString();
        const designationId = u.designation?.toString();
        const reportingManagerId = u.reportingManagerId?.toString();
        const functionalManagerId = u.functionalManagerId?.toString();

        const empTypeId = this.getMasterConfigIdFromRef(empInfo?.employmentType);
        const genderId = this.getMasterConfigIdFromRef(profile?.gender);

        const fullName =
          (profile?.firstName || '') + (profile?.lastName ? ' ' + profile.lastName : '');
        const rawJoinDate = empInfo?.joinDate;
        const joiningDate =
          rawJoinDate instanceof Date ? rawJoinDate.toISOString().split('T')[0] : '';
        const rawDob = profile?.dob;
        const dob = rawDob instanceof Date ? rawDob.toISOString().split('T')[0] : '';

        return {
          employeeId: profile?.employeeId ?? '',
          fullName: fullName.trim(),
          workEmail: u.workEmail ?? '',
          department: departmentId ? (departmentNameMap.get(departmentId) ?? '') : '',
          designation: designationId ? (designationNameMap.get(designationId) ?? '') : '',
          joiningDate,
          employmentType: empTypeId ? (employmentTypeNameMap.get(empTypeId) ?? '') : '',
          status: getStatusString(u),
          aadhaarNumber: profile?.Aadhaar ?? '',
          panNumber: profile?.PAN ?? '',
          reportingManager: reportingManagerId
            ? (managerNameMap.get(reportingManagerId) ?? '')
            : '',
          functionalManager: functionalManagerId
            ? (managerNameMap.get(functionalManagerId) ?? '')
            : '',
          dob,
          gender: genderId ? (genderNameMap.get(genderId) ?? '') : '',
          uan: profile?.UAN ?? '',
        };
      });

      const resolvedFilters: {
        name?: string;
        status?: string;
        department?: string;
        employmentType?: string;
      } = {
        name: filters.name,
      };
      if (filters.status) {
        const statusName = await this.masterConfigService.getDisplayNameById(filters.status);
        resolvedFilters.status = statusName ?? filters.status;
      }
      if (filters.department) {
        resolvedFilters.department =
          departmentNameMap.get(filters.department) ?? filters.department;
      }
      if (filters.employmentType) {
        resolvedFilters.employmentType =
          employmentTypeNameMap.get(filters.employmentType) ?? filters.employmentType;
      }

      return await this.generateEmployeeExcelBuffer(rows, resolvedFilters);
    } catch (err) {
      if (err instanceof InternalServerErrorException) throw err;
      console.error('Employee Excel export error:', err);
      throw new InternalServerErrorException('Failed to generate employee Excel report.');
    }
  }

  private async generateEmployeeExcelBuffer(
    rows: Array<{
      employeeId: string;
      fullName: string;
      workEmail: string;
      department: string;
      designation: string;
      joiningDate?: string;
      employmentType: string;
      status: string;
      aadhaarNumber: string;
      panNumber: string;
      reportingManager: string;
      functionalManager: string;
      dob?: string;
      gender: string;
      uan: string;
    }>,
    filters: {
      name?: string;
      status?: string;
      department?: string;
      employmentType?: string;
    },
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Employees');

    const titleRow = sheet.addRow(['EMPLOYEE LIST']);
    sheet.mergeCells('A1:O1');
    titleRow.font = { bold: true, size: 16 };
    titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
    titleRow.height = 28;

    const filterParts: string[] = [];
    if (filters.name) filterParts.push(`Name: "${filters.name}"`);
    if (filters.status) filterParts.push(`Status: ${filters.status}`);
    if (filters.department) filterParts.push(`Department: ${filters.department}`);
    if (filters.employmentType) filterParts.push(`Employment Type: ${filters.employmentType}`);
    const filterText = filterParts.length > 0 ? filterParts.join(' | ') : 'None';
    const metaRow = sheet.addRow([
      `Filters: ${filterText} | Generated: ${new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' })}`,
    ]);
    sheet.mergeCells('A2:O2');
    metaRow.font = { size: 9, color: { argb: 'FF888888' } };
    sheet.addRow([]);

    const headers = [
      'Employee ID',
      'Employee Name',
      'Work Email',
      'Department',
      'Designation',
      'Joining Date',
      'Employment Type',
      'Status',
      'Aadhar No.',
      'Pan No.',
      'Reporting Manager',
      'Functional Manager',
      'Date of Birth',
      'Gender',
      'UAN',
    ];
    const headerRow = sheet.addRow(headers);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF4F81BD' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    sheet.columns = [
      { width: 16 },
      { width: 24 },
      { width: 30 },
      { width: 20 },
      { width: 22 },
      { width: 16 },
      { width: 18 },
      { width: 14 },
      { width: 18 },
      { width: 16 },
      { width: 24 },
      { width: 24 },
      { width: 16 },
      { width: 12 },
      { width: 20 },
    ];

    const fmt = (v: unknown): string => {
      if (v == null) return '—';
      if (typeof v === 'string') return v.trim() || '—';
      return String(v);
    };

    for (const row of rows) {
      sheet.addRow([
        fmt(row.employeeId),
        fmt(row.fullName),
        fmt(row.workEmail),
        fmt(row.department),
        fmt(row.designation),
        fmt(row.joiningDate),
        fmt(row.employmentType),
        fmt(row.status),
        fmt(row.aadhaarNumber),
        fmt(row.panNumber),
        fmt(row.reportingManager),
        fmt(row.functionalManager),
        fmt(row.dob),
        fmt(row.gender),
        fmt(row.uan),
      ]);
    }

    const dataStart = 5;
    const lastRow = sheet.rowCount;
    for (let i = dataStart; i <= lastRow; i++) {
      const row = sheet.getRow(i);
      for (let j = 1; j <= 15; j++) {
        const cell = row.getCell(j);
        cell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as unknown as Buffer;
  }

  async sendWishEmail(
    targetUserId: string,
    senderUserId: string,
    type: 'birthday' | 'anniversary',
    message: string,
  ): Promise<ApiResponseDto<null>> {
    if (type === 'birthday') {
      await this.templateMailerService.sendBirthdayWishEmail(targetUserId, senderUserId, message);
    } else {
      await this.templateMailerService.sendAnniversaryWishEmail(
        targetUserId,
        senderUserId,
        message,
      );
    }
    return ApiResponseDto.success(null, 'Wish sent successfully');
  }
}
