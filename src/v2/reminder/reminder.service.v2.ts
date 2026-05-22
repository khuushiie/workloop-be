import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import { TemplateMailerServiceV2 } from '../email';
import type { ARReminderDetail } from '../email/template-mailer.service.v2';
import { UsersRepositoryV2 } from '../users';
import { LeaveRepositoryV2 } from '../leave';
import { RegularizationRepositoryV2 } from '../attendance';
import { TimesheetRepositoryV2 } from '../timesheet';

@Injectable()
export class ReminderServiceV2 {
  private readonly logger = new Logger(ReminderServiceV2.name);

  constructor(
    private readonly templateMailerService: TemplateMailerServiceV2,
    @Inject(forwardRef(() => UsersRepositoryV2))
    private readonly usersRepository: UsersRepositoryV2,
    private readonly leaveRepository: LeaveRepositoryV2,
    private readonly regularizationRepository: RegularizationRepositoryV2,
    private readonly timesheetRepository: TimesheetRepositoryV2,
  ) {}

  private formatDate = (date: Date): string => {
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  private formatTime = (date: Date | string): string => {
    return new Date(date).toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  async sendDailyARReminders() {
    const today = new Date();

    const yesterdayStart = new Date(today);
    yesterdayStart.setDate(today.getDate() - 1);
    yesterdayStart.setHours(0, 0, 0, 0);

    const yesterdayEnd = new Date(today);
    yesterdayEnd.setDate(today.getDate() - 1);
    yesterdayEnd.setHours(23, 59, 59, 999);

    const formattedYesterday = this.formatDate(yesterdayStart);

    const usersWithNoAttendance = await this.usersRepository.findAllAbsentUsers(yesterdayStart);

    if (usersWithNoAttendance.length === 0) {
      this.logger.log('No users to remind for attendance regularization.');
      return;
    }

    const overlapFilter = {
      $and: [{ startDate: { $lte: yesterdayEnd } }, { endDate: { $gte: yesterdayStart } }],
    };

    const leaveResult = await this.leaveRepository.findLeaveRequests(overlapFilter, null, {
      sortBy: 'startDate',
      sortOrder: 'asc',
    });

    const allLeavesOnDate = leaveResult?.data || [];
    const leaveUserIds = new Set(
      allLeavesOnDate.map((leave) => leave.userId._id?.toString() || leave.userId.toString()),
    );

    const filteredUsers = usersWithNoAttendance.filter(
      (user) => !leaveUserIds.has(user.userId.toString()),
    );

    if (filteredUsers.length === 0) {
      this.logger.log('All absent users are covered by leave requests. No emails sent.');
      return;
    }

    await this.templateMailerService.sendDailyARReminderEmail(filteredUsers, formattedYesterday);

    this.logger.log(`Sent AR reminders to ${filteredUsers.length} users.`);
  }

  async sendMonthlyARReminders() {
    const users = await this.usersRepository.findManagerDetails();

    if (users.length === 0) {
      this.logger.log('No Functional or Reporting Manager.');
      return;
    }

    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const dataFetchPromises = users.map(async (user) => {
      const { data } = await this.regularizationRepository.findPendingRegularizationsForManager(
        user.userId,
        monthStart,
        monthEnd,
      );

      return {
        user,
        arRequests: data,
      };
    });

    const results = await Promise.all(dataFetchPromises);

    for (const result of results) {
      const { user, arRequests } = result;

      if (arRequests?.length > 0) {
        const arRequestDetails: ARReminderDetail[] = arRequests?.map((request) => ({
          fullName: request.userName || 'N/A',
          date: this.formatDate(request.date),
          regularizationType: request?.regularizationType ?? '',
          requestedCheckInTime: this.formatTime(request?.requestedCheckInTime ?? 'N/A'),
          requestedCheckOutTime: this.formatTime(request?.requestedCheckOutTime ?? 'N/A'),
        }));

        await this.templateMailerService.sendMonthlyARReminderEmail(user, arRequestDetails);
      } else {
        this.logger.log(
          `No pending AR requests found for manager ${user?.firstName} ${user?.lastName}.`,
        );
      }
    }
  }

  async sendMonthlyTimesheetReminders() {
    const users = await this.usersRepository.findManagerDetails();

    if (users.length === 0) {
      this.logger.log('No Functional or Reporting Manager.');
      return;
    }

    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    const dataFetchPromises = users.map(async (user) => {
      const timesheets = await this.timesheetRepository.getPendingTimesheetsForManager(
        user.userId,
        startOfMonth,
        endOfMonth,
        20,
      );

      return {
        user,
        timesheets: timesheets,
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
          return {
            fullName: request.userName || 'N/A',
            date: this.formatDate(request?.date),
            taskName: request?.tasks?.[0]?.name || 'N/A',
            taskDescription: request?.tasks?.[0]?.description || 'N/A',
            totalHours: request?.totalHours || '0',
          };
        }),
      );

      await this.templateMailerService.sendMonthlyTimesheetReminderEmail(user, timesheetDetails);
    }
  }
}
