import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { Response } from 'express';
import * as ExcelJS from 'exceljs';
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  LeaveRequest,
  LeaveRequestDocument,
} from "./schemas/leave-request.schema";
import {
  LeaveCredit,
  LeaveCreditDocument,
} from "./schemas/leave-credit.schema";
import { LeaveDebit, LeaveDebitDocument } from "./schemas/leave-debit.schema";
import { LeaveAudit, LeaveAuditDocument } from "./schemas/leave-audit.schema";
import { User, UserDocument } from "../users/schemas/user.schema";
import {
  CreateLeaveRequestDto,
  CreateLeaveCreditDto,
  DebitLeaveDto,
} from "../common/dto/leave.dto";
import { ILeaveRequest } from "../common/interfaces/leave.interface";
import { HolidayService } from "../holiday/holiday.service";
import { TemplateMailerService } from "../email/template-mailer.service";
import { UsersRepository } from "../users/users.repository";
import { UsersService } from "../users/users.service";
import { UserRole } from "../common/enum/user-role.enum";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
  WorkflowStatusDisplayMap,
} from "../common/enum/workflow.enum";
import {
  FeatureFlag,
  FeatureFlagDocument,
} from "../kpi/schemas/feature-flag.schema";
import { Holiday, HolidayDocument } from "../holiday/schemas/holiday.schema";
import { LeaveValidationService } from "../common/services/leave-validation.service";
import { FiltersService } from "../filters/filters.service";
import {
  LEAVE_TYPE_OPTIONAL_HOLIDAY,
  LEAVE_TYPE_FLEXI_WEEKEND,
  LEAVE_TYPE_LWP,
  LEAVE_TYPE_WFH,
} from "../common/constants/leave-types";
import { WorkflowService } from "../workflow/workflow.service";
import {
  LeaveTypesEnum,
  TransactionMode,
} from "../common/enum/leaveTypes.enum";

interface LeaveBalances {
  [leaveType: string]: number;
}

interface EmployeeLeaveReport {
  userId: string;
  employeeId: string;
  username: string;
  firstName: string;
  lastName: string | null;
  email: string;
  workEmail: string;
  department: string;
  position: string;
  joinDate: Date;
  role: string;
  status: string;
  balances: LeaveBalances;
  pendingRequests: number;
  totalPending: number;
}

export enum LeaveTransactionType {
  CREDITED = "Credited",
  DEBITED = "Debited",
}

function formatDate(date: string | Date): string {
  if (!date) return "";

  const d = new Date(date);
  if (isNaN(d.getTime())) return "";

  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();

  return `${day}/${month}/${year}`;
}

import { ApprovalInstanceDocument } from "../workflow/schemas/approval-instance.schema";

@Injectable()
export class LeaveService {
  constructor(
    @InjectModel(LeaveRequest.name)
    private leaveRequestModel: Model<LeaveRequestDocument>,
    @InjectModel(LeaveCredit.name)
    private leaveCreditModel: Model<LeaveCreditDocument>,
    @InjectModel(LeaveDebit.name)
    private leaveDebitModel: Model<LeaveDebitDocument>,
    @InjectModel(LeaveAudit.name)
    private leaveAuditModel: Model<LeaveAuditDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(FeatureFlag.name)
    private readonly featureFlagModel: Model<FeatureFlagDocument>,
    private holidayService: HolidayService,
    private readonly templateMailerService: TemplateMailerService,
    private readonly usersRepository: UsersRepository,
    private readonly usersService: UsersService,
    @InjectModel(Holiday.name) private holidayModel: Model<HolidayDocument>,
    private readonly leaveValidationService: LeaveValidationService,
    private readonly filtersService: FiltersService,
    private readonly workflowService: WorkflowService,
  ) {}

  private readonly leaveWorkflowFlagKey = "leave_workflow_v2";

  async createLeaveRequest(createLeaveRequestDto: CreateLeaveRequestDto) {
    createLeaveRequestDto.leaveType =
      await this.leaveValidationService.assertValidLeaveType(
        createLeaveRequestDto.leaveType,
      );
    const OPTIONAL_HOLIDAY = LEAVE_TYPE_OPTIONAL_HOLIDAY;
    const FLEXI_WEEKEND = LEAVE_TYPE_FLEXI_WEEKEND;

    const existingLeaves = await this.leaveRequestModel
      .find({
        userId: createLeaveRequestDto.userId,
        startDate: { $lte: createLeaveRequestDto.endDate },
        endDate: { $gte: createLeaveRequestDto.startDate },
        status: {
          $in: [...this.getPendingStatuses(), ...this.getApprovedStatuses()],
        },
      })
      .exec();

    if (
      (await this.leaveValidationService.isFeatureEnabled(OPTIONAL_HOLIDAY)) &&
      createLeaveRequestDto.leaveType === OPTIONAL_HOLIDAY
    ) {
      const reqYear = new Date(createLeaveRequestDto.startDate).getFullYear();
      const startOfYear = `${reqYear}-01-01`;
      const endOfYear = `${reqYear}-12-31`;

      const existingOptionalHolidays = await this.leaveRequestModel
        .find({
          userId: createLeaveRequestDto.userId,
          leaveType: OPTIONAL_HOLIDAY,
          status: {
            $in: [...this.getPendingStatuses(), ...this.getApprovedStatuses()],
          },
          startDate: { $gte: startOfYear, $lte: endOfYear },
        })
        .exec();
      if (existingOptionalHolidays.length > 0) {
        throw new ConflictException(
          "You already have an optional holiday request for this year. Please check your existing requests."
        );
      }

      if (createLeaveRequestDto.isHalfDay) {
        throw new BadRequestException(
          "Optional holiday cannot be applied for half-day leave.",
        );
      }

      if (createLeaveRequestDto.days > 1) {
        throw new BadRequestException(
          "Optional holiday cannot be applied for more than 1 day.",
        );
      }

      const isOptionalHoliday = await this.holidayModel
        .find({
          date: {
            $gte: createLeaveRequestDto.startDate,
            $lte: createLeaveRequestDto.endDate,
          },
          isMandatory: false,
        })
        .exec();

      if (isOptionalHoliday.length === 0) {
        throw new BadRequestException(
          "Optional holiday cannot be applied on non-optional holiday dates.",
        );
      }
    }

    if (existingLeaves.length > 0) {
      if (!createLeaveRequestDto.isHalfDay) {
        throw new ConflictException(
          "You already have a leave request for these dates. Please check your existing requests.",
        );
      }

      const hasFullDayLeave = existingLeaves.some((leave) => !leave.isHalfDay);
      if (hasFullDayLeave) {
        throw new ConflictException(
          "You already have a full-day leave request for these dates. Half-day leaves cannot be applied on the same day as full-day leaves.",
        );
      }

      const sameDayHalfDayLeaves = existingLeaves.filter(
        (leave) =>
          leave.isHalfDay &&
          leave.startDate === createLeaveRequestDto.startDate &&
          leave.endDate === createLeaveRequestDto.endDate,
      );

      if (sameDayHalfDayLeaves.length > 0) {
        throw new ConflictException(
          "You already have a half-day leave request for this date. Please check your existing requests.",
        );
      }
    }

    if (
      createLeaveRequestDto.leaveType !== LEAVE_TYPE_LWP &&
      createLeaveRequestDto.leaveType !== LEAVE_TYPE_WFH
      && createLeaveRequestDto.leaveType !== OPTIONAL_HOLIDAY
    ) {
      const availableBalance = await this.getAvailableLeaveBalance(
        createLeaveRequestDto.userId,
        createLeaveRequestDto.leaveType,
      );

      if (availableBalance < createLeaveRequestDto.days) {
        throw new ConflictException(
          `Insufficient leave balance. You have ${availableBalance} days available for ${createLeaveRequestDto.leaveType} leave, but you're requesting ${createLeaveRequestDto.days} days.`,
        );
      }
    }

    if (
      (await this.leaveValidationService.isFeatureEnabled(FLEXI_WEEKEND)) &&
      createLeaveRequestDto.leaveType === FLEXI_WEEKEND
    ) {
      const startDate = new Date(createLeaveRequestDto.startDate);
      const endDate = new Date(createLeaveRequestDto.endDate);

      const startDay = startDate.getDay();
      const endDay = endDate.getDay();

      if (startDay !== 6) {
        throw new BadRequestException(
          "Flexi Weekend Leave can only be applied for Saturdays. Please select a Saturday for the start date.",
        );
      }

      if (endDay !== 6) {
        throw new BadRequestException(
          "Flexi Weekend Leave can only be applied for Saturdays. Please select a Saturday for the end date.",
        );
      }

      const nonSaturdayDates: string[] = [];
      for (
        let d = new Date(startDate.getTime());
        d <= endDate;
        d.setDate(d.getDate() + 1)
      ) {
        if (d.getDay() !== 6) {
          nonSaturdayDates.push(d.toISOString().split("T")[0]);
        }
      }

      if (nonSaturdayDates.length > 0) {
        throw new BadRequestException(
          `Flexi Weekend Leave can only be applied for Saturdays. The following dates in your range are not Saturdays: ${nonSaturdayDates.join(", ")}`,
        );
      }

      const isConscutiveSaturday = await this.leaveRequestModel
        .findOne({
          userId: createLeaveRequestDto.userId,
          leaveType: FLEXI_WEEKEND,
          isHalfDay: false,
        })
        .sort({ startDate: -1 })
        .exec();

      if (isConscutiveSaturday) {
        const lastFlexiWeekend = new Date(isConscutiveSaturday.startDate);
        const diffDays = Math.ceil(
          (startDate.getTime() - lastFlexiWeekend.getTime()) /
            (1000 * 60 * 60 * 24),
        );
        if (diffDays === 7) {
          throw new BadRequestException(
            "Cannot apply Flexi Weekend Leave on consecutive Saturdays.",
          );
        }
      }
    }

    const startDate = new Date(createLeaveRequestDto.startDate);
    const endDate = new Date(createLeaveRequestDto.endDate);
    const year = startDate.getFullYear();

    if (startDate.getDay() === 0) {
      throw new BadRequestException(
        "Leave cannot be applied with a Sunday start date. Please choose another day.",
      );
    }

    const holidays = await this.holidayService.findAll({ year });
    // Handle both array response (no pagination) and object response (with pagination)
    const holidaysList = Array.isArray(holidays) ? holidays : holidays.data;

    const mandatoryHolidaysInRange: string[] = [];
    for (
      let d = new Date(startDate.getTime());
      d <= endDate;
      d.setDate(d.getDate() + 1)
    ) {
      const dateString = d.toISOString().split("T")[0];
      const holiday = holidaysList.find((h) => {
        const holidayDate = new Date(h.date);
        return holidayDate.toISOString().split("T")[0] === dateString;
      });

      if (holiday && holiday.isMandatory) {
        mandatoryHolidaysInRange.push(dateString);
      }
    }

    if (mandatoryHolidaysInRange.length > 0) {
      throw new ConflictException(
        `Leave cannot be applied on mandatory holidays: ${mandatoryHolidaysInRange.join(", ")}`,
      );
    }

    const user = await this.usersRepository.findById(
      createLeaveRequestDto.userId,
    );
    if (!user) {
      throw new NotFoundException("User not found while sending email.");
    }

    let manager = null;
    if (user.reportingManager) {
      const managerId =
        typeof user.reportingManager === "string"
          ? user.reportingManager
          : (
              user.reportingManager as Types.ObjectId | undefined
            )?.toHexString?.();

      if (
        managerId &&
        managerId.trim() !== "" &&
        Types.ObjectId.isValid(managerId)
      ) {
        manager = await this.usersRepository.findById(managerId);
      }
    }

    const managerEmail = manager ? manager.workEmail : undefined;

    const useWorkflow = await this.isLeaveWorkflowEnabled();

    let savedRequestDoc: LeaveRequestDocument;
    let initialApproverEmail =
      managerEmail ?? process.env.HR_EMAIL ?? undefined;

    const isAdmin = this.getAdminRole(user as UserDocument);
    if (isAdmin) {
      const leaveRequest = new this.leaveRequestModel({
        ...createLeaveRequestDto,
        appliedDate: new Date().toISOString(),
        department: user.department,
        manager: user.reportingManager,
        status: WorkflowStatusCode.APPROVED,
        statusLabel: WorkflowStatusDisplayMap[WorkflowStatusCode.APPROVED],
        currentApproverId: createLeaveRequestDto.userId,
        currentApproverName: `${user.firstName} ${user.lastName ?? ""}`.trim(),
      });

      savedRequestDoc = await leaveRequest.save();
      initialApproverEmail = process.env.HR_EMAIL ?? managerEmail ?? undefined;
    } else if (useWorkflow) {
      const leaveRequest = new this.leaveRequestModel({
        ...createLeaveRequestDto,
        appliedDate: new Date().toISOString(),
        department: user.department,
        manager: user.reportingManager,
        status:
          user.role === UserRole.ADMIN
            ? WorkflowStatusCode.APPROVED
            : WorkflowStatusCode.PENDING_L1,
        statusLabel:
          WorkflowStatusDisplayMap[
            user.role === UserRole.ADMIN
              ? WorkflowStatusCode.APPROVED
              : WorkflowStatusCode.PENDING_L1
          ],
      });

      const baseSaved = await leaveRequest.save();

      const workflowInstance = await this.workflowService.initializeInstance({
        requestType: ApprovalRequestType.LEAVE,
        requestId: baseSaved._id.toString(),
        employeeId: new Types.ObjectId(createLeaveRequestDto.userId),
        requestedBy: new Types.ObjectId(createLeaveRequestDto.userId),
        summary: createLeaveRequestDto.reason,
        metadata: {
          startDate: createLeaveRequestDto.startDate,
          endDate: createLeaveRequestDto.endDate,
          leaveType: createLeaveRequestDto.leaveType,
          days: createLeaveRequestDto.days,
          isHalfDay: createLeaveRequestDto.isHalfDay ?? false,
        },
      });

      savedRequestDoc = await this.syncLeaveWithInstance(
        baseSaved._id.toString(),
        workflowInstance,
      );

      const workflowApproverId =
        workflowInstance.currentApproverIds?.[0] ?? null;
      if (workflowApproverId) {
        let approverIdStr: string | null = null;
        if (
          typeof workflowApproverId === "object" &&
          "toHexString" in workflowApproverId
        ) {
          approverIdStr = workflowApproverId.toHexString();
        } else if (typeof workflowApproverId === "string") {
          approverIdStr = workflowApproverId;
        }

        if (
          approverIdStr &&
          approverIdStr.trim() !== "" &&
          Types.ObjectId.isValid(approverIdStr)
        ) {
          const approverUser =
            await this.usersRepository.findById(approverIdStr);
          if (approverUser?.workEmail) {
            initialApproverEmail = approverUser.workEmail;
          }
        }
      }
    } else {
      const leaveRequest = new this.leaveRequestModel({
        ...createLeaveRequestDto,
        appliedDate: new Date().toISOString(),
        department: user.department,
        manager: user.reportingManager,
        status: WorkflowStatusCode.PENDING_ADMIN,
        statusLabel: WorkflowStatusDisplayMap[WorkflowStatusCode.PENDING_ADMIN],
        currentApproverId: undefined,
        currentApproverName: undefined,
      });

      savedRequestDoc = await leaveRequest.save();
      initialApproverEmail = process.env.HR_EMAIL ?? managerEmail ?? undefined;
    }

    const populated = await this.populateLeaveRequest(savedRequestDoc);

    try {
      const leaveDates = `${createLeaveRequestDto.startDate} to ${createLeaveRequestDto.endDate}`;
      const approverEmail =
        initialApproverEmail ?? process.env.HR_EMAIL ?? managerEmail;

      const email = user?.workEmail;

      await this.templateMailerService.sendLeaveApplyEmail(
        `${user.firstName || ""} ${user.lastName || ""}`.trim(),
        `${email}`,
        `${leaveDates}`,
        createLeaveRequestDto.leaveType,
        process.env.HR_EMAIL,
        approverEmail,
      );
    } catch (error) {
      console.error("Failed to send leave request notification:", error);
    }

    return populated;
  }

  async findAllLeaveRequests() {
    const requests = await this.leaveRequestModel.find().exec();
    return Promise.all(
      requests.map((request) => this.populateLeaveRequest(request)),
    );
  }

  async findAllWithFilters(
    filters: {
      status?: string;
      userId?: string;
      department?: string;
      search?: string;
      fromDate?: string;
      toDate?: string;
      currentApproverId?: string;
      approverId?: string;
      managerId?: string;
      reporteesOnly?: boolean;
      page?: number;
      limit?: number;
    },
    requesterId?: string,
    requesterRole?: string,
  ) {
    const {
      status,
      userId,
      department,
      search,
      fromDate,
      toDate,
      approverId,
      currentApproverId,
      managerId,
      reporteesOnly,
      page,
      limit,
    } = filters || ({} as any);

    const isAdmin =
      requesterRole?.toLowerCase() === UserRole.ADMIN?.toLowerCase() ||
      requesterRole?.toLowerCase() === UserRole.SUPER_ADMIN?.toLowerCase();

    const query: any = {};
    let validReporteeIds: string[] = [];

    if (!isAdmin && requesterId) {
      const reporteeIds = await this.usersService.getReportees(requesterId);
      validReporteeIds = reporteeIds;
      if (reporteeIds.length > 0) {
        query.userId = { $in: reporteeIds };
      } else {
        // No reportees - return empty
        const pageNum = page && page > 0 ? page : 1;
        const limitNum = limit && limit > 0 ? limit : 10;
        return {
          data: [],
          pagination: {
            page: pageNum,
            limit: limitNum,
            total: 0,
            totalPages: 0,
          },
        };
      }
    } else if (isAdmin && reporteesOnly && requesterId) {
      const reporteeIds = await this.usersService.getReportees(
        requesterId,
        true,
      );
      validReporteeIds = reporteeIds;
      if (reporteeIds.length > 0) {
        query.userId = { $in: reporteeIds };
      } else {
        // No reportees - return empty
        const pageNum = page && page > 0 ? page : 1;
        const limitNum = limit && limit > 0 ? limit : 10;
        return {
          data: [],
          pagination: {
            page: pageNum,
            limit: limitNum,
            total: 0,
            totalPages: 0,
          },
        };
      }
    }
    // Admin without reporteesOnly sees all (no userId filter from reportees)
    if (status) {
      const statuses = String(status)
        .split(",")
        .map((s) => s.trim())
        .filter((s) => !!s);
      const workflowStatuses = statuses
        .flatMap((value) => this.mapStatusFilter(value))
        .filter((value) => !!value);

      if (workflowStatuses.length > 1) {
        query.status = { $in: workflowStatuses };
      } else if (workflowStatuses.length === 1) {
        query.status = workflowStatuses[0];
      }
    }
    // If specific userId filter is provided (from dropdown), use it to further filter
    if (userId) {
      // When filtering by reportees, validate that the selected user is a valid reportee
      if (validReporteeIds.length > 0) {
        if (!validReporteeIds.includes(userId)) {
          // Selected user is not a valid reportee - return empty
          const pageNum = page && page > 0 ? page : 1;
          const limitNum = limit && limit > 0 ? limit : 10;
          return {
            data: [],
            pagination: {
              page: pageNum,
              limit: limitNum,
              total: 0,
              totalPages: 0,
            },
          };
        }
      }
      query.userId = userId;
    }
    const approverFilter = currentApproverId ?? approverId;
    if (approverFilter) {
      query.currentApproverId = approverFilter;
    }
    const shouldPaginateCheck = page !== undefined && limit !== undefined;
    const emptyResponse = {
      data: [],
      pagination: shouldPaginateCheck
        ? {
            page,
            limit,
            total: 0,
            totalPages: 0,
          }
        : {
            page: 1,
            limit: 0,
            total: 0,
            totalPages: 1,
          },
    };

    if (managerId) {
      const managerConditions: any[] = [];
      const trimmedManagerId =
        typeof managerId === "string" ? managerId.trim() : managerId;
      if (trimmedManagerId) {
        if (Types.ObjectId.isValid(trimmedManagerId)) {
          const managerObjectId = new Types.ObjectId(trimmedManagerId);
          const managerHex = managerObjectId.toHexString();
          managerConditions.push({ manager: managerObjectId });
          managerConditions.push({ manager: managerHex });
          managerConditions.push({ "approvalHistory.actorId": managerHex });
        } else {
          managerConditions.push({ manager: trimmedManagerId });
          managerConditions.push({
            "approvalHistory.actorId": trimmedManagerId,
          });
        }
      }
      if (managerConditions.length) {
        query.$or = managerConditions;
      }
    }
    if (department) {
      const departmentUsers = await this.userModel
        .find({ department })
        .select("_id")
        .exec();

      const departmentUserIds = departmentUsers
        .map((user) => {
          const idValue = user._id as any;
          if (typeof idValue === "string") {
            return idValue;
          }
          if (idValue && typeof idValue.toHexString === "function") {
            return idValue.toHexString();
          }
          return undefined;
        })
        .filter((id): id is string => !!id);

      if (!departmentUserIds.length) {
        return emptyResponse;
      }

      const existingUserFilter = query.userId;
      if (!existingUserFilter) {
        query.userId = { $in: departmentUserIds };
      } else if (typeof existingUserFilter === "string") {
        if (!departmentUserIds.includes(existingUserFilter)) {
          return emptyResponse;
        }
      } else if (
        existingUserFilter &&
        typeof existingUserFilter === "object" &&
        "$in" in existingUserFilter
      ) {
        const normalizedExisting = (
          existingUserFilter.$in as Array<string | Types.ObjectId>
        ).map((id) => (typeof id === "string" ? id : id.toHexString()));

        const intersection = normalizedExisting.filter((id) =>
          departmentUserIds.includes(id),
        );

        if (!intersection.length) {
          return emptyResponse;
        }

        query.userId = { $in: intersection };
      }
    }

    if (fromDate || toDate) {
      if (fromDate && toDate) {
        query.startDate = { $gte: fromDate };
        query.endDate = { $lte: toDate };
      } else if (fromDate) {
        query.startDate = { $gte: fromDate };
      } else if (toDate) {
        query.endDate = { $lte: toDate };
      }
    }

    const andConditions: any[] = [];
    if (query.$or) {
      andConditions.push({ $or: query.$or });
      delete query.$or;
    }
    if (search) {
      const searchRegex = new RegExp(search, "i");
      andConditions.push({
        $or: [{ userName: searchRegex }, { reason: searchRegex }],
      });
    }
    const Query =
      andConditions.length > 0 ? { ...query, $and: andConditions } : query;

    // Check if pagination is requested
    const shouldPaginate = page !== undefined && limit !== undefined;

    if (shouldPaginate) {
      // Get total first
      const total = await this.leaveRequestModel.countDocuments(Query);

      // Fetch page of results
      const results = await this.leaveRequestModel
        .find(Query)
        .sort({ appliedDate: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec();

      const populated = await Promise.all(
        results.map((r) => this.populateLeaveRequest(r)),
      );
      return {
        data: populated,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } else {
      // Return all records without pagination
      const results = await this.leaveRequestModel
        .find(Query)
        .sort({ appliedDate: -1 })
        .exec();

      const populated = await Promise.all(
        results.map((r) => this.populateLeaveRequest(r)),
      );
      return populated;
    }
  }

  async findLeaveRequestById(id: string) {
    const request = await this.leaveRequestModel.findById(id).exec();
    if (!request) {
      throw new NotFoundException("Leave request not found");
    }
    return this.populateLeaveRequest(request);
  }

  async findLeaveRequestsByUserId(
    userId: string,
    options: { page?: number; limit?: number } = {},
  ) {
    const { page, limit } = options;
    const baseQuery = this.leaveRequestModel
      .find({ userId })
      .sort({ appliedDate: -1, createdAt: -1 });

    const shouldPaginate =
      typeof page === "number" &&
      !isNaN(page) &&
      typeof limit === "number" &&
      !isNaN(limit);

    if (shouldPaginate) {
      const safePage = Math.max(1, page!);
      const safeLimit = Math.max(1, limit!);

      const [total, requests] = await Promise.all([
        this.leaveRequestModel.countDocuments({ userId }),
        baseQuery
          .skip((safePage - 1) * safeLimit)
          .limit(safeLimit)
          .exec(),
      ]);

      const populated = await Promise.all(
        requests.map((request) => this.populateLeaveRequest(request)),
      );

      return {
        data: populated,
        pagination: {
          page: safePage,
          limit: safeLimit,
          total,
          totalPages: Math.max(1, Math.ceil(total / safeLimit) || 1),
        },
      };
    }

    const requests = await baseQuery.exec();
    return Promise.all(
      requests.map((request) => this.populateLeaveRequest(request)),
    );
  }

  async findLeaveRequestsByStatus(status: string) {
    const workflowStatuses = this.mapStatusFilter(status);
    const criteria =
      workflowStatuses.length === 1
        ? { status: workflowStatuses[0] }
        : workflowStatuses.length > 1
          ? { status: { $in: workflowStatuses } }
          : { status };

    const requests = await this.leaveRequestModel.find(criteria).exec();
    return Promise.all(
      requests.map((request) => this.populateLeaveRequest(request)),
    );
  }

  async updateLeaveRequest(id: string, updateLeaveRequestDto: any) {
    const request = await this.leaveRequestModel
      .findByIdAndUpdate(id, updateLeaveRequestDto, { new: true })
      .exec();

    if (!request) {
      throw new NotFoundException("Leave request not found");
    }

    return this.populateLeaveRequest(request);
  }

  async approveLeaveRequest(id: string, approvedBy: string) {
    const updatedRequest = await this.performWorkflowAction(
      id,
      approvedBy,
      WorkflowRole.ADMIN_POOL,
      WorkflowDecision.APPROVED,
    );

    return updatedRequest;
  }

  async rejectLeaveRequest(
    id: string,
    approvedBy: string,
    rejectionReason: string,
  ) {
    const updatedRequest = await this.performWorkflowAction(
      id,
      approvedBy,
      WorkflowRole.ADMIN_POOL,
      WorkflowDecision.REJECTED,
      rejectionReason,
    );

    return updatedRequest;
  }

  async removeLeaveRequest(id: string) {
    const request = await this.leaveRequestModel.findByIdAndDelete(id).exec();
    if (!request) {
      throw new NotFoundException("Leave request not found");
    }
    return { message: "Leave request deleted successfully" };
  }

  async pullbackLeaveRequest(id: string, cancelledBy: string) {
    const request = await this.leaveRequestModel.findById(id).exec();
    if (!request) {
      throw new NotFoundException("Leave request not found");
    }

    const todayStr = new Date().toISOString().split("T")[0];
    if (request.startDate <= todayStr) {
      throw new BadRequestException(
        "Cannot pull back leave on/after the start date",
      );
    }

    const result = await this.performWorkflowAction(
      id,
      cancelledBy,
      WorkflowRole.REQUESTER,
      WorkflowDecision.CANCELLED,
      "Leave request pulled back by requester",
    );

    await new this.leaveAuditModel({
      userId: result.userId,
      leaveRequestId: result.id ?? String(id),
      action: "pullback",
      actionBy: cancelledBy,
      actionDate: new Date().toISOString(),
      note: "Leave request pulled back before approval/start date",
    }).save();

    return result;
  }

  async createLeaveCredit(createLeaveCreditDto: CreateLeaveCreditDto) {
    const userIdObjId = new Types.ObjectId(createLeaveCreditDto.userId);

    const leaveCreditData = {
      ...createLeaveCreditDto,
      userId: userIdObjId,
    };
    const leaveCredit = new this.leaveCreditModel(leaveCreditData);
    const saved = await leaveCredit.save();

    return saved;
  }

  async debitLeaveCredit(debitLeaveCreditDto: DebitLeaveDto) {
    const restrictedLeaveTypes = [
      LeaveTypesEnum.EARNED,
      LeaveTypesEnum.COMPENSATORY_LEAVE,
      LeaveTypesEnum.OPTIONAL_HOLIDAY,
    ];

    if (
      restrictedLeaveTypes.includes(
        debitLeaveCreditDto.leaveType as LeaveTypesEnum,
      )
    ) {
      const availableBalance = await this.getAvailableLeaveBalance(
        debitLeaveCreditDto.userId,
        debitLeaveCreditDto.leaveType,
      );

      if (debitLeaveCreditDto.debited > availableBalance) {
        throw new Error(
          `Cannot debit ${debitLeaveCreditDto.debited} days for ${debitLeaveCreditDto.userName}. Available balance: ${availableBalance} days for ${debitLeaveCreditDto.leaveType}.`,
        );
      }
    }

    const userIdObjId = new Types.ObjectId(debitLeaveCreditDto.userId);

    const leaveDebitData = {
      userId: userIdObjId,
      userName: debitLeaveCreditDto.userName,
      leaveType: debitLeaveCreditDto.leaveType,
      Debited: debitLeaveCreditDto.debited,
      DebitedOn: debitLeaveCreditDto.debitedOn,
      month: debitLeaveCreditDto.month,
      year: debitLeaveCreditDto.year,
    };
    const leaveDebit = new this.leaveDebitModel(leaveDebitData);
    const saved = await leaveDebit.save();

    return saved;
  }

  async bulkDebitLeaveCredits(debitLeaveCreditDtos: DebitLeaveDto[]) {
    const restrictedLeaveTypes = [
      LeaveTypesEnum.EARNED,
      LeaveTypesEnum.COMPENSATORY_LEAVE,
      LeaveTypesEnum.OPTIONAL_HOLIDAY,
    ];

    const balanceValidation = debitLeaveCreditDtos.map(async (dto) => {
      if (restrictedLeaveTypes.includes(dto.leaveType as LeaveTypesEnum)) {
        const availableBalance = await this.getAvailableLeaveBalance(
          dto.userId,
          dto.leaveType,
        );

        if (dto.debited > availableBalance) {
          throw new Error(
            `Cannot debit ${dto.debited} days for ${dto.userName}. Available balance: ${availableBalance} days for ${dto.leaveType}.`,
          );
        }
      }
      return { userId: dto.userId, userName: dto.userName, valid: true };
    });

    await Promise.all(balanceValidation);
    const leaveDebits = debitLeaveCreditDtos.map((dto) => {
      const userIdValue = dto.userId as any;
      const userId =
        userIdValue && typeof userIdValue.toHexString === "function"
          ? (userIdValue as Types.ObjectId)
          : new Types.ObjectId(userIdValue as string);
      const leaveDebitData = {
        userId,
        userName: dto.userName,
        leaveType: dto.leaveType,
        Debited: dto.debited,
        DebitedOn: dto.debitedOn,
        month: dto.month,
        year: dto.year,
      };
      return new this.leaveDebitModel(leaveDebitData);
    });
    return this.leaveDebitModel.insertMany(leaveDebits);
  }

  async bulkCreateLeaveCredits(
    createLeaveCreditDtos:
      | CreateLeaveCreditDto[]
      | Array<{ userId: Types.ObjectId; [key: string]: any }>,
  ) {
    const leaveCredits = createLeaveCreditDtos.map((dto) => {
      const userIdValue = dto.userId as any;
      const userId =
        userIdValue && typeof userIdValue.toHexString === "function"
          ? (userIdValue as Types.ObjectId)
          : new Types.ObjectId(userIdValue as string);
      const leaveCreditData = {
        ...dto,
        userId,
      };
      return new this.leaveCreditModel(leaveCreditData);
    });
    return this.leaveCreditModel.insertMany(leaveCredits);
  }

  async findAllLeaveCredits(
    options: {
      page?: number;
      limit?: number;
      search?: string;
      year?: string | number;
      month?: string | number;
      leaveType?: string;
    } = {},
  ) {
    const { page, limit, search, year, month, leaveType } = options;

    const baseQuery: any = {};

    if (search) {
      baseQuery.userName = { $regex: search, $options: "i" };
    }
    if (year) {
      baseQuery.year = Number(year);
    }
    if (month) {
      baseQuery.month = Number(month);
    }
    if (leaveType) {
      baseQuery.leaveType = leaveType;
    }

    const shouldPaginate = page !== undefined && limit !== undefined;

    const [credits, debits] = await Promise.all([
      this.leaveCreditModel.find(baseQuery).exec(),
      this.leaveDebitModel.find(baseQuery).exec(),
    ]);

    const allTransactions = [
      ...credits.map((c: any) => {
        const dateStr = c.creditedOn || "";
        return {
          id: c.id ?? c._id?.toString(),
          userId: c.userId,
          userName: c.userName,
          leaveType: c.leaveType,
          credited: c.credited,
          month: c.month,
          year: c.year,
          days: c.credited,
          type: LeaveTransactionType.CREDITED,
          transactionDate: formatDate(dateStr),
          createdAt: c.createdAt,
        };
      }),
      ...debits.map((d: any) => {
        const dateStr = d.DebitedOn || "";
        return {
          id: d.id ?? d._id?.toString(),
          userId: d.userId,
          userName: d.userName,
          leaveType: d.leaveType,
          debited: d.Debited,
          month: d.month,
          year: d.year,
          days: d.Debited,
          type: LeaveTransactionType.DEBITED,
          transactionDate: formatDate(dateStr),
          createdAt: d.createdAt,
        };
      }),
    ];

    // Sort newest-first by creation time
    allTransactions.sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    });

    if (!shouldPaginate) {
      // Strip internal helper field before returning
      return allTransactions.map(({ createdAt, ...rest }) => rest);
    }

    const total = allTransactions.length;
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const paged = allTransactions.slice(startIndex, endIndex);

    return {
      data: paged.map(({ createdAt, ...rest }) => rest),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findLeaveCreditsByUserId(
    userId: string,
    paginationOptions: { page?: number; limit?: number } = {},
  ) {
    const { page, limit } = paginationOptions;

    const query = { userId: new Types.ObjectId(userId) };

    const shouldPaginate = page !== undefined && limit !== undefined;

    const [credits, debits] = await Promise.all([
      this.leaveCreditModel.find(query).exec(),
      this.leaveDebitModel.find(query).exec(),
    ]);

    const allTransactions = [
      ...credits.map((c: any) => {
        const dateStr = c.creditedOn || "";
        return {
          id: c.id ?? c._id?.toString(),
          userId: c.userId,
          userName: c.userName,
          leaveType: c.leaveType,
          credited: c.credited,
          month: c.month,
          year: c.year,
          days: c.credited,
          type: LeaveTransactionType.CREDITED,
          transactionDate: formatDate(dateStr),
          createdAt: c.createdAt,
        };
      }),
      ...debits.map((d: any) => {
        const dateStr = d.DebitedOn || "";
        return {
          id: d.id ?? d._id?.toString(),
          userId: d.userId,
          userName: d.userName,
          leaveType: d.leaveType,
          debited: d.Debited,
          month: d.month,
          year: d.year,
          days: d.Debited,
          type: LeaveTransactionType.DEBITED,
          transactionDate: formatDate(dateStr),
          createdAt: d.createdAt,
        };
      }),
    ];

    allTransactions.sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    });

    if (!shouldPaginate) {
      return allTransactions.map(({ createdAt, ...rest }) => rest);
    }

    const total = allTransactions.length;
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const paged = allTransactions.slice(startIndex, endIndex);

    return {
      data: paged.map(({ createdAt, ...rest }) => rest),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findLeaveCreditById(id: string) {
    const credit = await this.leaveCreditModel.findById(id).exec();
    if (!credit) {
      throw new NotFoundException("Leave credit not found");
    }
    return credit;
  }

  async updateLeaveCredit(id: string, updateLeaveCreditDto: any) {
    const credit = await this.leaveCreditModel
      .findByIdAndUpdate(id, updateLeaveCreditDto, { new: true })
      .exec();

    if (!credit) {
      throw new NotFoundException("Leave credit not found");
    }

    return credit;
  }

  async removeLeaveCredit(id: string) {
    const credit = await this.leaveCreditModel.findByIdAndDelete(id).exec();
    if (!credit) {
      throw new NotFoundException("Leave credit not found");
    }
    return { message: "Leave credit deleted successfully" };
  }

  async getAvailableLeaveBalance(
    userId: string,
    leaveType: string,
  ): Promise<number> {
    let userIdObjId: Types.ObjectId | null = null;
    try {
      userIdObjId = new Types.ObjectId(userId);
    } catch (e) {
      // userId is not a valid ObjectId, will use string format
    }

    // Special handling for Flexi Weekend Leave - monthly reset logic
    if (leaveType === LEAVE_TYPE_FLEXI_WEEKEND) {
      const currentDate = new Date();
      const currentMonth = currentDate.getMonth() + 1; // 1-12
      const currentYear = currentDate.getFullYear();

      const creditQuery = userIdObjId
        ? {
            userId: userIdObjId,
            leaveType,
            month: currentMonth,
            year: currentYear,
          }
        : {
            userId: new Types.ObjectId(userId),
            leaveType,
            month: currentMonth,
            year: currentYear,
          };

      const currentMonthCredits = await this.leaveCreditModel
        .find(creditQuery)
        .exec();

      const totalCredits = currentMonthCredits.reduce(
        (sum, credit) => sum + credit.credited,
        0,
      );

      const debitQuery = userIdObjId
        ? {
            userId: userIdObjId,
            leaveType,
            month: currentMonth,
            year: currentYear,
          }
        : {
            userId: new Types.ObjectId(userId),
            leaveType,
            month: currentMonth,
            year: currentYear,
          };

      const currentMonthDebits = await this.leaveDebitModel
        .find(debitQuery)
        .exec();

      const totalDebits = currentMonthDebits.reduce(
        (sum, debit) => sum + debit.Debited,
        0,
      );

      const startOfMonth = new Date(currentYear, currentMonth - 1, 1);
      const endOfMonth = new Date(currentYear, currentMonth, 0);
      const startDateStr = startOfMonth.toISOString().split("T")[0];
      const endDateStr = endOfMonth.toISOString().split("T")[0];

      // Try both string and ObjectId formats for userId
      const leaveQuery: any = {
        $or: userIdObjId
          ? [
              { userId: userId },
              { userId: userIdObjId },
              { userId: userIdObjId.toHexString() },
            ]
          : [{ userId: userId }],
        leaveType,
        status: {
          $in: [...this.getApprovedStatuses(), ...this.getPendingStatuses()],
        },
        startDate: { $gte: startDateStr },
        endDate: { $lte: endDateStr },
      };

      const usedLeaves = await this.leaveRequestModel.find(leaveQuery).exec();

      const totalUsed = usedLeaves.reduce((sum, leave) => {
        return sum + leave.days;
      }, 0);

      const balance = totalCredits - totalUsed - totalDebits;

      return balance;
    }

    // Regular leave types
    const creditQuery = userIdObjId
      ? { userId: userIdObjId, leaveType }
      : { userId: new Types.ObjectId(userId), leaveType };

    const credits = await this.leaveCreditModel.find(creditQuery).exec();

    const totalCredits = credits.reduce((sum, credit) => {
      return sum + credit.credited;
    }, 0);

    const debitQuery = userIdObjId
      ? { userId: userIdObjId, leaveType }
      : { userId: new Types.ObjectId(userId), leaveType };

    const debits = await this.leaveDebitModel.find(debitQuery).exec();

    const totalDebits = debits.reduce((sum, debit) => {
      return sum + debit.Debited;
    }, 0);

    // Get used leaves (approved + pending)
    // Try both string and ObjectId formats for userId
    const leaveQuery: any = {
      $or: userIdObjId
        ? [
            { userId: userId },
            { userId: userIdObjId },
            { userId: userIdObjId.toHexString() },
          ]
        : [{ userId: userId }],
      leaveType,
      status: {
        $in: [...this.getApprovedStatuses(), ...this.getPendingStatuses()],
      },
    };

    const usedLeaves = await this.leaveRequestModel.find(leaveQuery).exec();

    const totalUsed = usedLeaves.reduce((sum, leave) => {
      return sum + leave.days;
    }, 0);

    const balance = totalCredits - totalUsed - totalDebits;

    return balance;
  }

  async getAllLeaveBalances(
    userId: string,
  ): Promise<{ [key: string]: number }> {
    // Check if userId is a valid ObjectId
    let userIdObjId: Types.ObjectId | null = null;
    try {
      userIdObjId = new Types.ObjectId(userId);
    } catch (e) {
      // userId is not a valid ObjectId, will use string format
    }

    const leaveTypes = await this.filtersService.getActiveCodes("leave_type");

    const balances: { [key: string]: number } = {};

    for (const leaveType of leaveTypes) {
      const balance = await this.getAvailableLeaveBalance(userId, leaveType);
      balances[leaveType] = balance;
    }

    return balances;
  }

  async getAllEmployeeLeaveBalances(filters?: {
    page?: number;
    limit?: number;
    search?: string;
    department?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }) {
    const {
      page,
      limit,
      search = "",
      department = "",
      sortBy = "name",
      sortOrder = "asc",
    } = filters || {};

    // Build query for users
    const userQuery: any = {
      status: "active",
      department: { $ne: "Admin" },
    };

    // Add department filter if provided
    if (department && department !== "All Departments") {
      userQuery.department = department;
    }

    // Add search filter if provided
    if (search) {
      const searchRegex = new RegExp(search, "i");
      userQuery.$or = [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { email: searchRegex },
        { workEmail: searchRegex },
        { employeeId: searchRegex },
      ];
    }

    const shouldPaginate = page !== undefined && limit !== undefined;

    // Get total count for pagination
    const total = await this.userModel.countDocuments(userQuery).exec();

    const sortField = sortBy === "name" ? "firstName" : sortBy;
    const sortDirection = sortOrder === "desc" ? -1 : 1;
    const sortObject: any = { [sortField]: sortDirection };

    if (sortField === "firstName") {
      sortObject.lastName = sortDirection;
    }

    let users;
    if (shouldPaginate) {
      const skip = (page - 1) * limit;
      users = await this.userModel
        .find(userQuery)
        .sort(sortObject)
        .skip(skip)
        .limit(limit)
        .exec();
    } else {
      users = await this.userModel.find(userQuery).sort(sortObject).exec();
    }

    if (!users || users.length === 0) {
      if (shouldPaginate) {
        return {
          data: [],
          pagination: {
            page,
            limit,
            total: 0,
            totalPages: 0,
          },
        };
      } else {
        return [];
      }
    }

    // Get all leave credits for the paginated users
    const allCredits = await this.leaveCreditModel
      .find({
        userId: { $in: users.map((user) => user._id) },
      })
      .exec();

    // Get all manual leave debits for the paginated users
    const allDebits = await this.leaveDebitModel
      .find({
        userId: { $in: users.map((user) => user._id) },
      })
      .exec();

    // Get all leave requests for the paginated users
    const allLeaveRequests = await this.leaveRequestModel
      .find({
        userId: { $in: users.map((user) => user._id.toString()) },
        status: {
          $in: [...this.getApprovedStatuses(), ...this.getPendingStatuses()],
        },
      })
      .exec();

    // Get active leave types once
    const leaveTypes = await this.filtersService.getActiveCodes("leave_type");

    // Process data for each user
    let result = users.map((user) => {
      const userId = user._id.toString();

      // Filter credits for this user
      const userCredits = allCredits.filter((credit) => {
        const creditUserId = (credit.userId as any)?.toHexString
          ? credit.userId.toString()
          : String(credit.userId);
        return creditUserId === userId;
      });

      // Filter debits for this user
      const userDebits = allDebits.filter((debit) => {
        const debitUserId = (debit.userId as any)?.toHexString
          ? debit.userId.toString()
          : String(debit.userId);
        return debitUserId === userId;
      });

      // Filter leave requests for this user
      const userLeaveRequests = allLeaveRequests.filter(
        (req) => req.userId === userId,
      );

      // Calculate balances for each leave type
      const balances: { [key: string]: number } = {};

      for (const leaveType of leaveTypes) {
        if (leaveType === LEAVE_TYPE_FLEXI_WEEKEND) {
          // Special handling for Flexi Weekend Leave - monthly reset logic
          const currentDate = new Date();
          const currentMonth = currentDate.getMonth() + 1;
          const currentYear = currentDate.getFullYear();

          // Get credits for current month only
          const currentMonthCredits = userCredits.filter(
            (credit) =>
              credit.leaveType === leaveType &&
              credit.month === currentMonth &&
              credit.year === currentYear,
          );

          const totalCredits = currentMonthCredits.reduce(
            (sum, credit) => sum + credit.credited,
            0,
          );

          // Get debits for current month only
          const currentMonthDebits = userDebits.filter(
            (debit) =>
              debit.leaveType === leaveType &&
              debit.month === currentMonth &&
              debit.year === currentYear,
          );

          const totalDebits = currentMonthDebits.reduce(
            (sum, debit) => sum + debit.Debited,
            0,
          );

          // Get used leaves for current month only
          const startOfMonth = new Date(currentYear, currentMonth - 1, 1);
          const endOfMonth = new Date(currentYear, currentMonth, 0);
          const startDateStr = startOfMonth.toISOString().split("T")[0];
          const endDateStr = endOfMonth.toISOString().split("T")[0];

          const usedLeaves = userLeaveRequests.filter(
            (leave) =>
              leave.leaveType === leaveType &&
              leave.startDate >= startDateStr &&
              leave.endDate <= endDateStr,
          );

          const totalUsed = usedLeaves.reduce(
            (sum, leave) => sum + leave.days,
            0,
          );

          balances[leaveType] = totalCredits - totalUsed - totalDebits;
        } else {
          // Regular leave balance calculation (credits - used - debits)
          const typeCredits = userCredits.filter(
            (credit) => credit.leaveType === leaveType,
          );
          const totalCredits = typeCredits.reduce(
            (sum, credit) => sum + credit.credited,
            0,
          );

          const typeDebits = userDebits.filter(
            (debit) => debit.leaveType === leaveType,
          );
          const totalDebits = typeDebits.reduce(
            (sum, debit) => sum + debit.Debited,
            0,
          );

          const usedLeaves = userLeaveRequests.filter(
            (leave) => leave.leaveType === leaveType,
          );
          const totalUsed = usedLeaves.reduce(
            (sum, leave) => sum + leave.days,
            0,
          );

          balances[leaveType] = totalCredits - totalUsed - totalDebits;
        }
      }

      const userData = {
        userId,
        employeeId: user.employeeId,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName || null,
        email: user.email,
        workEmail: user.workEmail,
        department: user.department,
        position: user.position,
        joinDate: user.joinDate,
        role: user.role,
        status: user.status,
        balances,
        pendingRequests: userLeaveRequests.filter((req) =>
          this.getPendingStatuses().includes(req.status),
        ).length,
        totalPending: userLeaveRequests
          .filter((req) => this.getPendingStatuses().includes(req.status))
          .reduce((sum, req) => sum + req.days, 0),
      };

      return userData;
    });

    if (shouldPaginate) {
      return {
        data: result,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } else {
      if (sortBy === "pending" || sortBy === "totalBalance") {
        result = result.sort((a, b) => {
          let aValue, bValue;

          if (sortBy === "pending") {
            aValue = a.pendingRequests;
            bValue = b.pendingRequests;
          } else {
            aValue = Object.values(a.balances).reduce(
              (sum: number, val) => sum + (val as number),
              0,
            );
            bValue = Object.values(b.balances).reduce(
              (sum: number, val) => sum + (val as number),
              0,
            );
          }

          if (sortOrder === "asc") {
            return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
          } else {
            return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
          }
        });
      }
      return result;
    }
  }

  async exportEmployeeLeaveBalances(
    res: Response,
    filters?: {
      search?: string;
      department?: string;
      sortBy?: string;
      sortOrder?: "asc" | "desc";
    }
  ) {
    
    const reportData = await this.getAllEmployeeLeaveBalances({
      ...filters,
      page: undefined,
      limit: undefined,
    }) as EmployeeLeaveReport[];

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Employee Leave Balances');

    const leaveTypes = await this.filtersService.getActiveCodes("leave_type");

    const columns = [
      { header: 'Employee ID', key: 'employeeId', width: 15 },
      { header: 'Full Name', key: 'fullName', width: 25 },
      { header: 'Department', key: 'department', width: 20 },
      { header: 'Position', key: 'position', width: 20 },
    ];

    leaveTypes.forEach(type => {
      columns.push({ header: `${type} Balance`, key: `bal_${type}`, width: 15 });
    });

    columns.push({ header: 'Total Balance', key: 'totalBalance', width: 20 });
    worksheet.columns = columns;

    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' }
    };

    reportData.forEach((emp) => {
      let totalAccruedBalance = 0;
      const rowValue: any = {
        employeeId: emp.employeeId,
        fullName: `${emp.firstName} ${emp.lastName || ''}`,
        department: emp.department,
        position: emp.position,
      };

      leaveTypes.forEach(type => {
        const balance = emp.balances[type] || 0;
        rowValue[`bal_${type}`] = balance;
        totalAccruedBalance += balance;
      });

      rowValue.totalBalance = totalAccruedBalance;

      worksheet.addRow(rowValue);
    });

    const fileName = `Leave_Balances_${new Date().toISOString().split('T')[0]}.xlsx`;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=${fileName}`,
    );

    await workbook.xlsx.write(res);
    res.end();
  }

  async getLeaveStats() {
    const total = await this.leaveRequestModel.countDocuments();
    const pending = await this.leaveRequestModel.countDocuments({
      status: { $in: this.getPendingStatuses() },
    });
    const approved = await this.leaveRequestModel.countDocuments({
      status: { $in: this.getApprovedStatuses() },
    });
    const rejected = await this.leaveRequestModel.countDocuments({
      status: { $in: this.getRejectedStatuses() },
    });

    // Get approved today
    const today = new Date().toISOString().split("T")[0];
    const approvedToday = await this.leaveRequestModel.countDocuments({
      status: { $in: this.getApprovedStatuses() },
      approvedDate: today,
    });

    // Calculate pending leaves trend (this week vs last week)
    const todayDate = new Date();
    const startOfWeek = new Date(todayDate.getTime() - 7 * 24 * 60 * 60 * 1000);
    const startOfLastWeek = new Date(
      todayDate.getTime() - 14 * 24 * 60 * 60 * 1000,
    );

    const pendingThisWeek = await this.leaveRequestModel.countDocuments({
      status: { $in: this.getPendingStatuses() },
      appliedDate: { $gte: startOfWeek.toISOString().split("T")[0] },
    });

    const pendingLastWeek = await this.leaveRequestModel.countDocuments({
      status: { $in: this.getPendingStatuses() },
      appliedDate: {
        $gte: startOfLastWeek.toISOString().split("T")[0],
        $lt: startOfWeek.toISOString().split("T")[0],
      },
    });

    // Calculate trends
    let change = "+0%";
    let trend = "up";
    let approvedChange = "+0%";
    let approvedTrend = "up";

    // Pending leaves trend
    if (pendingLastWeek > 0) {
      const percentageChange =
        ((pendingThisWeek - pendingLastWeek) / pendingLastWeek) * 100;
      change = `${percentageChange >= 0 ? "+" : ""}${percentageChange.toFixed(1)}%`;
      trend = percentageChange >= 0 ? "up" : "down";
    } else if (pendingThisWeek > 0) {
      change = "+100%";
      trend = "up";
    }

    const yesterday = new Date(todayDate.getTime() - 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0];
    const approvedYesterday = await this.leaveRequestModel.countDocuments({
      status: { $in: this.getApprovedStatuses() },
      approvedDate: yesterday,
    });

    if (approvedYesterday > 0) {
      const percentageChange =
        ((approvedToday - approvedYesterday) / approvedYesterday) * 100;
      approvedChange = `${percentageChange >= 0 ? "+" : ""}${percentageChange.toFixed(1)}%`;
      approvedTrend = percentageChange >= 0 ? "up" : "down";
    } else if (approvedToday > 0) {
      approvedChange = "+100%";
      approvedTrend = "up";
    }

    return {
      total,
      pending,
      approved,
      rejected,
      approvedToday,
      change,
      trend,
      approvedChange,
      approvedTrend,
    };
  }

  private async populateLeaveRequest(
    leaveRequest: any,
  ): Promise<ILeaveRequest> {
    const user = await this.userModel.findById(leaveRequest.userId).exec();
    const data = leaveRequest.toObject ? leaveRequest.toObject() : leaveRequest;

    const approvedByIdRaw =
      typeof data.approvedBy === "string"
        ? data.approvedBy
        : data.approvedBy?.toHexString?.();

    let approvedById: string | undefined;
    let approvedByUser: Partial<User> | null = null;

    if (approvedByIdRaw && Types.ObjectId.isValid(approvedByIdRaw)) {
      approvedById = approvedByIdRaw;
      approvedByUser = await this.usersRepository.findById(approvedByIdRaw);
    }

    const approvedByName = this.formatUserName(approvedByUser);
    const approvedByDisplay =
      approvedByName ??
      (approvedByUser ? undefined : (approvedByIdRaw ?? undefined));

    // Fetch workflow info from ApprovalInstance
    let currentApproverName: string | undefined;
    let statusLabel: string;
    let approvalHistory: any[] = [];

    try {
      const leaveId =
        typeof data._id === "string" ? data._id : data._id?.toString?.();
      const workflowInstance = await this.workflowService.findInstance(
        ApprovalRequestType.LEAVE,
        leaveId,
      );

      if (workflowInstance) {
        // Get current step to fetch approver name
        const currentStep = workflowInstance.steps.find(
          (step) => step.sequence === workflowInstance.currentSequence,
        );
        currentApproverName = currentStep?.approverName ?? undefined;

        // If approver name is not in the step, fetch it from user model
        if (!currentApproverName && workflowInstance.currentApproverIds?.[0]) {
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
              currentApproverName =
                fullName || approverUser.username || approverUser.workEmail;
            }
          }
        }

        // Set status label from instance
        statusLabel =
          workflowInstance.currentStatusLabel ??
          WorkflowStatusDisplayMap[workflowInstance.currentStatus];

        // Build approval history from workflow steps
        approvalHistory = workflowInstance.steps
          .filter((step) => step.decision !== WorkflowDecision.PENDING)
          .map((step) => ({
            actorId: step.decidedBy?.toString(),
            actorName: step.approverName,
            role: step.role,
            decision: step.decision,
            decidedAt: step.decidedAt?.toISOString(),
            statusAfter: step.statusCode,
            statusLabelAfter:
              WorkflowStatusDisplayMap[step.statusCode] ?? step.statusCode,
            remarks: undefined, // Remarks not stored in steps yet
          }));

        if (data.status === WorkflowStatusCode.CANCELLED) {
          const latestDecision = [...approvalHistory]
            .reverse()
            .find((entry) => !!entry.decision);
          if (
            latestDecision &&
            latestDecision.decision?.toLowerCase() ===
              WorkflowDecision.CANCELLED.toLowerCase() &&
            latestDecision.role?.toLowerCase() ===
              WorkflowRole.REQUESTER.toLowerCase()
          ) {
            statusLabel = "Pulled Back";
          }
        }
      } else {
        // No workflow instance found, use fallback
        statusLabel =
          WorkflowStatusDisplayMap[
            (data.status as WorkflowStatusCode) ?? WorkflowStatusCode.PENDING_L1
          ] ?? data.status;
      }
    } catch (workflowError) {
      console.error(
        `Error fetching workflow info for leave ${data._id}:`,
        workflowError,
      );
      // Use fallback status label
      statusLabel =
        WorkflowStatusDisplayMap[
          (data.status as WorkflowStatusCode) ?? WorkflowStatusCode.PENDING_L1
        ] ?? data.status;
    }

    const reportingManager = await this.usersRepository.findById(user?.reportingManager) || null;
    const reportingManagerName = this.formatUserName(reportingManager);

    const functionalManager = await this.usersRepository.findById(user?.functionalManager) || null;
    const functionalManagerName = this.formatUserName(functionalManager);


    return {
      ...data,
      id:
        typeof data._id === "string"
          ? data._id
          : (data._id?.toString?.() ?? String(data.id ?? "")),
      userId:
        typeof data.userId === "string"
          ? data.userId
          : (data.userId?.toString?.() ?? ""),
      userName: this.formatUserName(user) ?? data.userName,
      employeeId: user?.employeeId,
      department: user?.department,
      reportingManagerName: reportingManagerName ?? undefined,
      functionalManagerName: functionalManagerName ?? undefined,
      currentApproverName,
      approvedBy: approvedByDisplay,
      approvedByName: approvedByName ?? undefined,
      statusLabel,
      approvalHistory,
    };
  }

  private formatUserName(
    user:
      | (Partial<User> & {
          firstName?: string | null;
          lastName?: string | null;
          username?: string | null;
          email?: string | null;
        })
      | null
      | undefined,
  ): string | undefined {
    if (!user) {
      return undefined;
    }
    const first = user.firstName ?? "";
    const last = user.lastName ?? "";
    const combined = `${first} ${last}`.trim();
    if (combined) {
      return combined.replace(/\s+/g, " ");
    }
    if (user.username) {
      return user.username;
    }
    return user.workEmail ?? undefined;
  }

  private mapStatusFilter(status: string): WorkflowStatusCode[] {
    const normalized = status.toLowerCase();
    switch (normalized) {
      case "pending":
        return this.getPendingStatuses();
      case "approved":
        return this.getApprovedStatuses();
      case "rejected":
        return this.getRejectedStatuses();
      case "cancelled":
        return [WorkflowStatusCode.CANCELLED];
      default:
        if (
          Object.values(WorkflowStatusCode).includes(
            status as WorkflowStatusCode,
          )
        ) {
          return [status as WorkflowStatusCode];
        }
        return [];
    }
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

  async getPendingRoleForActor(
    id: string,
    actorId: string,
  ): Promise<WorkflowRole | null> {
    const instance = await this.workflowService.findInstance(
      ApprovalRequestType.LEAVE,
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
  ): Promise<ILeaveRequest> {
    const actorObjectId = new Types.ObjectId(actorId);

    // Check if workflow is enabled AND if a workflow instance exists for this request
    // If no instance exists, treat it as a legacy request even if workflow is currently enabled
    const workflowEnabled = await this.isLeaveWorkflowEnabled();
    const workflowInstance = await this.workflowService.findInstance(
      ApprovalRequestType.LEAVE,
      id,
    );

    // Use legacy mode if workflow is disabled OR if no workflow instance exists
    if (!workflowEnabled || !workflowInstance) {
      const legacyRequest = await this.performLegacyLeaveAction(
        id,
        actorObjectId,
        actorRole,
        decision,
        remarks,
      );
      await this.sendStatusNotification(legacyRequest, decision, remarks);
      return this.populateLeaveRequest(legacyRequest);
    }

    const instance = await this.workflowService.performAction({
      requestType: ApprovalRequestType.LEAVE,
      requestId: id,
      actorId: actorObjectId,
      actorRole,
      decision,
      remarks,
    });

    const leaveRequest = await this.syncLeaveWithInstance(
      id,
      instance,
      decision,
      remarks,
      actorObjectId,
      actorRole,
    );

    await this.sendStatusNotification(leaveRequest, decision, remarks);

    return this.populateLeaveRequest(leaveRequest);
  }

  private async performLegacyLeaveAction(
    id: string,
    actorId: Types.ObjectId,
    actorRole: WorkflowRole,
    decision: WorkflowDecision,
    remarks?: string,
  ): Promise<LeaveRequestDocument> {
    const request = await this.leaveRequestModel.findById(id).exec();
    if (!request) {
      throw new NotFoundException("Leave request not found");
    }

    if (
      (decision === WorkflowDecision.APPROVED ||
        decision === WorkflowDecision.REJECTED) &&
      actorRole !== WorkflowRole.ADMIN_POOL
    ) {
      throw new BadRequestException(
        "Only admins can approve or reject leave requests while the workflow flag is disabled",
      );
    }

    if (
      decision === WorkflowDecision.CANCELLED &&
      ![WorkflowRole.REQUESTER, WorkflowRole.ADMIN_POOL].includes(actorRole)
    ) {
      throw new BadRequestException(
        "Only the requester or an admin can cancel leave requests while the workflow flag is disabled",
      );
    }

    const actorHex = actorId.toHexString();
    request.currentApproverId = undefined;

    switch (decision) {
      case WorkflowDecision.APPROVED:
        request.status = WorkflowStatusCode.APPROVED_ADMIN;
        request.approvedBy = actorHex;
        request.approvedDate = new Date().toISOString();
        request.rejectionReason = undefined;
        break;
      case WorkflowDecision.REJECTED:
        request.status = WorkflowStatusCode.REJECTED_ADMIN;
        request.approvedBy = actorHex;
        request.approvedDate = new Date().toISOString();
        request.rejectionReason = remarks ?? request.rejectionReason;
        break;
      case WorkflowDecision.CANCELLED:
        request.status = WorkflowStatusCode.CANCELLED;
        request.cancelledBy = actorHex;
        request.cancelledDate = new Date().toISOString();
        break;
      default:
        throw new BadRequestException(
          `Unsupported decision '${decision}' for legacy leave approvals`,
        );
    }

    const legacyStatusLabel =
      WorkflowStatusDisplayMap[request.status] ?? request.status;
    const actorUser = await this.usersRepository.findById(actorHex);
    await request.save();
    return request;
  }

  private async syncLeaveWithInstance(
    requestId: string,
    instance: ApprovalInstanceDocument,
    decision?: WorkflowDecision,
    remarks?: string,
    actorId?: Types.ObjectId,
    actorRole?: WorkflowRole,
  ): Promise<LeaveRequestDocument> {
    const request = await this.leaveRequestModel.findById(requestId).exec();
    if (!request) {
      throw new NotFoundException("Leave request not found");
    }

    request.status = instance.currentStatus;
    const currentApprover = instance.currentApproverIds?.[0];
    request.currentApproverId = currentApprover
      ? currentApprover.toHexString()
      : undefined;

    if (decision === WorkflowDecision.REJECTED) {
      request.rejectionReason = remarks ?? request.rejectionReason;
      request.approvedBy = actorId ? actorId.toHexString() : request.approvedBy;
      request.approvedDate = new Date().toISOString();
    } else if (decision === WorkflowDecision.CANCELLED) {
      request.cancelledBy = actorId
        ? actorId.toHexString()
        : request.cancelledBy;
      request.cancelledDate = new Date().toISOString();
    } else if (!instance.isRejected && instance.isCompleted) {
      request.rejectionReason = undefined;
      request.approvedBy = actorId ? actorId.toHexString() : request.approvedBy;
      request.approvedDate = new Date().toISOString();
    }

    await request.save();
    return request;
  }

  private async sendStatusNotification(
    request: LeaveRequestDocument,
    decision: WorkflowDecision,
    remarks?: string,
  ) {
    const userId = request.userId as Types.ObjectId | string;
    const user = await this.usersRepository.findById(userId);

    if (!user) {
      throw new NotFoundException("User not found while sending email.");
    }

    const applicantName =
      `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
      user.username ||
      user.workEmail;
    const leaveDates = `${request.startDate} to ${request.endDate}`;

    if (this.getPendingStatuses().includes(request.status)) {
      if (
        request.currentApproverId &&
        request.currentApproverId.trim() !== "" &&
        Types.ObjectId.isValid(request.currentApproverId)
      ) {
        const nextApprover = await this.usersRepository.findById(
          request.currentApproverId,
        );

        const nextApproverEmail = nextApprover?.workEmail;
        const email = nextApprover?.workEmail;

        if (nextApproverEmail) {
          try {
            await this.templateMailerService.sendLeaveApplyEmail(
              applicantName,
              email,
              leaveDates,
              request.leaveType,
              process.env.HR_EMAIL,
              nextApproverEmail,
            );
          } catch (error) {
            console.error(
              "Failed to notify next approver for leave request:",
              error,
            );
          }
        }
      }
      return;
    }

    try {
      const email = user?.workEmail;

      if (decision === WorkflowDecision.APPROVED && user.workEmail) {
        await this.templateMailerService.sendLeaveApproveEmail(
          applicantName,
          email,
          process.env.HR_EMAIL,
        );
      }

      if (decision === WorkflowDecision.REJECTED && user.workEmail) {
        await this.templateMailerService.sendLeaveRejectedEmail(
          applicantName,
          email,
          remarks ?? "No reason provided",
          process.env.HR_EMAIL,
        );
      }
      // No explicit notification for cancellations beyond standard flows
    } catch (error) {
      console.error("Failed to send leave workflow notification:", error);
    }
  }

  private async isLeaveWorkflowEnabled(): Promise<boolean> {
    try {
      const flag = await this.featureFlagModel
        .findOne({ key: this.leaveWorkflowFlagKey })
        .exec();
      return flag?.enabled ?? false;
    } catch (error) {
      console.error(
        "Failed to determine leave workflow feature flag status:",
        error,
      );
      return false;
    }
  }

  public getAdminRole(user: UserDocument) {
    return user.role === UserRole.ADMIN || user.isSuperAdmin;
  }
}
