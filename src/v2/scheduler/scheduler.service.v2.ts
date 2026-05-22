import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DateTime } from 'luxon';
import { TemplateMailerServiceV2 } from '../email/template-mailer.service.v2';
import { ReminderServiceV2 } from '../reminder/reminder.service.v2';
import { SchedulerCron } from '../common/enum/scheduler.enums.v2';
import { UserDocumentV2, UserRole, UserV2 } from '../users';
import { MasterConfigServiceV2 } from '../master-config';
import { Model, Types } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { AttendanceRepositoryV2 } from '../attendance/attendance.repository.v2';
import { RegularizationRepositoryV2 } from '../attendance/regularization.repository.v2';
import { AttendanceDocumentV2 } from '../attendance/schemas';
import { HolidayRepositoryV2 } from '../holiday/holiday.repository.v2';
import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
import { DateRangeConfig, isWeekOffDate, resolveConfigForDate } from '../common/week-off';
import {
  LeaveRepositoryV2,
  LeaveRequestDocumentV2,
  LeaveRequestV2,
  LeaveTransactionDocumentV2,
  LeaveTransactionType,
  LeaveTransactionV2,
} from '../leave';
import { WorkflowStatus } from '../common';
import { BillingServiceV2 } from '../billing/billing.service.v2';
import {
  OrganizationDocumentV2,
  OrganizationV2,
} from '../organization/schemas/organization.schema.v2';

/** Organization `code` values for leave-credit crons (matched case-insensitively). */
const ORG_CODE_TSM_EARNED_LEAVE = 'tsm';
const ORG_CODE_TMR_EARNED_LEAVE = 'tmr';

@Injectable()
export class SchedulerServiceV2 {
  private readonly logger = new Logger(SchedulerServiceV2.name);

  constructor(
    @InjectModel(UserV2.name) private userModel: Model<UserDocumentV2>,
    @InjectModel(OrganizationV2.name)
    private organizationModel: Model<OrganizationDocumentV2>,
    @InjectModel(LeaveTransactionV2.name)
    private readonly leaveTransactionModel: Model<LeaveTransactionDocumentV2>,
    @InjectModel(LeaveRequestV2.name)
    private readonly leaveRequestModel: Model<LeaveRequestDocumentV2>,
    private readonly leaveRepository: LeaveRepositoryV2,
    private readonly templateMailerService: TemplateMailerServiceV2,
    private readonly reminderService: ReminderServiceV2,
    private readonly masterConfigService: MasterConfigServiceV2,
    private readonly billingService: BillingServiceV2,
    private readonly attendanceRepository: AttendanceRepositoryV2,
    private readonly regularizationRepository: RegularizationRepositoryV2,
    private readonly holidayRepository: HolidayRepositoryV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
  ) {}

  // Runs every day at 10:30 AM IST
  @Cron(SchedulerCron.EVERY_DAY_10_30_AM, {
    timeZone: 'Asia/Kolkata', // Runs at 10:30 IST (05:00 UTC)
  })
  async handleBirthdayAndWorkAnniversaryCron() {
    this.logger.log('Running Birthday Email Cron [IST 10:30 = UTC 05:00]');
    await this.templateMailerService.sendBirthdayEmail();

    this.logger.log('Running Work Anniversary Email Cron [IST 10:30 = UTC 05:00]');
    await this.templateMailerService.sendWorkAnniversaryEmail();

    this.logger.log('Running Daily AR Reminder Email Cron [IST 10:30 = UTC 05:00]');
    await this.reminderService.sendDailyARReminders();
  }

  @Cron(SchedulerCron.EVERY_MONTH_25_10_30_AM, {
    timeZone: 'Asia/Kolkata', // Runs at 10:30 IST (05:00 UTC)
  })
  async handleMonthlyManagerReportCron() {
    this.logger.log('Running Monthly Timesheet Reminder Email Cron [IST 10:30 = UTC 05:00]');
    await this.reminderService.sendMonthlyTimesheetReminders();

    this.logger.log('Running Monthly AR Reminder Email Cron [IST 10:30 = UTC 05:00]');
    await this.reminderService.sendMonthlyARReminders();
  }

  /**
   * Week-off config ranges for a month (same construction as attendance monthly report).
   */
  private async buildReportWeekOffRangeConfigs(
    organizationId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<DateRangeConfig[]> {
    const historyRecords = await this.organizationRepository.findWeekOffHistoryForRange(
      organizationId,
      startDate,
      endDate,
    );
    if (historyRecords.length > 0) {
      const reportWeekOffRangeConfigs = historyRecords.map((r) => ({
        effectiveFrom: r.effectiveFrom,
        effectiveTo: r.effectiveTo ?? null,
        config: { rules: r.rules, label: r.label },
      }));

      const earliestHistoryStart = reportWeekOffRangeConfigs[0]?.effectiveFrom;
      if (earliestHistoryStart && earliestHistoryStart > startDate) {
        const orgDoc = await this.organizationRepository.findById(organizationId);
        const embedded = orgDoc?.weekOffConfig ?? null;
        if (embedded?.rules?.length) {
          reportWeekOffRangeConfigs.unshift({
            effectiveFrom: startDate,
            effectiveTo: earliestHistoryStart,
            config: { rules: embedded.rules, label: embedded.label },
          });
        }
      }
      return reportWeekOffRangeConfigs;
    }

    const orgDoc = await this.organizationRepository.findById(organizationId);
    const fallback = orgDoc?.weekOffConfig ?? null;
    if (fallback) {
      return [
        {
          effectiveFrom: startDate,
          effectiveTo: null,
          config: { rules: fallback.rules, label: fallback.label },
        },
      ];
    }
    return [];
  }

  /**
   * Detects calendar days that count as "Not Marked" in the attendance report sense (used only for TSM earned-leave policy).
   */
  private async computeNotMarkedHalfFlags(
    userId: string,
    organizationId: Types.ObjectId | string | null | undefined,
    month: number,
    year: number,
    daysInMonth: number,
  ): Promise<{ nmFirstHalf: boolean; nmSecondHalf: boolean }> {
    const orgIdStr = organizationId?.toString();
    if (!orgIdStr) {
      return { nmFirstHalf: false, nmSecondHalf: false };
    }

    const userIdObj = new Types.ObjectId(userId);
    const orgIdObj = new Types.ObjectId(orgIdStr);
    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, month - 1, daysInMonth, 0, 0, 0, 0));

    const weekOffRangeConfigs = await this.buildReportWeekOffRangeConfigs(
      orgIdStr,
      startDate,
      endDate,
    );

    const [holidays, attendanceRecords, leaveResult, regResult] = await Promise.all([
      this.holidayRepository.findAllHolidays({
        year,
        organizationId: orgIdStr,
      }),
      this.attendanceRepository.findAttendancesByDateRange(userIdObj, startDate, endDate),
      this.leaveRepository.findLeaveRequests(
        {
          userId: userIdObj,
          $or: [{ startDate: { $lte: endDate }, endDate: { $gte: startDate } }],
        },
        orgIdObj,
        { statuses: [WorkflowStatus.APPROVED], populate: 'leaveType' },
      ),
      this.regularizationRepository.findRegularizations(
        orgIdObj,
        {
          userId: userIdObj,
          date: { $gte: startDate, $lte: endDate },
        },
        { statuses: [WorkflowStatus.APPROVED] },
      ),
    ]);

    const holidayDays = new Set<number>();
    for (const holiday of holidays) {
      const holidayDate = new Date(holiday.date);
      if (holidayDate.getUTCMonth() === month - 1 && holidayDate.getUTCFullYear() === year) {
        holidayDays.add(holidayDate.getUTCDate());
      }
    }

    const leaveMap = new Map<string, { leaveTypeCode: string; isHalfDay: boolean }>();
    for (const leave of leaveResult.data) {
      let leaveTypeCode = 'EL';
      if (
        leave.leaveType &&
        typeof leave.leaveType === 'object' &&
        'filterCode' in leave.leaveType
      ) {
        leaveTypeCode = (leave.leaveType as { filterCode?: string }).filterCode || 'EL';
      }
      const leaveStartDate = new Date(leave.startDate);
      leaveStartDate.setUTCHours(0, 0, 0, 0);
      const leaveEndDate = new Date(leave.endDate);
      leaveEndDate.setUTCHours(0, 0, 0, 0);
      const monthStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
      const monthEnd = new Date(Date.UTC(year, month - 1, daysInMonth, 0, 0, 0, 0));
      if (leaveStartDate <= monthEnd && leaveEndDate >= monthStart) {
        const overlapStart = new Date(Math.max(leaveStartDate.getTime(), monthStart.getTime()));
        const overlapEnd = new Date(Math.min(leaveEndDate.getTime(), monthEnd.getTime()));
        for (let d = new Date(overlapStart); d <= overlapEnd; d.setUTCDate(d.getUTCDate() + 1)) {
          const dayOfMonth = d.getUTCDate().toString();
          leaveMap.set(dayOfMonth, {
            leaveTypeCode,
            isHalfDay: leave.isHalfDay || false,
          });
        }
      }
    }

    const attendanceByDay = new Map<string, AttendanceDocumentV2>();
    for (const att of attendanceRecords) {
      const day = new Date(att.date).getUTCDate().toString();
      attendanceByDay.set(day, att);
    }

    const regMap = new Map<string, { requestedCheckInTime?: Date; requestedCheckOutTime?: Date }>();
    for (const reg of regResult.data) {
      const dayOfMonth = new Date(reg.date).getUTCDate().toString();
      regMap.set(dayOfMonth, {
        requestedCheckInTime: reg.requestedCheckInTime,
        requestedCheckOutTime: reg.requestedCheckOutTime,
      });
    }

    let nmFirstHalf = false;
    let nmSecondHalf = false;

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const dayStr = dayNum.toString();
      const leaveForDay = leaveMap.get(dayStr);
      const att = attendanceByDay.get(dayStr);
      const regForDay = regMap.get(dayStr);

      if (leaveForDay) continue;
      if (att || regForDay) continue;
      if (holidayDays.has(dayNum)) continue;

      const reportDayDate = new Date(Date.UTC(year, month - 1, dayNum));
      const reportDayConfig =
        weekOffRangeConfigs.length > 0
          ? resolveConfigForDate(reportDayDate, weekOffRangeConfigs)
          : null;
      if (reportDayConfig) {
        const dtReport = DateTime.fromObject({ year, month, day: dayNum }, { zone: 'utc' });
        if (isWeekOffDate(dtReport, reportDayConfig)) {
          continue;
        }
      }

      if (dayNum <= 15) nmFirstHalf = true;
      else nmSecondHalf = true;
    }

    return { nmFirstHalf, nmSecondHalf };
  }

  /**
   * LWP in a half-month, and optionally (TSM org only) at least one "Not Marked" working day in that half.
   */
  private async checkMonthHalfPenaltiesForEarnedLeave(
    userId: string,
    organizationId: Types.ObjectId | string | null | undefined,
    month: number,
    year: number,
    applyTsmUnmarkedAttendancePenalty: boolean,
  ): Promise<{ penaltyFirstHalf: boolean; penaltySecondHalf: boolean }> {
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const midPoint = 15;

    const firstHalfStart = new Date(Date.UTC(year, month - 1, 1)).toISOString().split('T')[0];
    const firstHalfEnd = new Date(Date.UTC(year, month - 1, midPoint)).toISOString().split('T')[0];
    const secondHalfStart = new Date(Date.UTC(year, month - 1, midPoint + 1))
      .toISOString()
      .split('T')[0];
    const secondHalfEnd = new Date(Date.UTC(year, month - 1, daysInMonth))
      .toISOString()
      .split('T')[0];

    const LwpLeaveTypeId = await this.masterConfigService.getFilterIdByCode('lwp', 'leave_type');

    if (!LwpLeaveTypeId) {
      throw new Error('Required configuration "lwp" not found');
    }

    const userIdObj = new Types.ObjectId(userId);

    const nmPromise = applyTsmUnmarkedAttendancePenalty
      ? this.computeNotMarkedHalfFlags(userId, organizationId, month, year, daysInMonth)
      : Promise.resolve({ nmFirstHalf: false, nmSecondHalf: false });

    const [lwpFirstHalf, lwpSecondHalf, nmHalves] = await Promise.all([
      this.leaveRequestModel
        .findOne({
          userId: userIdObj,
          leaveType: new Types.ObjectId(LwpLeaveTypeId),
          status: WorkflowStatus.APPROVED,
          startDate: { $lte: firstHalfEnd },
          endDate: { $gte: firstHalfStart },
        })
        .exec(),
      this.leaveRequestModel
        .findOne({
          userId: userIdObj,
          leaveType: new Types.ObjectId(LwpLeaveTypeId),
          status: WorkflowStatus.APPROVED,
          startDate: { $lte: secondHalfEnd },
          endDate: { $gte: secondHalfStart },
        })
        .exec(),
      nmPromise,
    ]);

    return {
      penaltyFirstHalf: !!lwpFirstHalf || nmHalves.nmFirstHalf,
      penaltySecondHalf: !!lwpSecondHalf || nmHalves.nmSecondHalf,
    };
  }

  /**
   * Intern credit: 0.5 per half-month with no penalties (LWP; plus unmarked working days only for TSM).
   */
  private async calculateInternCredit(
    userId: string,
    month: number,
    year: number,
    organizationId: Types.ObjectId | string | null | undefined,
    applyTsmUnmarkedAttendancePenalty: boolean,
  ): Promise<number> {
    const { penaltyFirstHalf, penaltySecondHalf } =
      await this.checkMonthHalfPenaltiesForEarnedLeave(
        userId,
        organizationId,
        month,
        year,
        applyTsmUnmarkedAttendancePenalty,
      );
    let credit = 0;

    if (!penaltyFirstHalf) {
      credit += 0.5;
    }

    if (!penaltySecondHalf) {
      credit += 0.5;
    }

    return credit;
  }

  /**
   * Permanent employee credit from prior-month LWP (and unmarked attendance only when TSM rule applies).
   */
  private async calculatePermanentCredit(
    userId: string,
    month: number,
    year: number,
    organizationId: Types.ObjectId | string | null | undefined,
    applyTsmUnmarkedAttendancePenalty: boolean,
  ): Promise<number> {
    const { penaltyFirstHalf, penaltySecondHalf } =
      await this.checkMonthHalfPenaltiesForEarnedLeave(
        userId,
        organizationId,
        month,
        year,
        applyTsmUnmarkedAttendancePenalty,
      );

    if (penaltyFirstHalf && penaltySecondHalf) {
      return 0;
    }

    if (penaltyFirstHalf || penaltySecondHalf) {
      return 1;
    }

    return 2;
  }

  @Cron(SchedulerCron.MONTHLY_FIRST_DAY_00_05, {
    timeZone: 'UTC', // 00:05 UTC on 1st of month = 05:35 IST
  })
  async handleMonthEndBillingCron() {
    this.logger.log('Running Month-End Billing Cron [UTC 00:00 = IST 05:30]');
    try {
      const result = await this.billingService.runMonthEndBillingCron();
      this.logger.log(
        `Month-End Billing: processed ${result.processed} orgs, created ${result.created} billing records`,
      );
    } catch (err) {
      this.logger.error('Month-End Billing Cron failed:', err);
    }
  }

  /**
   * Credits monthly earned leave from prior-month rules for active non-admin users in organizations
   * whose `code` is `tsm` (case-insensitive): approved LWP, or any calendar day that would be
   * "Not Marked" on the attendance report (no leave/attendance/regularization, not holiday/week-off).
   */
  @Cron(SchedulerCron.MONTHLY_FIRST_DAY_00_00, {
    timeZone: 'UTC', // Force cron to run in UTC timezone (00:00 UTC = 05:30 IST)
  })
  async creditMonthlyEarnedLeaves() {
    this.logger.log('Running Monthly Earned Leave Credit Cron (TSM) [UTC 00:00 = IST 05:30]');

    const now = new Date();

    // Current month: The month we are crediting FOR (e.g., January) - using UTC
    const currentMonth = now.getUTCMonth() + 1;
    const currentYear = now.getUTCFullYear();

    // Previous month: The month we check LWP history FROM (e.g., December) - using UTC
    const previousMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const previousMonth = previousMonthDate.getUTCMonth() + 1;
    const previousYear = previousMonthDate.getUTCFullYear();

    const activeEmpIdString = await this.masterConfigService.getFilterIdByCode(
      'active',
      'employment_status',
    );

    if (!activeEmpIdString) {
      throw new Error('Required configuration "active" not found');
    }

    const ativeEmpStatusId = new Types.ObjectId(activeEmpIdString);

    const tsmOrgIds = await this.findOrganizationIdsByOrgCode(ORG_CODE_TSM_EARNED_LEAVE);
    if (tsmOrgIds.length === 0) {
      this.logger.warn(
        `Monthly earned leave (TSM): no organization with code "${ORG_CODE_TSM_EARNED_LEAVE}" (case-insensitive). Skipping.`,
      );
      return;
    }

    this.logger.log(
      `[UTC][TSM] Crediting leaves for ${currentYear}-${currentMonth.toString().padStart(2, '0')} based on ${previousYear}-${previousMonth.toString().padStart(2, '0')} LWP history`,
    );

    const users = await this.userModel
      .find({
        status: ativeEmpStatusId,
        role: { $ne: UserRole.ADMIN },
        organizationId: { $in: tsmOrgIds },
      })
      .select('_id')
      .exec();

    await this.creditLeavesForUsers(
      users.map((u) => u?._id?.toString()).filter((id): id is string => !!id),
      currentMonth,
      currentYear,
      previousMonth,
      previousYear,
    );
  }

  /**
   * Credits monthly earned leave for active non-admin users in organizations whose `code` is `tmr`
   * (case-insensitive): alternating 1 / 2 days — Jan 1, Feb 2, Mar 1, Apr 2, … (3 days every two months).
   */
  @Cron(SchedulerCron.MONTHLY_FIRST_DAY_00_00, {
    timeZone: 'UTC',
  })
  async creditMonthlyEarnedLeavesTmr() {
    this.logger.log('Running Monthly Earned Leave Credit Cron (TMR) [UTC 00:00 = IST 05:30]');

    const now = new Date();
    const currentMonth = now.getUTCMonth() + 1;
    const currentYear = now.getUTCFullYear();

    const activeEmpIdString = await this.masterConfigService.getFilterIdByCode(
      'active',
      'employment_status',
    );

    if (!activeEmpIdString) {
      throw new Error('Required configuration "active" not found');
    }

    const ativeEmpStatusId = new Types.ObjectId(activeEmpIdString);

    const tmrOrgIds = await this.findOrganizationIdsByOrgCode(ORG_CODE_TMR_EARNED_LEAVE);
    if (tmrOrgIds.length === 0) {
      this.logger.warn(
        `Monthly earned leave (TMR): no organization with code "${ORG_CODE_TMR_EARNED_LEAVE}" (case-insensitive). Skipping.`,
      );
      return;
    }

    const tmrCreditPreview = currentMonth % 2 === 1 ? 1 : 2;
    this.logger.log(
      `[UTC][TMR] Crediting ${tmrCreditPreview} earned day(s) for ${currentYear}-${currentMonth.toString().padStart(2, '0')} (odd month=1, even month=2)`,
    );

    const users = await this.userModel
      .find({
        status: ativeEmpStatusId,
        role: { $ne: UserRole.ADMIN },
        organizationId: { $in: tmrOrgIds },
      })
      .select('_id')
      .exec();

    await this.creditTmrLeavesForUsers(
      users.map((u) => u?._id?.toString()).filter((id): id is string => !!id),
      currentMonth,
      currentYear,
    );
  }

  /**
   * Resolves organization document ids whose `code` equals the given value (case-insensitive).
   */
  private async findOrganizationIdsByOrgCode(orgCode: string): Promise<Types.ObjectId[]> {
    const escaped = orgCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const docs = await this.organizationModel
      .find({
        code: { $regex: new RegExp(`^${escaped}$`, 'i') },
        deletedAt: null,
      })
      .select('_id')
      .lean()
      .exec();
    return docs.map((d) => d._id as Types.ObjectId);
  }

  /**
   * TMR policy: on the 1st of each month, credit 1 earned day in odd months (Jan, Mar, …) and 2 in even months
   * (Feb, Apr, …) — three days per two consecutive months.
   */
  private async creditTmrLeavesForUsers(
    userIds: string[],
    currentMonth: number,
    currentYear: number,
  ) {
    const credit = currentMonth % 2 === 1 ? 1 : 2;
    const activeEmpIdString = await this.masterConfigService.getFilterIdByCode(
      'active',
      'employment_status',
    );

    if (!activeEmpIdString) {
      throw new Error('Required configuration "active" not found');
    }

    const ativeEmpStatusId = new Types.ObjectId(activeEmpIdString);

    const users = await this.userModel
      .find({
        _id: { $in: userIds.map((id) => new Types.ObjectId(id)) },
        status: ativeEmpStatusId,
      })
      .select('_id')
      .exec();

    const EarnedLeaveTypeId = await this.masterConfigService.getFilterIdByCode(
      'earned',
      'leave_type',
    );

    if (!EarnedLeaveTypeId) {
      throw new Error('Required configuration "Earned Leave" not found');
    }

    const reason = `TMR — month ${currentMonth} (${currentMonth % 2 === 1 ? 'odd' : 'even'}): ${credit} earned leave day(s)`;

    const results = {
      processed: 0,
      credited: 0,
      skipped: 0,
      details: [] as Array<{
        userId: string;
        credit: number;
        reason: string;
      }>,
    };

    for (const user of users) {
      results.processed++;

      const userObjectId = user._id as Types.ObjectId;

      const existing = await this.leaveTransactionModel
        .findOne({
          userId: userObjectId,
          leaveType: new Types.ObjectId(EarnedLeaveTypeId),
          month: currentMonth,
          year: currentYear,
        })
        .exec();

      if (existing) {
        results.skipped++;
        results.details.push({
          userId: userObjectId.toString(),
          credit: existing.days,
          reason: 'Already credited for this month',
        });
        continue;
      }

      await this.leaveRepository.createTransaction(
        {
          userId: userObjectId,
          leaveType: new Types.ObjectId(EarnedLeaveTypeId),
          days: credit,
          reason,
          month: currentMonth,
          year: currentYear,
          creditedOn: new Date(),
        },
        LeaveTransactionType.CREDIT,
      );

      results.credited++;
      results.details.push({
        userId: userObjectId.toString(),
        credit,
        reason: `Credited ${credit} earned leaves (TMR)`,
      });
    }

    this.logger.log(`[TMR] Processed leave credits. Total credited: ${results.credited}`);
    return results;
  }

  /**
   * Credit leaves for specific users (for testing purposes)
   * @param userIds Array of user IDs to credit leaves for
   */
  async creditLeavesForSpecificUsers(userIds: string[]) {
    this.logger.log(`[TEST] Crediting leaves for ${userIds.length} specific user(s)`);

    const now = new Date();

    // Current month: The month we are crediting FOR - using UTC
    const currentMonth = now.getUTCMonth() + 1;
    const currentYear = now.getUTCFullYear();

    // Previous month: The month we check LWP history FROM - using UTC
    const previousMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const previousMonth = previousMonthDate.getUTCMonth() + 1;
    const previousYear = previousMonthDate.getUTCFullYear();

    this.logger.log(
      `[TEST][UTC] Crediting leaves for ${currentYear}-${currentMonth.toString().padStart(2, '0')} based on ${previousYear}-${previousMonth.toString().padStart(2, '0')} LWP history`,
    );

    const result = await this.creditLeavesForUsers(
      userIds,
      currentMonth,
      currentYear,
      previousMonth,
      previousYear,
    );

    return result;
  }

  /**
   * Core logic to credit leaves for given user IDs
   * This is used by both the cron job and the test endpoint
   */
  private async creditLeavesForUsers(
    userIds: string[],
    currentMonth: number,
    currentYear: number,
    previousMonth: number,
    previousYear: number,
  ) {
    const activeEmpIdString = await this.masterConfigService.getFilterIdByCode(
      'active',
      'employment_status',
    );

    if (!activeEmpIdString) {
      throw new Error('Required configuration "active" not found');
    }

    const ativeEmpStatusId = new Types.ObjectId(activeEmpIdString);

    const users = await this.userModel
      .aggregate([
        {
          $match: {
            _id: { $in: userIds.map((id) => new Types.ObjectId(id)) },
            status: ativeEmpStatusId,
          },
        },
        {
          $lookup: {
            from: 'employment_info_v2',
            localField: '_id',
            foreignField: 'userId',
            as: 'employmentInfo',
          },
        },
        {
          $unwind: {
            path: '$employmentInfo',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $project: {
            _id: 1,
            employmentType: '$employmentInfo.employmentType',
            organizationId: 1,
          },
        },
      ])
      .exec();

    const InternEmpTypeId = await this.masterConfigService.getFilterIdByCode(
      'intern',
      'employment_type',
    );

    if (!InternEmpTypeId) {
      throw new Error('Required configuration "Intern" not found');
    }

    const PermanentEmpTypeId = await this.masterConfigService.getFilterIdByCode(
      'permanent',
      'employment_type',
    );

    if (!PermanentEmpTypeId) {
      throw new Error('Required configuration "Permanent" not found');
    }

    const EarnedLeaveTypeId = await this.masterConfigService.getFilterIdByCode(
      'earned',
      'leave_type',
    );

    if (!EarnedLeaveTypeId) {
      throw new Error('Required configuration "Earned Leave" not found');
    }

    const tsmOrgIds = await this.findOrganizationIdsByOrgCode(ORG_CODE_TSM_EARNED_LEAVE);
    const tsmOrgIdSet = new Set(tsmOrgIds.map((id) => id.toString()));

    const results = {
      processed: 0,
      credited: 0,
      skipped: 0,
      details: [] as Array<{
        userId: string;
        credit: number;
        reason: string;
      }>,
    };

    for (const user of users) {
      results.processed++;

      let credit = 0;
      let reason = '';

      const orgId = user.organizationId as Types.ObjectId | null | undefined;
      const applyTsmUnmarked = !!orgId && tsmOrgIdSet.has(orgId.toString());

      if (user?.employmentType?.toString() === PermanentEmpTypeId?.toString()) {
        credit = await this.calculatePermanentCredit(
          user._id.toString(),
          previousMonth,
          previousYear,
          orgId,
          applyTsmUnmarked,
        );
        reason = applyTsmUnmarked
          ? `Permanent employee - calculated ${credit} credits (TSM: LWP + unmarked working days)`
          : `Permanent employee - calculated ${credit} credits (LWP)`;
      } else if (user?.employmentType?.toString() === InternEmpTypeId?.toString()) {
        credit = await this.calculateInternCredit(
          user._id.toString(),
          previousMonth,
          previousYear,
          orgId,
          applyTsmUnmarked,
        );
        reason = applyTsmUnmarked
          ? `Intern - calculated ${credit} credits (TSM: LWP + unmarked working days)`
          : `Intern - calculated ${credit} credits (LWP)`;
      }

      if (credit <= 0) {
        results.skipped++;
        results.details.push({
          userId: user._id.toString(),
          credit: 0,
          reason: `Skipped - ${reason}`,
        });
        continue;
      }

      // Check if credit already exists FOR THE CURRENT MONTH
      const existing = await this.leaveTransactionModel
        .findOne({
          userId: user._id,
          leaveType: new Types.ObjectId(EarnedLeaveTypeId),
          month: currentMonth,
          year: currentYear,
        })
        .exec();

      if (existing) {
        results.skipped++;
        results.details.push({
          userId: user._id.toString(),
          credit: existing.days,
          reason: 'Already credited for this month',
        });
        continue;
      }

      await this.leaveRepository.createTransaction(
        {
          userId: user._id as Types.ObjectId,
          leaveType: new Types.ObjectId(EarnedLeaveTypeId),
          days: credit,
          reason: reason,
          month: currentMonth,
          year: currentYear,
          creditedOn: new Date(),
        },
        LeaveTransactionType.CREDIT,
      );

      results.credited++;
      results.details.push({
        userId: user._id.toString(),
        credit,
        reason: `Credited ${credit} earned leaves`,
      });
    }

    this.logger.log(`Processed leave credits. Total credited: ${results.credited}`);
    return results;
  }
}
