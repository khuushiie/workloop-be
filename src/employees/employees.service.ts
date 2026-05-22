import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { User, UserDocument } from "../users/schemas/user.schema";
import mongoose, { Model, Schema as MongooseSchema, Types } from "mongoose";
import {
  CreateEmployeeDto,
  UpdateEmployeeDto,
  BulkUploadResultDto,
} from "../common/dto/employee.dto";
import {
  Attendance,
  AttendanceDocument,
} from "../attendance/schemas/attendance.schema";
import { ValidationService } from "../common/services/validation.service";
import * as bcrypt from "bcryptjs";
import csv from "csv-parser";
import { Readable } from "stream";
import {
  Education,
  EducationDocument,
} from "../users/schemas/educationDetails.schema";
import {
  Employment,
  EmploymentDocument,
} from "../users/schemas/previousEmployment.schema";
import { UserRole } from "src/common/enum/user-role.enum";
import { FiltersService } from "src/filters/filters.service";
import { Filters } from "src/filters/schemas/filter.schema";

@Injectable()
export class EmployeesService {
  private attendanceCache = new Map<string, any>();
  private cacheExpiry = new Map<string, number>();
  private readonly CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Attendance.name)
    private attendanceModel: Model<AttendanceDocument>,
    @InjectModel(Education.name)
    private educationModel: Model<EducationDocument>,
    @InjectModel(Employment.name)
    private employmentModel: Model<EmploymentDocument>,
    private validationService: ValidationService,
    private readonly filtersService: FiltersService,
  ) {}

  private toObjectIdString(value: any): string | undefined {
    if (!value) {
      return undefined;
    }
    if (typeof value === "string") {
      return value;
    }
    if (value instanceof Types.ObjectId) {
      return value.toHexString();
    }
    if (typeof value === "object" && value._id) {
      return this.toObjectIdString(value._id);
    }
    if (Types.ObjectId.isValid(value)) {
      return new Types.ObjectId(value).toHexString();
    }
    return undefined;
  }

  private formatManagerDisplay(
    user?: Partial<User> | null,
  ): string | undefined {
    if (!user) {
      return undefined;
    }
    const first = user.firstName?.trim() ?? "";
    const last = user.lastName?.trim() ?? "";
    const combined = `${first} ${last}`.trim();
    if (combined) {
      return combined.replace(/\s+/g, " ");
    }
    if (user.username) {
      return user.username;
    }
    return user.workEmail ?? undefined;
  }

  private async mapUsersWithManagerDetails(users: any[]): Promise<any[]> {
    if (!users || users.length === 0) {
      return [];
    }

    const reportingIds = new Set<string>();
    const functionalIds = new Set<string>();

    for (const user of users) {
      const reportingId = this.toObjectIdString(user.reportingManager);
      if (reportingId) {
        reportingIds.add(reportingId);
      }

      const functionalId = this.toObjectIdString(user.functionalManager);
      if (functionalId) {
        functionalIds.add(functionalId);
      }
    }

    const allIds = Array.from(new Set([...reportingIds, ...functionalIds]));
    const managerNameMap = new Map<string, string>();

    if (allIds.length) {
      const managerDocs = await this.userModel
        .find({ _id: { $in: allIds } })
        .select("_id firstName lastName username workEmail")
        .lean()
        .exec();

      managerDocs.forEach((doc: any) => {
        const id = doc._id.toString();
        const name = this.formatManagerDisplay(doc);
        if (name) {
          managerNameMap.set(id, name);
        }
      });
    }

    return users.map((user) => {
      const reportingManagerId = this.toObjectIdString(user.reportingManager);
      const functionalManagerId = this.toObjectIdString(user.functionalManager);
      const reportingManagerRaw =
        typeof user.reportingManager === "string"
          ? user.reportingManager.trim() || null
          : null;
      const functionalManagerRaw =
        typeof user.functionalManager === "string"
          ? user.functionalManager.trim() || null
          : null;

      const reportingManagerName = reportingManagerId
        ? managerNameMap.get(reportingManagerId)
        : undefined;
      const functionalManagerName = functionalManagerId
        ? managerNameMap.get(functionalManagerId)
        : undefined;

      return {
        ...user,
        reportingManager: reportingManagerId ?? reportingManagerRaw ?? null,
        reportingManagerName,
        functionalManager: functionalManagerId ?? functionalManagerRaw ?? null,
        functionalManagerName,
        manager:
          reportingManagerName ??
          reportingManagerId ??
          reportingManagerRaw ??
          user.manager ??
          null,
      };
    });
  }

  private normalizeStatusValue(status?: string | null): string | undefined {
    if (!status) {
      return undefined;
    }
    const trimmed = status.trim();
    if (!trimmed) {
      return undefined;
    }
    return trimmed.replace(/\s+/g, " ").replace(/\s/g, "_").toLowerCase();
  }

  private formatStatusForResponse(status?: string | null): string | undefined {
    if (!status) {
      return status ?? undefined;
    }
    const normalized = status.replace(/_/g, " ");
    return normalized
      .split(" ")
      .map((word) =>
        word ? word.charAt(0).toUpperCase() + word.slice(1) : word,
      )
      .join(" ");
  }

  /**
   * Check if a user is a functional manager (has users with this user as functionalManager)
   */
  async isFunctionalManager(userId: string): Promise<boolean> {
    const userObjectId = new Types.ObjectId(userId);
    const count = await this.userModel.countDocuments({
      $or: [{ functionalManager: userId }, { functionalManager: userObjectId }],
    });
    return count > 0;
  }

  async isReportingManager(userId: string): Promise<boolean> {
    const userObjectId = new Types.ObjectId(userId);
    const count = await this.userModel.countDocuments({
      $or: [{ reportingManager: userId }, { reportingManager: userObjectId }],
    });
    return count > 0;
  }

  private async getDirectReportees(managerId: string): Promise<string[]> {
    const managerObjectId = new Types.ObjectId(managerId);
    const reportees = await this.userModel
      .find({
        $or: [
          { reportingManager: managerId },
          { reportingManager: managerObjectId },
        ],
      })
      .select("_id")
      .exec();

    return reportees.map((user) => user._id.toString());
  }

  private async getFunctionalManagerReportees(
    managerId: string,
  ): Promise<string[]> {
    const managerObjectId = new Types.ObjectId(managerId);
    const reporteeIds = new Set<string>();

    // Get all users who have this manager as functionalManager
    const directFunctionalReportees = await this.userModel
      .find({
        $or: [
          { functionalManager: managerId },
          { functionalManager: managerObjectId },
        ],
      })
      .select("_id reportingManager")
      .exec();

    for (const reportee of directFunctionalReportees) {
      const reporteeId = reportee._id.toString();
      reporteeIds.add(reporteeId);

      // Also include their reporting manager if they have one
      if (reportee.reportingManager) {
        const reportingManager = reportee.reportingManager as any;
        const reportingManagerId =
          reportingManager instanceof Types.ObjectId
            ? reportingManager.toString()
            : String(reportingManager);
        reporteeIds.add(reportingManagerId);
      }

      // Recursively get all reportees under this functional reportee
      const nestedReportees =
        await this.getFunctionalManagerReportees(reporteeId);
      nestedReportees.forEach((id) => reporteeIds.add(id));
    }

    return Array.from(reporteeIds);
  }

  async create(createEmployeeDto: CreateEmployeeDto) {
    const validationResult =
      await this.validationService.validateEmployeeData(createEmployeeDto);

    if (!validationResult.isValid) {
      this.validationService.throwValidationException(validationResult.errors);
    }

    // Generate username and default password
    const username = this.generateUsername(
      createEmployeeDto.firstName,
      createEmployeeDto.lastName,
    );
    const defaultPassword = this.generateDefaultPassword(
      createEmployeeDto.firstName,
      createEmployeeDto.employeeId,
    );
    const hashedPassword = await bcrypt.hash(defaultPassword, 10);

    const { educationDetails, previousEmployments, ...employeeDto } =
      createEmployeeDto;

    const normalizedStatus =
      this.normalizeStatusValue(employeeDto.status) ?? "active";

    const normalizedWorkEmail =
      typeof employeeDto.workEmail === "string" &&
      employeeDto.workEmail.trim() !== ""
        ? employeeDto.workEmail.trim()
        : undefined;

    // Normalize email - convert empty strings to undefined for sparse unique index
    const normalizedEmail =
      typeof employeeDto.email === "string" && employeeDto.email.trim() !== ""
        ? employeeDto.email.trim().toLowerCase()
        : undefined;

    // Create new user with employee details
    const newUser = new this.userModel({
      ...employeeDto,
      username,
      profilePic: employeeDto.profilePic,
      email: normalizedEmail,
      workEmail: normalizedWorkEmail,
      password: hashedPassword,
      role: employeeDto.role,
      joinDate: employeeDto.joinDate,
      isFirstLogin: true,
      dob: employeeDto.dob,
      employeeId: employeeDto.employeeId,
      firstName: employeeDto.firstName,
      lastName: employeeDto.lastName || undefined,
      name: `${employeeDto.firstName} ${employeeDto.lastName || ""}`.trim(),
      phone: employeeDto.phone,
      gender: employeeDto.gender,
      bloodGroup: employeeDto.bloodGroup,
      uanNumber: employeeDto.uanNumber,
      aadharCardNo: employeeDto.aadharCardNo,
      panCardNo: employeeDto.panCardNo,
      department: employeeDto.department,
      position: employeeDto.position,
      employmentType: employeeDto.employmentType,
      status: normalizedStatus,
      reportingManager:
        employeeDto.reportingManager &&
        employeeDto.reportingManager.trim() !== ""
          ? employeeDto.reportingManager
          : null,
      functionalManager:
        employeeDto.functionalManager &&
        employeeDto.functionalManager.trim() !== ""
          ? employeeDto.functionalManager
          : null,
      address: employeeDto.address,
      emergencyContact: employeeDto.emergencyContact,
      bankDetails: employeeDto.bankDetails,
    });

    const savedUser = await newUser.save();
    let educationIds: MongooseSchema.Types.ObjectId[] = [];
    let employmentIds: MongooseSchema.Types.ObjectId[] = [];

    if (educationDetails && educationDetails.length > 0) {
      const educationDocsToCreate = educationDetails.map((edu) => ({
        ...edu,
        user: savedUser._id,
      }));

      const savedEducationDocs = await this.educationModel.insertMany(
        educationDocsToCreate,
      );

      educationIds = savedEducationDocs.map(
        (doc) => doc._id,
      ) as unknown as mongoose.Schema.Types.ObjectId[];

      savedUser.educationDetails = educationIds;
      await savedUser.save();
    }

    if (previousEmployments && previousEmployments.length > 0) {
      const employmentDocsToCreate = previousEmployments.map((emp) => ({
        ...emp,
        user: savedUser._id,
      }));
      const savedEmploymentDocs = await this.employmentModel.insertMany(
        employmentDocsToCreate,
      );
      employmentIds = savedEmploymentDocs.map(
        (doc) => doc._id,
      ) as unknown as mongoose.Schema.Types.ObjectId[];
      savedUser.previousEmployments = employmentIds;
    }

    const { password, ...result } = savedUser.toObject();
    const [resultWithManagers] = await this.mapUsersWithManagerDetails([
      result,
    ]);

    return {
      ...resultWithManagers,
      status: this.formatStatusForResponse(resultWithManagers.status),
      defaultCredentials: {
        username,
        password: defaultPassword,
      },
    };
  }

  async findAll(
    search?: string,
    year?: number,
    month?: number,
    page?: number,
    limit?: number,
    department?: string,
    status?: string,
    currentUserId?: string,
    userRole?: string,
    userDepartment?: string,
  ) {
    // Build the query with optional search
    const query: any = { isSuperAdmin: false };

    // Filter by user access level
    if (
      currentUserId &&
      userRole !== UserRole.ADMIN &&
      userDepartment !== UserRole.HR
    ) {
      const isFunctionalManager = await this.isFunctionalManager(currentUserId);
      const isReportingManager = await this.isReportingManager(currentUserId);

      if (isFunctionalManager) {
        const reporteeIdSet = new Set(
          await this.getFunctionalManagerReportees(currentUserId),
        );

        if (isReportingManager) {
          const directReportees = await this.getDirectReportees(currentUserId);
          directReportees.forEach((id) => reporteeIdSet.add(id));
        }

        reporteeIdSet.add(currentUserId);
        query._id = {
          $in: Array.from(reporteeIdSet).map((id) => new Types.ObjectId(id)),
        };
      } else if (isReportingManager) {
        // Reporting Manager: Get direct reportees only (NOT functional managers)
        const reporteeIds = await this.getDirectReportees(currentUserId);
        // Include the reporting manager themselves
        reporteeIds.push(currentUserId);
        query._id = { $in: reporteeIds.map((id) => new Types.ObjectId(id)) };
      }
    }

    // If search parameter is provided, search across multiple fields
    if (search && search.trim() !== "") {
      const searchRegex = new RegExp(search.trim(), "i"); // Case-insensitive search
      query.$or = [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { name: searchRegex },
        { email: searchRegex },
        { employeeId: searchRegex },
        { department: searchRegex },
        { position: searchRegex },
      ];
    }

    // Filter by department if provided
    if (department && department.trim() !== "") {
      query.department = department;
    }

    // Filter by status if provided
    if (status && status.trim() !== "") {
      const normalizedStatus = this.normalizeStatusValue(status);
      if (normalizedStatus) {
        query.status = normalizedStatus;
      }
    }

    if (year && month) {
      const reportStartDate = new Date(year, month - 1, 1);

      query.$and = [
        ...(query.$and || []),
        {
          $or: [
            // Active employees: always included
            { status: "active" },
            // Inactive employees: only if deactivated on or after the report month started
            {
              status: "inactive",
              $or: [
                { deactivatedAt: { $gte: reportStartDate } },
                { deactivatedAt: { $exists: false } },
                { deactivatedAt: null },
              ],
            },
            // Terminated employees: only if terminated on or after the report month started
            {
              status: "terminated",
              $or: [
                { terminatedAt: { $gte: reportStartDate } },
                { terminatedAt: { $exists: false } },
                { terminatedAt: null },
              ],
            },
          ],
        },
      ];
    }

    // Get total count for pagination
    const total = await this.userModel.countDocuments(query).exec();

    // Build query with pagination if provided
    let queryBuilder = this.userModel
      .find(query)
      .select("-password")
      .populate("educationDetails")
      .populate("previousEmployments")
      .lean()
      .sort({ firstName: 1, lastName: 1 });

    // Apply pagination if page and limit are provided
    if (page && limit) {
      const skip = (page - 1) * limit;
      queryBuilder = queryBuilder.skip(skip).limit(limit);
    }
    const users = await queryBuilder.exec();

    const usersWithManagers = await this.mapUsersWithManagerDetails(users);

    const mappedUsers = usersWithManagers.map((user) => ({
      ...user,
      status: this.formatStatusForResponse(user.status),
    }));

    // Return paginated response if pagination is enabled
    if (page && limit) {
      return {
        data: mappedUsers,
        total: total,
        page: page,
        limit: limit,
        totalPages: Math.ceil(total / limit),
      };
    }

    // Return all data if pagination is not enabled (backward compatibility)
    return mappedUsers;
  }

  async findOne(id: string) {
    const user = await this.userModel
      .findOne({
        $or: [{ _id: id }, { employeeId: id }],
        isSuperAdmin: false,
      })
      .select("-password")
      .populate("educationDetails")
      .populate("previousEmployments")
      .populate({
        path: "reportingManager",
        select: "firstName lastName",
        model: "User",
      })
      .exec();

    if (!user) {
      throw new NotFoundException("Employee not found");
    }

    const userObj = user.toObject();
    const [userWithManagers] = await this.mapUsersWithManagerDetails([userObj]);

    return this.formatEmployeeInfo(userWithManagers);
  }

  async getMyEmployeeInfo(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .select("-password")
      .populate("educationDetails")
      .populate("previousEmployments")
      .populate({
        path: "reportingManager",
        select: "firstName lastName",
        model: "User",
      })
      .exec();

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const userObj = user.toObject();

    const [userWithManagers] = await this.mapUsersWithManagerDetails([userObj]);
    return this.formatEmployeeInfo(userWithManagers);
  }

  async getManagerStatus(userId: string) {
    const [isFunctionalManager, isReportingManager] = await Promise.all([
      this.isFunctionalManager(userId),
      this.isReportingManager(userId),
    ]);

    return {
      isFunctionalManager,
      isReportingManager,
    };
  }

  private formatEmployeeInfo(user: any) {
    const reportingManager =
      typeof user.reportingManager === "string"
        ? user.reportingManager
        : (this.toObjectIdString(user.reportingManager) ?? null);
    const functionalManager =
      typeof user.functionalManager === "string"
        ? user.functionalManager
        : (this.toObjectIdString(user.functionalManager) ?? null);
    const reportingManagerName: string | undefined =
      user.reportingManagerName ?? undefined;
    const functionalManagerName: string | undefined =
      user.functionalManagerName ?? undefined;

    return {
      _id: user._id,
      id: user._id,
      employeeId: user.employeeId || null,
      firstName: user.firstName || null,
      lastName: user.lastName || null,
      profilePic: user.profilePic || null,
      email: user.email || null,
      workEmail: user.workEmail || null,
      phone: user.phone || null,
      gender: user.gender || null,
      bloodGroup: user.bloodGroup || null,
      uanNumber: user.uanNumber || null,
      dob: user.dob || null,
      aadharCardNo: user.aadharCardNo || null,
      panCardNo: user.panCardNo || null,
      department: user.department,
      position: user.position || null,
      joinDate: user.joinDate,
      employmentType: user.employmentType || null,
      status: this.formatStatusForResponse(user.status),
      deactivatedAt: user.deactivatedAt || null,
      terminatedAt: user.terminatedAt || null,
      reportingManager: reportingManager || null,
      reportingManagerName,
      functionalManager: functionalManager || null,
      functionalManagerName,
      manager: reportingManagerName ?? reportingManager ?? user.manager ?? null,
      address: user.address || null,
      emergencyContact: user.emergencyContact || null,
      bankDetails: user.bankDetails || null,
      educationDetails: user.educationDetails || [],
      previousEmployments: user.previousEmployments || [],
      // User specific fields
      username: user.username,
      role: user.role,
      isFirstLogin: user.isFirstLogin,
      createdAt: (user as any).createdAt,
      updatedAt: (user as any).updatedAt,
    };
  }

  async update(id: string, updateEmployeeDto: UpdateEmployeeDto) {
    const user = await this.userModel
      .findOne({
        $or: [{ _id: id }, { employeeId: id }],
        isSuperAdmin: false,
      })
      .exec();

    if (!user) {
      throw new NotFoundException("Employee not found");
    }

    // Ensure deactivatedAt and terminatedAt are never accepted from the DTO
    // These are auto-managed by the backend when status changes
    delete (updateEmployeeDto as any).deactivatedAt;
    delete (updateEmployeeDto as any).terminatedAt;

    // Validate that manager is an active employee if provided
    if (updateEmployeeDto.reportingManager) {
      const reportingManagerEmployee = await this.userModel.findOne({
        $or: [
          { _id: updateEmployeeDto.reportingManager },
          { employeeId: updateEmployeeDto.reportingManager },
        ],
        isSuperAdmin: false,
        status: "active",
      });

      if (!reportingManagerEmployee) {
        throw new ConflictException("Manager must be an active employee");
      }
    }

    // Update employee fields
    const { educationDetails, previousEmployments, ...updateData } =
      updateEmployeeDto;

    const normalizeStatusValue = (status?: string | null) => {
      if (!status) {
        return undefined;
      }
      const trimmed = status.trim();
      if (!trimmed) {
        return undefined;
      }
      return trimmed.replace(/\s+/g, " ").replace(/\s/g, "_").toLowerCase();
    };

    if (updateData.workEmail !== undefined) {
      updateData.workEmail =
        updateData.workEmail && updateData.workEmail.trim() !== ""
          ? updateData.workEmail.trim()
          : undefined;
    }

    // Normalize email - convert empty strings to undefined for sparse unique index
    if (updateData.email !== undefined) {
      updateData.email =
        updateData.email && updateData.email.trim() !== ""
          ? updateData.email.trim().toLowerCase()
          : undefined;
    }

    if (updateData.status !== undefined) {
      const normalizedStatus = normalizeStatusValue(updateData.status);
      if (normalizedStatus) {
        updateData.status = normalizedStatus;
      } else {
        delete updateData.status;
      }
    }

    if (educationDetails) {
      await this.educationModel.deleteMany({ user: user._id });

      const educationDocsToCreate = educationDetails.map((edu) => ({
        ...edu,
        user: user._id,
      }));

      const savedEducationDocs = await this.educationModel.insertMany(
        educationDocsToCreate,
      );
      const educationIds = savedEducationDocs.map(
        (doc) => doc._id,
      ) as unknown as mongoose.Schema.Types.ObjectId[];

      user.educationDetails = educationIds;
    }

    if (previousEmployments) {
      await this.employmentModel.deleteMany({ user: user._id });
      const employmentDocsToCreate = previousEmployments.map((emp) => ({
        ...emp,
        user: user._id,
      }));
      const savedEmploymentDocs = await this.employmentModel.insertMany(
        employmentDocsToCreate,
      );
      user.previousEmployments = savedEmploymentDocs.map(
        (doc) => doc._id,
      ) as unknown as mongoose.Schema.Types.ObjectId[];
    }

    // Handle empty manager field
    if (
      updateData.reportingManager !== undefined &&
      (!updateData.reportingManager ||
        updateData.reportingManager.trim() === "")
    ) {
      updateData.reportingManager = null;
    }

    // Compute name field if firstName or lastName are being updated
    if (updateData.firstName || updateData.lastName) {
      const firstName = updateData.firstName || user.firstName || "";
      const lastName = updateData.lastName || user.lastName || "";
      updateData.name = `${firstName} ${lastName}`.trim();
    }

    // Track status change dates
    if (updateData.status && updateData.status !== user.status) {
      const currentDate = new Date();
      if (updateData.status === "inactive") {
        updateData["deactivatedAt"] = currentDate;
        // Clear terminatedAt if reactivating to inactive
        updateData["terminatedAt"] = null;
      } else if (updateData.status === "terminated") {
        updateData["terminatedAt"] = currentDate;
        // Also set deactivatedAt if not already set
        if (!user.deactivatedAt) {
          updateData["deactivatedAt"] = currentDate;
        }
      } else if (updateData.status === "active") {
        // Clear both dates when reactivating
        updateData["deactivatedAt"] = null;
        updateData["terminatedAt"] = null;
      }
    }

    Object.assign(user, updateData);
    await user.save();

    const { password, ...result } = user.toObject();
    const [resultWithManagers] = await this.mapUsersWithManagerDetails([
      result,
    ]);
    return {
      ...resultWithManagers,
      status: this.formatStatusForResponse(resultWithManagers.status),
    };
  }

  async remove(id: string) {
    await this.educationModel.deleteMany({ user: id });
    await this.employmentModel.deleteMany({ user: id });
    const user = await this.userModel
      .findOne({
        $or: [{ _id: id }, { employeeId: id }],
        isSuperAdmin: false,
      })
      .exec();

    if (!user) {
      throw new NotFoundException("Employee not found");
    }

    await user.deleteOne();
    return { message: "Employee deleted successfully" };
  }

  async findByDepartment(department: string) {
    return this.userModel
      .find({
        department,
        isSuperAdmin: false,
      })
      .select("-password")
      .exec();
  }

  async findByStatus(status: string) {
    const normalizedStatus = this.normalizeStatusValue(status);
    const users = await this.userModel
      .find({
        status: normalizedStatus ?? status,
        isSuperAdmin: false,
      })
      .select("-password")
      .lean()
      .exec();

    const usersWithManagers = await this.mapUsersWithManagerDetails(users);

    return usersWithManagers.map((user) => ({
      ...user,
      status: this.formatStatusForResponse(user.status),
    }));
  }

  async getActiveEmployees() {
    return this.userModel
      .find({
        isSuperAdmin: false,
        status: "active",
      })
      .select("_id employeeId firstName lastName name department position")
      .exec();
  }

  async getEmployeesWithStatus() {
    try {
      // Clear all cache to ensure fresh data
      this.clearAllCache();

      const employees = await this.userModel
        .find({
          isSuperAdmin: false,
          status: "active",
        })
        .select("_id employeeId firstName lastName name department position")
        .exec();

      // Get today's date range (start and end of day)
      const today = new Date();
      const startOfDay = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        0,
        0,
        0,
        0,
      );
      const endOfDay = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        23,
        59,
        59,
        999,
      );

      // Use ObjectId for comparison with attendance userId
      const employeeObjectIds = employees.map((emp) => emp._id);

      const todayAttendance = await this.attendanceModel
        .find({
          userId: { $in: employeeObjectIds },
          date: { $gte: startOfDay, $lte: endOfDay },
        })
        .populate(
          "userId",
          "employeeId firstName lastName name department position",
        )
        .exec();

      // Create a map of attendance by user ID
      const attendanceMap = new Map();
      todayAttendance.forEach((att) => {
        // Use the _id from the populated userId object
        attendanceMap.set(att.userId._id.toString(), att);
      });

      // Calculate counts
      let onlineCount = 0;
      let offlineCount = 0;
      let breakCount = 0;

      const employeeResults = employees.map((employee) => {
        const employeeObj = employee.toObject();
        const attendance = attendanceMap.get(employeeObj._id.toString());

        // Determine online status based on attendance
        const { isOnline, status, lastSeen, isOnBreak, breakType } =
          this.determineOnlineStatus(attendance);
        const result = {
          ...employeeObj,
          isOnline,
          lastSeen,
          attendanceStatus: status,
          isOnBreak,
          breakType,
        };

        // Update counts
        if (isOnBreak) {
          breakCount++;
        } else if (isOnline) {
          onlineCount++;
        } else {
          offlineCount++;
        }

        // Update cache for this employee
        const cacheKey = `employee_${employeeObj._id.toString()}`;
        this.attendanceCache.set(cacheKey, result);
        this.cacheExpiry.set(cacheKey, Date.now() + this.CACHE_DURATION);

        return result;
      });

      // Add counts to the response
      return {
        employees: employeeResults,
        counts: {
          online: onlineCount,
          offline: offlineCount,
          break: breakCount,
          total: employees.length,
        },
      };
    } catch (error) {
      console.error("Error getting employees with status:", error);
      return [];
    }
  }

  async getUpcomingBirthdays() {
    try {
      const today = new Date();
      const currentYear = today.getFullYear();
      const thirtyDaysFromNow = new Date(
        today.getTime() + 30 * 24 * 60 * 60 * 1000,
      );

      const employees = await this.userModel
        .find({
          isSuperAdmin: false,
          status: "active",
          dob: { $exists: true, $ne: null },
        })
        .select(
          "_id employeeId firstName lastName name department position dob email",
        )
        .exec();

      const upcomingBirthdays = [];

      for (const employee of employees) {
        const birthDate = new Date((employee as any).dob);

        // Check if the birth date matches today's month and day
        const birthMonth = birthDate.getMonth();
        const birthDay = birthDate.getDate();
        const todayMonth = today.getMonth();
        const todayDay = today.getDate();

        // Only show if birth date month and day match today's month and day
        if (birthMonth === todayMonth && birthDay === todayDay) {
          // Create birthday date for this year
          const birthdayToCheck = new Date(currentYear, birthMonth, birthDay);
          const daysUntil = 0; // Since it's today
          upcomingBirthdays.push({
            _id: employee._id,
            id: employee._id,
            employeeId: employee.employeeId || null,
            firstName: employee.firstName || null,
            lastName: employee.lastName || null,
            name:
              (employee as any).name ||
              `${employee.firstName || ""} ${employee.lastName || ""}`.trim(),
            department: employee.department || null,
            position: employee.position || null,
            dateOfBirth: (employee as any).dob,
            email: employee.email || null,
            workEmail: employee.workEmail || null,
            birthdayDate: birthdayToCheck.toISOString().split("T")[0],
            daysUntil,
          });
        }
      }

      // Sort by days until
      upcomingBirthdays.sort((a, b) => a.daysUntil - b.daysUntil);

      return upcomingBirthdays.slice(0, 20); // Limit to 20 most upcoming
    } catch (error) {
      console.error("Error fetching upcoming birthdays:", error);
      throw error;
    }
  }

  async getUpcomingAnniversaries() {
    try {
      const today = new Date();
      const currentYear = today.getFullYear();
      const thirtyDaysFromNow = new Date(
        today.getTime() + 30 * 24 * 60 * 60 * 1000,
      );

      const employees = await this.userModel
        .find({
          isSuperAdmin: false,
          status: "active",
          joinDate: { $exists: true, $ne: null },
        })
        .select(
          "_id employeeId firstName lastName name department position joinDate email workEmail",
        )
        .exec();

      const upcomingAnniversaries = [];

      for (const employee of employees) {
        const joinDate = new Date(employee.joinDate);

        const joinMonth = joinDate.getMonth();
        const joinDay = joinDate.getDate();
        const todayMonth = today.getMonth();
        const todayDay = today.getDate();

        let yearsOfService = currentYear - joinDate.getFullYear();
        let anniversaryToCheck: Date;
        let daysUntil: number;

        if (joinMonth === todayMonth && joinDay === todayDay) {
          if (yearsOfService === 0) {
            const joinDateFull = new Date(employee.joinDate);
            const todayFull = new Date();

            if (joinDateFull.getFullYear() === todayFull.getFullYear()) {
              yearsOfService = 1;
              anniversaryToCheck = new Date(
                currentYear + 1,
                joinMonth,
                joinDay,
              );
              daysUntil = Math.ceil(
                (anniversaryToCheck.getTime() - today.getTime()) /
                  (1000 * 60 * 60 * 24),
              );
            } else {
              yearsOfService = yearsOfService + 1;
              anniversaryToCheck = new Date(currentYear, joinMonth, joinDay);
              daysUntil = 0;
            }
          } else {
            anniversaryToCheck = new Date(currentYear, joinMonth, joinDay);
            daysUntil = 0;
          }
        } else {
          anniversaryToCheck = new Date(currentYear, joinMonth, joinDay);

          if (anniversaryToCheck < today) {
            anniversaryToCheck = new Date(currentYear + 1, joinMonth, joinDay);
            yearsOfService = yearsOfService + 1;
          }
          daysUntil = Math.ceil(
            (anniversaryToCheck.getTime() - today.getTime()) /
              (1000 * 60 * 60 * 24),
          );
        }

        if (daysUntil <= 0) {
          upcomingAnniversaries.push({
            _id: employee._id,
            id: employee._id,
            employeeId: employee.employeeId || null,
            firstName: employee.firstName || null,
            lastName: employee.lastName || null,
            name:
              (employee as any).name ||
              `${employee.firstName || ""} ${employee.lastName || ""}`.trim(),
            department: employee.department || null,
            position: employee.position || null,
            joinDate: employee.joinDate,
            workEmail: employee.workEmail,
            anniversaryDate: anniversaryToCheck.toISOString().split("T")[0],
            daysUntil,
            yearsOfService,
          });
        }
      }

      // Sort by days until
      upcomingAnniversaries.sort((a, b) => a.daysUntil - b.daysUntil);

      return upcomingAnniversaries.slice(0, 20); // Limit to 20 most upcoming
    } catch (error) {
      console.error("Error fetching upcoming anniversaries:", error);
      throw error;
    }
  }

  async getRecentJoiners() {
    try {
      // Get the start of current month as string for comparison
      const now = new Date();
      const startOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;

      // Find employees who joined this month (excluding admins)
      const recentJoiners = await this.userModel
        .find({
          role: { $nin: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
          status: "active",
          joinDate: { $gte: startOfMonth },
        })
        .select(
          "_id employeeId firstName lastName name department position joinDate email workEmail",
        )
        .sort({ joinDate: -1 })
        .exec();

      return recentJoiners.map((employee) => ({
        _id: employee._id,
        id: employee._id,
        employeeId: employee.employeeId || null,
        firstName: employee.firstName || null,
        lastName: employee.lastName || null,
        name:
          (employee as any).name ||
          `${employee.firstName || ""} ${employee.lastName || ""}`.trim(),
        department: employee.department || null,
        position: employee.position || null,
        joinDate: employee.joinDate,
        email: employee.email || null,
        workEmail: employee.workEmail || null,
      }));
    } catch (error) {
      console.error("Error fetching recent joiners:", error);
      throw error;
    }
  }

  // Method to get status for a specific employee (for real-time updates)
  async getEmployeeStatus(userId: string) {
    try {
      // Check cache first
      const cacheKey = `employee_${userId}`;
      const now = Date.now();
      const cachedData = this.attendanceCache.get(cacheKey);
      const expiry = this.cacheExpiry.get(cacheKey);

      if (cachedData && expiry && now < expiry) {
        return cachedData;
      }

      const employee = await this.userModel
        .findOne({
          _id: userId,
          isSuperAdmin: false,
          status: "active",
        })
        .select("_id employeeId firstName lastName name department position")
        .exec();

      if (!employee) {
        return null;
      }

      // Get today's date range (start and end of day)
      const today = new Date();
      const startOfDay = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        0,
        0,
        0,
        0,
      );
      const endOfDay = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        23,
        59,
        59,
        999,
      );

      const attendance = await this.attendanceModel
        .findOne({
          userId: employee._id,
          date: { $gte: startOfDay, $lte: endOfDay },
        })
        .exec();

      const employeeObj = employee.toObject();
      const { isOnline, status, lastSeen, isOnBreak, breakType } =
        this.determineOnlineStatus(attendance);

      const result = {
        ...employeeObj,
        isOnline,
        lastSeen,
        attendanceStatus: status,
        isOnBreak,
        breakType,
      };

      // Cache the result
      this.attendanceCache.set(cacheKey, result);
      this.cacheExpiry.set(cacheKey, now + this.CACHE_DURATION);

      return result;
    } catch (error) {
      console.error("Error getting employee status:", error);
      return null;
    }
  }

  // Method to clear cache for a specific employee (called when attendance changes)
  clearEmployeeCache(userId: string) {
    const cacheKey = `employee_${userId}`;
    this.attendanceCache.delete(cacheKey);
    this.cacheExpiry.delete(cacheKey);
  }

  // Method to clear all cache
  clearAllCache() {
    this.attendanceCache.clear();
    this.cacheExpiry.clear();
  }

  private determineOnlineStatus(attendance: any): {
    isOnline: boolean;
    status: string;
    lastSeen: string;
    isOnBreak: boolean;
    breakType?: string;
  } {
    if (!attendance) {
      return {
        isOnline: false,
        status: "Not checked in",
        lastSeen: "Not checked in today",
        isOnBreak: false,
      };
    }

    const now = new Date();
    const checkInTime = new Date(attendance.checkInTime);
    const checkOutTime = attendance.checkOutTime
      ? new Date(attendance.checkOutTime)
      : null;

    // If checked out, they're offline
    if (checkOutTime) {
      return {
        isOnline: false,
        status: "Checked out",
        lastSeen: this.formatLastSeen(checkOutTime),
        isOnBreak: false,
      };
    }

    // Check if they're on break
    const activeBreak = attendance.breaks?.find(
      (breakItem: any) => breakItem.isActive,
    );
    if (activeBreak) {
      const breakStartTime = new Date(activeBreak.startTime);
      const breakDuration =
        (now.getTime() - breakStartTime.getTime()) / (1000 * 60); // in minutes

      // If break is longer than 4 hours, consider them offline
      if (breakDuration > 240) {
        return {
          isOnline: false,
          status: "On extended break",
          lastSeen: this.formatLastSeen(breakStartTime),
          isOnBreak: true,
          breakType: activeBreak.type,
        };
      }

      return {
        isOnline: true,
        status: `On ${activeBreak.type} break`,
        lastSeen: "Now",
        isOnBreak: true,
        breakType: activeBreak.type,
      };
    }

    // If checked in but not on break, they're online
    if (checkInTime) {
      return {
        isOnline: true,
        status: "At work",
        lastSeen: "Now",
        isOnBreak: false,
      };
    }

    return {
      isOnline: false,
      status: "Not checked in",
      lastSeen: "Not checked in today",
      isOnBreak: false,
    };
  }

  private formatLastSeen(lastActivity: Date | string | undefined): string {
    if (!lastActivity) return "Unknown";

    try {
      const lastSeen = new Date(lastActivity);
      const now = new Date();
      const diffInMinutes = Math.floor(
        (now.getTime() - lastSeen.getTime()) / (1000 * 60),
      );

      if (diffInMinutes < 1) return "Just now";
      if (diffInMinutes < 60) return `${diffInMinutes}m ago`;

      const diffInHours = Math.floor(diffInMinutes / 60);
      if (diffInHours < 24) return `${diffInHours}h ago`;

      const diffInDays = Math.floor(diffInHours / 24);
      if (diffInDays < 7) return `${diffInDays}d ago`;

      return lastSeen.toLocaleDateString();
    } catch (error) {
      console.error("Error formatting last seen:", error);
      return "Unknown";
    }
  }

  async getStats() {
    const total = await this.userModel.countDocuments({ isSuperAdmin: false });
    const active = await this.userModel.countDocuments({
      isSuperAdmin: false,
      status: "active",
    });
    const inactive = await this.userModel.countDocuments({
      role: { $nin: [UserRole.SUPER_ADMIN] },
      status: "inactive",
    });
    const terminated = await this.userModel.countDocuments({
      isSuperAdmin: false,
      status: "terminated",
    });

    const departments = await this.filtersService.getActiveCodes('department');

    // Calculate current month employees
    const currentMonth = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      1,
    );
    const newThisMonth = await this.userModel.countDocuments({
      role: { $nin: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      createdAt: {
        $gte: currentMonth,
      },
    });

    // Calculate last month employees for comparison
    const lastMonth = new Date(
      new Date().getFullYear(),
      new Date().getMonth() - 1,
      1,
    );
    const newLastMonth = await this.userModel.countDocuments({
      role: { $nin: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      createdAt: {
        $gte: lastMonth,
        $lt: currentMonth,
      },
    });

    // Calculate trend
    let change = "+0%";
    let trend = "up";

    if (newLastMonth > 0) {
      const percentageChange =
        ((newThisMonth - newLastMonth) / newLastMonth) * 100;
      change = `${percentageChange >= 0 ? "+" : ""}${percentageChange.toFixed(1)}%`;
      trend = percentageChange >= 0 ? "up" : "down";
    } else if (newThisMonth > 0) {
      change = "+100%";
      trend = "up";
    }

    return {
      total,
      active,
      inactive,
      terminated,
      departments,
      newThisMonth,
      change,
      trend,
    };
  }

  async getDepartments() {
    const departments = await this.userModel.aggregate([
      { $match: { isSuperAdmin: false } },
      { $group: { _id: "$department", name: { $first: "$department" } } },
      { $sort: { name: 1 } },
    ]);

    return departments.map((dept) => ({
      _id: dept._id,
      name: dept.name,
    }));
  }

  private generateUsername(firstName: string, lastName?: string): string {
    const first = (firstName || "").toLowerCase();
    const last = (lastName || "").toLowerCase();
    const base = last ? `${first}.${last}` : `${first}`;
    return base.replace(/[^a-z0-9.]/g, "");
  }

  private generateDefaultPassword(
    firstName: string,
    _employeeId: string,
  ): string {
    const first = (firstName || "user").replace(/\s+/g, "");
    return `${first}@123`;
  }

  async generateNextEmployeeId(): Promise<string> {
    // Find the highest employee ID number
    const lastEmployee = await this.userModel
      .findOne({ isSuperAdmin: false })
      .sort({ employeeId: -1 })
      .exec();

    if (!lastEmployee || !lastEmployee.employeeId) {
      return "EMP001";
    }

    // Extract the number from the last employee ID (e.g., "EMP007" -> 7)
    const match = lastEmployee.employeeId.match(/EMP(\d+)/);
    if (!match) {
      return "EMP001";
    }

    const lastNumber = parseInt(match[1], 10);
    const nextNumber = lastNumber + 1;

    // Format as EMP001, EMP002, etc.
    return `EMP${nextNumber.toString().padStart(3, "0")}`;
  }

  async bulkUpload(file: Express.Multer.File): Promise<BulkUploadResultDto> {
    const results: BulkUploadResultDto = {
      success: false,
      message: "",
      data: {
        totalRecords: 0,
        successfulImports: 0,
        failedImports: 0,
        duplicates: [],
        errors: [],
      },
    };

    try {
      const records: any[] = [];
      const stream = Readable.from(file.buffer);

      await new Promise((resolve, reject) => {
        stream
          .pipe(csv())
          .on("data", (data) => records.push(data))
          .on("end", resolve)
          .on("error", reject);
      });

      if (records.length === 0) {
        throw new BadRequestException("No records found in CSV file");
      }

      results.data!.totalRecords = records.length;
      const existingEmails = new Set<string>();
      const existingWorkEmails = new Set<string>();
      const existingEmployeeIds = new Set<string>();

      // Get existing emails and employee IDs
      const existingEmployees = await this.userModel
        .find()
        .select("email workEmail employeeId");
      existingEmployees.forEach((emp) => {
        if (emp.email) {
          existingEmails.add(emp.email.toLowerCase());
        }
        if (emp.workEmail) {
          existingWorkEmails.add(emp.workEmail.toLowerCase());
        }
        existingEmployeeIds.add(emp.employeeId);
      });

      for (let i = 0; i < records.length; i++) {
        const record = records[i];
        const rowNumber = i + 2; // +2 because CSV has header and we're 0-indexed

        try {
          // Validate required fields
          const validationErrors = this.validateEmployeeRecord(
            record,
            rowNumber,
          );
          if (validationErrors.length > 0) {
            results.data!.errors.push(...validationErrors);
            results.data!.failedImports++;
            continue;
          }

          // Check for duplicates
          const email = record["Email"]?.toLowerCase().trim();
          const workEmail = record["Work Email"]?.toLowerCase().trim();
          const employeeId = record["Employee ID"]?.trim();

          if (email && existingEmails.has(email)) {
            results.data!.errors.push({
              row: rowNumber,
              field: "Email",
              message: `A user with the email address "${email}" already exists. Please use a different email address.`,
            });
            results.data!.failedImports++;
            continue;
          }

          if (workEmail && existingWorkEmails.has(workEmail)) {
            results.data!.errors.push({
              row: rowNumber,
              field: "Work Email",
              message: `A user with the work email address "${workEmail}" already exists. Please use a different work email address.`,
            });
            results.data!.failedImports++;
            continue;
          }

          if (existingEmployeeIds.has(employeeId)) {
            results.data!.errors.push({
              row: rowNumber,
              field: "Employee ID",
              message: `A user with the employee ID "${employeeId}" already exists. Please use a different employee ID.`,
            });
            results.data!.failedImports++;
            continue;
          }

          // Create employee data
          const employeeData = this.mapCSVRecordToEmployee(record);

          // Create the employee
          await this.create(employeeData);

          // Add to existing sets to prevent duplicates within the same file
          if (email) {
            existingEmails.add(email);
          }
          if (workEmail) {
            existingWorkEmails.add(workEmail);
          }
          existingEmployeeIds.add(employeeId);

          results.data!.successfulImports++;
        } catch (error) {
          console.error(`Error processing row ${rowNumber}:`, error);
          results.data!.errors.push({
            row: rowNumber,
            field: "General",
            message: error.message || "Unknown error occurred",
          });
          results.data!.failedImports++;
        }
      }

      results.success = results.data!.successfulImports > 0;
      results.message = `Processed ${results.data!.totalRecords} records. ${results.data!.successfulImports} imported successfully, ${results.data!.failedImports} failed.`;
    } catch (error) {
      console.error("Bulk upload error:", error);
      results.message = error.message || "Failed to process CSV file";
    }

    return results;
  }

  private validateEmployeeRecord(
    record: any,
    rowNumber: number,
  ): Array<{ row: number; field: string; message: string }> {
    const errors: Array<{ row: number; field: string; message: string }> = [];

    // Required fields validation
    const requiredFields = [
      "Employee ID",
      "First Name",
      "Work Email",
      "Phone",
      "Gender",
      "Department",
      "Position",
      "Join Date (YYYY-MM-DD)",
      "Salary",
      "Employment Type",
      "Status",
    ];

    requiredFields.forEach((field) => {
      if (!record[field] || record[field].toString().trim() === "") {
        errors.push({
          row: rowNumber,
          field,
          message: `${field} is required`,
        });
      }
    });

    if (errors.length > 0) return errors;

    // Email validation (optional personal email)
    const email = record["Email"]?.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (email && !emailRegex.test(email)) {
      errors.push({
        row: rowNumber,
        field: "Email",
        message: "Invalid email format",
      });
    }

    const workEmail = record["Work Email"]?.trim();
    if (!emailRegex.test(workEmail)) {
      errors.push({
        row: rowNumber,
        field: "Work Email",
        message: "Invalid work email format",
      });
    }

    // Phone validation (10 digits)
    const phone = record["Phone"]?.toString().replace(/\D/g, "");
    if (phone.length !== 10) {
      errors.push({
        row: rowNumber,
        field: "Phone",
        message: "Phone number must be 10 digits",
      });
    }

    // Date validation
    const joinDate = record["Join Date (YYYY-MM-DD)"]?.trim();
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(joinDate)) {
      errors.push({
        row: rowNumber,
        field: "Join Date (YYYY-MM-DD)",
        message: "Date must be in YYYY-MM-DD format",
      });
    } else {
      const date = new Date(joinDate);
      if (isNaN(date.getTime())) {
        errors.push({
          row: rowNumber,
          field: "Join Date (YYYY-MM-DD)",
          message: "Invalid date",
        });
      }
    }

    // Employment type validation
    const validEmploymentTypes = [
      "permanent",
      "contract",
      "intern",
      "trainee",
      "part-time",
      "consultant",
    ];
    const employmentType = record["Employment Type"]?.toLowerCase().trim();
    if (!validEmploymentTypes.includes(employmentType)) {
      errors.push({
        row: rowNumber,
        field: "Employment Type",
        message: `Must be one of: ${validEmploymentTypes.join(", ")}`,
      });
    }

    // Status validation
    const validStatuses = ["active", "inactive", "terminated"];
    const status = record["Status"]?.toLowerCase().trim();
    if (!validStatuses.includes(status)) {
      errors.push({
        row: rowNumber,
        field: "Status",
        message: `Must be one of: ${validStatuses.join(", ")}`,
      });
    }

    return errors;
  }

  private mapCSVRecordToEmployee(record: any): CreateEmployeeDto {
    let educationDetails: any[] | undefined = undefined;
    const educationJson = record["Education Details (JSON)"]?.trim();
    let previousEmployments: any[] | undefined = undefined;
    const employmentJson = record["Previous Employment Details (JSON)"]?.trim();

    if (educationJson) {
      try {
        const parsed = JSON.parse(educationJson);
        if (Array.isArray(parsed)) {
          educationDetails = parsed;
        }
      } catch (e) {}
    }

    if (employmentJson) {
      try {
        const parsed = JSON.parse(employmentJson);
        if (Array.isArray(parsed)) {
          previousEmployments = parsed;
        }
      } catch (e) {}
    }

    const rawRole = record["Role"]?.trim();
    if (!rawRole || !Object.values(UserRole).includes(rawRole as UserRole)) {
      throw new BadRequestException(`Invalid role "${rawRole ?? ""}" in CSV`);
    }

    return {
      employeeId: record["Employee ID"]?.trim(),
      profilePic: record["Profile Picture"]?.trim(),
      firstName: record["First Name"]?.trim(),
      lastName: record["Last Name"]?.trim(),
      email: record["Email"]?.trim(),
      workEmail: record["Work Email"]?.trim(),
      phone: record["Phone"]?.toString().replace(/\D/g, ""),
      gender: record["Gender"]?.trim(),
      bloodGroup: record["Blood Group"]?.trim(),
      uanNumber: record["UAN Number"]?.trim(),
      aadharCardNo: record["Aadhar Card No"]?.trim() || undefined,
      panCardNo: record["PAN Card No"]?.trim() || undefined,
      department: record["Department"]?.trim(),
      role: rawRole as UserRole,
      position: record["Position"]?.trim(),
      joinDate: record["Join Date (YYYY-MM-DD)"]?.trim(),
      employmentType: record["Employment Type"]?.toLowerCase().trim() as any,
      status: record["Status"]?.toLowerCase().trim() as any,
      reportingManager:
        record["Reporting Manager (Employee ID)"]?.trim() || null,
      functionalManager:
        record["Functional Manager (Employee ID)"]?.trim() || null,
      address: {
        street: record["Street Address"]?.trim() || "",
        city: record["City"]?.trim() || "",
        state: record["State"]?.trim() || "",
        zipCode: record["ZIP Code"]?.trim() || "",
        country: record["Country"]?.trim() || "India",
      },
      emergencyContact: {
        name: record["Emergency Contact Name"]?.trim() || "",
        relationship: record["Emergency Contact Relationship"]?.trim() || "",
        phone:
          record["Emergency Contact Phone"]?.toString().replace(/\D/g, "") ||
          "",
      },
      bankDetails: record["Account Holder Name"]?.trim()
        ? {
            accountHolderName: record["Account Holder Name"]?.trim(),
            accountNumber: record["Account Number"]?.trim() || "",
            ifscCode: record["IFSC Code"]?.trim() || "",
            branchName: record["Branch Name"]?.trim() || "",
            bankName: record["Bank Name"]?.trim() || "",
          }
        : undefined,

      educationDetails: educationDetails,
      previousEmployments: previousEmployments,
    };
  }
}
