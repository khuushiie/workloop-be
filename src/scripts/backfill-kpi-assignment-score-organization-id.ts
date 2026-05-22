/**
 * Backfill organizationId on KPI v2 junction / fact collections
 *
 * Targets documents where organizationId is missing or null:
 * - kpi_set_assignments_v2
 * - kpi_set_scores_v2
 *
 * Set ORGANIZATION_ID in the environment to your tenant's ObjectId (24-char hex).
 * Uses the same Mongo connection pattern as add-organization-id-multitenant.ts.
 *
 * Run:
 *   ORGANIZATION_ID=69bed9cb914ff66a02c4aec3 npm run migrate:kpi-assignment-score-org-id
 *
 * Or add ORGANIZATION_ID to .env and run:
 *   npm run migrate:kpi-assignment-score-org-id
 */
import { MongoClient, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

const KPI_SET_ASSIGNMENTS_V2 = 'kpi_set_assignments_v2';
const KPI_SET_SCORES_V2 = 'kpi_set_scores_v2';

/** Documents missing tenant scope */
const missingOrgFilter = {
  $or: [{ organizationId: { $exists: false } }, { organizationId: null }],
};

function resolveOrganizationId(): ObjectId {
  const raw = process.env.ORGANIZATION_ID?.trim();
  if (!raw || !ObjectId.isValid(raw)) {
    console.error(
      '\n  Missing or invalid ORGANIZATION_ID.\n' +
        '  Set ORGANIZATION_ID in .env to a valid MongoDB ObjectId (24 hex chars).\n' +
        '  Example: ORGANIZATION_ID=69bed9cb914ff66a02c4aec3\n',
    );
    process.exit(1);
  }
  return new ObjectId(raw);
}

async function run() {
  const organizationId = resolveOrganizationId();
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    console.log('✅ Connected to MongoDB\n');
    const db = client.db();

    console.log('═══════════════════════════════════════════════════════════════════');
    console.log('  Backfill organizationId — KPI assignments & scores (v2)');
    console.log('═══════════════════════════════════════════════════════════════════\n');
    console.log(`  organizationId: ${organizationId}\n`);
    console.log('  Only updates rows where organizationId is missing or null.\n');

    const assignmentsColl = db.collection(KPI_SET_ASSIGNMENTS_V2);
    const assignmentsBefore = await assignmentsColl.countDocuments(missingOrgFilter);
    const assignmentsResult = await assignmentsColl.updateMany(missingOrgFilter, {
      $set: { organizationId },
    });
    console.log(
      `  ${KPI_SET_ASSIGNMENTS_V2}: matched ${assignmentsResult.matchedCount} (expected ~${assignmentsBefore}), modified ${assignmentsResult.modifiedCount}.`,
    );

    const scoresColl = db.collection(KPI_SET_SCORES_V2);
    const scoresBefore = await scoresColl.countDocuments(missingOrgFilter);
    const scoresResult = await scoresColl.updateMany(missingOrgFilter, {
      $set: { organizationId },
    });
    console.log(
      `  ${KPI_SET_SCORES_V2}: matched ${scoresResult.matchedCount} (expected ~${scoresBefore}), modified ${scoresResult.modifiedCount}.`,
    );

    console.log('\n  Ensuring helpful indexes (idempotent)…');
    await assignmentsColl.createIndex({ organizationId: 1 }).catch(() => {});
    await assignmentsColl.createIndex({ organizationId: 1, userId: 1, status: 1 }).catch(() => {});
    await scoresColl.createIndex({ organizationId: 1 }).catch(() => {});
    await scoresColl
      .createIndex({ organizationId: 1, userId: 1, period: 1 })
      .catch(() => {});

    console.log('\n✅ Backfill completed.');
  } finally {
    await client.close();
    console.log('Connection closed.');
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
