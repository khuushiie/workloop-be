import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Timesheet, TimesheetDocument } from "./schemas/timesheet.schema";
import { CreateTimesheetDto } from "./dto/create-timesheet.dto";
import { UpdateTimesheetDto } from "./dto/update-timesheet.dto";
import { ResponseService } from "../common/services/response.service";
import { TimesheetFiltersDto } from "./dto/timesheet-filters.dto";
import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "../common/exceptions/api.exception";
import {
  FeatureFlag,
  FeatureFlagDocument,
} from "../kpi/schemas/feature-flag.schema";
import { WorkflowService } from "../workflow/workflow.service";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
  WorkflowStatusDisplayMap,
} from "../common/enum/workflow.enum";
import { ApprovalInstanceDocument } from "../workflow/schemas/approval-instance.schema";
import { UsersRepository } from "../users/users.repository";
import { UsersService } from "../users/users.service";
import { User, UserDocument } from "../users/schemas/user.schema";
import { UserRole } from "src/common/enum/user-role.enum";

@Injectable()
export class TimesheetService {
  private readonly timesheetWorkflowFlagKey = "timesheet_workflow";

  constructor(
    @InjectModel(FeatureFlag.name)
    private featureFlagModel: Model<FeatureFlagDocument>,
    @InjectModel(Timesheet.name)
    private timesheetModel: Model<TimesheetDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly responseService: ResponseService,
    private readonly workflowService: WorkflowService,
    private readonly usersRepository: UsersRepository,
    private readonly usersService: UsersService,
  ) {}

  async create(
    createTimesheetDto: CreateTimesheetDto,
    userId: string,
  ): Promise<Timesheet> {
    // Validate userId
    if (!userId) {
      throw new BadRequestException("User ID is required");
    }

    // Calculate total hours
    const totalHours = createTimesheetDto.tasks.reduce(
      (sum, task) => sum + task.hours,
      0,
    );

    // Validate time ranges
    for (const task of createTimesheetDto.tasks) {
      const startTime = new Date(`2000-01-01T${task.startTime}:00`);
      const endTime = new Date(`2000-01-01T${task.endTime}:00`);

      if (endTime <= startTime) {
        throw new BadRequestException(
          `End time must be after start time for task: ${task.name}`,
        );
      }

      const calculatedHours =
        (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);

      // If break minutes are provided, calculate expected hours with break time
      let expectedHours = calculatedHours;
      if (task.breakMinutes && task.breakMinutes > 0) {
        const breakHours = task.breakMinutes / 60;
        expectedHours = Math.max(0, calculatedHours - breakHours);
      }

      // Allow for small floating point precision differences (up to 0.01 hours)
      if (Math.abs(expectedHours - task.hours) > 0.01) {
        throw new BadRequestException(
          `Hours mismatch for task: ${task.name}. Expected: ${expectedHours}, Provided: ${task.hours}`,
        );
      }
    }

    // Check if timesheet already exists for this date
    let dateObj: Date;
    try {
      dateObj = new Date(createTimesheetDto.date);

      if (isNaN(dateObj.getTime())) {
        throw new Error("Invalid date");
      }

      const startOfDay = new Date(dateObj);
      startOfDay.setUTCHours(0, 0, 0, 0);

      const endOfDay = new Date(dateObj);
      endOfDay.setUTCHours(23, 59, 59, 999);

      const existingTimesheet = await this.timesheetModel.findOne({
        userId: new Types.ObjectId(userId),
        date: {
          $gte: startOfDay,
          $lt: endOfDay,
        },
      });

      if (existingTimesheet) {
        throw new BadRequestException("Timesheet already exists for this date");
      }
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        "Invalid date format. Please provide a valid ISO date string.",
      );
    }

    const timesheet = new this.timesheetModel({
      ...createTimesheetDto,
      userId: new Types.ObjectId(userId),
      date: dateObj, // Use the parsed date object
      totalHours,
      status: "draft",
    });

    const savedTimesheet = await timesheet.save();
    return await this.timesheetModel
      .findById(savedTimesheet._id)
      .populate(
        "userId",
        "firstName lastName email employeeId department position",
      )
      .exec();
  }

  private istDateToUTC(dateStr: string) {
    const [year, month, day] = dateStr.split("-").map(Number);
    const istDate = new Date(Date.UTC(year, month - 1, day, 0, 0));
    istDate.setMinutes(istDate.getMinutes() - 330);
    return istDate.toISOString();
  }

  async findAll(
    filters: TimesheetFiltersDto,
    userId: string,
    userRole?: string,
  ) {
    const isAdmin =
      userRole?.toLowerCase() === UserRole.ADMIN?.toLowerCase() ||
      userRole?.toLowerCase() === UserRole.SUPER_ADMIN?.toLowerCase();
    const query: any = {};

    // Exclude drafts unless explicitly requested (only MyTimesheets API passes includeDraft=true)
    if (!filters.includeDraft) {
      query.status = { $ne: "draft" };
    }

    ` // Handle additional status filter (merged with draft exclusion)`;
    if (filters.status) {
      if (typeof filters.status === "string" && filters.status.includes(",")) {
        let statusArray = filters.status
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        // Remove 'draft' from the array if includeDraft is false
        if (!filters.includeDraft) {
          statusArray = statusArray.filter((s) => s !== "draft");
        }

        if (statusArray.length > 0) {
          query.status = { $in: statusArray };
        }
      } else {
        // Single status filter
        if (!filters.includeDraft && filters.status === "draft") {
          // Don't allow filtering by draft if includeDraft is false
          query.status = { $ne: "draft" };
        } else {
          query.status = filters.status;
        }
      }
    }

    // Handle user filtering based on context
    let validReporteeIds: string[] = [];

    if (filters.includeDraft) {
      // MyTimesheets context - show user's own timesheets only
      query.userId = new Types.ObjectId(userId);
    } else if (!isAdmin && userId) {
      // Management view for non-admin - filter by reportees (direct + functional, no nested)
      const reporteeIds = await this.usersService.getReportees(userId);
      validReporteeIds = reporteeIds;
      if (reporteeIds.length > 0) {
        query.userId = { $in: reporteeIds.map((id) => new Types.ObjectId(id)) };
      } else {
        // No reportees - return empty for management view
        const page = filters.page && filters.page > 0 ? filters.page : 1;
        const limit = filters.limit && filters.limit > 0 ? filters.limit : 10;
        return this.responseService.paginated([], page, limit, 0);
      }
    } else if (isAdmin && filters.reporteesOnly && userId) {
      // Admin requesting to see their reportees (direct + functional, no nested)
      const reporteeIds = await this.usersService.getReportees(userId);
      validReporteeIds = reporteeIds;
      if (reporteeIds.length > 0) {
        query.userId = { $in: reporteeIds.map((id) => new Types.ObjectId(id)) };
      } else {
        // No reportees - return empty
        const page = filters.page && filters.page > 0 ? filters.page : 1;
        const limit = filters.limit && filters.limit > 0 ? filters.limit : 10;
        return this.responseService.paginated([], page, limit, 0);
      }
    }
    // Admin in management view without reporteesOnly sees all (no userId filter)

    // If specific userId filter is provided (from dropdown), use it to further filter
    if (filters.userId && !filters.includeDraft) {
      // When reporteesOnly is true, validate that the selected user is a valid reportee
      if (filters.reporteesOnly && validReporteeIds.length > 0) {
        if (!validReporteeIds.includes(filters.userId)) {
          // Selected user is not a valid reportee - return empty
          const page = filters.page && filters.page > 0 ? filters.page : 1;
          const limit = filters.limit && filters.limit > 0 ? filters.limit : 10;
          return this.responseService.paginated([], page, limit, 0);
        }
      }
      query.userId = new Types.ObjectId(filters.userId);
    }

    // Filter by current approver (for managers to see their pending approvals)
    if (filters.currentApproverId) {
      query.currentApproverId = filters.currentApproverId;
    }

    if (filters.fromDate || filters.toDate) {
      query.date = {}; // This initializes the 'date' key in your query object

      if (filters.fromDate) {
        const start = this.istDateToUTC(filters.fromDate);
        query.date.$gte = new Date(start);
      }

      if (filters.toDate) {
        const end = this.istDateToUTC(filters.toDate);
        query.date.$lte = new Date(end);
      }
    }

    // Department filter via populated user
    if (filters.department) {
      // We'll filter after populate since department is on user
    }

    const page = filters.page && filters.page > 0 ? filters.page : 1;
    const limit = filters.limit && filters.limit > 0 ? filters.limit : 10;

    // Build aggregation for search and department to avoid fetching everything
    const pipeline: any[] = [
      { $match: query },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "userDetails",
        },
      },
      { $unwind: { path: "$userDetails", preserveNullAndEmptyArrays: true } },
    ];

    // Department match
    if (filters.department) {
      pipeline.push({
        $match: { "userDetails.department": filters.department },
      });
    }

    // Search match: project, task name or description
    if (filters.search) {
      const searchRegex = new RegExp(filters.search, "i");
      pipeline.push({
        $match: {
          $or: [
            { project: searchRegex },
            { "tasks.name": searchRegex },
            { "tasks.description": searchRegex },
          ],
        },
      });
    }

    pipeline.push({
      $addFields: {
        userName: {
          $cond: {
            if: { $ifNull: ["$userDetails", false] },
            then: {
              $concat: [
                { $ifNull: ["$userDetails.firstName", ""] },
                " ",
                { $ifNull: ["$userDetails.lastName", ""] },
              ],
            },
            else: "",
          },
        },
        userEmail: { $ifNull: ["$userDetails.email", ""] },
        userId: {
          _id: "$userDetails._id",
          firstName: "$userDetails.firstName",
          lastName: { $ifNull: ["$userDetails.lastName", null] },
          workEmail: "$userDetails.workEmail",
          employeeId: "$userDetails.employeeId",
          department: "$userDetails.department",
          position: "$userDetails.position",
        },
      },
    });

    pipeline.push({
      $project: {
        userDetails: 0,
      },
    });

    const countPipeline: any[] = [
      { $match: query },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "userDetails",
        },
      },
      { $unwind: { path: "$userDetails", preserveNullAndEmptyArrays: true } },
    ];

    if (filters.department) {
      countPipeline.push({
        $match: { "userDetails.department": filters.department },
      });
    }

    if (filters.search) {
      const searchRegex = new RegExp(filters.search, "i");
      countPipeline.push({
        $match: {
          $or: [
            { project: searchRegex },
            { "tasks.name": searchRegex },
            { "tasks.description": searchRegex },
          ],
        },
      });
    }

    countPipeline.push({ $count: "total" });

    // Sort and paginate
    pipeline.push({ $sort: { date: -1, createdAt: -1 } });
    pipeline.push({ $skip: (page - 1) * limit });
    pipeline.push({ $limit: limit });

    const [items, countResult] = await Promise.all([
      this.timesheetModel.aggregate(pipeline).exec(),
      this.timesheetModel.aggregate(countPipeline).exec(),
    ]);

    const total = countResult?.[0]?.total || 0;

    return this.responseService.paginated(items, page, limit, total);
  }

  async findOne(
    id: string,
    roleOrFlag: string | boolean,
    userId?: string,
  ): Promise<Timesheet> {
    const canViewAll = this.resolvePrivilegeFlag(roleOrFlag);
    const timesheet = await this.timesheetModel
      .findById(id)
      .populate(
        "userId",
        "firstName lastName email employeeId department position",
      )
      .populate("approvedBy", "firstName lastName email employeeId")
      .exec();

    if (!timesheet) {
      throw new NotFoundException("Timesheet not found");
    }

    // Check if user can access this timesheet
    if (!canViewAll && userId) {
      // Handle populated user object vs ObjectId string
      const timesheetUserIdStr = timesheet.userId._id
        ? timesheet.userId._id.toString()
        : timesheet.userId.toString();
      const requestUserIdStr = userId.toString();

      if (timesheetUserIdStr !== requestUserIdStr) {
        throw new ForbiddenException("You can only access your own timesheets");
      }
    }

    return timesheet;
  }

  async update(
    id: string,
    updateTimesheetDto: UpdateTimesheetDto,
    roleOrFlag: string | boolean,
    userId?: string,
  ): Promise<Timesheet> {
    const canManageAll = this.resolvePrivilegeFlag(roleOrFlag);
    const timesheet = await this.findOne(id, canManageAll, userId);

    // Check if user can edit this timesheet
    if (!canManageAll && userId) {
      // Handle populated user object vs ObjectId string
      const timesheetUserIdStr = timesheet.userId._id
        ? timesheet.userId._id.toString()
        : timesheet.userId.toString();
      const requestUserIdStr = userId.toString();

      if (timesheetUserIdStr !== requestUserIdStr) {
        throw new ForbiddenException("You can only edit your own timesheets");
      }
    }

    // Check if timesheet can be edited
    const isApproved =
      timesheet.status === "approved" ||
      timesheet.status === WorkflowStatusCode.APPROVED ||
      timesheet.status === WorkflowStatusCode.APPROVED_ADMIN;
    if (isApproved && !canManageAll) {
      throw new BadRequestException("Cannot edit approved timesheet");
    }

    // If date is being updated, check for duplicates
    if (updateTimesheetDto.date) {
      let dateObj: Date;
      try {
        // Parse ISO date string
        dateObj = new Date(updateTimesheetDto.date);

        // Validate the date
        if (isNaN(dateObj.getTime())) {
          throw new Error("Invalid date");
        }

        // Get start and end of day in UTC for comparison
        const startOfDay = new Date(dateObj);
        startOfDay.setUTCHours(0, 0, 0, 0);

        const endOfDay = new Date(dateObj);
        endOfDay.setUTCHours(23, 59, 59, 999);

        // Get the user ID for this timesheet
        const timesheetUserId = timesheet.userId._id
          ? timesheet.userId._id
          : timesheet.userId;

        // Check if another timesheet exists for this date (excluding current timesheet)
        const existingTimesheet = await this.timesheetModel.findOne({
          _id: { $ne: id }, // Exclude current timesheet
          userId: timesheetUserId,
          date: {
            $gte: startOfDay,
            $lt: endOfDay,
          },
        });

        if (existingTimesheet) {
          throw new BadRequestException(
            "Timesheet already exists for this date",
          );
        }

        // Update the date in the DTO with the parsed Date object
        (updateTimesheetDto as any).date = dateObj;
      } catch (error) {
        if (error instanceof BadRequestException) {
          throw error;
        }
        throw new BadRequestException(
          "Invalid date format. Please provide a valid ISO date string.",
        );
      }
    }

    // Recalculate total hours if tasks are updated
    if (updateTimesheetDto.tasks) {
      updateTimesheetDto.totalHours = updateTimesheetDto.tasks.reduce(
        (sum, task) => sum + task.hours,
        0,
      );
    }

    const emailFeatureFlag = await this.featureFlagModel
      .findOne({
        key: "sendTimesheetEmails",
        enabled: true,
      })
      .exec();

    if (emailFeatureFlag) {
      console.log("Email feature is enabled. Triggering email.");
    } else {
      console.log("Email feature is disabled. Skipping email.");
    }

    // Check if status is changing to 'submitted' and workflow is enabled
    const isSubmitting =
      updateTimesheetDto.status === "submitted" &&
      timesheet.status !== "submitted" &&
      timesheet.status !== WorkflowStatusCode.PENDING_L1 &&
      timesheet.status !== WorkflowStatusCode.PENDING_L2 &&
      timesheet.status !== WorkflowStatusCode.PENDING_ADMIN;

    const useWorkflow = await this.isTimesheetWorkflowEnabled();
    let updatedTimesheet: TimesheetDocument;

    if (isSubmitting && useWorkflow) {
      // Get timesheet data for workflow initialization (before updating status)
      const timesheetData = await this.timesheetModel.findById(id).exec();
      if (!timesheetData) {
        throw new NotFoundException("Timesheet not found");
      }

      // Prepare update without status (workflow will set the status)
      const updateData = { ...updateTimesheetDto };
      delete (updateData as any).status; // Remove status from update, workflow will set it

      // Update timesheet (without status change)
      updatedTimesheet = await this.timesheetModel
        .findByIdAndUpdate(id, updateData, { new: true })
        .populate(
          "userId",
          "firstName lastName email employeeId department position",
        )
        .exec();

      if (!updatedTimesheet) {
        throw new NotFoundException("Timesheet not found");
      }

      // Initialize workflow instance
      let timesheetUserId: Types.ObjectId;
      if (updatedTimesheet.userId instanceof Types.ObjectId) {
        timesheetUserId = updatedTimesheet.userId;
      } else if (
        typeof updatedTimesheet.userId === "object" &&
        updatedTimesheet.userId !== null &&
        "_id" in updatedTimesheet.userId
      ) {
        // Populated user object
        timesheetUserId =
          (updatedTimesheet.userId as any)._id ||
          new Types.ObjectId(String((updatedTimesheet.userId as any)._id));
      } else {
        timesheetUserId = new Types.ObjectId(String(updatedTimesheet.userId));
      }

      const workflowInstance = await this.workflowService.initializeInstance({
        requestType: ApprovalRequestType.TIMESHEET,
        requestId: updatedTimesheet._id as Types.ObjectId,
        employeeId: timesheetUserId,
        requestedBy: timesheetUserId,
        summary:
          updatedTimesheet.notes || `Timesheet for ${updatedTimesheet.date}`,
        metadata: {
          date: updatedTimesheet.date,
          project: updatedTimesheet.project,
          totalHours: updatedTimesheet.totalHours,
          tasks: updatedTimesheet.tasks,
        },
      });

      // Sync timesheet with workflow instance (this will set the correct status)
      updatedTimesheet = await this.syncTimesheetWithInstance(
        updatedTimesheet._id.toString(),
        workflowInstance,
      );
    } else {
      // Regular update without workflow
      updatedTimesheet = await this.timesheetModel
        .findByIdAndUpdate(id, updateTimesheetDto, { new: true })
        .populate(
          "userId",
          "firstName lastName email employeeId department position",
        )
        .populate("approvedBy", "firstName lastName email employeeId")
        .exec();
    }

    return updatedTimesheet;
  }

  async remove(
    id: string,
    roleOrFlag: string | boolean,
    userId?: string,
  ): Promise<void> {
    const canManageAll = this.resolvePrivilegeFlag(roleOrFlag);
    const timesheet = await this.findOne(id, canManageAll, userId);

    // Check if user can delete this timesheet
    if (!canManageAll && userId) {
      // Handle populated user object vs ObjectId string
      const timesheetUserIdStr = timesheet.userId._id
        ? timesheet.userId._id.toString()
        : timesheet.userId.toString();
      const requestUserIdStr = userId.toString();

      if (timesheetUserIdStr !== requestUserIdStr) {
        throw new ForbiddenException("You can only delete your own timesheets");
      }
    }

    // Check if timesheet can be deleted
    if (timesheet.status === "approved" && !canManageAll) {
      throw new BadRequestException("Cannot delete approved timesheet");
    }

    await this.timesheetModel.findByIdAndDelete(id).exec();
  }

  async approve(id: string, approverId: string): Promise<Timesheet> {
    const timesheet = await this.timesheetModel.findById(id).exec();

    if (!timesheet) {
      throw new NotFoundException("Timesheet not found");
    }

    if (timesheet.status !== "submitted") {
      throw new BadRequestException(
        "Only submitted timesheets can be approved",
      );
    }

    const updatedTimesheet = await this.timesheetModel
      .findByIdAndUpdate(
        id,
        {
          status: "approved",
          approvedBy: new Types.ObjectId(approverId),
          approvedAt: new Date(),
        },
        { new: true },
      )
      .populate(
        "userId",
        "firstName lastName email employeeId department position",
      )
      .populate("approvedBy", "firstName lastName email employeeId")
      .exec();

    return updatedTimesheet;
  }

  async reject(
    id: string,
    approverId: string,
    rejectedReason?: string,
  ): Promise<Timesheet> {
    const timesheet = await this.timesheetModel.findById(id).exec();

    if (!timesheet) {
      throw new NotFoundException("Timesheet not found");
    }

    if (timesheet.status !== "submitted") {
      throw new BadRequestException(
        "Only submitted timesheets can be rejected",
      );
    }

    const updatedTimesheet = await this.timesheetModel
      .findByIdAndUpdate(
        id,
        {
          status: "rejected",
          approvedBy: new Types.ObjectId(approverId),
          approvedAt: new Date(),
          rejectedReason,
        },
        { new: true },
      )
      .populate(
        "userId",
        "firstName lastName email employeeId department position",
      )
      .populate("approvedBy", "firstName lastName email employeeId")
      .exec();

    return updatedTimesheet;
  }

  async getStats(roleOrFlag: string | boolean, userId?: string): Promise<any> {
    const canViewAll = this.resolvePrivilegeFlag(roleOrFlag);
    const query: any = {};

    // If not admin, only show own stats
    if (!canViewAll && userId) {
      query.userId = new Types.ObjectId(userId);
    }

    const now = new Date();
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [
      totalHours,
      approvedHours,
      thisMonthHours,
      totalEntries,
      pendingTotal,
      pendingThisMonth,
      pendingLastMonth,
    ] = await Promise.all([
      this.timesheetModel.aggregate([
        { $match: query },
        { $group: { _id: null, total: { $sum: "$totalHours" } } },
      ]),
      this.timesheetModel.aggregate([
        { $match: { ...query, status: "approved" } },
        { $group: { _id: null, total: { $sum: "$totalHours" } } },
      ]),
      this.timesheetModel.aggregate([
        {
          $match: {
            ...query,
            date: {
              $gte: startOfThisMonth,
              $lt: startOfNextMonth,
            },
          },
        },
        { $group: { _id: null, total: { $sum: "$totalHours" } } },
      ]),
      this.timesheetModel.countDocuments(query),
      // Pending totals (overall)
      this.timesheetModel.countDocuments({ ...query, status: "submitted" }),
      // Pending this month
      this.timesheetModel.countDocuments({
        ...query,
        status: "submitted",
        date: { $gte: startOfThisMonth, $lt: startOfNextMonth },
      }),
      // Pending last month
      this.timesheetModel.countDocuments({
        ...query,
        status: "submitted",
        date: { $gte: startOfLastMonth, $lt: startOfThisMonth },
      }),
    ]);

    // Calculate change and trend for pending (month-over-month)
    const changeNumerator = pendingThisMonth - pendingLastMonth;
    const changeDenominator =
      pendingLastMonth === 0
        ? pendingThisMonth === 0
          ? 1
          : pendingThisMonth
        : pendingLastMonth;
    const pendingChangePct = Math.round(
      (changeNumerator / changeDenominator) * 100,
    );
    const pendingTrend = pendingChangePct >= 0 ? "up" : "down";

    return {
      totalHours: totalHours[0]?.total || 0,
      approvedHours: approvedHours[0]?.total || 0,
      thisMonthHours: thisMonthHours[0]?.total || 0,
      totalEntries,
      pending: pendingTotal || 0,
      change: `${pendingChangePct > 0 ? "+" : ""}${pendingChangePct}%`,
      trend: pendingTrend,
    };
  }

  private resolvePrivilegeFlag(flagOrRole: string | boolean): boolean {
    if (typeof flagOrRole === "boolean") return flagOrRole;
    if (!flagOrRole) return false;
    const normalized = flagOrRole.toLowerCase();
    return (
      normalized === UserRole.ADMIN?.toLowerCase() ||
      normalized === UserRole.HR?.toLowerCase() ||
      normalized === UserRole.MANAGER?.toLowerCase() ||
      normalized === UserRole.SUPER_ADMIN?.toLowerCase()
    );
  }

  async getPendingTimesheets(): Promise<Timesheet[]> {
    const useWorkflow = await this.isTimesheetWorkflowEnabled();
    const statusFilter = useWorkflow
      ? {
          $in: [
            WorkflowStatusCode.PENDING_L1,
            WorkflowStatusCode.PENDING_L2,
            WorkflowStatusCode.PENDING_ADMIN,
            "submitted", // Legacy status
          ],
        }
      : "submitted";

    return await this.timesheetModel
      .find({ status: statusFilter })
      .populate(
        "userId",
        "firstName lastName email employeeId department position",
      )
      .sort({ createdAt: -1 })
      .exec();
  }

  async getPendingRoleForActor(
    id: string,
    actorId: string,
  ): Promise<WorkflowRole | null> {
    const instance = await this.workflowService.findInstance(
      ApprovalRequestType.TIMESHEET,
      id,
    );
    if (!instance) {
      // No workflow instance means this is a legacy request
      return null;
    }
    const actorObjectId = new Types.ObjectId(actorId);
    const currentStep = instance.steps.find(
      (step) => step.sequence === instance.currentSequence,
    );
    if (!currentStep || !currentStep.approverId) {
      return null;
    }
    if (currentStep.approverId.equals(actorObjectId)) {
      return currentStep.role;
    }
    return null;
  }

  async performWorkflowAction(
    id: string,
    actorId: string,
    actorRole: WorkflowRole,
    decision: WorkflowDecision,
    remarks?: string,
  ): Promise<TimesheetDocument> {
    const actorObjectId = new Types.ObjectId(actorId);

    // Check if workflow is enabled AND if a workflow instance exists for this request
    const workflowEnabled = await this.isTimesheetWorkflowEnabled();
    const workflowInstance = await this.workflowService.findInstance(
      ApprovalRequestType.TIMESHEET,
      id,
    );

    // Use legacy mode if workflow is disabled OR if no workflow instance exists
    if (!workflowEnabled || !workflowInstance) {
      const legacyTimesheet = await this.performLegacyTimesheetAction(
        id,
        actorObjectId,
        actorRole,
        decision,
        remarks,
      );
      return legacyTimesheet;
    }

    const instance = await this.workflowService.performAction({
      requestType: ApprovalRequestType.TIMESHEET,
      requestId: id,
      actorId: actorObjectId,
      actorRole,
      decision,
      remarks,
    });

    const timesheet = await this.syncTimesheetWithInstance(
      id,
      instance,
      decision,
      remarks,
      actorObjectId,
      actorRole,
    );

    return timesheet;
  }

  private async performLegacyTimesheetAction(
    id: string,
    actorId: Types.ObjectId,
    actorRole: WorkflowRole,
    decision: WorkflowDecision,
    remarks?: string,
  ): Promise<TimesheetDocument> {
    const timesheet = await this.timesheetModel.findById(id).exec();
    if (!timesheet) {
      throw new NotFoundException("Timesheet not found");
    }

    if (
      (decision === WorkflowDecision.APPROVED ||
        decision === WorkflowDecision.REJECTED) &&
      actorRole !== WorkflowRole.ADMIN_POOL
    ) {
      throw new BadRequestException(
        "Only admins can approve or reject timesheets while the workflow flag is disabled",
      );
    }

    const actorHex = actorId.toHexString();

    switch (decision) {
      case WorkflowDecision.APPROVED:
        timesheet.status = "approved";
        timesheet.approvedBy = actorId;
        timesheet.approvedAt = new Date();
        timesheet.rejectedReason = undefined;
        break;
      case WorkflowDecision.REJECTED:
        timesheet.status = "rejected";
        timesheet.approvedBy = actorId;
        timesheet.approvedAt = new Date();
        timesheet.rejectedReason = remarks ?? timesheet.rejectedReason;
        break;
      default:
        throw new BadRequestException(
          `Unsupported decision '${decision}' for legacy timesheet approvals`,
        );
    }

    await timesheet.save();
    return timesheet;
  }

  private async syncTimesheetWithInstance(
    requestId: string,
    instance: ApprovalInstanceDocument,
    decision?: WorkflowDecision,
    remarks?: string,
    actorId?: Types.ObjectId,
    actorRole?: WorkflowRole,
  ): Promise<TimesheetDocument> {
    const timesheet = await this.timesheetModel.findById(requestId).exec();
    if (!timesheet) {
      throw new NotFoundException("Timesheet not found");
    }

    timesheet.status = instance.currentStatus as any;
    const currentApprover = instance.currentApproverIds?.[0];
    timesheet.currentApproverId = currentApprover
      ? currentApprover.toHexString()
      : undefined;

    const currentStep = instance.steps.find(
      (step) => step.sequence === instance.currentSequence,
    );
    timesheet.currentApproverName = currentStep?.approverName ?? undefined;

    if (!timesheet.currentApproverName && currentApprover) {
      const approverIdStr =
        typeof currentApprover === "object" && "toHexString" in currentApprover
          ? currentApprover.toHexString()
          : typeof currentApprover === "string"
            ? currentApprover
            : null;

      if (
        approverIdStr &&
        approverIdStr.trim() !== "" &&
        Types.ObjectId.isValid(approverIdStr)
      ) {
        const approverUser = await this.usersRepository.findById(approverIdStr);
        if (approverUser) {
          const fullName = `${approverUser.firstName ?? ""} ${
            approverUser.lastName ?? ""
          }`
            .trim()
            .replace(/\s+/g, " ");
          timesheet.currentApproverName =
            fullName || approverUser.username || approverUser.workEmail;
        }
      }
    }

    timesheet.statusLabel =
      instance.currentStatusLabel ??
      WorkflowStatusDisplayMap[instance.currentStatus];

    if (decision === WorkflowDecision.REJECTED) {
      timesheet.rejectedReason = remarks ?? timesheet.rejectedReason;
      timesheet.approvedBy = actorId ? actorId : timesheet.approvedBy;
      timesheet.approvedAt = new Date();
    } else if (!instance.isRejected && instance.isCompleted) {
      timesheet.rejectedReason = undefined;
      timesheet.approvedBy = actorId ? actorId : timesheet.approvedBy;
      timesheet.approvedAt = new Date();
    }

    await timesheet.save();
    return timesheet;
  }

  private async isTimesheetWorkflowEnabled(): Promise<boolean> {
    try {
      const flag = await this.featureFlagModel
        .findOne({ key: this.timesheetWorkflowFlagKey })
        .exec();
      return flag?.enabled ?? false;
    } catch (error) {
      console.error(
        "Failed to determine timesheet workflow feature flag status:",
        error,
      );
      return false;
    }
  }
}
