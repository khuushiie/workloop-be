import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { BillingRecordDocumentV2, BillingRecordV2 } from './schemas/billing-record.schema.v2';
import {
  SubscriptionHistoryDocumentV2,
  SubscriptionHistoryV2,
} from './schemas/subscription-history.schema.v2';
import { SUBSCRIPTION_PLAN_CONFIG, SubscriptionPlanType } from './enums';
import { BillingBreakdownItemV2 } from './schemas/billing-breakdown.embedded.schema.v2';
import { BillingStatus } from './enums/billing-status.enum';

export interface ProratedResult {
  totalAmount: number;
  breakdown: BillingBreakdownItemV2[];
}

/** Start of UTC calendar day (00:00:00.000Z). */
function utcStartOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** End of UTC calendar day (23:59:59.999Z). */
function utcEndOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
}

/** Inclusive count of UTC calendar days between two instants (same UTC date counts as 1 day). */
function utcInclusiveCalendarDays(from: Date, to: Date): number {
  const startMs = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const endMs = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.floor((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
}

@Injectable()
export class BillingRepositoryV2 {
  constructor(
    @InjectModel(SubscriptionHistoryV2.name)
    private readonly subscriptionHistoryModel: Model<SubscriptionHistoryDocumentV2>,
    @InjectModel(BillingRecordV2.name)
    private readonly billingRecordModel: Model<BillingRecordDocumentV2>,
  ) {}

  protected toObjectId(id: string | Types.ObjectId | undefined | null): Types.ObjectId | undefined {
    if (id === null || id === undefined) return undefined;
    if (id instanceof Types.ObjectId) return id;
    if (typeof id === 'string' && Types.ObjectId.isValid(id)) return new Types.ObjectId(id);
    return undefined;
  }

  protected toObjectIdStrict(id: string | Types.ObjectId): Types.ObjectId {
    if (id instanceof Types.ObjectId) return id;
    if (typeof id === 'string' && Types.ObjectId.isValid(id)) return new Types.ObjectId(id);
    throw new Error(`Invalid ObjectId: ${id}`);
  }

  /**
   * Get subscription history records overlapping a given month.
   * Records where startDate <= monthEnd and (endDate >= monthStart or endDate is null)
   */
  async getSubscriptionHistoryForMonth(
    organizationId: string,
    monthStart: Date,
    monthEnd: Date,
  ): Promise<SubscriptionHistoryDocumentV2[]> {
    const orgOid = this.toObjectIdStrict(organizationId);
    return this.subscriptionHistoryModel
      .find({
        organizationId: orgOid,
        startDate: { $lte: monthEnd },
        $or: [{ endDate: null }, { endDate: { $gte: monthStart } }],
      })
      .sort({ startDate: 1 })
      .lean()
      .exec() as Promise<SubscriptionHistoryDocumentV2[]>;
  }

  /**
   * Compute prorated amount for a billing month from subscription history.
   * All boundaries use UTC calendar days so totals are stable and match a full-month invoice:
   * (licenses × monthly rate) prorated by days in each segment (e.g. 15 days Starter + 15 days Growth).
   */
  computeProratedAmount(
    billingMonth: Date,
    historyRecords: Array<{
      startDate: Date;
      endDate?: Date | null;
      planType: SubscriptionPlanType;
      userLimit: number;
      costPerDeveloperPerMonth: number;
    }>,
  ): ProratedResult {
    const year = billingMonth.getUTCFullYear();
    const month = billingMonth.getUTCMonth();
    const monthStart = new Date(Date.UTC(year, month, 1));
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const monthEnd = new Date(Date.UTC(year, month, lastDay, 23, 59, 59, 999));
    const totalDaysInMonth = lastDay;

    const breakdown: BillingBreakdownItemV2[] = [];
    let totalAmount = 0;

    for (const rec of historyRecords) {
      const start = new Date(rec.startDate);
      const recStartDay = utcStartOfDay(start);
      const periodStart = recStartDay.getTime() < monthStart.getTime() ? monthStart : recStartDay;

      const recEnd = rec.endDate
        ? utcEndOfDay(new Date(rec.endDate))
        : new Date(Date.UTC(year, month, lastDay, 23, 59, 59, 999));
      const periodEnd = recEnd.getTime() > monthEnd.getTime() ? monthEnd : recEnd;

      if (periodStart.getTime() > periodEnd.getTime()) continue;

      const daysActive = utcInclusiveCalendarDays(periodStart, periodEnd);
      const monthlyCost = rec.costPerDeveloperPerMonth * rec.userLimit;
      const amount = (monthlyCost * daysActive) / totalDaysInMonth;
      totalAmount += amount;

      breakdown.push({
        periodStart,
        periodEnd,
        planType: rec.planType,
        daysActive,
        totalDaysInMonth,
        userLimit: rec.userLimit,
        costPerDeveloper: rec.costPerDeveloperPerMonth,
        amount: Math.round(amount * 100) / 100,
      });
    }

    return {
      totalAmount: Math.round(totalAmount * 100) / 100,
      breakdown,
    };
  }

  async createSubscriptionHistory(data: {
    organizationId: string;
    planType: SubscriptionPlanType;
    userLimit: number;
    startDate: Date;
    endDate?: Date | null;
    changedBy?: string | null;
    changeReason?: string | null;
  }): Promise<SubscriptionHistoryDocumentV2> {
    const config = SUBSCRIPTION_PLAN_CONFIG[data.planType];
    const doc = new this.subscriptionHistoryModel({
      organizationId: this.toObjectIdStrict(data.organizationId),
      planType: data.planType,
      userLimit: data.userLimit,
      startDate: data.startDate,
      endDate: data.endDate ?? null,
      costPerDeveloperPerMonth: config.costPerDeveloperPerMonth,
      changedBy: data.changedBy ? this.toObjectIdStrict(data.changedBy) : null,
      changeReason: data.changeReason ?? null,
    });
    return doc.save();
  }

  async closeCurrentSubscriptionAndCreate(
    organizationId: string,
    newUserLimit: number,
    planType: SubscriptionPlanType,
    changedBy: string | null,
    changeReason: string,
  ): Promise<void> {
    const now = new Date();
    const orgOid = this.toObjectIdStrict(organizationId);

    const current = await this.subscriptionHistoryModel
      .findOne({ organizationId: orgOid, endDate: null })
      .sort({ startDate: -1 })
      .exec();

    if (current) {
      await this.subscriptionHistoryModel
        .updateOne({ _id: current._id }, { $set: { endDate: now } })
        .exec();
    }

    await this.createSubscriptionHistory({
      organizationId,
      planType,
      userLimit: newUserLimit,
      startDate: now,
      endDate: null,
      changedBy,
      changeReason,
    });
  }

  async createBillingRecord(
    organizationId: string,
    billingMonth: Date,
    totalAmount: number,
    breakdown: BillingBreakdownItemV2[],
  ): Promise<BillingRecordDocumentV2> {
    const doc = new this.billingRecordModel({
      organizationId: this.toObjectIdStrict(organizationId),
      billingMonth,
      totalAmount,
      status: BillingStatus.PENDING,
      breakdown,
    });
    return doc.save();
  }

  async findBillingRecordById(id: string): Promise<BillingRecordDocumentV2 | null> {
    const oid = this.toObjectId(id);
    if (!oid) return null;
    return this.billingRecordModel.findById(oid).exec();
  }

  async findBillingRecordByOrgAndMonth(
    organizationId: string,
    billingMonth: Date,
  ): Promise<BillingRecordDocumentV2 | null> {
    const orgOid = this.toObjectIdStrict(organizationId);
    const monthStart = new Date(
      Date.UTC(billingMonth.getUTCFullYear(), billingMonth.getUTCMonth(), 1),
    );
    return this.billingRecordModel
      .findOne({ organizationId: orgOid, billingMonth: monthStart })
      .exec();
  }

  async findBillingRecordsByOrg(
    organizationId: string,
    page: number,
    limit: number,
    filters?: {
      status?: BillingStatus;
      billingMonth?: Date;
    },
  ): Promise<{ data: BillingRecordDocumentV2[]; total: number }> {
    const orgOid = this.toObjectIdStrict(organizationId);
    const skip = (page - 1) * limit;

    const query: FilterQuery<BillingRecordDocumentV2> = {
      organizationId: orgOid,
    };
    if (filters?.status !== undefined) {
      query.status = filters.status;
    }
    if (filters?.billingMonth !== undefined) {
      const monthStart = new Date(
        Date.UTC(filters.billingMonth.getUTCFullYear(), filters.billingMonth.getUTCMonth(), 1),
      );
      query.billingMonth = monthStart;
    }

    const [data, total] = await Promise.all([
      this.billingRecordModel
        .find(query)
        .sort({ billingMonth: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.billingRecordModel.countDocuments(query).exec(),
    ]);

    return { data: data as BillingRecordDocumentV2[], total };
  }

  async markBillingRecordPaid(
    id: string,
    paymentProofUrls: string[],
    paidAt: Date,
  ): Promise<BillingRecordDocumentV2 | null> {
    const oid = this.toObjectIdStrict(id);
    return this.billingRecordModel
      .findOneAndUpdate(
        { _id: oid },
        {
          $set: {
            status: BillingStatus.PAID,
            paidAt,
            paymentProofUrls,
          },
        },
        { new: true },
      )
      .exec();
  }

  /**
   * Get all organizations that have subscription history (for month-end cron).
   */
  async getOrganizationsWithSubscriptionHistory(): Promise<Types.ObjectId[]> {
    const docs = await this.subscriptionHistoryModel.distinct('organizationId').exec();
    return docs as Types.ObjectId[];
  }
}
