/**
 * Backfill billing-related organization fields and subscription history for orgs
 * created before Licenses & Billing (subscriptionPlan, userLimit, subscription_history_v2).
 *
 * Usage:
 *   npm run migrate:organization-billing-v2
 *   npm run migrate:organization-billing-v2 -- --dry-run
 */

import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  OrganizationDocumentV2,
  OrganizationV2,
  OrganizationSchemaV2,
} from '../v2/organization/schemas/organization.schema.v2';
import {
  SubscriptionHistoryDocumentV2,
  SubscriptionHistoryV2,
  SubscriptionHistorySchemaV2,
} from '../v2/billing/schemas/subscription-history.schema.v2';
import { UserDocumentV2, UserRole, UserV2, UserSchemaV2 } from '../v2/users/schemas/user.schema.v2';
import {
  MIN_LICENSES_PER_PLAN,
  SubscriptionPlanType,
  SUBSCRIPTION_PLAN_CONFIG,
} from '../v2/common/constants/subscription-plan.constants';

const PLAN_VALUES = new Set<string>(Object.values(SubscriptionPlanType));

/** Lean select shape; timestamps are not on OrganizationV2 class, so they must be declared for typing. */
interface OrganizationBillingMigrationLean {
  _id: Types.ObjectId;
  name?: string;
  subscriptionPlan?: SubscriptionPlanType;
  userLimit?: number | null;
  createdBy?: Types.ObjectId;
  createdAt?: Date;
}

function normalizePlan(value: unknown): SubscriptionPlanType {
  if (typeof value === 'string' && PLAN_VALUES.has(value)) {
    return value as SubscriptionPlanType;
  }
  return SubscriptionPlanType.STARTER;
}

function isDryRun(): boolean {
  return process.argv.includes('--dry-run');
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MongooseModule.forRoot(process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms'),
    MongooseModule.forFeature([
      { name: OrganizationV2.name, schema: OrganizationSchemaV2 },
      { name: SubscriptionHistoryV2.name, schema: SubscriptionHistorySchemaV2 },
      { name: UserV2.name, schema: UserSchemaV2 },
    ]),
  ],
})
class MigrateOrganizationBillingModule {}

async function migrateOrganizationBillingV2(): Promise<void> {
  const dry = isDryRun();
  console.log(
    `\n${dry ? '🔍 DRY RUN — no writes' : '▶️  LIVE'}: migrate organization billing fields (v2)\n`,
  );

  const app = await NestFactory.createApplicationContext(MigrateOrganizationBillingModule, {
    logger: ['error', 'warn'],
  });

  try {
    const orgModel = app.get<Model<OrganizationDocumentV2>>(getModelToken(OrganizationV2.name));
    const subModel = app.get<Model<SubscriptionHistoryDocumentV2>>(
      getModelToken(SubscriptionHistoryV2.name),
    );
    const userModel = app.get<Model<UserDocumentV2>>(getModelToken(UserV2.name));

    const orgs = (await orgModel
      .find({
        $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }],
      })
      .select('_id name subscriptionPlan userLimit createdBy createdAt')
      .lean()
      .exec()) as unknown as OrganizationBillingMigrationLean[];

    let orgsUpdated = 0;
    let historiesInserted = 0;
    let historiesSynced = 0;
    let skippedNoop = 0;

    for (const org of orgs) {
      const orgId = org._id as Types.ObjectId;
      const orgIdStr = orgId.toHexString();

      const usedLicenses = await userModel.countDocuments({
        organizationId: orgId,
        role: { $ne: UserRole.SUPER_ADMIN },
      });

      const plan = normalizePlan(org.subscriptionPlan);

      const rawLimit = org.userLimit;
      const resolvedLimit =
        rawLimit == null
          ? Math.max(MIN_LICENSES_PER_PLAN, usedLicenses)
          : Math.max(rawLimit, MIN_LICENSES_PER_PLAN, usedLicenses);

      const needsPlanFix = org.subscriptionPlan !== plan;
      const needsLimitFix = rawLimit == null || resolvedLimit !== rawLimit;

      const openDoc = await subModel.findOne({ organizationId: orgId, endDate: null }).exec();

      const config = SUBSCRIPTION_PLAN_CONFIG[plan];
      let needsHistoryInsert = !openDoc;
      let needsHistorySync = false;
      if (openDoc) {
        needsHistorySync =
          openDoc.planType !== plan ||
          openDoc.userLimit !== resolvedLimit ||
          openDoc.costPerDeveloperPerMonth !== config.costPerDeveloperPerMonth;
      }

      const noop = !needsPlanFix && !needsLimitFix && !needsHistoryInsert && !needsHistorySync;
      if (noop) {
        skippedNoop++;
        continue;
      }

      console.log(
        `[${org.name ?? orgIdStr}] plan: ${String(org.subscriptionPlan ?? '(unset)')} → ${plan}, ` +
          `userLimit: ${rawLimit ?? '(null)'} → ${resolvedLimit}, used: ${usedLicenses}, ` +
          `history: ${openDoc ? (needsHistorySync ? 'sync open row' : 'ok') : 'insert'}`,
      );

      if (dry) {
        if (needsPlanFix || needsLimitFix) orgsUpdated++;
        if (needsHistoryInsert) historiesInserted++;
        else if (needsHistorySync) historiesSynced++;
        continue;
      }

      if (needsPlanFix || needsLimitFix) {
        await orgModel.updateOne(
          { _id: orgId },
          { $set: { subscriptionPlan: plan, userLimit: resolvedLimit } },
        );
        orgsUpdated++;
      }

      if (needsHistoryInsert) {
        const changedBy =
          org.createdBy instanceof Types.ObjectId
            ? org.createdBy
            : org.createdBy
              ? new Types.ObjectId(String(org.createdBy))
              : null;
        const startDate = org.createdAt ? new Date(org.createdAt) : new Date();
        await subModel.create({
          organizationId: orgId,
          planType: plan,
          userLimit: resolvedLimit,
          startDate,
          endDate: null,
          costPerDeveloperPerMonth: config.costPerDeveloperPerMonth,
          changedBy,
          changeReason: 'legacy_billing_migration',
        });
        historiesInserted++;
      } else if (needsHistorySync && openDoc) {
        await subModel.updateOne(
          { _id: openDoc._id },
          {
            $set: {
              planType: plan,
              userLimit: resolvedLimit,
              costPerDeveloperPerMonth: config.costPerDeveloperPerMonth,
            },
          },
        );
        historiesSynced++;
      }
    }

    console.log('\n' + '='.repeat(56));
    console.log('Summary');
    console.log('='.repeat(56));
    console.log(`Organizations scanned:       ${orgs.length}`);
    console.log(`Organizations updated:       ${orgsUpdated}`);
    console.log(`Subscription rows inserted:   ${historiesInserted}`);
    console.log(`Subscription rows synced:     ${historiesSynced}`);
    console.log(`Already complete (skipped):   ${skippedNoop}`);
    console.log('='.repeat(56) + '\n');
  } finally {
    await app.close();
  }
}

migrateOrganizationBillingV2()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
