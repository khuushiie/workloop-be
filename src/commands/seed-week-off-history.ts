#!/usr/bin/env ts-node

/**
 * One-time migration: seed initial week-off config history records for
 * organizations that already have a weekOffConfig but no history entries.
 *
 * Usage:  npx ts-node -r tsconfig-paths/register src/commands/seed-week-off-history.ts
 */

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { OrganizationRepositoryV2 } from '../v2/organization/organization.repository.v2';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { OrganizationV2 } from '../v2/organization/schemas/organization.schema.v2';
import {
  WeekOffConfigHistoryV2,
  WeekOffConfigHistoryDocumentV2,
} from '../v2/organization/schemas/week-off-config-history.schema.v2';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);

  const orgRepo = app.get(OrganizationRepositoryV2);
  const historyModel = app.get<Model<WeekOffConfigHistoryDocumentV2>>(
    `${WeekOffConfigHistoryV2.name}Model`,
  );
  const orgModel = app.get<Model<any>>(`${OrganizationV2.name}Model`);

  console.log('Seed Week-Off Config History');
  console.log('============================\n');

  const orgs = await orgModel
    .find({
      weekOffConfig: { $exists: true },
      $or: [{ deletedAt: null }, { deletedAt: { $exists: false } }],
    })
    .select('_id weekOffConfig createdAt createdBy')
    .lean()
    .exec();

  console.log(`Found ${orgs.length} organizations with weekOffConfig.\n`);

  let seeded = 0;
  let skipped = 0;

  for (const org of orgs) {
    const orgId = (org._id as Types.ObjectId).toString();
    const hasHistory = await orgRepo.hasWeekOffHistoryRecords(orgId);

    if (hasHistory) {
      skipped++;
      continue;
    }

    const config = (org as any).weekOffConfig;
    if (!config?.rules?.length) {
      skipped++;
      continue;
    }

    await historyModel.create({
      organizationId: org._id,
      rules: config.rules,
      label: config.label ?? 'Week off',
      effectiveFrom: (org as any).createdAt ?? new Date('2024-01-01'),
      effectiveTo: null,
      changedBy: (org as any).createdBy ?? org._id,
      changeReason: 'Initial configuration (seeded by migration)',
    });

    seeded++;
    console.log(`  Seeded history for org ${orgId}`);
  }

  console.log(`\nDone. Seeded: ${seeded}, Skipped: ${skipped}`);
  await app.close();
}

bootstrap().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
