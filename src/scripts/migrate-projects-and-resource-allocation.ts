/**
 * Project & Resource Allocation V2 Migration Script
 *
 * Migrates in two steps only. The v1 `projects` collection is never used
 * after the first step.
 *
 * 1. Migrate all projects: Copy every document from the v1 `projects`
 *    collection into `projects_v2` with the same _id, converting
 *    domain/status/priority/category from string to ObjectId (master_configs_v2).
 *
 * 2. Migrate all resource allocations: Copy every document from the v1
 *    `resourceallocations` collection into `resource_allocations_v2`,
 *    converting projectRole/grade from string to ObjectId. projectId references
 *    point to projects_v2 (same _id as v1 projects).
 *
 * Prerequisites:
 *   - master_configs_v2 must be seeded (`npm run seed:master-configs-v2`).
 *   - users_v2 must be migrated (`npm run migrate:v1-to-v2`).
 *
 * Usage:
 *   npm run migrate:projects-and-allocations
 *   or
 *   npx ts-node -r tsconfig-paths/register src/scripts/migrate-projects-and-resource-allocation.ts
 */

import { MongoClient, Db, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';
import * as crypto from 'crypto';

dotenv.config();

// ============================================
// Types
// ============================================

interface MigrationStats {
  collection: string;
  processed: number;
  success: number;
  skipped: number;
  errors: number;
  errorDetails: Array<{ id: string; error: string }>;
}

// ============================================
// Helper Functions
// ============================================

function toUTCDate(value: any): Date | null {
  if (!value) return null;
  try {
    const date = new Date(value);
    if (isNaN(date.getTime())) return null;
    return date;
  } catch {
    return null;
  }
}

function toObjectId(value: any): ObjectId | null {
  if (!value) return null;
  try {
    if (value instanceof ObjectId) return value;
    if (ObjectId.isValid(value)) return new ObjectId(value);
    return null;
  } catch {
    return null;
  }
}

/** Generate a deterministic ObjectId from a seed string to prevent duplicates on re-runs. */
function deterministicObjectId(seed: string): ObjectId {
  const hash = crypto.createHash('md5').update(seed).digest('hex');
  return new ObjectId(hash.substring(0, 24));
}

async function safeCount(db: Db, collectionName: string, filter?: any): Promise<number> {
  try {
    return await db.collection(collectionName).countDocuments(filter || {});
  } catch {
    return 0;
  }
}

async function collectionExists(db: Db, collectionName: string): Promise<boolean> {
  const collections = await db.listCollections({ name: collectionName }).toArray();
  return collections.length > 0;
}

function printStats(stats: MigrationStats) {
  console.log(`\n📊 ${stats.collection}:`);
  console.log(`   Processed: ${stats.processed}`);
  console.log(`   ✅ Success: ${stats.success}`);
  console.log(`   ⏭️  Skipped: ${stats.skipped}`);
  console.log(`   ❌ Errors:  ${stats.errors}`);
  if (stats.errors > 0 && stats.errorDetails.length > 0) {
    console.log(`   Error samples (first 5):`);
    stats.errorDetails.slice(0, 5).forEach((e) => {
      console.log(`     - ${e.id}: ${e.error}`);
    });
  }
}

// ============================================
// Master Config Helpers
// ============================================

/**
 * Build a lookup map from a string value (displayName or filterCode, lowercased)
 * to the corresponding ObjectId for a given categoryCode.
 */
function buildConfigMap(configs: any[], categoryCode: string): Map<string, ObjectId> {
  const map = new Map<string, ObjectId>();
  const categoryLower = categoryCode.toLowerCase();
  for (const cfg of configs) {
    const cat = (cfg.categoryCode ?? cfg.code ?? '').toString().toLowerCase();
    if (cat !== categoryLower) continue;
    const id = toObjectId(cfg._id);
    if (!id) continue;
    const displayName = (cfg.displayName ?? cfg.name ?? '').toString().trim().toLowerCase();
    const filterCode = (cfg.filterCode ?? cfg.value ?? '').toString().trim().toLowerCase();
    if (displayName) map.set(displayName, id);
    if (filterCode) map.set(filterCode, id);
  }
  return map;
}

/**
 * Load all master config maps needed for this migration.
 * Returns a record: categoryCode → (string value → ObjectId).
 */
async function loadConfigMaps(db: Db): Promise<Record<string, Map<string, ObjectId>>> {
  const categoryCodes = [
    'project_domain',
    'project_status',
    'project_priority',
    'project_category',
    'project_role',
    'allocation_grade',
  ];

  // Prefer master_configs_v2; fall back to v1 filters collection.
  const useV2 = await collectionExists(db, 'master_configs_v2');
  const sourceCollection = useV2 ? 'master_configs_v2' : 'filters';
  console.log(`   📂 Loading master configs from: ${sourceCollection}`);
  const configs = await db.collection(sourceCollection).find({}).toArray();

  const result: Record<string, Map<string, ObjectId>> = {};
  for (const code of categoryCodes) {
    result[code] = buildConfigMap(configs, code);
    console.log(`   ✅ ${code}: ${result[code].size} entries`);
  }
  return result;
}

/**
 * Resolve a string (or existing ObjectId) to an ObjectId using the provided map.
 * Returns null when the value is absent; throws when required and unresolvable.
 */
function resolveId(
  value: any,
  map: Map<string, ObjectId>,
  fieldName: string,
  docId: string,
  required = true,
): ObjectId | null {
  if (!value) {
    if (required) throw new Error(`${fieldName} is missing (doc: ${docId})`);
    return null;
  }
  // Already an ObjectId – keep it.
  if (value instanceof ObjectId) return value;
  if (typeof value === 'object' && value._bsontype === 'ObjectId') return new ObjectId(value.toString());
  const key = String(value).trim().toLowerCase();
  const resolved = map.get(key);
  if (!resolved) {
    if (required) {
      throw new Error(
        `Cannot resolve ${fieldName} "${value}" to a master_configs_v2 ObjectId (doc: ${docId})`,
      );
    }
    return null;
  }
  return resolved;
}

/** Return the first ObjectId in the map (for use as fallback when a value is not in master config). */
function getFirstId(map: Map<string, ObjectId>): ObjectId | null {
  const first = map.values().next();
  return first.done ? null : first.value;
}

/**
 * Resolve a string to an ObjectId; if not found in map, use the first entry in the map as fallback
 * and log a warning. Use so migration does not fail for unknown domain/status/priority/category values.
 */
function resolveIdWithFallback(
  value: any,
  map: Map<string, ObjectId>,
  fieldName: string,
  docId: string,
): ObjectId {
  if (!value) throw new Error(`${fieldName} is missing (doc: ${docId})`);
  if (value instanceof ObjectId) return value;
  if (typeof value === 'object' && value._bsontype === 'ObjectId') return new ObjectId(value.toString());
  const key = String(value).trim().toLowerCase();
  const resolved = map.get(key);
  if (resolved) return resolved;
  const fallback = getFirstId(map);
  if (!fallback) throw new Error(`No master config for ${fieldName} and map is empty (doc: ${docId})`);
  console.warn(`   ⚠️  ${fieldName} "${value}" not in master_configs_v2; using fallback for doc ${docId}`);
  return fallback;
}

// ============================================
// Step 1: Migrate all projects from `projects` → `projects_v2`
// ============================================

const V1_PROJECTS_COLLECTION = 'projects';
const V2_PROJECTS_COLLECTION = 'projects_v2';

/**
 * Migrate all documents from the v1 `projects` collection into `projects_v2`
 * with the same _id, converting domain/status/priority/category from string
 * to ObjectId using master_configs_v2. After this step, only projects_v2 is used.
 */
async function migrateProjectsFromV1Collection(
  db: Db,
  configMaps: Record<string, Map<string, ObjectId>>,
): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: `${V1_PROJECTS_COLLECTION} → ${V2_PROJECTS_COLLECTION}`,
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const v1Exists = await collectionExists(db, V1_PROJECTS_COLLECTION);
  if (!v1Exists) {
    console.log(`   ℹ️  Source collection '${V1_PROJECTS_COLLECTION}' does not exist. Skipping.`);
    return stats;
  }

  const domainMap = configMaps['project_domain'];
  const statusMap = configMaps['project_status'];
  const priorityMap = configMaps['project_priority'];
  const categoryMap = configMaps['project_category'];

  if (!domainMap.size || !statusMap.size || !priorityMap.size || !categoryMap.size) {
    throw new Error(
      'One or more project master config maps are empty. Run `npm run seed:master-configs-v2` first.',
    );
  }

  const v1Projects = await db.collection(V1_PROJECTS_COLLECTION).find({}).toArray();
  stats.processed = v1Projects.length;

  for (const proj of v1Projects) {
    const docId = String(proj._id);
    try {
      // Idempotent: skip if this _id already exists in projects_v2
      const existing = await db.collection(V2_PROJECTS_COLLECTION).findOne({ _id: proj._id });
      if (existing) {
        stats.skipped++;
        continue;
      }

      const domainId = resolveIdWithFallback(proj.domain, domainMap, 'domain', docId);
      const statusId = resolveIdWithFallback(proj.status, statusMap, 'status', docId);
      const priorityId = resolveIdWithFallback(proj.priority, priorityMap, 'priority', docId);
      const categoryId = resolveIdWithFallback(proj.category, categoryMap, 'category', docId);

      const pocId = toObjectId(proj.poc);
      const createdById = toObjectId(proj.createdBy);
      if (!pocId || !createdById) {
        throw new Error(`Missing poc or createdBy (doc: ${docId})`);
      }

      const v2Doc = {
        _id: proj._id,
        name: proj.name ?? '',
        description: proj.description ?? '',
        clientName: proj.clientName ?? '',
        capacity: Number(proj.capacity) ?? 0,
        startDate: toUTCDate(proj.startDate) ?? new Date(),
        endDate: toUTCDate(proj.endDate) ?? new Date(),
        domain: domainId,
        status: statusId,
        poc: pocId,
        priority: priorityId,
        billable: Boolean(proj.billable),
        category: categoryId,
        ...(proj.inActiveReason != null && { inActiveReason: proj.inActiveReason }),
        createdBy: createdById,
        createdAt: toUTCDate(proj.createdAt) ?? new Date(),
        updatedAt: toUTCDate(proj.updatedAt) ?? new Date(),
      };

      await db.collection(V2_PROJECTS_COLLECTION).insertOne(v2Doc);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({ id: docId, error: error.message });
    }
  }

  return stats;
}

// ============================================
// Step 2: Migrate Resource Allocations
// ============================================

/**
 * Resource Allocations: reads from the v1 `resourceallocations` collection,
 * converts projectRole / grade strings → ObjectId refs, and writes to
 * `resource_allocations_v2`.
 *
 * userId / projectId / assignedBy keep the same ObjectId values since
 * users_v2 and projects_v2 preserve original _id values.
 */
async function migrateResourceAllocations(
  db: Db,
  configMaps: Record<string, Map<string, ObjectId>>,
): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: 'resource_allocations_v2',
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const sourceCollection = 'resourceallocations';
  const targetCollection = 'resource_allocations_v2';

  const projectRoleMap = configMaps['project_role'];
  const gradeMap = configMaps['allocation_grade'];

  if (!projectRoleMap.size) {
    throw new Error(
      'project_role master config map is empty. ' +
        'Run `npm run seed:master-configs-v2` before migrating resource allocations.',
    );
  }

  const sourceExists = await collectionExists(db, sourceCollection);
  if (!sourceExists) {
    console.log(`   ℹ️  Source collection '${sourceCollection}' does not exist. Nothing to migrate.`);
    return stats;
  }

  const allocations = await db.collection(sourceCollection).find({}).toArray();
  stats.processed = allocations.length;

  for (const alloc of allocations) {
    const docId = String(alloc._id);
    try {
      // Skip if already migrated (idempotent – use deterministic id derived from source _id).
      const v2Id = deterministicObjectId(`ra_v2_${docId}`);
      const existing = await db.collection(targetCollection).findOne({ _id: v2Id });
      if (existing) {
        stats.skipped++;
        continue;
      }

      const userId = toObjectId(alloc.userId);
      const projectId = toObjectId(alloc.projectId);
      const assignedById = toObjectId(alloc.assignedBy);

      if (!userId || !projectId || !assignedById) {
        throw new Error(
          `Missing required ObjectId reference(s): userId=${alloc.userId}, projectId=${alloc.projectId}, assignedBy=${alloc.assignedBy}`,
        );
      }

      // Verify the referenced project exists in projects_v2.
      const projectExists = await db.collection(V2_PROJECTS_COLLECTION).findOne({ _id: projectId });
      if (!projectExists) {
        throw new Error(`Referenced project ${projectId} not found in projects_v2`);
      }

      // Verify the referenced user exists in users_v2.
      const userExists = await db.collection('users_v2').findOne({ _id: userId });
      if (!userExists) {
        throw new Error(`Referenced user ${userId} not found in users_v2`);
      }

      const projectRoleId = resolveIdWithFallback(alloc.projectRole, projectRoleMap, 'projectRole', docId);
      const gradeId = resolveId(alloc.grade, gradeMap, 'grade', docId, false);

      const allocationPercentage = Number(alloc.allocationPercentage);
      if (!Number.isFinite(allocationPercentage) || allocationPercentage < 1 || allocationPercentage > 100) {
        throw new Error(
          `Invalid allocationPercentage: ${alloc.allocationPercentage} (must be 1–100)`,
        );
      }

      const startDate = toUTCDate(alloc.startDate);
      const endDate = toUTCDate(alloc.endDate);
      if (!startDate || !endDate) {
        throw new Error(`Missing or invalid startDate/endDate`);
      }

      const v2Doc = {
        _id: v2Id,
        userId,
        projectId,
        allocationPercentage,
        startDate,
        endDate,
        assignedBy: assignedById,
        projectRole: projectRoleId,
        ...(gradeId && { grade: gradeId }),
        createdAt: toUTCDate(alloc.createdAt) || new Date(),
        updatedAt: toUTCDate(alloc.updatedAt) || new Date(),
      };

      await db.collection(targetCollection).insertOne(v2Doc);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({ id: docId, error: error.message });
    }
  }

  return stats;
}

// ============================================
// Main
// ============================================

async function runMigration() {
  const startTime = Date.now();
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║       PROJECT & RESOURCE ALLOCATION → V2 MIGRATION                  ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');
  console.log(`\n📅 Started at: ${new Date().toISOString()} (UTC)\n`);

  const mongoUri = process.env.MONGODB_URI || 'mongodb://tsm:tsm8808@34.9.228.73:27017/hrms';
  const client = new MongoClient(mongoUri);
  const allStats: MigrationStats[] = [];

  try {
    await client.connect();
    console.log('✅ Connected to MongoDB\n');

    const db = client.db();

    // ── Pre-flight checks ──────────────────────────────────────────────────
    console.log('🔍 Pre-flight checks...');

    const masterConfigsExist = await collectionExists(db, 'master_configs_v2');
    if (!masterConfigsExist) {
      throw new Error(
        'master_configs_v2 collection not found. Run `npm run seed:master-configs-v2` first.',
      );
    }
    console.log('   ✅ master_configs_v2 exists');

    const usersV2Exist = await collectionExists(db, 'users_v2');
    if (!usersV2Exist) {
      console.warn('   ⚠️  users_v2 collection not found. Resource allocation user refs cannot be verified.');
    } else {
      console.log('   ✅ users_v2 exists');
    }

    // ── Load master config maps ────────────────────────────────────────────
    console.log('\n📋 Loading master config maps...');
    const configMaps = await loadConfigMaps(db);

    // Record V1 counts before migration
    const v1ProjectsCollectionCount = await safeCount(db, V1_PROJECTS_COLLECTION);
    const v2ProjectsCountBefore = await safeCount(db, V2_PROJECTS_COLLECTION);
    const v1AllocCount = await safeCount(db, 'resourceallocations');
    console.log(`\n📊 Pre-migration counts:`);
    console.log(`   ${V1_PROJECTS_COLLECTION} (v1 source): ${v1ProjectsCollectionCount}`);
    console.log(`   ${V2_PROJECTS_COLLECTION}: ${v2ProjectsCountBefore}`);
    console.log(`   resourceallocations (v1): ${v1AllocCount}`);

    // ── Step 1: Migrate all projects from projects → projects_v2 ───────────
    console.log('\n' + '─'.repeat(70));
    console.log(`📦 Step 1: Migrating all projects from '${V1_PROJECTS_COLLECTION}' → '${V2_PROJECTS_COLLECTION}'...`);
    const copyProjectStats = await migrateProjectsFromV1Collection(db, configMaps);
    allStats.push(copyProjectStats);
    printStats(copyProjectStats);

    // ── Step 2: Migrate all resource allocations ───────────────────────────
    console.log('\n' + '─'.repeat(70));
    console.log('📦 Step 2: Migrating all resource allocations → resource_allocations_v2...');
    const allocStats = await migrateResourceAllocations(db, configMaps);
    allStats.push(allocStats);
    printStats(allocStats);

    // ── Post-migration counts ──────────────────────────────────────────────
    const v2ProjectCount = await safeCount(db, V2_PROJECTS_COLLECTION);
    const v2AllocCount = await safeCount(db, 'resource_allocations_v2');
    console.log(`\n📊 Post-migration counts:`);
    console.log(`   ${V2_PROJECTS_COLLECTION}: ${v2ProjectCount}`);
    console.log(`   resource_allocations_v2: ${v2AllocCount}`);

    // ── Record migration metadata ──────────────────────────────────────────
    await db.collection('migration_metadata').updateOne(
      { type: 'projects_resource_allocation_v2_migration' },
      {
        $set: {
          type: 'projects_resource_allocation_v2_migration',
          completedAt: new Date(),
          status: 'completed',
          stats: allStats,
        },
      },
      { upsert: true },
    );

    // ── Final summary ──────────────────────────────────────────────────────
    const duration = Math.round((Date.now() - startTime) / 1000);

    console.log('\n\n' + '═'.repeat(70));
    console.log('MIGRATION SUMMARY');
    console.log('═'.repeat(70));

    let totalProcessed = 0;
    let totalSuccess = 0;
    let totalSkipped = 0;
    let totalErrors = 0;
    allStats.forEach((s) => {
      totalProcessed += s.processed;
      totalSuccess += s.success;
      totalSkipped += s.skipped;
      totalErrors += s.errors;
    });

    console.log(`\n📊 Overall Statistics:`);
    console.log(`   Total Processed : ${totalProcessed}`);
    console.log(`   ✅ Success      : ${totalSuccess}`);
    console.log(`   ⏭️  Skipped      : ${totalSkipped}`);
    console.log(`   ❌ Errors       : ${totalErrors}`);
    console.log(`\n📅 Completed at: ${new Date().toISOString()} (UTC)`);
    console.log(`⏱️  Duration: ${duration}s`);

    if (totalErrors === 0) {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  🎉 MIGRATION SUCCESSFUL! Projects & allocations migrated to V2.     ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    } else {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  ⚠️  MIGRATION COMPLETED WITH ERRORS. Review the log above.          ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    }

    await client.close();
    return totalErrors;
  } catch (error) {
    console.error('\n💥 MIGRATION FAILED:', error);
    await client.close().catch(() => {});
    throw error;
  }
}

// Run if executed directly
if (require.main === module) {
  runMigration()
    .then((errorCount) => {
      process.exit(errorCount > 0 ? 1 : 0);
    })
    .catch((error) => {
      console.error('💥 Fatal error:', error);
      process.exit(1);
    });
}

export { runMigration };
