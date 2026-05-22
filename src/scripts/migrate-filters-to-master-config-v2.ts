/**
 * Filters → Master Config V2 Migration Script
 *
 * Migrates all documents from the v1 `filters` collection to `master_configs_v2`
 * with no data loss: every v1 filter is either inserted (if no matching v2 doc)
 * or used to update an existing v2 document (same categoryCode + filterCode).
 *
 * Field mapping (v1 → v2):
 *   - categoryName, categoryCode, displayName, filterCode, isActive (all preserved)
 *   - createdAt, updatedAt (preserved when present in v1)
 *
 * Deduplication: v2 has unique index on (displayName, categoryCode). We match
 * by (categoryCode, filterCode) first; if a v2 doc exists we update it with v1
 * data. If not, we insert. On duplicate key (e.g. same displayName+categoryCode),
 * we find and update that document so no v1 record is dropped.
 *
 * Usage:
 *   npm run migrate:filters-to-master-config-v2
 *   or
 *   npx ts-node -r tsconfig-paths/register src/scripts/migrate-filters-to-master-config-v2.ts
 */

import { MongoClient, Db, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

const V1_FILTERS_COLLECTION = 'filters';
const V2_MASTER_CONFIG_COLLECTION = 'master_configs_v2';

// ============================================
// Types
// ============================================

interface MigrationStats {
  collection: string;
  processed: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: number;
  errorDetails: Array<{ id: string; error: string }>;
}

// ============================================
// Helpers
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

function trimString(value: any): string {
  if (value == null) return '';
  return String(value).trim();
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
  console.log(`   Processed : ${stats.processed}`);
  console.log(`   ✅ Inserted: ${stats.inserted}`);
  console.log(`   🔄 Updated : ${stats.updated}`);
  console.log(`   ⏭️  Skipped : ${stats.skipped}`);
  console.log(`   ❌ Errors  : ${stats.errors}`);
  if (stats.errors > 0 && stats.errorDetails.length > 0) {
    console.log(`   Error samples (first 5):`);
    stats.errorDetails.slice(0, 5).forEach((e) => {
      console.log(`     - ${e.id}: ${e.error}`);
    });
  }
}

// ============================================
// Migration
// ============================================

async function migrateFiltersToMasterConfigV2(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: `${V1_FILTERS_COLLECTION} → ${V2_MASTER_CONFIG_COLLECTION}`,
    processed: 0,
    inserted: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  if (!(await collectionExists(db, V1_FILTERS_COLLECTION))) {
    console.log(`   ℹ️  Source collection '${V1_FILTERS_COLLECTION}' does not exist. Nothing to migrate.`);
    return stats;
  }

  const v1Filters = await db.collection(V1_FILTERS_COLLECTION).find({}).toArray();
  stats.processed = v1Filters.length;

  for (const filter of v1Filters) {
    const docId = String(filter._id);
    try {
      const categoryName = trimString(filter.categoryName ?? filter.category ?? '');
      const categoryCode = trimString(filter.categoryCode ?? filter.code ?? '');
      const displayName = trimString(filter.displayName ?? filter.name ?? '');
      const filterCode = trimString(filter.filterCode ?? filter.value ?? '');
      const isActive = filter.isActive !== undefined ? Boolean(filter.isActive) : true;
      const createdAt = toUTCDate(filter.createdAt) ?? new Date();
      const updatedAt = toUTCDate(filter.updatedAt) ?? new Date();

      if (!categoryCode || !filterCode) {
        stats.errors++;
        stats.errorDetails.push({
          id: docId,
          error: 'Missing categoryCode or filterCode',
        });
        continue;
      }

      const v2Payload = {
        categoryName: categoryName || categoryCode,
        categoryCode,
        displayName: displayName || filterCode,
        filterCode,
        isActive,
        createdAt,
        updatedAt,
      };

      // Try to find existing v2 doc by (categoryCode, filterCode)
      const existingByCode = await db.collection(V2_MASTER_CONFIG_COLLECTION).findOne({
        categoryCode,
        filterCode,
      });

      if (existingByCode) {
        await db.collection(V2_MASTER_CONFIG_COLLECTION).updateOne(
          { _id: existingByCode._id },
          {
            $set: {
              ...v2Payload,
              updatedAt: new Date(),
            },
          },
        );
        stats.updated++;
        continue;
      }

      // Insert new document; preserve v1 _id so any references to filter _id still resolve
      const v2Id = toObjectId(filter._id) || new ObjectId();
      try {
        await db.collection(V2_MASTER_CONFIG_COLLECTION).insertOne({
          _id: v2Id,
          ...v2Payload,
        });
        stats.inserted++;
      } catch (insertError: any) {
        if (insertError.code === 11000) {
          // Duplicate key (e.g. displayName + categoryCode) – find and update instead
          const existingByDisplay = await db.collection(V2_MASTER_CONFIG_COLLECTION).findOne({
            displayName: v2Payload.displayName,
            categoryCode: v2Payload.categoryCode,
          });
          if (existingByDisplay) {
            await db.collection(V2_MASTER_CONFIG_COLLECTION).updateOne(
              { _id: existingByDisplay._id },
              {
                $set: {
                  ...v2Payload,
                  updatedAt: new Date(),
                },
              },
            );
            stats.updated++;
          } else {
            stats.errors++;
            stats.errorDetails.push({ id: docId, error: insertError.message });
          }
        } else {
          stats.errors++;
          stats.errorDetails.push({ id: docId, error: insertError.message });
        }
      }
    } catch (error: any) {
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
  console.log('║         FILTERS → MASTER CONFIG V2 MIGRATION (NO DATA LOSS)         ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');
  console.log(`\n📅 Started at: ${new Date().toISOString()} (UTC)\n`);

  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    console.log('✅ Connected to MongoDB\n');

    const db = client.db();

    const v1Count = await safeCount(db, V1_FILTERS_COLLECTION);
    const v2CountBefore = await safeCount(db, V2_MASTER_CONFIG_COLLECTION);
    console.log('📊 Pre-migration counts:');
    console.log(`   ${V1_FILTERS_COLLECTION}: ${v1Count}`);
    console.log(`   ${V2_MASTER_CONFIG_COLLECTION}: ${v2CountBefore}`);

    const stats = await migrateFiltersToMasterConfigV2(db);
    printStats(stats);

    const v2CountAfter = await safeCount(db, V2_MASTER_CONFIG_COLLECTION);
    console.log(`\n📊 Post-migration: ${V2_MASTER_CONFIG_COLLECTION}: ${v2CountAfter}`);

    const duration = Math.round((Date.now() - startTime) / 1000);
    console.log(`\n📅 Completed at: ${new Date().toISOString()} (UTC)`);
    console.log(`⏱️  Duration: ${duration}s`);

    const totalHandled = stats.inserted + stats.updated;
    if (stats.errors === 0 && totalHandled >= stats.processed) {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  🎉 MIGRATION SUCCESSFUL! All filters migrated with no data loss.   ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    } else if (stats.errors > 0) {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  ⚠️  MIGRATION COMPLETED WITH ERRORS. Review the log above.          ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    }

    await client.close();
    return stats.errors;
  } catch (error) {
    console.error('\n💥 MIGRATION FAILED:', error);
    await client.close().catch(() => {});
    throw error;
  }
}

if (require.main === module) {
  runMigration()
    .then((errorCount) => {
      process.exit(errorCount > 0 ? 1 : 0);
    })
    .catch((err) => {
      console.error('💥 Fatal error:', err);
      process.exit(1);
    });
}

export { runMigration, migrateFiltersToMasterConfigV2 };
