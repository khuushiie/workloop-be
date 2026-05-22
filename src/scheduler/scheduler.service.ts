import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SchedulerCron } from '../common/enum/scheduler.enums';
import { TemplateMailerService } from '../email/template-mailer.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../users/schemas/user.schema';
import { LeaveService } from '../leave/leave.service';
import { LeaveCredit, LeaveCreditDocument } from '../leave/schemas/leave-credit.schema';
import { LEAVE_TYPE_EARNED, LEAVE_TYPE_LWP } from '../common/constants/leave-types';
import { UserRole } from '../common/enum/user-role.enum';
import { EmploymentType } from '../common/enum/employementType';
import { ReminderService } from '../reminder/reminder.service';
import { LeaveRequest, LeaveRequestDocument } from '../leave/schemas/leave-request.schema';
import { WorkflowStatusCode } from '../common/enum/workflow.enum';
import { FeatureFlag, FeatureFlagDocument } from 'src/kpi/schemas/feature-flag.schema';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly templateMailerService: TemplateMailerService,
    private readonly reminderService: ReminderService,
    private readonly leaveService: LeaveService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(LeaveCredit.name) private readonly leaveCreditModel: Model<LeaveCreditDocument>,
    @InjectModel(LeaveRequest.name) private readonly leaveRequestModel: Model<LeaveRequestDocument>,
    @InjectModel(FeatureFlag.name) private readonly featureFlagModel: Model<FeatureFlagDocument>,
  ) {}

  // Runs every day at 10:30 AM IST
  @Cron(SchedulerCron.EVERY_DAY_10_30_AM, {
    timeZone: 'Asia/Kolkata'  // Runs at 10:30 IST (05:00 UTC)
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
    timeZone: 'Asia/Kolkata'  // Runs at 10:30 IST (05:00 UTC)
  })
  async handleMonthlyManagerReportCron() {
    this.logger.log('Running Monthly Timesheet Reminder Email Cron [IST 10:30 = UTC 05:00]');
    await this.reminderService.sendMonthlyTimesheetReminders();
    
    this.logger.log('Running Monthly AR Reminder Email Cron [IST 10:30 = UTC 05:00]');
    await this.reminderService.sendMonthlyARReminders();
  }


  /**
   * Helper method to check LWP in each half of the month
   * Returns an object indicating if LWP was taken in first and second half
   * All date calculations are done in UTC
   */
  private async checkLWPInMonthHalves(userId: string, month: number, year: number): Promise<{ lwpInFirstHalf: boolean; lwpInSecondHalf: boolean }> {
    // Calculate days in month using UTC
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const midPoint = 15;
    
    // Date ranges for first and second half of the month - using UTC
    const firstHalfStart = new Date(Date.UTC(year, month - 1, 1)).toISOString().split('T')[0];
    const firstHalfEnd = new Date(Date.UTC(year, month - 1, midPoint)).toISOString().split('T')[0];
    const secondHalfStart = new Date(Date.UTC(year, month - 1, midPoint + 1)).toISOString().split('T')[0];
    const secondHalfEnd = new Date(Date.UTC(year, month - 1, daysInMonth)).toISOString().split('T')[0];

    // Check for approved or approved_admin LWP that overlaps with first half (days 1-15)
    const lwpFirstHalf = await this.leaveRequestModel.findOne({
      userId,
      leaveType: LEAVE_TYPE_LWP,
      status: { $in: [WorkflowStatusCode.APPROVED, WorkflowStatusCode.APPROVED_ADMIN] },
      startDate: { $lte: firstHalfEnd },
      endDate: { $gte: firstHalfStart },
    }).exec();

    // Check for approved or approved_admin LWP that overlaps with second half (days 16-end)
    const lwpSecondHalf = await this.leaveRequestModel.findOne({
      userId,
      leaveType: LEAVE_TYPE_LWP,
      status: { $in: [WorkflowStatusCode.APPROVED, WorkflowStatusCode.APPROVED_ADMIN] },
      startDate: { $lte: secondHalfEnd },
      endDate: { $gte: secondHalfStart },
    }).exec();

    console.log('lwpFirstHalf', lwpFirstHalf);
    console.log('lwpSecondHalf', lwpSecondHalf);

    return {
      lwpInFirstHalf: !!lwpFirstHalf,
      lwpInSecondHalf: !!lwpSecondHalf,
    };
  }

  /**
   * Helper method to calculate intern credit based on LWP taken in each half of the month
   * - First 15 days: If NO LWP taken → 0.5 credit, else 0
   * - Next 15/16 days: If NO LWP taken → 0.5 credit, else 0
   */
  private async calculateInternCredit(userId: string, month: number, year: number): Promise<number> {
    const { lwpInFirstHalf, lwpInSecondHalf } = await this.checkLWPInMonthHalves(userId, month, year);

    let credit = 0;
    
    // First half: If NO LWP, add 0.5
    if (!lwpInFirstHalf) {
      credit += 0.5;
    }
    
    // Second half: If NO LWP, add 0.5
    if (!lwpInSecondHalf) {
      credit += 0.5;
    }

    return credit;
  }

  /**
   * Helper method to calculate permanent employee credit based on LWP taken in each half of the month
   * - No LWP in either half → 2 credits
   * - LWP in first half only → 1 credit
   * - LWP in second half only → 1 credit
   * - LWP in both halves → 0 credits
   */
  private async calculatePermanentCredit(userId: string, month: number, year: number): Promise<number> {
    const { lwpInFirstHalf, lwpInSecondHalf } = await this.checkLWPInMonthHalves(userId, month, year);

    // If LWP in both halves, no credit
    if (lwpInFirstHalf && lwpInSecondHalf) {
      return 0;
    }
    
    // If LWP in only one half, give 1 credit
    if (lwpInFirstHalf || lwpInSecondHalf) {
      return 1;
    }

    
    // No LWP in either half, give full 2 credits
    return 2;
  }

  @Cron(SchedulerCron.MONTHLY_FIRST_DAY_00_00, {
    timeZone: 'UTC'  // Force cron to run in UTC timezone (00:00 UTC = 05:30 IST)
  })
  async creditMonthlyEarnedLeaves() {
    // const isCronEnabled = await .isEnabled('monthly-earned-leave-credit');
    
    const isAutoCreditEnabled = await this.isAutoCreditLeavesEnabled();
    if (!isAutoCreditEnabled) {
      this.logger.log('Monthly Earned Leave Credit Cron skipped - autoCreditLeaves feature flag is disabled');
      return;
    }
    
    this.logger.log('Running Monthly Earned Leave Credit Cron [UTC 00:00 = IST 05:30]');

    const now = new Date();
    const creditedOn = now.toISOString();
    
    // Current month: The month we are crediting FOR (e.g., January) - using UTC
    const currentMonth = now.getUTCMonth() + 1;
    const currentYear = now.getUTCFullYear();
    
    // Previous month: The month we check LWP history FROM (e.g., December) - using UTC
    const previousMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const previousMonth = previousMonthDate.getUTCMonth() + 1;
    const previousYear = previousMonthDate.getUTCFullYear();
    
    this.logger.log(`[UTC] Crediting leaves for ${currentYear}-${currentMonth.toString().padStart(2, '0')} based on ${previousYear}-${previousMonth.toString().padStart(2, '0')} LWP history`);

    const users = await this.userModel
      .find({ status: 'active', role: { $ne: UserRole.ADMIN }, isSuperAdmin: false})
      .select('_id username employmentType role')
      .exec();

    await this.creditLeavesForUsers(
      users.map(u => u?._id?.toString()),
      currentMonth,
      currentYear,
      previousMonth,
      previousYear,
      creditedOn
    );
  }

  /**
   * Credit leaves for specific users (for testing purposes)
   * @param userIds Array of user IDs to credit leaves for
   */
  async creditLeavesForSpecificUsers(userIds: string[]) {
    this.logger.log(`[TEST] Crediting leaves for ${userIds.length} specific user(s)`);

    const now = new Date();
    const creditedOn = now.toISOString();
    
    // Current month: The month we are crediting FOR - using UTC
    const currentMonth = now.getUTCMonth() + 1;
    const currentYear = now.getUTCFullYear();
    
    // Previous month: The month we check LWP history FROM - using UTC
    const previousMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const previousMonth = previousMonthDate.getUTCMonth() + 1;
    const previousYear = previousMonthDate.getUTCFullYear();
    
    this.logger.log(`[TEST][UTC] Crediting leaves for ${currentYear}-${currentMonth.toString().padStart(2, '0')} based on ${previousYear}-${previousMonth.toString().padStart(2, '0')} LWP history`);

    const result = await this.creditLeavesForUsers(
      userIds,
      currentMonth,
      currentYear,
      previousMonth,
      previousYear,
      creditedOn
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
    creditedOn: string
  ) {
    const users = await this.userModel
      .find({ 
        _id: { $in: userIds.map(id => new Types.ObjectId(id)) },
        status: 'active'
      })
      .select('_id firstName lastName employmentType role')
      .exec();

    const creditsToCreate = [] as Array<{
      userId: Types.ObjectId;
      userName: string;
      leaveType: string;
      credited: number;
      creditedOn: string;
      month: number;
      year: number;
    }>;

    const results = {
      processed: 0,
      credited: 0,
      skipped: 0,
      details: [] as Array<{
        userId: string;
        username: string;
        credit: number;
        reason: string;
      }>
    };

    for (const user of users) {
      results.processed++;
      const employmentType = (user as any).employmentType as string | undefined;
      const firstName = (user as any).firstName || '';
      const lastName = (user as any)?.lastName || '';
      const username = (firstName + (lastName ? ' ' + lastName : '')).trim() || 'Unknown';

      let credit = 0;
      let reason = '';

      if (employmentType.toLowerCase() === EmploymentType.PERMANENT.toLowerCase()) {
        credit = await this.calculatePermanentCredit(user._id.toString(), previousMonth, previousYear);
        reason = `Permanent employee - calculated ${credit} credits`;
      } else if (employmentType.toLowerCase() === EmploymentType.INTERNSHIP.toLowerCase()  || employmentType.toLowerCase() === EmploymentType.INTERN.toLowerCase()) {
        credit = await this.calculateInternCredit(user._id.toString(), previousMonth, previousYear);
        reason = `Intern - calculated ${credit} credits`;
      } 

      if (credit <= 0) {
        results.skipped++;
        results.details.push({
          userId: user._id.toString(),
          username,
          credit: 0,
          reason: `Skipped - ${reason}`
        });
        continue;
      }

      // Check if credit already exists FOR THE CURRENT MONTH
      const existing = await this.leaveCreditModel.findOne({
        userId: user._id,
        leaveType: LEAVE_TYPE_EARNED,
        month: currentMonth,
        year: currentYear,
      }).exec();

      if (existing) {
        results.skipped++;
        results.details.push({
          userId: user._id.toString(),
          username,
          credit: existing.credited,
          reason: 'Already credited for this month'
        });
        continue;
      }

      creditsToCreate.push({
        userId: user._id as Types.ObjectId,
        userName: username,
        leaveType: LEAVE_TYPE_EARNED,
        credited: credit,
        creditedOn,
        month: currentMonth,
        year: currentYear,
      });

      results.credited++;
      results.details.push({
        userId: user._id.toString(),
        username,
        credit,
        reason: `Credited ${credit} earned leaves`
      });
    }

    if (creditsToCreate.length > 0) {
      await this.leaveService.bulkCreateLeaveCredits(creditsToCreate as any);
      this.logger.log(`Credited earned leaves for ${creditsToCreate.length} users`);
    } else {
      this.logger.log('No earned leave credits to create');
    }

    return results;
  }

    /**
   * Check if the autoCreditLeaves feature flag is enabled
   * @private
   */
    private async isAutoCreditLeavesEnabled(): Promise<boolean> {
      try {
        const flag = await this.featureFlagModel
          .findOne({ key: "autoCreditLeaves" })
          .exec();
        return flag?.enabled ?? false;
      } catch (error) {
        this.logger.error(
          "Failed to determine autoCreditLeaves feature flag status:",
          error,
        );
        // Default to false if there's an error checking the flag
        return false;
      }
    }
}
