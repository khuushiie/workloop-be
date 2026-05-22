#!/usr/bin/env ts-node

/**
 * Migration: Add system approval groups (Reporting Authority & Functional Authority)
 *
 * This script performs the following for ALL existing organizations:
 *
 * 1. Backfills `groupType: 'standard'` and `isSystemGroup: false` on all existing approval groups
 *    that don't already have these fields.
 *
 * 2. Backfills `groupType: 'standard'` on all existing approval instance steps
 *    that don't already have the field.
 *
 * 3. Creates the two system approval groups ("Reporting Authority" and "Functional Authority")
 *    for each organization that doesn't already have them.
 *    - Uses the org-scoped `employment_status` / `active` master config as the status.
 *    - Falls back to any active-looking master config if the exact one isn't found.
 *
 * Run:
 *   npx ts-node src/scripts/migrate-system-approval-groups.ts
 */

import { MongoClient, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

const APPROVAL_GROUPS_V2 = 'approval_groups_v2';
const APPROVAL_INSTANCES_V2 = 'approval_instances_v2';
const ORGANIZATIONS_V2 = 'organizations_v2';
const MASTER_CONFIGS_V2 = 'master_configs_v2';

const SYSTEM_GROUPS = [
  {
    name: 'Reporting Authority',
    description: 'System group — dynamically resolves to the reporting manager of the requester.',
    groupType: 'reporting_authority',
  },
  {
    name: 'Functional Authority',
    description: 'System group — dynamically resolves to the functional manager of the requester.',
    groupType: 'functional_authority',
  },
] as const;

async function run() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    console.log('Connected to MongoDB\n');
    const db = client.db();

    console.log('='.repeat(70));
    console.log('  MIGRATION: System Approval Groups (Reporting & Functional Authority)');
    console.log('='.repeat(70));
    console.log();

    // ── Step 1: Backfill groupType + isSystemGroup on existing approval groups ──

    const groupsColl = db.collection(APPROVAL_GROUPS_V2);

    const backfillGroupType = await groupsColl.updateMany(
      { groupType: { $exists: false } },
      { $set: { groupType: 'standard', isSystemGroup: false } },
    );
    console.log(
      `  [1/3] Backfilled groupType='standard' + isSystemGroup=false on ${backfillGroupType.modifiedCount} ` +
        `of ${backfillGroupType.matchedCount} existing approval group(s).`,
    );

    const backfillIsSystem = await groupsColl.updateMany(
      { isSystemGroup: { $exists: false } },
      { $set: { isSystemGroup: false } },
    );
    if (backfillIsSystem.modifiedCount > 0) {
      console.log(
        `  [1/3] Backfilled isSystemGroup=false on ${backfillIsSystem.modifiedCount} additional group(s).`,
      );
    }
    console.log();

    // ── Step 2: Backfill groupType on existing approval instance steps ──

    const instancesColl = db.collection(APPROVAL_INSTANCES_V2);

    const backfillSteps = await instancesColl.updateMany(
      { 'steps.groupType': { $exists: false } },
      { $set: { 'steps.$[].groupType': 'standard' } },
    );
    console.log(
      `  [2/3] Backfilled groupType='standard' on steps in ${backfillSteps.modifiedCount} ` +
        `of ${backfillSteps.matchedCount} approval instance(s).`,
    );
    console.log();

    // ── Step 3: Create system groups for each organization ──

    const orgsColl = db.collection(ORGANIZATIONS_V2);
    const masterConfigColl = db.collection(MASTER_CONFIGS_V2);

    const orgs = await orgsColl.find({}, { projection: { _id: 1, name: 1 } }).toArray();
    console.log(`  [3/3] Found ${orgs.length} organization(s). Creating system groups...\n`);

    let createdCount = 0;
    let skippedCount = 0;

    for (const org of orgs) {
      const orgId = org._id as ObjectId;
      const orgName = (org.name as string) || orgId.toString();

      for (const groupDef of SYSTEM_GROUPS) {
        const existing = await groupsColl.findOne({
          organizationId: orgId,
          groupType: groupDef.groupType,
        });

        if (existing) {
          skippedCount++;
          continue;
        }

        // Find active status from employment_status master config for this org
        let activeStatus = await masterConfigColl.findOne({
          organizationId: orgId,
          categoryCode: 'employment_status',
          filterCode: 'active',
          isActive: true,
        });

        // Fallback: try any master config with displayName 'Active' for this org
        if (!activeStatus) {
          activeStatus = await masterConfigColl.findOne({
            organizationId: orgId,
            displayName: { $regex: /^active$/i },
            isActive: true,
          });
        }

        if (!activeStatus) {
          console.warn(
            `    [WARN] Org "${orgName}" (${orgId}): No active status config found. Skipping ${groupDef.name}.`,
          );
          continue;
        }

        await groupsColl.insertOne({
          name: groupDef.name,
          description: groupDef.description,
          status: activeStatus._id as ObjectId,
          memberIds: [],
          organizationId: orgId,
          groupType: groupDef.groupType,
          isSystemGroup: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        createdCount++;
      }

      console.log(`    Org "${orgName}" (${orgId}): processed.`);
    }

    console.log();
    console.log(`  System groups created: ${createdCount}`);
    console.log(`  System groups skipped (already existed): ${skippedCount}`);

    // ── Ensure indexes ──

    await groupsColl.createIndex({ groupType: 1 }).catch(() => {});
    console.log('\n  Index groupType_1 ensured on approval_groups_v2.');

    console.log('\nMigration completed successfully.');
  } finally {
    await client.close();
    console.log('Connection closed.');
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
