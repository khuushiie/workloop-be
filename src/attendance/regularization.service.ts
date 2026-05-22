import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  AttendanceRegularization,
  AttendanceRegularizationDocument,
  RegularizationType,
} from "./schemas/attendance-regularization.schema";
import {
  Attendance,
  AttendanceDocument,
  AttendanceStatus,
} from "./schemas/attendance.schema";
import { User, UserDocument } from "../users/schemas/user.schema";
import {
  CreateRegularizationDto,
  UpdateRegularizationDto,
  RegularizationFiltersDto,
} from "./dto/regularization.dto";
import { TemplateMailerService } from "../email/template-mailer.service";
import { UsersRepository } from "../users/users.repository";
import { WorkflowService } from "../workflow/workflow.service";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from "../common/enum/workflow.enum";
import { ApprovalInstanceDocument } from "../workflow/schemas/approval-instance.schema";
import {
  FeatureFlag,
  FeatureFlagDocument,
} from "../kpi/schemas/feature-flag.schema";
import { WorkflowStatusDisplayMap } from "../common/enum/workflow.enum";
import { UserRole } from "src/common/enum/user-role.enum";
import { DateTime } from "luxon";
import { UsersService } from "../users/users.service";
import { LeaveService } from "src/leave/leave.service";
@Injectable()
export class RegularizationService {
  constructor(
    @InjectModel(AttendanceRegularization.name)
    private regularizationModel: Model<AttendanceRegularizationDocument>,
    @InjectModel(Attendance.name)
    private attendanceModel: Model<AttendanceDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectModel(FeatureFlag.name)
    private readonly featureFlagModel: Model<FeatureFlagDocument>,

    private templateMailerService: TemplateMailerService,
    private readonly usersRepository: UsersRepository,
    private readonly workflowService: WorkflowService,
    private readonly usersService: UsersService,
    private readonly leaveService: LeaveService,
  ) {}

  private readonly regularizationWorkflowFlagKey = "ar_workflow";

  async getUserById(userId: string): Promise<any> {
    return this.userModel.findById(userId).exec();
  }

  private async enrichRegularizationWithWorkflowInfo(
    request: AttendanceRegularizationDocument,
  ): Promise<any> {
    const enrichedRequest: any = request.toObject();

    try {
      const workflowInstance = await this.workflowService.findInstance(
        ApprovalRequestType.ATTENDANCE_REGULARIZATION,
        request._id.toString(),
      );

      if (workflowInstance) {
        // Get current step to fetch approver name
        const currentStep = workflowInstance.steps.find(
          (step) => step.sequence === workflowInstance.currentSequence,
        );
        enrichedRequest.currentApproverName =
          currentStep?.approverName ?? undefined;

        // If approver name is not in the step, fetch it from user model
        if (
          !enrichedRequest.currentApproverName &&
          workflowInstance.currentApproverIds?.[0]
        ) {
          const currentApprover = workflowInstance.currentApproverIds[0];
          const approverIdStr =
            typeof currentApprover === "object" &&
            "toHexString" in currentApprover
              ? currentApprover.toHexString()
              : typeof currentApprover === "string"
                ? currentApprover
                : null;

          if (
            approverIdStr &&
            approverIdStr.trim() !== "" &&
            Types.ObjectId.isValid(approverIdStr)
          ) {
            const approverUser =
              await this.usersRepository.findById(approverIdStr);
            if (approverUser) {
              const fullName = `${approverUser.firstName ?? ""} ${
                approverUser.lastName ?? ""
              }`
                .trim()
                .replace(/\s+/g, " ");
              enrichedRequest.currentApproverName =
                fullName || approverUser.username || approverUser.workEmail;
            }
          }
        }

        // Set status label from instance
        enrichedRequest.statusLabel =
          workflowInstance.currentStatusLabel ??
          WorkflowStatusDisplayMap[workflowInstance.currentStatus];
      } else {
        // No workflow instance found, use fallback
        enrichedRequest.statusLabel =
          WorkflowStatusDisplayMap[request.status] ?? request.status;
      }
    } catch (workflowError) {
      console.error(
        `Error fetching workflow info for AR ${request._id}:`,
        workflowError,
      );
      // Use fallback status label
      enrichedRequest.statusLabel =
        WorkflowStatusDisplayMap[request.status] ?? request.status;
    }

    return enrichedRequest;
  }

  async createRegularizationRequest(createDto: CreateRegularizationDto) {
    const dateForQuery = new Date(createDto.date);

    const dayStart = new Date(dateForQuery);
    dayStart.setUTCHours(0, 0, 0, 0);
    const dayEnd = new Date(dateForQuery);
    dayEnd.setUTCHours(23, 59, 59, 999);

    const user = await this.userModel.findById(createDto.userId).exec();
    if (!user) {
      throw new NotFoundException("User not found");
    }

    const existingRequests = await this.regularizationModel
      .find({
        userId: createDto.userId,
        date: { $gte: dayStart, $lte: dayEnd },
        status: {
          $in: [
            WorkflowStatusCode.PENDING_L1,
            WorkflowStatusCode.PENDING_L2,
            WorkflowStatusCode.PENDING_ADMIN,
            WorkflowStatusCode.APPROVED,
            WorkflowStatusCode.APPROVED_ADMIN,
          ],
        },
      })
      .exec();

    if (existingRequests.length > 0) {
      const newStartTime = new Date(createDto.requestedCheckInTime);
      const newEndTime = new Date(createDto.requestedCheckOutTime);

      for (const existingRequest of existingRequests) {
        const existingStartTime = new Date(
          existingRequest.requestedCheckInTime,
        );
        const existingEndTime = new Date(existingRequest.requestedCheckOutTime);

        const hasOverlap = this.checkTimeOverlap(
          newStartTime,
          newEndTime,
          existingStartTime,
          existingEndTime,
        );

        if (hasOverlap) {
          const statusText = this.isPendingStatus(
            existingRequest.status as WorkflowStatusCode,
          )
            ? "pending"
            : "approved";
          throw new ConflictException(
            `Time overlap detected with existing ${statusText} regularization (${existingRequest.requestedCheckInTime}-${existingRequest.requestedCheckOutTime}). Please choose different times.`,
          );
        }

        // Additional check: prevent duplicate regularization types for same time period
        if (
          existingRequest.regularizationType === createDto.regularizationType &&
          this.isPendingStatus(existingRequest.status as WorkflowStatusCode)
        ) {
          throw new ConflictException(
            `A pending ${createDto.regularizationType} regularization already exists for this date`,
          );
        }
      }
    }

    let originalAttendanceId = null;
    const targetDate = new Date(createDto.date);
    const startOfDay = new Date(
      Date.UTC(
        targetDate.getUTCFullYear(),
        targetDate.getUTCMonth(),
        targetDate.getUTCDate(),
        18,
        30,
        0,
        0,
      ),
    );
    const endOfDay = new Date(
      Date.UTC(
        targetDate.getUTCFullYear(),
        targetDate.getUTCMonth(),
        targetDate.getUTCDate(),
        17,
        29,
        59,
        999,
      ),
    );

    console.log("for user , userid", createDto.userName, startOfDay, endOfDay);

    const existingAttendance = await this.attendanceModel
      .findOne({
        userId: new Types.ObjectId(createDto.userId),
        date: {
          $gte: startOfDay,
          $lt: endOfDay,
        },
      })
      .exec();

    if (existingAttendance) {
      originalAttendanceId = existingAttendance._id.toString();
    }

    console.log("existing attendance", existingAttendance);

    const checkInTime = new Date(createDto.requestedCheckInTime);
    const checkOutTime = new Date(createDto.requestedCheckOutTime);

    if (checkOutTime <= checkInTime) {
      throw new BadRequestException(
        "Check-out time must be after check-in time",
      );
    }

    if (
      existingAttendance &&
      existingAttendance.breaks &&
      existingAttendance.breaks.length > 0
    ) {
      for (const breakRecord of existingAttendance.breaks) {
        const breakStart = new Date(breakRecord.startTime);
        const breakEnd = breakRecord.endTime
          ? new Date(breakRecord.endTime)
          : new Date();

        // Check if requested times would conflict with break times
        if (
          checkInTime > breakStart ||
          (checkOutTime < breakEnd && breakRecord.endTime)
        ) {
          console.warn(
            `Regularization request may conflict with existing break: ${breakRecord.type} from ${breakStart} to ${breakEnd || "ongoing"}`,
          );
        }
      }
    }

    // Frontend sends ISO timestamp strings - just convert to Date objects
    // No timezone conversion needed - frontend already sent UTC!
    const regularizationRequest = new this.regularizationModel({
      userId: new Types.ObjectId(createDto.userId),
      userName: createDto.userName,
      employeeId: createDto.employeeId,
      department: createDto.department,
      date: new Date(createDto.date),
      regularizationType: createDto.regularizationType,
      requestedCheckInTime: new Date(createDto.requestedCheckInTime),
      requestedCheckOutTime: new Date(createDto.requestedCheckOutTime),
      actualCheckInTime: createDto.actualCheckInTime
        ? new Date(createDto.actualCheckInTime)
        : undefined,
      actualCheckOutTime: createDto.actualCheckOutTime
        ? new Date(createDto.actualCheckOutTime)
        : undefined,
      reason: createDto.reason,
      appliedDate: new Date(), // Current UTC time
      manager: user.reportingManager,
      originalAttendanceId,
      attendanceUpdated: false,
    });

    const request = await regularizationRequest.save();

    const useWorkflow = await this.isRegularizationWorkflowEnabled();

    let updatedRequest: AttendanceRegularizationDocument;

    const isAdmin = this.leaveService.getAdminRole(user as UserDocument);
    if (isAdmin) {
      request.status = WorkflowStatusCode.APPROVED;
      request.currentApproverId = createDto.userId;
      request.approvedBy = createDto.userId;
      request.approvedDate = new Date();

      updatedRequest = await request.save();
      if (!updatedRequest.attendanceUpdated) {
        await this.updateAttendanceRecord(updatedRequest);
      }
    } else if (useWorkflow) {
      const workflowInstance = await this.workflowService.initializeInstance({
        requestType: ApprovalRequestType.ATTENDANCE_REGULARIZATION,
        requestId: request._id as Types.ObjectId,
        employeeId: new Types.ObjectId(createDto?.userId),
        requestedBy: new Types.ObjectId(createDto?.userId),
        summary: createDto.reason,
        metadata: {
          date: createDto?.date,
          requestedCheckInTime: createDto?.requestedCheckInTime,
          requestedCheckOutTime: createDto?.requestedCheckOutTime,
          regularizationType: createDto?.regularizationType,
        },
      });

      updatedRequest = await this.syncRegularizationWithInstance(
        request._id.toString(),
        workflowInstance,
      );
    } else {
      request.status = WorkflowStatusCode.PENDING_ADMIN;
      request.currentApproverId = undefined;
      updatedRequest = await request.save();
    }

    // For email notification - convert UTC to IST for display
    const IST_TIMEZONE = "Asia/Kolkata";

    const dateIST = DateTime.fromISO(createDto.date).setZone(IST_TIMEZONE);
    const checkInIST = DateTime.fromISO(createDto.requestedCheckInTime).setZone(
      IST_TIMEZONE,
    );
    const checkOutIST = DateTime.fromISO(
      createDto.requestedCheckOutTime,
    ).setZone(IST_TIMEZONE);

    const dateStr = dateIST.toFormat("dd MMM yyyy"); // "21 Nov 2025"
    const requestedCheckInTimeStr = checkInIST.toFormat("hh:mm a"); // "10:30 AM"
    const requestedCheckOutTimeStr = checkOutIST.toFormat("hh:mm a"); // "06:00 PM"

    const regularizationType =
      createDto?.regularizationType as RegularizationType;
    const regularizationReason = createDto?.reason;

    const userObj = await this.usersRepository.findById(createDto.userId);

    if (!userObj) {
      throw new NotFoundException("User not found while emailing.");
    }

    const managerObj = await this.usersRepository.findById(
      userObj.reportingManager as string,
    );
    const managerEmail = managerObj ? managerObj.workEmail : undefined;
    const email = userObj?.workEmail;

    // Format dates for email - use IST formatted strings
    const emailDate = dateIST.toFormat("dd MMM yyyy"); // "21 Nov 2025"
    const emailCheckIn = checkInIST.toFormat("dd MMM yyyy, hh:mm a"); // "21 Nov 2025, 10:30 AM"
    const emailCheckOut = checkOutIST.toFormat("dd MMM yyyy, hh:mm a"); // "21 Nov 2025, 06:00 PM"

    try {
      await this.templateMailerService.sendAttendanceRegularizationEmail(
        `${userObj?.firstName || ""} ${userObj?.lastName || ""}`.trim(),
        email,
        emailDate,
        emailCheckIn,
        emailCheckOut,
        regularizationType,
        `${regularizationReason}`,
        `${process.env.HR_EMAIL}`,
        managerEmail,
      );
    } catch (error) {
      console.error("Failed to send leave request notification:", error);
    }

    // Enrich response with workflow info
    return this.enrichRegularizationWithWorkflowInfo(updatedRequest);
  }

  async findAllRegularizationRequests(
    filters: RegularizationFiltersDto = {},
    page?: number,
    limit?: number,
    userId?: string,
    userRole?: string,
  ) {
    const isAdmin =
      userRole?.toLowerCase() === UserRole.ADMIN?.toLowerCase() ||
      userRole?.toLowerCase() === UserRole.SUPER_ADMIN?.toLowerCase();
    const query: any = {};

    let validReporteeIds: string[] = [];

    if (!isAdmin && userId) {
      const reporteeIds = await this.usersService.getReportees(userId);
      validReporteeIds = reporteeIds;
      if (reporteeIds.length > 0) {
        query.userId = { $in: reporteeIds.map((id) => new Types.ObjectId(id)) };
      } else {
        const pageNum = page && page > 0 ? page : 1;
        const limitNum = limit && limit > 0 ? limit : 10;
        return {
          data: [],
          total: 0,
          page: pageNum,
          limit: limitNum,
          totalPages: 0,
        };
      }
    } else if (isAdmin && filters.reporteesOnly && userId) {
      // Admin requesting to see their reportees (direct + functional, no nested)
      const reporteeIds = await this.usersService.getReportees(userId);
      validReporteeIds = reporteeIds;
      if (reporteeIds.length > 0) {
        query.userId = { $in: reporteeIds.map((id) => new Types.ObjectId(id)) };
      } else {
        const pageNum = page && page > 0 ? page : 1;
        const limitNum = limit && limit > 0 ? limit : 10;
        return {
          data: [],
          total: 0,
          page: pageNum,
          limit: limitNum,
          totalPages: 0,
        };
      }
    }

    // If specific userId filter is provided (from dropdown), use it to further filter
    if (filters.userId) {
      // When reporteesOnly is true, validate that the selected user is a valid reportee
      if (filters.reporteesOnly && validReporteeIds.length > 0) {
        if (!validReporteeIds.includes(filters.userId)) {
          // Selected user is not a valid reportee - return empty
          const pageNum = page && page > 0 ? page : 1;
          const limitNum = limit && limit > 0 ? limit : 10;
          return {
            data: [],
            total: 0,
            page: pageNum,
            limit: limitNum,
            totalPages: 0,
          };
        }
      }
      query.userId = new Types.ObjectId(filters.userId);
    }

    if (filters.department) {
      query.department = filters.department;
    }

    if (filters.status) {
      if (typeof filters.status === "string" && filters.status.includes(",")) {
        const statusArray = filters.status
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        query.status = { $in: statusArray };
      } else {
        query.status = filters.status;
      }
    }

    if (filters.regularizationType) {
      query.regularizationType = filters.regularizationType;
    }

    // Filter by current approver (for managers to see their pending approvals)
    // This works for both L1 (reporting manager) and L2 (functional manager)
    if (filters.currentApproverId) {
      const approverId = filters.currentApproverId;
      if (approverId) {
        // currentApproverId is stored as hex string in the database (see syncRegularizationWithInstance)
        // Try both the provided value (in case it's already hex) and converting ObjectId to hex
        try {
          const approverIdHex = new Types.ObjectId(approverId).toHexString();
          // Use $in to match either format
          query.currentApproverId = { $in: [approverId, approverIdHex] };
        } catch (e) {
          // If conversion fails, just use the provided value as-is
          query.currentApproverId = approverId;
        }
      }
    }

    // Filter by manager (to show all requests from team members) - Legacy support
    // This works for both L1 (reporting manager) and L2 (functional manager)
    if (filters.managerId) {
      const managerId = filters.managerId;
      if (managerId) {
        const managerObjectId = new Types.ObjectId(managerId);
        // Find all users who report to this manager (L1) OR have this manager as functional manager (L2)
        const teamMemberIds = await this.userModel
          .find({
            $or: [
              { reportingManager: managerId },
              { reportingManager: managerObjectId },
              { functionalManager: managerId },
              { functionalManager: managerObjectId },
            ],
          })
          .select("_id")
          .exec();

        if (teamMemberIds.length > 0) {
          const teamMemberObjectIds = teamMemberIds.map((u) => u._id);
          query.userId = { $in: teamMemberObjectIds };
        } else {
          // No team members found, return empty result
          query.userId = new Types.ObjectId("000000000000000000000000");
        }
      }
    }

    if (filters.startDate && filters.endDate) {
      // Frontend sends ISO timestamp strings - just convert to Date
      query.date = {
        $gte: new Date(filters.startDate),
        $lte: new Date(filters.endDate),
      };
    } else if (filters.month) {
      // Frontend should send full ISO timestamps for month boundaries
      // But if they send YYYY-MM, we construct UTC month boundaries adjusted for IST (UTC+5:30)
      // IST day starts at 18:30 UTC of previous day
      // Using day 0 gives us the last day of previous month
      const [year, month] = filters.month.split("-");
      const startDate = new Date(
        Date.UTC(parseInt(year), parseInt(month) - 1, 0, 18, 30, 0, 0),
      );
      const endDate = new Date(
        Date.UTC(parseInt(year), parseInt(month), 0, 17, 29, 59, 999),
      );
      console.log("start date", startDate, endDate, filters.month);
      query.date = { $gte: startDate, $lte: endDate };
    } else if (filters.year) {
      // Construct UTC year boundaries adjusted for IST (UTC+5:30)
      // IST day starts at 18:30 UTC of previous day
      // Using day 0 gives us the last day of previous month (Dec 31 of prev year)
      const startDate = new Date(
        Date.UTC(parseInt(filters.year), 0, 0, 18, 30, 0, 0),
      );
      const endDate = new Date(
        Date.UTC(parseInt(filters.year) + 1, 0, 0, 17, 29, 59, 999),
      );

      query.date = {
        $gte: startDate,
        $lte: endDate,
      };
    }

    console.log("query", query);
    // Get total count for pagination
    const total = await this.regularizationModel.countDocuments(query).exec();

    // Build query with pagination if provided
    let queryBuilder = this.regularizationModel
      .find(query)
      .sort({ appliedDate: -1, createdAt: -1 });

    // Apply pagination if page and limit are provided
    if (page && limit) {
      const skip = (page - 1) * limit;
      queryBuilder = queryBuilder.skip(skip).limit(limit);
    }

    const requests = await queryBuilder.exec();

    // Enrich requests with actual attendance times and workflow info
    const enrichedRequests = await Promise.all(
      requests.map(async (request) => {
        try {
          // Find attendance record for this date
          const requestDate = new Date(request.date);
          // IMPORTANT: Use getUTC* methods and Date.UTC() to ensure UTC timezone
          // Using regular get* methods would use server's local timezone!
          const startOfDay = new Date(
            Date.UTC(
              requestDate.getUTCFullYear(),
              requestDate.getUTCMonth(),
              requestDate.getUTCDate(),
              18,
              30,
              0,
              0,
            ),
          );
          const endOfDay = new Date(
            Date.UTC(
              requestDate.getUTCFullYear(),
              requestDate.getUTCMonth(),
              requestDate.getUTCDate() + 1,
              17,
              29,
              59,
              999,
            ),
          );

          console.log(
            "for user , userid",
            startOfDay,
            endOfDay,
            requestDate,
            request.date,
            request.userName,
          );

          const attendance = await this.attendanceModel
            .findOne({
              userId: request.userId,
              date: { $gte: startOfDay, $lte: endOfDay },
            })
            .exec();

          console.log("attendance record", attendance);
          // Add actual attendance times to the request
          // Return UTC timestamps - frontend will format for display
          const enrichedRequest: any = request.toObject();
          if (attendance) {
            enrichedRequest.actualCheckInTime = attendance.checkInTime
              ? attendance.checkInTime
              : null;
            enrichedRequest.actualCheckOutTime = attendance.checkOutTime
              ? attendance.checkOutTime
              : null;
          } else {
            enrichedRequest.actualCheckInTime = null;
            enrichedRequest.actualCheckOutTime = null;
          }

          try {
            const workflowInstance = await this.workflowService.findInstance(
              ApprovalRequestType.ATTENDANCE_REGULARIZATION,
              request._id.toString(),
            );

            if (workflowInstance) {
              const currentStep = workflowInstance.steps.find(
                (step) => step.sequence === workflowInstance.currentSequence,
              );
              enrichedRequest.currentApproverName =
                currentStep?.approverName ?? undefined;

              if (
                !enrichedRequest.currentApproverName &&
                workflowInstance.currentApproverIds?.[0]
              ) {
                const currentApprover = workflowInstance.currentApproverIds[0];
                const approverIdStr =
                  typeof currentApprover === "object" &&
                  "toHexString" in currentApprover
                    ? currentApprover.toHexString()
                    : typeof currentApprover === "string"
                      ? currentApprover
                      : null;

                if (
                  approverIdStr &&
                  approverIdStr.trim() !== "" &&
                  Types.ObjectId.isValid(approverIdStr)
                ) {
                  const approverUser =
                    await this.usersRepository.findById(approverIdStr);
                  if (approverUser) {
                    const fullName = `${approverUser.firstName ?? ""} ${
                      approverUser.lastName ?? ""
                    }`
                      .trim()
                      .replace(/\s+/g, " ");
                    enrichedRequest.currentApproverName =
                      fullName ||
                      approverUser.username ||
                      approverUser.workEmail;
                  }
                }
              }

              enrichedRequest.statusLabel =
                workflowInstance.currentStatusLabel ??
                WorkflowStatusDisplayMap[workflowInstance.currentStatus];
            } else {
              enrichedRequest.statusLabel =
                WorkflowStatusDisplayMap[request.status] ?? request.status;
            }
          } catch (workflowError) {
            console.error(
              `Error fetching workflow info for request ${request._id}:`,
              workflowError,
            );
            enrichedRequest.statusLabel =
              WorkflowStatusDisplayMap[request.status] ?? request.status;
          }

          return enrichedRequest;
        } catch (error) {
          console.error(`Error enriching request ${request._id}:`, error);
          // Return original request with null values if there's an error
          const enrichedRequest: any = request.toObject();
          enrichedRequest.actualCheckInTime = null;
          enrichedRequest.actualCheckOutTime = null;
          enrichedRequest.statusLabel =
            WorkflowStatusDisplayMap[request.status] ?? request.status;
          return enrichedRequest;
        }
      }),
    );

    // Return paginated response if pagination is enabled
    if (page && limit) {
      return {
        data: enrichedRequests,
        total: total,
        page: page,
        limit: limit,
        totalPages: Math.ceil(total / limit),
      };
    }

    // Return all data if pagination is not enabled (backward compatibility)
    return enrichedRequests;
  }

  async findRegularizationsByUserId(userId: string) {
    const requests = await this.regularizationModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ appliedDate: -1 })
      .exec();

    // Enrich all requests with workflow info
    return Promise.all(
      requests.map((request) =>
        this.enrichRegularizationWithWorkflowInfo(request),
      ),
    );
  }

  async findRegularizationsByUserIdPaginated(
    userId: string,
    page: number,
    limit: number,
  ) {
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.regularizationModel
        .find({ userId: new Types.ObjectId(userId) })
        .sort({ appliedDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.regularizationModel
        .countDocuments({ userId: new Types.ObjectId(userId) })
        .exec(),
    ]);

    // Enrich all requests with workflow info
    const enrichedData = await Promise.all(
      data.map((request) => this.enrichRegularizationWithWorkflowInfo(request)),
    );

    return {
      data: enrichedData,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findRegularizationById(id: string) {
    const request = await this.regularizationModel.findById(id).exec();
    if (!request) {
      throw new NotFoundException("Regularization request not found");
    }
    return this.enrichRegularizationWithWorkflowInfo(request);
  }

  async findRegularizationsByDate(userId: string, date: string) {
    const queryDate = new Date(date);
    const startOfDay = new Date(queryDate);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(queryDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const requests = await this.regularizationModel
      .find({
        userId: new Types.ObjectId(userId),
        date: { $gte: startOfDay, $lte: endOfDay },
      })
      .sort({ appliedDate: -1, createdAt: -1 })
      .exec();

    return Promise.all(
      requests.map((request) =>
        this.enrichRegularizationWithWorkflowInfo(request),
      ),
    );
  }

  async performWorkflowAction(
    ids: string[] | string,
    actorId: string,
    decision: WorkflowDecision,
    remarks?: string,
    fallbackActorId?: string,
  ): Promise<PromiseSettledResult<AttendanceRegularizationDocument>[]> {
    const idArray = Array.isArray(ids) ? ids : [ids];

    const actorObjectId = await this.resolveActorObjectId(
      actorId,
      fallbackActorId,
    );
    const user = await this.getUserById(actorId);
    const isAdmin = user.role === UserRole.ADMIN;
    const isWorkflowEnabled = await this.isRegularizationWorkflowEnabled();

    const results = await Promise.allSettled(
      idArray.map(async (id) => {
        let regularization: AttendanceRegularizationDocument;
        let actorRole: WorkflowRole;

        // 2. Resolve Authorization per ID
        if (isAdmin) {
          actorRole = WorkflowRole.ADMIN_POOL;
        } else if (decision == WorkflowDecision.CANCELLED) {
          actorRole = WorkflowRole.REQUESTER;
        } else {
          actorRole = await this.getPendingRoleForActor(id, actorId);
          if (!actorRole) {
            throw new ForbiddenException(
              `You are not authorized to act on request ${id}`,
            );
          }
        }

        if (!isWorkflowEnabled) {
          regularization = await this.performLegacyRegularizationAction(
            id,
            actorObjectId,
            actorRole,
            decision,
            remarks,
          );
        } else {
          const instance = await this.workflowService.performAction({
            requestType: ApprovalRequestType.ATTENDANCE_REGULARIZATION,
            requestId: id,
            actorId: actorObjectId,
            actorRole,
            decision,
            remarks,
          });

          regularization = await this.syncRegularizationWithInstance(
            id,
            instance,
            decision,
            remarks,
            actorObjectId,
          );
        }

        this.handleBackgroundNotifications(
          regularization,
          decision,
          remarks,
        ).catch((err) =>
          console.error(`Failed to queue notification for ${id}:`, err),
        );

        return this.enrichRegularizationWithWorkflowInfo(regularization);
      }),
    );

    return results;
  }

  private async handleBackgroundNotifications(
    regularization: AttendanceRegularizationDocument,
    decision: WorkflowDecision,
    remarks?: string,
  ): Promise<void> {
    await this.sendStatusNotification(regularization, decision, remarks);
  }

  private async resolveActorObjectId(
    actorIdentifier?: string,
    fallbackActorId?: string,
  ): Promise<Types.ObjectId> {
    const resolved =
      (await this.tryResolveActorIdentifier(actorIdentifier)) ??
      (await this.tryResolveActorIdentifier(fallbackActorId));

    if (!resolved) {
      throw new BadRequestException(
        "Valid actor identifier or authenticated user context is required",
      );
    }

    return resolved;
  }

  private async tryResolveActorIdentifier(
    identifier?: string,
  ): Promise<Types.ObjectId | null> {
    const trimmed = identifier?.trim();
    if (!trimmed) {
      return null;
    }

    if (Types.ObjectId.isValid(trimmed)) {
      return new Types.ObjectId(trimmed);
    }

    const query = {
      $or: [{ username: trimmed }, { email: trimmed }, { employeeId: trimmed }],
    };

    const user =
      (await this.userModel.findOne(query).select("_id").exec()) ??
      (trimmed === UserRole.ADMIN
        ? await this.userModel
            .findOne({ role: UserRole.ADMIN })
            .select("_id")
            .exec()
        : null);

    if (user?._id) {
      return user._id as Types.ObjectId;
    }

    return null;
  }

  async getPendingRoleForActor(
    id: string,
    actorId: string,
  ): Promise<WorkflowRole | null> {
    const actorObjectId = new Types.ObjectId(actorId);
    const instance = await this.workflowService.findInstance(
      ApprovalRequestType.ATTENDANCE_REGULARIZATION,
      id,
    );
    if (!instance) {
      throw new NotFoundException("Workflow instance not found");
    }

    const currentStep = instance.steps.find(
      (step) => step.sequence === instance.currentSequence,
    );
    if (!currentStep) {
      return null;
    }

    if (
      currentStep.approverId &&
      currentStep.approverId.equals(actorObjectId)
    ) {
      return currentStep.role;
    }

    return null;
  }

  private async sendStatusNotification(
    request: AttendanceRegularizationDocument,
    decision: WorkflowDecision,
    remarks?: string,
  ) {
    const userId = request.userId as Types.ObjectId | string;
    const user = await this.usersRepository.findById(userId);

    if (!user) {
      throw new NotFoundException("User not found while sending email.");
    }

    try {
      const email = user?.workEmail;

      if (decision === WorkflowDecision.APPROVED && user.workEmail) {
        await this.templateMailerService.sendAttendanceRegularizationApproveEmail(
          `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
          email,
          process.env.HR_EMAIL,
        );
      }

      if (decision === WorkflowDecision.REJECTED && user.workEmail) {
        await this.templateMailerService.sendAttendanceRegularizationRejectedEmail(
          `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
          email,
          remarks ?? "No reason provided",
          process.env.HR_EMAIL,
        );
      }
    } catch (error) {
      console.error(
        "Failed to send attendance regularization notification:",
        error,
      );
    }
  }

  async pullbackRegularizationRequest(id: string, cancelledBy: string) {
    const request = await this.regularizationModel.findById(id).exec();
    if (!request) {
      throw new NotFoundException("Regularization request not found");
    }

    if (!this.isPendingStatus(request.status as WorkflowStatusCode)) {
      throw new BadRequestException(
        "Only pending regularization requests can be pulled back",
      );
    }

    return this.performWorkflowAction(
      id,
      cancelledBy,
      WorkflowDecision.CANCELLED,
      "Request pulled back by requester",
      cancelledBy,
    );
  }

  private async syncRegularizationWithInstance(
    requestId: string,
    instance: ApprovalInstanceDocument,
    decision?: WorkflowDecision,
    remarks?: string,
    actorId?: Types.ObjectId,
  ): Promise<AttendanceRegularizationDocument> {
    const request = await this.regularizationModel.findById(requestId).exec();

    if (!request) {
      throw new NotFoundException("Regularization request not found");
    }

    request.status = instance.currentStatus;
    const currentApprover = instance.currentApproverIds?.[0];
    request.currentApproverId = currentApprover
      ? currentApprover.toHexString()
      : undefined;

    if (decision === WorkflowDecision.REJECTED) {
      request.rejectionReason = remarks ?? request.rejectionReason;
      request.approvedBy = actorId ? actorId.toHexString() : request.approvedBy;
      request.approvedDate = new Date();
      request.attendanceUpdated = false;
    } else if (decision === WorkflowDecision.CANCELLED) {
      request.cancelledBy = actorId
        ? actorId.toHexString()
        : request.cancelledBy;
      request.cancelledDate = new Date();
      request.attendanceUpdated = false;
    } else if (!instance.isRejected && instance.isCompleted) {
      request.rejectionReason = undefined;
      request.approvedBy = actorId ? actorId.toHexString() : request.approvedBy;
      request.approvedDate = new Date();
    }

    await request.save();

    if (
      decision === WorkflowDecision.APPROVED &&
      !instance.isRejected &&
      instance.isCompleted &&
      !request.attendanceUpdated
    ) {
      await this.updateAttendanceRecord(request);
    }

    return request;
  }

  private async isRegularizationWorkflowEnabled(): Promise<boolean> {
    try {
      const flag = await this.featureFlagModel
        .findOne({ key: this.regularizationWorkflowFlagKey })
        .exec();
      return flag?.enabled ?? false;
    } catch (error) {
      console.error(
        "Failed to determine regularization workflow feature flag status:",
        error,
      );
      return false;
    }
  }

  private async performLegacyRegularizationAction(
    id: string,
    actorId: Types.ObjectId,
    actorRole: WorkflowRole,
    decision: WorkflowDecision,
    remarks?: string,
  ): Promise<AttendanceRegularizationDocument> {
    const request = await this.regularizationModel.findById(id).exec();
    if (!request) {
      throw new NotFoundException("Regularization request not found");
    }

    if (
      (decision === WorkflowDecision.APPROVED ||
        decision === WorkflowDecision.REJECTED) &&
      actorRole !== WorkflowRole.ADMIN_POOL
    ) {
      throw new BadRequestException(
        "Only admins can approve or reject regularization requests while the workflow flag is disabled",
      );
    }

    if (
      decision === WorkflowDecision.CANCELLED &&
      ![WorkflowRole.REQUESTER, WorkflowRole.ADMIN_POOL].includes(actorRole)
    ) {
      throw new BadRequestException(
        "Only the requester or an admin can cancel regularization requests while the workflow flag is disabled",
      );
    }

    const actorHex = actorId.toHexString();
    request.currentApproverId = undefined;

    switch (decision) {
      case WorkflowDecision.APPROVED:
        request.status = WorkflowStatusCode.APPROVED_ADMIN;
        request.approvedBy = actorHex;
        request.approvedDate = new Date();
        request.rejectionReason = undefined;
        request.attendanceUpdated = false;
        break;
      case WorkflowDecision.REJECTED:
        request.status = WorkflowStatusCode.REJECTED_ADMIN;
        request.approvedBy = actorHex;
        request.approvedDate = new Date();
        request.rejectionReason = remarks ?? request.rejectionReason;
        request.attendanceUpdated = false;
        break;
      case WorkflowDecision.CANCELLED:
        request.status = WorkflowStatusCode.CANCELLED;
        request.cancelledBy = actorHex;
        request.cancelledDate = new Date();
        request.attendanceUpdated = false;
        break;
      default:
        throw new BadRequestException(
          `Unsupported decision '${decision}' for legacy regularization approvals`,
        );
    }

    await request.save();

    if (decision === WorkflowDecision.APPROVED) {
      await this.updateAttendanceRecord(request);
    }

    return request;
  }

  private isPendingStatus(status: WorkflowStatusCode): boolean {
    return this.getPendingStatuses().includes(status);
  }

  private isApprovedStatus(status: WorkflowStatusCode): boolean {
    return this.getApprovedStatuses().includes(status);
  }

  private getPendingStatuses(): WorkflowStatusCode[] {
    return [
      WorkflowStatusCode.PENDING_L1,
      WorkflowStatusCode.PENDING_L2,
      WorkflowStatusCode.PENDING_ADMIN,
    ];
  }

  private getApprovedStatuses(): WorkflowStatusCode[] {
    return [WorkflowStatusCode.APPROVED, WorkflowStatusCode.APPROVED_ADMIN];
  }

  private getRejectedStatuses(): WorkflowStatusCode[] {
    return [
      WorkflowStatusCode.REJECTED_L1,
      WorkflowStatusCode.REJECTED_L2,
      WorkflowStatusCode.REJECTED_ADMIN,
    ];
  }

  private async updateAttendanceRecord(
    request: AttendanceRegularizationDocument,
  ) {
    try {
      let attendance: AttendanceDocument;

      const requestDate = new Date(request.date);
      const year = requestDate.getUTCFullYear();
      const month = requestDate.getUTCMonth();
      const day = requestDate.getUTCDate();

      const startOfDay = new Date(Date.UTC(year, month, day, 18, 30, 0, 0));
      const endOfDay = new Date(
        Date.UTC(year, month, day + 1, 17, 29, 59, 999),
      );

      console.log(
        "start of day",
        startOfDay,
        endOfDay,
        request.date,
        requestDate,
        request.userName,
        request,
      );

      const existingAttendance = await this.attendanceModel
        .findOne({
          userId: request.userId,
          date: { $gte: startOfDay, $lte: endOfDay },
        })
        .exec();

      if (existingAttendance) {
        attendance = existingAttendance;

        // requestedCheckInTime and requestedCheckOutTime are now Date objects (full timestamps)
        // Just use them directly
        const arStartTime = new Date(request.requestedCheckInTime);
        const arEndTime = new Date(request.requestedCheckOutTime);

        // Get existing work period
        const existingStartTime = new Date(attendance.checkInTime);
        const existingEndTime = attendance.checkOutTime
          ? new Date(attendance.checkOutTime)
          : null;

        // Handle ongoing breaks (breaks that haven't been ended)
        const ongoingBreaks =
          attendance.breaks?.filter((breakRecord) => !breakRecord.endTime) ||
          [];

        if (ongoingBreaks.length > 0) {
          // End ongoing breaks at AR start time
          for (const ongoingBreak of ongoingBreaks) {
            ongoingBreak.endTime = arStartTime;
            ongoingBreak.isActive = false;
          }
        }

        // Create list of all work periods
        const workPeriods = [];

        // Scenario 1: User has check-in and check-out (normal case)
        if (existingStartTime && existingEndTime) {
          workPeriods.push({
            start: existingStartTime.getTime(),
            end: existingEndTime.getTime(),
          });
          workPeriods.push({
            start: arStartTime.getTime(),
            end: arEndTime.getTime(),
          });
        }
        // Scenario 2: User has check-in but no check-out (forgot to checkout)
        else if (existingStartTime && !existingEndTime) {
          // The AR should extend the work period
          workPeriods.push({
            start: existingStartTime.getTime(),
            end: arEndTime.getTime(),
          });
          // Also add the AR period if it doesn't overlap
          if (arStartTime.getTime() > existingStartTime.getTime()) {
            workPeriods.push({
              start: arStartTime.getTime(),
              end: arEndTime.getTime(),
            });
          }
        }
        // Scenario 3: User has check-out but no check-in (forgot to checkin)
        else if (!existingStartTime && existingEndTime) {
          // The AR should provide the missing check-in
          workPeriods.push({
            start: arStartTime.getTime(),
            end: existingEndTime.getTime(),
          });
        }
        // Scenario 4: No existing attendance (shouldn't happen in this branch, but just in case)
        else {
          workPeriods.push({
            start: arStartTime.getTime(),
            end: arEndTime.getTime(),
          });
        }

        // Merge overlapping and adjacent periods
        const mergedPeriods = this.mergeWorkPeriods(workPeriods);

        // Calculate final times - prioritize AR times when they cover earlier periods
        let finalStartTime: number;
        let finalEndTime: number;

        // If AR start time is earlier than actual check-in, use AR start time
        if (arStartTime.getTime() < existingStartTime.getTime()) {
          finalStartTime = arStartTime.getTime();
        } else {
          finalStartTime = Math.min(...mergedPeriods.map((p) => p.start));
        }

        // Always use the latest end time
        finalEndTime = Math.max(...mergedPeriods.map((p) => p.end));

        // Update attendance
        attendance.checkInTime = new Date(finalStartTime);
        attendance.checkOutTime = new Date(finalEndTime);

        // Calculate total work hours from merged periods
        const totalWorkMs = mergedPeriods.reduce((total, period) => {
          return total + (period.end - period.start);
        }, 0);
        const totalWorkHours = totalWorkMs / (1000 * 60 * 60);
        // Calculate break hours (preserve existing breaks)
        let totalBreakHours = 0;
        if (attendance.breaks && attendance.breaks.length > 0) {
          for (const breakRecord of attendance.breaks) {
            if (breakRecord.endTime) {
              const breakMs =
                new Date(breakRecord.endTime).getTime() -
                new Date(breakRecord.startTime).getTime();
              const breakHours = breakMs / (1000 * 60 * 60);
              totalBreakHours += breakHours;
            } else {
              console.log(
                `- Break ${breakRecord.type}: ONGOING (not counted in break hours)`,
              );
            }
          }
        } else {
          console.log("No breaks found");
        }

        // Calculate net work hours
        const netWorkHours = totalWorkHours - totalBreakHours;
        attendance.totalWorkHours = totalWorkHours;
        attendance.totalBreakHours = totalBreakHours;
        attendance.netWorkHours = netWorkHours;

        // Update status based on net work hours
        // >= 7 hours = Present, >= 4 AND < 7 hours = Half Day, < 4 hours = Absent
        if (netWorkHours >= 7) {
          attendance.status = AttendanceStatus.PRESENT;
          attendance.isHalfDay = false;
        } else if (netWorkHours >= 4) {
          attendance.status = AttendanceStatus.HALF_DAY;
          attendance.isHalfDay = true;
        } else {
          attendance.status = AttendanceStatus.ABSENT;
          attendance.isHalfDay = false;
        }

        attendance.isRegularized = true;
        attendance.regularizationId = request._id.toString();

        const regularizationNote = `AR added (${request.requestedCheckInTime}-${request.requestedCheckOutTime}): ${request.reason}`;
        attendance.notes = attendance.notes
          ? `${attendance.notes}; ${regularizationNote}`
          : regularizationNote;

        await attendance.save();
      } else {
        // No existing attendance - create new

        // requestedCheckInTime and requestedCheckOutTime are now Date objects
        const checkInTime = new Date(request.requestedCheckInTime);
        const checkOutTime = new Date(request.requestedCheckOutTime);

        const totalWorkMs = checkOutTime.getTime() - checkInTime.getTime();
        const totalWorkHours = totalWorkMs / (1000 * 60 * 60);
        // Use the same date logic as used for finding existing attendance
        const attendanceDate = new Date(
          Date.UTC(year, month, day, 18, 30, 0, 0),
        );

        console.log(
          "attendance date",
          attendanceDate,
          request.userName,
          request,
        );

        // Determine status: >= 7 hours = Present, 4-7 hours = Half Day, < 4 hours = Absent
        let newStatus = AttendanceStatus.ABSENT;
        let newIsHalfDay = false;
        if (totalWorkHours >= 7) {
          newStatus = AttendanceStatus.PRESENT;
          newIsHalfDay = false;
        } else if (totalWorkHours >= 4) {
          newStatus = AttendanceStatus.HALF_DAY;
          newIsHalfDay = true;
        }

        attendance = new this.attendanceModel({
          userId: request.userId,
          date: attendanceDate,
          checkInTime,
          checkOutTime,
          status: newStatus,
          isHalfDay: newIsHalfDay,
          isRegularized: true,
          regularizationId: request._id.toString(),
          breaks: [],
          checkInLocation: {
            latitude: 18.582272896477832,
            longitude: 73.72639992174406,
          },
          checkOutLocation: {
            latitude: 18.582272896477832,
            longitude: 73.72639992174406,
          },
          totalWorkHours,
          totalBreakHours: 0,
          netWorkHours: totalWorkHours,
          notes: `Regularized: ${request.reason}`,
        });

        await attendance.save();
      }

      request.attendanceUpdated = true;
      await request.save();

      return attendance;
    } catch (error) {
      request.attendanceUpdated = false;
      await request.save();
      throw new BadRequestException(
        `Failed to update attendance: ${error.message}`,
      );
    }
  }

  /**
   * Merge overlapping and adjacent work periods
   */
  private mergeWorkPeriods(
    periods: { start: number; end: number }[],
  ): { start: number; end: number }[] {
    if (periods.length === 0) {
      return [];
    }
    if (periods.length === 1) {
      return periods;
    }

    // Sort periods by start time
    periods.sort((a, b) => a.start - b.start);

    const merged = [periods[0]];

    for (let i = 1; i < periods.length; i++) {
      const current = periods[i];
      const lastMerged = merged[merged.length - 1];

      // Check if current period overlaps or is adjacent to the last merged period
      // Adjacent means gap of less than 1 hour (3600000 ms)
      const gap = current.start - lastMerged.end;
      const gapHours = gap / (1000 * 60 * 60);
      const isOverlappingOrAdjacent = gap <= 3600000; // 1 hour gap tolerance

      if (isOverlappingOrAdjacent) {
        // Merge periods by extending the end time
        const oldEnd = lastMerged.end;
        lastMerged.end = Math.max(lastMerged.end, current.end);
      } else {
        // No overlap, add as separate period
        merged.push(current);
      }
    }

    return merged;
  }

  private combineDateTime(date: string, time: string): Date {
    // Use local time; do not append Z (UTC) because inputs are local business hours
    return new Date(`${date}T${time}:00`);
  }

  /**
   * Calculate work hours between check-in and check-out times
   */
  private calculateWorkHours(checkInTime: Date, checkOutTime: Date): number {
    const diffMs = checkOutTime.getTime() - checkInTime.getTime();
    return diffMs / (1000 * 60 * 60); // Convert to hours
  }

  // Helper method to check if two time periods overlap
  private checkTimeOverlap(
    start1: Date,
    end1: Date,
    start2: Date,
    end2: Date,
  ): boolean {
    // Two time periods overlap if:
    // start1 < end2 AND start2 < end1
    return start1 < end2 && start2 < end1;
  }

  // Helper method to check for leave conflicts
  private async checkLeaveConflicts(
    userId: string,
    date: string,
  ): Promise<boolean> {
    // This would require injecting LeaveService to check for approved leaves
    // For now, we'll add a TODO comment for future implementation
    // TODO: Check if there's an approved leave request for this date
    // If there is, we might want to prevent regularization or show a warning
    return false;
  }

  // Helper method to validate regularization business rules
  private validateRegularizationRules(
    request: any,
    existingAttendance?: any,
  ): { isValid: boolean; warnings: string[] } {
    const warnings: string[] = [];

    // Check if regularizing a day that was already marked as leave
    if (existingAttendance?.status === "leave") {
      warnings.push(
        "This day was marked as leave. Regularization will change it to present.",
      );
    }

    // Check if regularizing very old attendance (more than 30 days)
    const regularizationDate = new Date(request.date);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    if (regularizationDate < thirtyDaysAgo) {
      warnings.push(
        "Regularizing attendance older than 30 days may affect payroll calculations.",
      );
    }

    return {
      isValid: true, // For now, we allow all regularizations with warnings
      warnings,
    };
  }

  async updateRegularizationRequest(
    id: string,
    updateDto: UpdateRegularizationDto,
  ) {
    const request = await this.regularizationModel
      .findByIdAndUpdate(id, updateDto, { new: true })
      .exec();

    if (!request) {
      throw new NotFoundException("Regularization request not found");
    }

    return this.enrichRegularizationWithWorkflowInfo(request);
  }

  async deleteRegularizationRequest(id: string) {
    const request = await this.regularizationModel.findById(id).exec();
    if (!request) {
      throw new NotFoundException("Regularization request not found");
    }

    if (this.isApprovedStatus(request.status as WorkflowStatusCode)) {
      throw new BadRequestException(
        "Cannot delete approved regularization requests",
      );
    }

    return await this.regularizationModel.findByIdAndDelete(id).exec();
  }

  // Report methods
  async getRegularizationStats(filters: RegularizationFiltersDto = {}) {
    const baseQuery = this.buildBaseQuery(filters);

    const [pending, approved, rejected, total] = await Promise.all([
      this.regularizationModel.countDocuments({
        ...baseQuery,
        status: { $in: this.getPendingStatuses() },
      }),
      this.regularizationModel.countDocuments({
        ...baseQuery,
        status: { $in: this.getApprovedStatuses() },
      }),
      this.regularizationModel.countDocuments({
        ...baseQuery,
        status: { $in: this.getRejectedStatuses() },
      }),
      this.regularizationModel.countDocuments(baseQuery),
    ]);

    return {
      total,
      pending,
      approved,
      rejected,
      approvalRate: total > 0 ? ((approved / total) * 100).toFixed(2) : "0.00",
    };
  }

  async getRegularizationReport(
    filters: RegularizationFiltersDto = {},
    page: number = 1,
    limit: number = 10,
  ) {
    const query = this.buildBaseQuery(filters);

    const total = await this.regularizationModel.countDocuments(query);

    const requests = await this.regularizationModel
      .find(query)
      .sort({ appliedDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .exec();

    // Enrich all requests with workflow info
    const enrichedRequests = await Promise.all(
      requests.map((request) =>
        this.enrichRegularizationWithWorkflowInfo(request),
      ),
    );

    const stats = await this.getRegularizationStats(filters);

    return {
      requests: enrichedRequests,
      stats,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      summary: {
        totalRequests: stats.total,
        pendingRequests: stats.pending,
        approvedRequests: stats.approved,
        rejectedRequests: stats.rejected,
        approvalRate: `${stats.approvalRate}%`,
      },
    };
  }

  private buildBaseQuery(filters: RegularizationFiltersDto) {
    const query: any = {};

    if (filters.userId) {
      query.userId = new Types.ObjectId(filters.userId);
    }

    if (filters.department) {
      query.department = filters.department;
    }

    if (filters.status) {
      query.status = filters.status;
    }

    if (filters.regularizationType) {
      query.regularizationType = filters.regularizationType;
    }

    console.log("filters", filters);

    if (filters.startDate && filters.endDate) {
      // Frontend sends ISO timestamps - just convert
      query.date = {
        $gte: new Date(filters.startDate),
        $lte: new Date(filters.endDate),
      };
    } else if (filters.month) {
      // Construct UTC month boundaries adjusted for IST (UTC+5:30)
      // IST day starts at 18:30 UTC of previous day
      // Using day 0 gives us the last day of previous month
      const [year, month] = filters.month.split("-");
      const startDate = new Date(
        Date.UTC(parseInt(year), parseInt(month) - 1, 0, 18, 30, 0, 0),
      );
      const endDate = new Date(
        Date.UTC(parseInt(year), parseInt(month), 0, 17, 29, 59, 999),
      );
      console.log("start date", startDate, endDate, filters.month);
      query.date = { $gte: startDate, $lte: endDate };
    } else if (filters.year) {
      // Construct UTC year boundaries adjusted for IST (UTC+5:30)
      // IST day starts at 18:30 UTC of previous day
      // Using day 0 gives us the last day of previous month (Dec 31 of prev year)
      const startDate = new Date(
        Date.UTC(parseInt(filters.year), 0, 0, 18, 30, 0, 0),
      );
      const endDate = new Date(
        Date.UTC(parseInt(filters.year) + 1, 0, 0, 17, 29, 59, 999),
      );

      query.date = {
        $gte: startDate,
        $lte: endDate,
      };
    }

    return query;
  }
}
