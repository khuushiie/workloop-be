/**
 * Migration: Add organizationId to multi-tenant v2 collections
 *
 * - users_v2, roles_v2, master_configs_v2: (existing)
 * - holidays_v2, kpis_v2, kpi_sets_v2, projects_v2, surveys_v2, workflow_definitions_v2: set organizationId to DEFAULT_ORG_ID
 * - roles_v2: replace unique index on "name" with compound unique (name, organizationId)
 * - master_configs_v2: replace unique index with compound (displayName, categoryCode, organizationId)
 * - kpis_v2: replace unique index on "code" with compound (organizationId, code) if needed
 * - kpi_sets_v2: replace unique index on "code" with compound (organizationId, code) if needed
 * - workflow_definitions_v2: ensure compound unique (name, organizationId)
 *
 * Run: npm run migrate:organization-id
 */
import { MongoClient, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

const USERS_V2 = 'users_v2';
const ROLES_V2 = 'roles_v2';
const MASTER_CONFIGS_V2 = 'master_configs_v2';
const HOLIDAYS_V2 = 'holidays_v2';
const KPIS_V2 = 'kpis_v2';
const KPI_SETS_V2 = 'kpi_sets_v2';
const PROJECTS_V2 = 'projects_v2';
const SURVEYS_V2 = 'surveys_v2';
const WORKFLOW_DEFINITIONS_V2 = 'workflow_definitions_v2';

/** Default org to assign to existing users and roles. */
const DEFAULT_ORG_ID = new ObjectId('69bed9cb914ff66a02c4aec3');

async function run() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    console.log('✅ Connected to MongoDB\n');
    const db = client.db();

    console.log('═══════════════════════════════════════════════════════════════════');
    console.log('  ADD organizationId (multi-tenant) - v2 collections');
    console.log('═══════════════════════════════════════════════════════════════════\n');
    console.log(`  Default org ID: ${DEFAULT_ORG_ID}\n`);

    // ─── users_v2 ─────────────────────────────────────────────────────
    const usersColl = db.collection(USERS_V2);
    const usersResult = await usersColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  users_v2: set organizationId = ${DEFAULT_ORG_ID} on ${usersResult.modifiedCount} of ${usersResult.matchedCount} document(s).`);

    // Ensure index on organizationId for users_v2
    await usersColl.createIndex({ organizationId: 1 }).catch(() => {});
    console.log('  users_v2: index organizationId_1 ensured.\n');

    // ─── roles_v2 ─────────────────────────────────────────────────────
    const rolesColl = db.collection(ROLES_V2);
    const rolesResult = await rolesColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  roles_v2: set organizationId = ${DEFAULT_ORG_ID} on ${rolesResult.modifiedCount} of ${rolesResult.matchedCount} document(s).`);

    // Replace unique index: drop name_1 unique, create (name, organizationId) unique
    const indexes = await rolesColl.indexes();
    const nameUniqueIndex = indexes.find(
      (i) => i.key && (i.key as Record<string, number>).name === 1 && i.unique === true,
    );
    if (nameUniqueIndex && nameUniqueIndex.name) {
      await rolesColl.dropIndex(nameUniqueIndex.name);
      console.log(`  roles_v2: dropped unique index "${nameUniqueIndex.name}".`);
    }
    try {
      await rolesColl.createIndex(
        { name: 1, organizationId: 1 },
        { unique: true, name: 'name_1_organizationId_1' },
      );
      console.log('  roles_v2: created unique index name_1_organizationId_1.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('duplicate key')) {
        console.warn('  roles_v2: duplicate (name, organizationId) exists; create index skipped. Resolve duplicates and re-run.');
      } else {
        throw e;
      }
    }
    await rolesColl.createIndex({ organizationId: 1 }).catch(() => {});
    console.log('  roles_v2: index organizationId_1 ensured.\n');

    // ─── master_configs_v2 ──────────────────────────────────────────────
    const masterConfigColl = db.collection(MASTER_CONFIGS_V2);
    const masterConfigResult = await masterConfigColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  master_configs_v2: set organizationId = ${DEFAULT_ORG_ID} on ${masterConfigResult.modifiedCount} of ${masterConfigResult.matchedCount} document(s).`);

    // Replace unique index: drop (displayName, categoryCode) unique, create (displayName, categoryCode, organizationId) unique
    const mcIndexes = await masterConfigColl.indexes();
    const displayNameCategoryUniqueIndex = mcIndexes.find(
      (i) =>
        i.unique === true &&
        i.key &&
        (i.key as Record<string, number>).displayName === 1 &&
        (i.key as Record<string, number>).categoryCode === 1 &&
        !((i.key as Record<string, number>).organizationId),
    );
    if (displayNameCategoryUniqueIndex && displayNameCategoryUniqueIndex.name) {
      await masterConfigColl.dropIndex(displayNameCategoryUniqueIndex.name);
      console.log(`  master_configs_v2: dropped unique index "${displayNameCategoryUniqueIndex.name}".`);
    }
    try {
      await masterConfigColl.createIndex(
        { displayName: 1, categoryCode: 1, organizationId: 1 },
        { unique: true, name: 'displayName_1_categoryCode_1_organizationId_1' },
      );
      console.log('  master_configs_v2: created unique index displayName_1_categoryCode_1_organizationId_1.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('duplicate key')) {
        console.warn('  master_configs_v2: duplicate (displayName, categoryCode, organizationId) exists; create index skipped. Resolve duplicates and re-run.');
      } else {
        throw e;
      }
    }

    // Ensure compound indexes that match the schema
    await masterConfigColl.createIndex({ organizationId: 1 }).catch(() => {});
    await masterConfigColl.createIndex({ organizationId: 1, categoryCode: 1 }).catch(() => {});
    await masterConfigColl.createIndex({ organizationId: 1, categoryCode: 1, filterCode: 1 }).catch(() => {});
    await masterConfigColl.createIndex({ organizationId: 1, categoryCode: 1, isActive: 1 }).catch(() => {});
    console.log('  master_configs_v2: indexes ensured.\n');

    // ─── holidays_v2 ─────────────────────────────────────────────────────
    const holidaysColl = db.collection(HOLIDAYS_V2);
    const holidaysResult = await holidaysColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  holidays_v2: set organizationId = ${DEFAULT_ORG_ID} on ${holidaysResult.modifiedCount} of ${holidaysResult.matchedCount} document(s).`);
    await holidaysColl.createIndex({ organizationId: 1 }).catch(() => {});
    await holidaysColl.createIndex({ organizationId: 1, year: 1, date: 1 }).catch(() => {});
    await holidaysColl.createIndex({ organizationId: 1, year: 1, isMandatory: 1 }).catch(() => {});
    console.log('  holidays_v2: indexes ensured.\n');

    // ─── kpis_v2 ─────────────────────────────────────────────────────
    const kpisColl = db.collection(KPIS_V2);
    const kpisResult = await kpisColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  kpis_v2: set organizationId = ${DEFAULT_ORG_ID} on ${kpisResult.modifiedCount} of ${kpisResult.matchedCount} document(s).`);
    const kpiIndexes = await kpisColl.indexes();
    const kpiCodeUniqueIndex = kpiIndexes.find(
      (i) => i.unique === true && i.key && (i.key as Record<string, number>).code === 1 && !((i.key as Record<string, number>).organizationId),
    );
    if (kpiCodeUniqueIndex && kpiCodeUniqueIndex.name) {
      await kpisColl.dropIndex(kpiCodeUniqueIndex.name);
      console.log(`  kpis_v2: dropped unique index "${kpiCodeUniqueIndex.name}".`);
    }
    try {
      await kpisColl.createIndex(
        { organizationId: 1, code: 1 },
        { unique: true, name: 'organizationId_1_code_1' },
      );
      console.log('  kpis_v2: created unique index organizationId_1_code_1.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('duplicate key')) {
        console.warn('  kpis_v2: duplicate (organizationId, code) exists; create index skipped. Resolve duplicates and re-run.');
      } else {
        throw e;
      }
    }
    await kpisColl.createIndex({ organizationId: 1, isActive: 1 }).catch(() => {});
    await kpisColl.createIndex({ organizationId: 1, category: 1 }).catch(() => {});
    console.log('  kpis_v2: indexes ensured.\n');

    // ─── kpi_sets_v2 ─────────────────────────────────────────────────────
    const kpiSetsColl = db.collection(KPI_SETS_V2);
    const kpiSetsResult = await kpiSetsColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  kpi_sets_v2: set organizationId = ${DEFAULT_ORG_ID} on ${kpiSetsResult.modifiedCount} of ${kpiSetsResult.matchedCount} document(s).`);
    const kpiSetIndexes = await kpiSetsColl.indexes();
    const kpiSetCodeUniqueIndex = kpiSetIndexes.find(
      (i) => i.unique === true && i.key && (i.key as Record<string, number>).code === 1 && !((i.key as Record<string, number>).organizationId),
    );
    if (kpiSetCodeUniqueIndex && kpiSetCodeUniqueIndex.name) {
      await kpiSetsColl.dropIndex(kpiSetCodeUniqueIndex.name);
      console.log(`  kpi_sets_v2: dropped unique index "${kpiSetCodeUniqueIndex.name}".`);
    }
    try {
      await kpiSetsColl.createIndex(
        { organizationId: 1, code: 1 },
        { unique: true, name: 'organizationId_1_code_1' },
      );
      console.log('  kpi_sets_v2: created unique index organizationId_1_code_1.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('duplicate key')) {
        console.warn('  kpi_sets_v2: duplicate (organizationId, code) exists; create index skipped. Resolve duplicates and re-run.');
      } else {
        throw e;
      }
    }
    await kpiSetsColl.createIndex({ organizationId: 1, timeline: 1, isActive: 1 }).catch(() => {});
    await kpiSetsColl.createIndex({ organizationId: 1, isActive: 1 }).catch(() => {});
    console.log('  kpi_sets_v2: indexes ensured.\n');

    // ─── projects_v2 ─────────────────────────────────────────────────────
    const projectsColl = db.collection(PROJECTS_V2);
    const projectsResult = await projectsColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  projects_v2: set organizationId = ${DEFAULT_ORG_ID} on ${projectsResult.modifiedCount} of ${projectsResult.matchedCount} document(s).`);
    await projectsColl.createIndex({ organizationId: 1 }).catch(() => {});
    await projectsColl.createIndex({ organizationId: 1, status: 1, startDate: -1 }).catch(() => {});
    await projectsColl.createIndex({ organizationId: 1, domain: 1, category: 1 }).catch(() => {});
    console.log('  projects_v2: indexes ensured.\n');

    // ─── surveys_v2 ─────────────────────────────────────────────────────
    const surveysColl = db.collection(SURVEYS_V2);
    const surveysResult = await surveysColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  surveys_v2: set organizationId = ${DEFAULT_ORG_ID} on ${surveysResult.modifiedCount} of ${surveysResult.matchedCount} document(s).`);
    await surveysColl.createIndex({ organizationId: 1 }).catch(() => {});
    console.log('  surveys_v2: index organizationId_1 ensured.\n');

    // ─── workflow_definitions_v2 ───────────────────────────────────────────
    const workflowDefColl = db.collection(WORKFLOW_DEFINITIONS_V2);
    const workflowDefResult = await workflowDefColl.updateMany(
      {},
      { $set: { organizationId: DEFAULT_ORG_ID } },
    );
    console.log(`  workflow_definitions_v2: set organizationId = ${DEFAULT_ORG_ID} on ${workflowDefResult.modifiedCount} of ${workflowDefResult.matchedCount} document(s).`);
    const wfIndexes = await workflowDefColl.indexes();
    const wfNameUniqueIndex = wfIndexes.find(
      (i) => i.unique === true && i.key && (i.key as Record<string, number>).name === 1 && !((i.key as Record<string, number>).organizationId),
    );
    if (wfNameUniqueIndex && wfNameUniqueIndex.name) {
      await workflowDefColl.dropIndex(wfNameUniqueIndex.name);
      console.log(`  workflow_definitions_v2: dropped unique index "${wfNameUniqueIndex.name}".`);
    }
    try {
      await workflowDefColl.createIndex(
        { name: 1, organizationId: 1 },
        {
          unique: true,
          name: 'name_1_organizationId_1',
        },
      );
      console.log('  workflow_definitions_v2: created unique index name_1_organizationId_1.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('duplicate key')) {
        console.warn('  workflow_definitions_v2: duplicate (name, organizationId) exists; create index skipped. Resolve duplicates and re-run.');
      } else {
        throw e;
      }
    }
    await workflowDefColl.createIndex({ organizationId: 1 }).catch(() => {});
    await workflowDefColl.createIndex({ moduleId: 1, organizationId: 1, isActive: 1 }).catch(() => {});
    console.log('  workflow_definitions_v2: indexes ensured.\n');

    console.log('✅ Migration completed.');
  } finally {
    await client.close();
    console.log('Connection closed.');
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
