import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingRepositoryV2 } from './billing.repository.v2';
import {
  BillingCurrentMonthResponseDtoV2,
  BillingCurrentResponseDtoV2,
  BillingHistoryResponseDtoV2,
} from './dto';
import { BillingStatus } from './enums/billing-status.enum';
import { MIN_LICENSES_PER_PLAN, SUBSCRIPTION_PLAN_CONFIG, SubscriptionPlanType } from './enums';
import { OrganizationRepositoryV2 } from '../organization/organization.repository.v2';
// Audit log (v2) temporarily disabled — re-enable imports + constructor + createLog below
// import { AuditLogServiceV2 } from '../audit-log/audit-log.service.v2';
// import { AuditEntity } from '../audit-log/enums/audit-entity.enum';
// import { AuditAction } from '../audit-log/enums/audit-action.enum';
import { Types } from 'mongoose';

@Injectable()
export class BillingServiceV2 {
  constructor(
    private readonly billingRepository: BillingRepositoryV2,
    private readonly organizationRepository: OrganizationRepositoryV2,
    // private readonly auditLogService: AuditLogServiceV2,
  ) {}

  /**
   * Current month billing preview: projected **full calendar month** total in UTC.
   * Uses subscription history segments; each segment is prorated by its days in the month
   */
  async getCurrentMonthPreview(organizationId: string): Promise<BillingCurrentMonthResponseDtoV2> {
    const { costPerDeveloper, userLimit } =
      await this.getOrganizationCurrentBillingRates(organizationId);

    const now = new Date();
    const billingMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const monthEnd = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999),
    );
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const existing = await this.billingRepository.findBillingRecordByOrgAndMonth(
      organizationId,
      billingMonth,
    );

    if (existing) {
      return {
        billingMonth: this.formatBillingMonth(existing.billingMonth),
        totalAmount: existing.totalAmount,
        status: existing.status,
        paidAt: existing.paidAt?.toISOString() ?? null,
        isPreview: false,
        costPerDeveloper,
        userLimit,
      };
    }

    const historyRecords = await this.billingRepository.getSubscriptionHistoryForMonth(
      organizationId,
      monthStart,
      monthEnd,
    );

    if (historyRecords.length === 0) {
      return {
        billingMonth: this.formatBillingMonth(billingMonth),
        totalAmount: 0,
        status: BillingStatus.PENDING,
        isPreview: true,
        costPerDeveloper,
        userLimit,
      };
    }

    const normalized = historyRecords.map((r) => ({
      startDate: new Date(r.startDate),
      endDate: r.endDate ? new Date(r.endDate) : null,
      planType: r.planType as SubscriptionPlanType,
      userLimit: r.userLimit,
      costPerDeveloperPerMonth: r.costPerDeveloperPerMonth,
    }));

    const { totalAmount } = this.billingRepository.computeProratedAmount(billingMonth, normalized);

    return {
      billingMonth: this.formatBillingMonth(billingMonth),
      totalAmount,
      status: BillingStatus.PENDING,
      isPreview: true,
      costPerDeveloper,
      userLimit,
    };
  }

  async getBillingRecord(
    id: string,
    organizationId: string | null,
  ): Promise<BillingCurrentResponseDtoV2> {
    const record = await this.billingRepository.findBillingRecordById(id);
    if (!record) {
      throw new NotFoundException('Billing record not found');
    }

    const recordOrgId = (record.organizationId as Types.ObjectId).toString();
    if (organizationId && recordOrgId !== organizationId) {
      throw new NotFoundException('Billing record not found');
    }

    return {
      billingMonth: this.formatBillingMonth(record.billingMonth),
      totalAmount: record.totalAmount,
      status: record.status,
      paidAt: record.paidAt?.toISOString() ?? null,
      breakdown: record.breakdown.map((b) => ({
        periodStart: new Date(b.periodStart).toISOString(),
        periodEnd: new Date(b.periodEnd).toISOString(),
        planType: b.planType,
        daysActive: b.daysActive,
        totalDaysInMonth: b.totalDaysInMonth,
        userLimit: b.userLimit,
        costPerDeveloper: b.costPerDeveloper,
        amount: b.amount,
      })),
      isPreview: false,
    };
  }

  async getBillingHistory(
    organizationId: string,
    page: number = 1,
    limit: number = 10,
    filters?: {
      status?: BillingStatus;
      year?: number;
      month?: number;
    },
  ): Promise<BillingHistoryResponseDtoV2> {
    if (
      (filters?.year !== undefined && filters?.month === undefined) ||
      (filters?.month !== undefined && filters?.year === undefined)
    ) {
      throw new BadRequestException(
        'Both year and month are required when filtering by billing month',
      );
    }

    let billingMonth: Date | undefined;
    if (filters?.year !== undefined && filters?.month !== undefined) {
      billingMonth = new Date(Date.UTC(filters.year, filters.month - 1, 1));
    }

    const { data, total } = await this.billingRepository.findBillingRecordsByOrg(
      organizationId,
      page,
      limit,
      {
        status: filters?.status,
        billingMonth,
      },
    );

    return {
      data: data.map((r) => ({
        id: (r._id as Types.ObjectId).toString(),
        billingMonth: this.formatBillingMonth(r.billingMonth),
        totalAmount: r.totalAmount,
        status: r.status,
        paidAt: r.paidAt?.toISOString() ?? null,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async markAsPaid(
    billingRecordId: string,
    paymentProofUrls: string[],
    //userId: string,
    organizationId: string | null,
  ): Promise<BillingCurrentResponseDtoV2> {
    const record = await this.billingRepository.findBillingRecordById(billingRecordId);
    if (!record) {
      throw new NotFoundException('Billing record not found');
    }

    const recordOrgId = (record.organizationId as Types.ObjectId).toString();
    if (organizationId && recordOrgId !== organizationId) {
      throw new NotFoundException('Billing record not found');
    }

    if (record.status === BillingStatus.PAID) {
      throw new BadRequestException('Billing record is already marked as paid');
    }

    const now = new Date();
    const updated = await this.billingRepository.markBillingRecordPaid(
      billingRecordId,
      paymentProofUrls,
      now,
    );

    if (!updated) throw new NotFoundException('Billing record not found after update');

    // await this.auditLogService.createLog({
    //   organizationId: recordOrgId,
    //   userId,
    //   entity: AuditEntity.BILLING,
    //   action: AuditAction.UPDATE,
    //   metadata: {
    //     invoiceId: billingRecordId,
    //     withProof: paymentProofUrls.length > 0,
    //   },
    // });

    const id = (updated._id as Types.ObjectId).toString();
    return this.getBillingRecord(id, organizationId);
  }

  /**
   * Compute prorated amount and create billing record for a month.
   * Used by month-end cron.
   */
  async createBillingRecordForMonth(organizationId: string, billingMonth: Date): Promise<void> {
    const existing = await this.billingRepository.findBillingRecordByOrgAndMonth(
      organizationId,
      billingMonth,
    );
    if (existing) return;

    const year = billingMonth.getUTCFullYear();
    const month = billingMonth.getUTCMonth();
    const monthStart = new Date(Date.UTC(year, month, 1));
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const monthEnd = new Date(Date.UTC(year, month, lastDay, 23, 59, 59, 999));

    const historyRecords = await this.billingRepository.getSubscriptionHistoryForMonth(
      organizationId,
      monthStart,
      monthEnd,
    );

    if (historyRecords.length === 0) return;

    const normalized = historyRecords.map((r) => ({
      startDate: new Date(r.startDate),
      endDate: r.endDate ? new Date(r.endDate) : null,
      planType: r.planType as SubscriptionPlanType,
      userLimit: r.userLimit,
      costPerDeveloperPerMonth: r.costPerDeveloperPerMonth,
    }));

    const { totalAmount, breakdown } = this.billingRepository.computeProratedAmount(
      billingMonth,
      normalized,
    );

    await this.billingRepository.createBillingRecord(
      organizationId,
      monthStart,
      totalAmount,
      breakdown,
    );
  }

  /**
   * Run month-end cron: create billing records for all orgs for previous month.
   */
  async runMonthEndBillingCron(): Promise<{
    processed: number;
    created: number;
  }> {
    const orgIds = await this.billingRepository.getOrganizationsWithSubscriptionHistory();
    const now = new Date();
    const prevMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));

    let created = 0;
    for (const orgId of orgIds) {
      try {
        const orgIdStr = orgId.toString();
        const existing = await this.billingRepository.findBillingRecordByOrgAndMonth(
          orgIdStr,
          prevMonth,
        );
        if (!existing) {
          await this.createBillingRecordForMonth(orgIdStr, prevMonth);
          created++;
        }
      } catch {
        // Log and continue for other orgs
      }
    }

    return { processed: orgIds.length, created };
  }

  /**
   * Create a billing record for a month using the selected plan and org **purchased license** count (`userLimit`).
   * Amount = (cost per developer × total licenses) for the full calendar month (aligned with subscription history).
   */
  async createBillingRecordFromPlan(
    organizationId: string,
    year: number,
    month: number,
    planType: SubscriptionPlanType,
  ): Promise<{
    created: boolean;
    message: string;
    totalLicenses: number;
    record?: BillingCurrentResponseDtoV2;
  }> {
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    const orgData = org as { userLimit?: number | null };
    const totalLicenses = orgData.userLimit ?? 0;

    const billingMonth = new Date(Date.UTC(year, month - 1, 1));
    const now = new Date();
    const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    if (billingMonth > currentMonthStart) {
      throw new BadRequestException('Cannot create a billing record for a future month');
    }

    const existing = await this.billingRepository.findBillingRecordByOrgAndMonth(
      organizationId,
      billingMonth,
    );
    if (existing) {
      return {
        created: false,
        message: `Billing record already exists for ${year}-${String(month).padStart(2, '0')}`,
        totalLicenses,
        record: {
          billingMonth: this.formatBillingMonth(existing.billingMonth),
          totalAmount: existing.totalAmount,
          status: existing.status,
          paidAt: existing.paidAt?.toISOString() ?? null,
          breakdown: existing.breakdown.map((b) => ({
            periodStart: new Date(b.periodStart).toISOString(),
            periodEnd: new Date(b.periodEnd).toISOString(),
            planType: b.planType,
            daysActive: b.daysActive,
            totalDaysInMonth: b.totalDaysInMonth,
            userLimit: b.userLimit,
            costPerDeveloper: b.costPerDeveloper,
            amount: b.amount,
          })),
          isPreview: false,
        },
      };
    }

    if (totalLicenses < MIN_LICENSES_PER_PLAN) {
      throw new BadRequestException(
        `Billing requires at least ${MIN_LICENSES_PER_PLAN} purchased licenses (organization userLimit). Current: ${totalLicenses}.`,
      );
    }

    const config = SUBSCRIPTION_PLAN_CONFIG[planType];

    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthStart = new Date(Date.UTC(year, month - 1, 1));
    const monthEnd = new Date(Date.UTC(year, month - 1, lastDay, 23, 59, 59, 999));

    const normalized = [
      {
        startDate: monthStart,
        endDate: monthEnd,
        planType,
        userLimit: totalLicenses,
        costPerDeveloperPerMonth: config.costPerDeveloperPerMonth,
      },
    ];

    const { totalAmount, breakdown } = this.billingRepository.computeProratedAmount(
      billingMonth,
      normalized,
    );

    const created = await this.billingRepository.createBillingRecord(
      organizationId,
      monthStart,
      totalAmount,
      breakdown,
    );

    return {
      created: true,
      message: `Billing record created for ${year}-${String(month).padStart(2, '0')}`,
      totalLicenses,
      record: {
        billingMonth: this.formatBillingMonth(created.billingMonth),
        totalAmount: created.totalAmount,
        status: created.status,
        paidAt: created.paidAt?.toISOString() ?? null,
        breakdown: created.breakdown.map((b) => ({
          periodStart: new Date(b.periodStart).toISOString(),
          periodEnd: new Date(b.periodEnd).toISOString(),
          planType: b.planType,
          daysActive: b.daysActive,
          totalDaysInMonth: b.totalDaysInMonth,
          userLimit: b.userLimit,
          costPerDeveloper: b.costPerDeveloper,
          amount: b.amount,
        })),
        isPreview: false,
      },
    };
  }

  /** Current org plan rate and purchased license seats (userLimit). */
  private async getOrganizationCurrentBillingRates(organizationId: string): Promise<{
    costPerDeveloper: number;
    userLimit: number;
  }> {
    const org = await this.organizationRepository.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
    const orgData = org as {
      userLimit?: number | null;
      subscriptionPlan?: SubscriptionPlanType;
    };
    const userLimit = orgData.userLimit ?? 0;
    const planType = orgData.subscriptionPlan ?? SubscriptionPlanType.STARTER;
    const planConfig =
      SUBSCRIPTION_PLAN_CONFIG[planType] ?? SUBSCRIPTION_PLAN_CONFIG[SubscriptionPlanType.STARTER];
    const costPerDeveloper = planConfig.costPerDeveloperPerMonth;
    return { costPerDeveloper, userLimit };
  }

  private formatBillingMonth(d: Date): string {
    const date = new Date(d);
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
  }
}
