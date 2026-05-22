import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { SchedulerServiceV2 } from '../../../src/v2/scheduler/scheduler.service.v2';
import { UserV2 } from '../../../src/v2/users/schemas/user.schema.v2';
import { OrganizationV2 } from '../../../src/v2/organization/schemas/organization.schema.v2';
import { LeaveTransactionV2 } from '../../../src/v2/leave/schemas/leave-transaction.schema.v2';
import { LeaveRequestV2 } from '../../../src/v2/leave/schemas/leave-request.schema.v2';
import { LeaveRepositoryV2 } from '../../../src/v2/leave/leave.repository.v2';
import { TemplateMailerServiceV2 } from '../../../src/v2/email/template-mailer.service.v2';
import { ReminderServiceV2 } from '../../../src/v2/reminder/reminder.service.v2';
import { MasterConfigServiceV2 } from '../../../src/v2/master-config';
import { BillingServiceV2 } from '../../../src/v2/billing/billing.service.v2';
import { AttendanceRepositoryV2 } from '../../../src/v2/attendance/attendance.repository.v2';
import { RegularizationRepositoryV2 } from '../../../src/v2/attendance/regularization.repository.v2';
import { HolidayRepositoryV2 } from '../../../src/v2/holiday/holiday.repository.v2';
import { OrganizationRepositoryV2 } from '../../../src/v2/organization/organization.repository.v2';
import { LeaveTransactionType } from '../../../src/v2/leave';

/**
 * Builds a leaveRequestModel.findOne mock that distinguishes first-half vs second-half LWP queries
 * (matches SchedulerServiceV2.checkMonthHalfPenaltiesForEarnedLeave date filters).
 */
function createLwpFindOneMock(
  month: number,
  year: number,
  firstHalfDoc: unknown,
  secondHalfDoc: unknown,
) {
  const midPoint = 15;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstHalfStart = new Date(Date.UTC(year, month - 1, 1)).toISOString().split('T')[0];
  const firstHalfEnd = new Date(Date.UTC(year, month - 1, midPoint)).toISOString().split('T')[0];
  const secondHalfStart = new Date(Date.UTC(year, month - 1, midPoint + 1))
    .toISOString()
    .split('T')[0];
  const secondHalfEnd = new Date(Date.UTC(year, month - 1, daysInMonth)).toISOString().split('T')[0];

  return jest.fn().mockImplementation((filter: { endDate?: { $gte?: string } }) => ({
    exec: () => {
      const gte = filter.endDate?.$gte;
      if (gte === firstHalfStart) {
        return Promise.resolve(firstHalfDoc);
      }
      if (gte === secondHalfStart) {
        return Promise.resolve(secondHalfDoc);
      }
      // Fallback: distinguish by startDate upper bound if needed
      const lte = (filter as { startDate?: { $lte?: string } }).startDate?.$lte;
      if (lte === firstHalfEnd) return Promise.resolve(firstHalfDoc);
      if (lte === secondHalfEnd) return Promise.resolve(secondHalfDoc);
      return Promise.resolve(null);
    },
  }));
}

describe('SchedulerServiceV2 — TSM / TMR earned-leave cron rules', () => {
  let service: SchedulerServiceV2;
  let leaveRequestModel: { findOne: jest.Mock };
  let masterConfigService: jest.Mocked<Pick<MasterConfigServiceV2, 'getFilterIdByCode'>>;
  let leaveRepository: jest.Mocked<Pick<LeaveRepositoryV2, 'createTransaction'>>;
  let leaveTransactionModel: { findOne: jest.Mock };
  let userModel: { find: jest.Mock };

  const lwpTypeId = new Types.ObjectId().toString();
  const activeStatusId = new Types.ObjectId().toString();
  const earnedLeaveTypeId = new Types.ObjectId().toString();

  beforeEach(async () => {
    leaveRequestModel = { findOne: jest.fn() };
    leaveTransactionModel = {
      findOne: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    };
    userModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      }),
    };

    masterConfigService = {
      getFilterIdByCode: jest.fn().mockImplementation((code: string) => {
        if (code === 'lwp') return Promise.resolve(lwpTypeId);
        if (code === 'active') return Promise.resolve(activeStatusId);
        if (code === 'earned') return Promise.resolve(earnedLeaveTypeId);
        return Promise.resolve(null);
      }),
    } as any;

    leaveRepository = {
      createTransaction: jest.fn().mockResolvedValue(undefined),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SchedulerServiceV2,
        { provide: getModelToken(UserV2.name), useValue: userModel },
        { provide: getModelToken(OrganizationV2.name), useValue: { find: jest.fn() } },
        { provide: getModelToken(LeaveTransactionV2.name), useValue: leaveTransactionModel },
        { provide: getModelToken(LeaveRequestV2.name), useValue: leaveRequestModel },
        { provide: LeaveRepositoryV2, useValue: leaveRepository },
        {
          provide: TemplateMailerServiceV2,
          useValue: { sendBirthdayEmail: jest.fn(), sendWorkAnniversaryEmail: jest.fn() },
        },
        { provide: ReminderServiceV2, useValue: { sendDailyARReminders: jest.fn() } },
        { provide: MasterConfigServiceV2, useValue: masterConfigService },
        { provide: BillingServiceV2, useValue: { runMonthEndBillingCron: jest.fn() } },
        { provide: AttendanceRepositoryV2, useValue: { findAttendancesByDateRange: jest.fn() } },
        { provide: RegularizationRepositoryV2, useValue: { findRegularizations: jest.fn() } },
        { provide: HolidayRepositoryV2, useValue: { findAllHolidays: jest.fn() } },
        {
          provide: OrganizationRepositoryV2,
          useValue: { findWeekOffHistoryForRange: jest.fn(), findById: jest.fn() },
        },
      ],
    }).compile();

    service = module.get(SchedulerServiceV2);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  const svc = () => service as unknown as Record<string, (...args: unknown[]) => unknown>;

  describe('TSM — permanent employee credit (LWP only, applyTsmUnmarkedAttendancePenalty = false)', () => {
    const month = 3;
    const year = 2026;
    const userId = new Types.ObjectId().toString();
    const orgId = new Types.ObjectId();

    beforeEach(() => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, null, null);
    });

    it('returns 2 when no LWP in either half', async () => {
      const credit = await svc().calculatePermanentCredit(
        userId,
        month,
        year,
        orgId,
        false,
      );
      expect(credit).toBe(2);
    });

    it('returns 1 when LWP only in first half', async () => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, { _id: 'x' }, null);
      const credit = await svc().calculatePermanentCredit(
        userId,
        month,
        year,
        orgId,
        false,
      );
      expect(credit).toBe(1);
    });

    it('returns 1 when LWP only in second half', async () => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, null, { _id: 'y' });
      const credit = await svc().calculatePermanentCredit(
        userId,
        month,
        year,
        orgId,
        false,
      );
      expect(credit).toBe(1);
    });

    it('returns 0 when LWP in both halves', async () => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, { _id: 'a' }, { _id: 'b' });
      const credit = await svc().calculatePermanentCredit(
        userId,
        month,
        year,
        orgId,
        false,
      );
      expect(credit).toBe(0);
    });
  });

  describe('TSM — permanent employee with unmarked-days rule (applyTsmUnmarkedAttendancePenalty = true)', () => {
    const month = 4;
    const year = 2026;
    const userId = new Types.ObjectId().toString();
    const orgId = new Types.ObjectId();

    beforeEach(() => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, null, null);
    });

    it('reduces credit when not-marked flags first half (no LWP)', async () => {
      jest.spyOn(svc() as any, 'computeNotMarkedHalfFlags').mockResolvedValue({
        nmFirstHalf: true,
        nmSecondHalf: false,
      });

      const credit = await svc().calculatePermanentCredit(userId, month, year, orgId, true);
      expect(credit).toBe(1);
    });

    it('returns 2 when no LWP and no not-marked halves', async () => {
      jest.spyOn(svc() as any, 'computeNotMarkedHalfFlags').mockResolvedValue({
        nmFirstHalf: false,
        nmSecondHalf: false,
      });

      const credit = await svc().calculatePermanentCredit(userId, month, year, orgId, true);
      expect(credit).toBe(2);
    });

    it('does not call computeNotMarkedHalfFlags when TSM unmarked rule is off', async () => {
      const spy = jest.spyOn(svc() as any, 'computeNotMarkedHalfFlags').mockResolvedValue({
        nmFirstHalf: true,
        nmSecondHalf: true,
      });

      const credit = await svc().calculatePermanentCredit(userId, month, year, orgId, false);
      expect(spy).not.toHaveBeenCalled();
      expect(credit).toBe(2);
    });
  });

  describe('TSM — intern credit', () => {
    const month = 5;
    const year = 2026;
    const userId = new Types.ObjectId().toString();
    const orgId = new Types.ObjectId();

    it('returns 1 when no penalties in either half', async () => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, null, null);
      const credit = await svc().calculateInternCredit(userId, month, year, orgId, false);
      expect(credit).toBe(1);
    });

    it('returns 0.5 when penalty in first half only', async () => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, { _id: 'lwp' }, null);
      const credit = await svc().calculateInternCredit(userId, month, year, orgId, false);
      expect(credit).toBe(0.5);
    });

    it('returns 0 when both halves have penalty', async () => {
      leaveRequestModel.findOne = createLwpFindOneMock(month, year, { _id: 'a' }, { _id: 'b' });
      const credit = await svc().calculateInternCredit(userId, month, year, orgId, false);
      expect(credit).toBe(0);
    });
  });

  describe('TMR — creditTmrLeavesForUsers', () => {
    const userId = new Types.ObjectId();

    beforeEach(() => {
      userModel.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([{ _id: userId }]),
        }),
      });
    });

    it('credits 1 day in odd calendar months', async () => {
      const result = (await svc().creditTmrLeavesForUsers([userId.toString()], 7, 2026)) as {
        credited: number;
      };
      expect(result.credited).toBe(1);
      expect(leaveRepository.createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          days: 1,
          month: 7,
          year: 2026,
        }),
        LeaveTransactionType.CREDIT,
      );
    });

    it('credits 2 days in even calendar months', async () => {
      const result = (await svc().creditTmrLeavesForUsers([userId.toString()], 8, 2026)) as {
        credited: number;
      };
      expect(result.credited).toBe(1);
      expect(leaveRepository.createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          days: 2,
          month: 8,
          year: 2026,
        }),
        LeaveTransactionType.CREDIT,
      );
    });

    it('skips when a credit already exists for that month/year', async () => {
      leaveTransactionModel.findOne.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ days: 2 }),
      });

      const result = (await svc().creditTmrLeavesForUsers([userId.toString()], 6, 2026)) as {
        credited: number;
        skipped: number;
      };
      expect(result.credited).toBe(0);
      expect(result.skipped).toBe(1);
      expect(leaveRepository.createTransaction).not.toHaveBeenCalled();
    });
  });

  describe('findOrganizationIdsByOrgCode (private)', () => {
    it('matches organization code case-insensitively', async () => {
      const orgModel = {
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            lean: jest.fn().mockReturnValue({
              exec: jest.fn().mockResolvedValue([{ _id: new Types.ObjectId('507f1f77bcf86cd799439011') }]),
            }),
          }),
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          SchedulerServiceV2,
          { provide: getModelToken(UserV2.name), useValue: userModel },
          { provide: getModelToken(OrganizationV2.name), useValue: orgModel },
          { provide: getModelToken(LeaveTransactionV2.name), useValue: leaveTransactionModel },
          { provide: getModelToken(LeaveRequestV2.name), useValue: leaveRequestModel },
          { provide: LeaveRepositoryV2, useValue: leaveRepository },
          {
            provide: TemplateMailerServiceV2,
            useValue: { sendBirthdayEmail: jest.fn(), sendWorkAnniversaryEmail: jest.fn() },
          },
          { provide: ReminderServiceV2, useValue: { sendDailyARReminders: jest.fn() } },
          { provide: MasterConfigServiceV2, useValue: masterConfigService },
          { provide: BillingServiceV2, useValue: { runMonthEndBillingCron: jest.fn() } },
          { provide: AttendanceRepositoryV2, useValue: {} },
          { provide: RegularizationRepositoryV2, useValue: {} },
          { provide: HolidayRepositoryV2, useValue: {} },
          { provide: OrganizationRepositoryV2, useValue: {} },
        ],
      }).compile();

      const s = module.get(SchedulerServiceV2) as unknown as Record<string, (c: string) => Promise<unknown>>;
      const ids = await s.findOrganizationIdsByOrgCode('tsm');
      expect(ids).toHaveLength(1);
      expect(orgModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          code: { $regex: expect.any(RegExp) },
          deletedAt: null,
        }),
      );
      const regex = (orgModel.find.mock.calls[0][0] as { code: { $regex: RegExp } }).code.$regex;
      expect(regex.test('TSM')).toBe(true);
      expect(regex.test('tsm')).toBe(true);
    });
  });
});
