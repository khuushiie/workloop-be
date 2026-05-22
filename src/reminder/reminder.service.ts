import { Injectable, Logger } from "@nestjs/common";
import { TemplateMailerService } from "../email/template-mailer.service";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../users/schemas/user.schema";
import { LeaveService } from "../leave/leave.service";
import { UsersRepository } from "../users/users.repository";
import { ILeaveRequest } from "../common/interfaces/leave.interface";
import { RegularizationService } from "../attendance/regularization.service";
import {
  RegularizationType,
  RegularizationTypeLabel,
} from "src/attendance/schemas/attendance-regularization.schema";
import { TimesheetFiltersDto } from "src/timesheet/dto/timesheet-filters.dto";
import { TimesheetService } from "src/timesheet/timesheet.service";
import { UserRole } from "src/common/enum/user-role.enum";
import { WorkflowStatusCode } from "src/common/enum/workflow.enum";

export interface RegularizationRequestDetails {
  firstName: string;
  lastName: string;
  date: string;
  regularizationType: string;
  requestedCheckInTime: string;
  requestedCheckOutTime: string;
}

@Injectable()
export class ReminderService {
  private readonly logger = new Logger(ReminderService.name);

  constructor(
    private readonly templateMailerService: TemplateMailerService,
    private readonly usersRepository: UsersRepository,
    private readonly leaveService: LeaveService,
    private readonly regularizationService: RegularizationService,
    private readonly timesheetService: TimesheetService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  private formatDate = (date: Date): string => {
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const yyyy = date.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  private formatTime = (date: Date | string): string => {
    return new Date(date).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  private isPaginatedResponse = (
    response: any,
  ): response is {
    data: any[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  } => {
    return (
      response &&
      Array.isArray(response.data) &&
      typeof response.total === "number"
    );
  };

  async sendDailyARReminders() {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const formattedYesterday = this.formatDate(yesterday);

    const users = await this.usersRepository.findAllAbsentUsers(yesterday);

    const allLeavesResult = await this.leaveService.findAllWithFilters({
      fromDate: formattedYesterday,
    });

    let allLeavesOnDate: ILeaveRequest[] = [];

    if (Array.isArray(allLeavesResult)) {
      allLeavesOnDate = allLeavesResult;
    } else if (allLeavesResult && Array.isArray(allLeavesResult.data)) {
      allLeavesOnDate = allLeavesResult.data;
    } else {
      this.logger.warn("Leave service returned an empty or unexpected result.");
    }

    const leaveUserIds = new Set(
      allLeavesOnDate.map((leave) => leave.userId.toString()),
    );

    const filteredUsers = users.filter(
      (user) => !leaveUserIds.has(user.userId.toString()),
    );

    if (users.length === 0) {
      this.logger.log("No users to remind for attendance regularization.");
      return;
    }

    this.templateMailerService.sendDailyARReminderEmail(
      filteredUsers,
      formattedYesterday,
    );
  }

  async sendMonthlyARReminders() {
    const users: any[] = await this.usersRepository.findManagerDetails();

    if (users.length === 0) {
      this.logger.log("No Functional or Reporting Manager.");
      return;
    }

    const now = new Date(
      new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
    );

    const currentMonth = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, "0")}`;

    const dataFetchPromises = users.map(async (user) => {
      const filters = {
        managerId: user?.userId,
        month: currentMonth,
        status: [
          WorkflowStatusCode.PENDING_ADMIN,
          WorkflowStatusCode.PENDING_L1,
          WorkflowStatusCode.PENDING_L2,
        ].join(","),
        page: 1,
        limit: 20,
      };

      const requests =
        await this.regularizationService.findAllRegularizationRequests(filters);

      let arRequests: any[];

      if (this.isPaginatedResponse(requests)) {
        arRequests = requests?.data;
      } else {
        arRequests = requests;
      }

      return {
        user,
        arRequests: arRequests || [],
      };
    });

    const results = await Promise.all(dataFetchPromises);

    for (const result of results) {
      const { user, arRequests } = result;

      if (arRequests?.length > 0) {
        const arRequestDetails: RegularizationRequestDetails[] =
          arRequests?.map((request) => {
            const typeEnum = request?.regularizationType as RegularizationType;

            return {
              firstName: request?.firstName
                ? request?.firstName
                : request?.userName.split(" ")[0],
              lastName: request?.lastName
                ? request?.lastName
                : request?.userName.split(" ").slice(1).join(" "),
              date: this.formatDate(request?.date),
              regularizationType: RegularizationTypeLabel[typeEnum] || typeEnum,
              requestedCheckInTime: this.formatTime(
                request?.requestedCheckInTime,
              ),
              requestedCheckOutTime: this.formatTime(
                request?.requestedCheckOutTime,
              ),
            };
          });

        await this.templateMailerService.sendMonthlyARReminderEmail(
          user,
          arRequestDetails,
        );
      } else {
        this.logger.log(
          `No pending AR requests found for manager ${user?.firstName} ${user?.lastName} for ${currentMonth}.`,
        );
      }
    }
  }

  async sendMonthlyTimesheetReminders() {
    const users: any[] = await this.usersRepository.findManagerDetails();

    if (users.length === 0) {
      this.logger.log("No Functional or Reporting Manager.");
      return;
    }

    const now = new Date(
      new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
    );

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    const fromDateStr = startOfMonth.toISOString();
    const toDateStr = endOfMonth.toISOString();

    const dataFetchPromises = users.map(async (user) => {
      const filters: TimesheetFiltersDto = {
        currentApproverId: user?.userId.toString(),
        status: "pending_l1,pending_l2,submitted",
        fromDate: fromDateStr,
        toDate: toDateStr,
        page: 1,
        limit: 20,
      };

      const response = await this.timesheetService.findAll(
        filters,
        user?.userId.toString(),
      );

      let pendingTimesheets: any[];

      if (response && response.data && Array.isArray(response.data)) {
        pendingTimesheets = response.data;
      } else if (Array.isArray(response)) {
        pendingTimesheets = response;
      } else {
        pendingTimesheets = [];
      }

      return {
        user,
        timesheets: pendingTimesheets || [],
      };
    });

    const results = await Promise.all(dataFetchPromises);

    for (const result of results) {
      const { user, timesheets } = result;

      if (timesheets.length === 0) {
        this.logger.log(
          `No pending Timesheets found for manager ${user?.firstName} ${user?.lastName}.`,
        );
        continue;
      }

      const timesheetDetails = await Promise.all(
        timesheets.map(async (request) => {
          const timesheetUser = await this.usersRepository.findById(
            request?.userId,
          );

          return {
            firstName:
              timesheetUser?.firstName ??
              timesheetUser?.username?.split(" ")[0],
            lastName:
              timesheetUser?.lastName ??
              timesheetUser?.username?.split(" ")[1] ??
              "",
            date: this.formatDate(request?.date),
            taskName: request?.tasks?.[0]?.name || "N/A",
            taskDescription: request?.tasks?.[0]?.description || "N/A",
            totalHours: request?.totalHours || "0",
          };
        }),
      );

      await this.templateMailerService.sendMonthlyTimesheetReminderEmail(
        user,
        timesheetDetails,
      );
    }
  }
}
