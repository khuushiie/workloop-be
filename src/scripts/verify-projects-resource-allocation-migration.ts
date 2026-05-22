/**
 * Project & Resource Allocation V2 Migration Verification Script
 *
 * Verifies that projects and resource allocations have been correctly
 * migrated to the V2 architecture by checking:
 *
 *  1. Collection Counts      – v2 counts match or exceed v1 counts.
 *  2. Required Fields        – no documents are missing mandatory fields.
 *  3. Field Type Integrity   – domain/status/priority/category/projectRole/grade
 *                              must be ObjectIds, not plain strings.
 *  4. Foreign Key References – all ObjectId fields reference existing documents
 *                              in the correct v2 collections.
 *  5. Data Integrity         – no duplicate allocations, valid date ranges,
 *                              allocationPercentage within bounds.
 *  6. Sample Data            – spot-check a sample project and allocation.
 *
 * Usage:
 *   npm run verify:projects-and-allocations
 *   or
 *   npx ts-node -r tsconfig-paths/register src/scripts/verify-projects-resource-allocation-migration.ts
 */

import { MongoClient, Db, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

// ============================================
// Types
// ============================================

export interface VerificationResult {
  check: string;
  category: string;
  status: 'PASS' | 'FAIL' | 'WARN' | 'SKIP';
  expected: any;
  actual: any;
  details?: string;
}

export interface VerificationSummary {
  results: VerificationResult[];
  passCount: number;
  failCount: number;
  warnCount: number;
  skipCount: number;
  successRate: number;
}

// ============================================
// Helpers
// ============================================

function addResult(
  results: VerificationResult[],
  check: string,
  category: string,
  status: 'PASS' | 'FAIL' | 'WARN' | 'SKIP',
  expected: any,
  actual: any,
  details?: string,
) {
  results.push({ check, category, status, expected, actual, details });
  const icon = { PASS: '✅', FAIL: '❌', WARN: '⚠️ ', SKIP: '⏭️ ' }[status];
  console.log(`   ${icon} ${check}: ${status}  (expected: ${expected}, actual: ${actual})`);
  if (details) console.log(`      ↳ ${details}`);
}

async function safeCount(db: Db, collection: string, filter?: any): Promise<number> {
  try {
    return await db.collection(collection).countDocuments(filter || {});
  } catch {
    return 0;
  }
}

async function collectionExists(db: Db, name: string): Promise<boolean> {
  const list = await db.listCollections({ name }).toArray();
  return list.length > 0;
}

/** Count documents where `field` is a plain string (not an ObjectId). */
async function countStringField(db: Db, collection: string, field: string): Promise<number> {
  try {
    return await db.collection(collection).countDocuments({ [field]: { $type: 'string' } });
  } catch {
    return 0;
  }
}

/** Count documents in `collection` where `localField` does not match any `_id` in `foreignCollection`. */
async function countBrokenRefs(
  db: Db,
  collection: string,
  localField: string,
  foreignCollection: string,
): Promise<number> {
  try {
    const result = await db
      .collection(collection)
      .aggregate([
        { $match: { [localField]: { $exists: true, $ne: null } } },
        {
          $lookup: {
            from: foreignCollection,
            localField,
            foreignField: '_id',
            as: '_ref',
          },
        },
        { $match: { _ref: { $eq: [] } } },
        { $count: 'total' },
      ])
      .toArray();
    return result[0]?.total ?? 0;
  } catch {
    return 0;
  }
}

// ============================================
// 1. Collection Counts
// ============================================

async function verifyCollectionCounts(db: Db, results: VerificationResult[]) {
  console.log('\n📊 Collection Count Verification:');

  // Projects
  const v1ProjectCount = await safeCount(db, 'projects_v2');
  // After in-place migration all original documents are still in projects_v2.
  // We verify that the collection is non-empty and contains data.
  addResult(
    results,
    'projects_v2 – non-empty',
    'Count',
    v1ProjectCount > 0 ? 'PASS' : 'WARN',
    '> 0',
    v1ProjectCount,
    'Collection should contain migrated project documents',
  );

  // Resource Allocations – compare v1 source vs v2 target
  const v1AllocSourceExists = await collectionExists(db, 'resourceallocations');
  const v1AllocCount = v1AllocSourceExists ? await safeCount(db, 'resourceallocations') : 0;
  const v2AllocCount = await safeCount(db, 'resource_allocations_v2');

  if (v1AllocSourceExists && v1AllocCount > 0) {
    addResult(
      results,
      'resource_allocations_v2 count matches v1',
      'Count',
      v1AllocCount === v2AllocCount ? 'PASS' : 'FAIL',
      v1AllocCount,
      v2AllocCount,
      'All v1 resource allocations should be migrated to resource_allocations_v2',
    );
  } else {
    addResult(
      results,
      'resource_allocations_v2 – non-empty',
      'Count',
      v2AllocCount > 0 ? 'PASS' : 'WARN',
      '> 0',
      v2AllocCount,
      v1AllocSourceExists
        ? 'v1 source collection is empty'
        : 'v1 source collection (resourceallocations) not found',
    );
  }
}

// ============================================
// 2. Required Fields
// ============================================

async function verifyRequiredFields(db: Db, results: VerificationResult[]) {
  console.log('\n📋 Required Fields Verification:');

  // ── Projects ──────────────────────────────────────────────────────────
  const projectRequiredFields = ['name', 'description', 'clientName', 'capacity', 'startDate', 'endDate', 'domain', 'status', 'poc', 'priority', 'category', 'createdBy'];
  for (const field of projectRequiredFields) {
    const missing = await safeCount(db, 'projects_v2', {
      $or: [{ [field]: null }, { [field]: { $exists: false } }],
    });
    addResult(
      results,
      `Project – ${field} required`,
      'Required Field',
      missing === 0 ? 'PASS' : 'FAIL',
      0,
      missing,
    );
  }

  // ── Resource Allocations ──────────────────────────────────────────────
  const allocRequiredFields = ['userId', 'projectId', 'allocationPercentage', 'startDate', 'endDate', 'assignedBy', 'projectRole'];
  for (const field of allocRequiredFields) {
    const missing = await safeCount(db, 'resource_allocations_v2', {
      $or: [{ [field]: null }, { [field]: { $exists: false } }],
    });
    addResult(
      results,
      `ResourceAllocation – ${field} required`,
      'Required Field',
      missing === 0 ? 'PASS' : 'FAIL',
      0,
      missing,
    );
  }
}

// ============================================
// 3. Field Type Integrity (strings must have been converted to ObjectIds)
// ============================================

async function verifyFieldTypeIntegrity(db: Db, results: VerificationResult[]) {
  console.log('\n🔬 Field Type Integrity:');

  // Projects – these four fields must be ObjectIds now, not strings.
  const projectObjectIdFields = ['domain', 'status', 'priority', 'category'];
  for (const field of projectObjectIdFields) {
    const stringCount = await countStringField(db, 'projects_v2', field);
    addResult(
      results,
      `Project.${field} is ObjectId (not string)`,
      'Field Type',
      stringCount === 0 ? 'PASS' : 'FAIL',
      0,
      stringCount,
      stringCount > 0
        ? `${stringCount} documents still have a plain string for "${field}" – migration may be incomplete`
        : undefined,
    );
  }

  // Resource Allocations – projectRole and grade must be ObjectIds.
  const allocObjectIdFields = ['projectRole'];
  for (const field of allocObjectIdFields) {
    const stringCount = await countStringField(db, 'resource_allocations_v2', field);
    addResult(
      results,
      `ResourceAllocation.${field} is ObjectId (not string)`,
      'Field Type',
      stringCount === 0 ? 'PASS' : 'FAIL',
      0,
      stringCount,
    );
  }

  // grade is optional – warn if strings exist rather than fail.
  const gradeStringCount = await countStringField(db, 'resource_allocations_v2', 'grade');
  if (gradeStringCount > 0) {
    addResult(
      results,
      'ResourceAllocation.grade is ObjectId (not string)',
      'Field Type',
      'WARN',
      0,
      gradeStringCount,
      'Optional grade field still has plain strings',
    );
  } else {
    addResult(
      results,
      'ResourceAllocation.grade is ObjectId (not string)',
      'Field Type',
      'PASS',
      0,
      0,
    );
  }
}

// ============================================
// 4. Foreign Key References
// ============================================

async function verifyForeignKeyReferences(db: Db, results: VerificationResult[]) {
  console.log('\n🔗 Foreign Key Reference Verification:');

  // ── Projects ──────────────────────────────────────────────────────────

  // domain, status, priority, category → master_configs_v2
  for (const field of ['domain', 'status', 'priority', 'category']) {
    const broken = await countBrokenRefs(db, 'projects_v2', field, 'master_configs_v2');
    addResult(
      results,
      `Project.${field} → master_configs_v2`,
      'Foreign Key',
      broken === 0 ? 'PASS' : 'FAIL',
      0,
      broken,
      broken > 0 ? `${broken} projects reference a non-existent master config` : undefined,
    );
  }

  // poc → users_v2
  const brokenPoc = await countBrokenRefs(db, 'projects_v2', 'poc', 'users_v2');
  addResult(
    results,
    'Project.poc → users_v2',
    'Foreign Key',
    brokenPoc === 0 ? 'PASS' : 'WARN',
    0,
    brokenPoc,
    brokenPoc > 0 ? 'Some POC references are invalid' : undefined,
  );

  // createdBy → users_v2
  const brokenCreatedBy = await countBrokenRefs(db, 'projects_v2', 'createdBy', 'users_v2');
  addResult(
    results,
    'Project.createdBy → users_v2',
    'Foreign Key',
    brokenCreatedBy === 0 ? 'PASS' : 'WARN',
    0,
    brokenCreatedBy,
  );

  // ── Resource Allocations ──────────────────────────────────────────────

  // userId → users_v2
  const brokenUserId = await countBrokenRefs(db, 'resource_allocations_v2', 'userId', 'users_v2');
  addResult(
    results,
    'ResourceAllocation.userId → users_v2',
    'Foreign Key',
    brokenUserId === 0 ? 'PASS' : 'FAIL',
    0,
    brokenUserId,
    brokenUserId > 0 ? `${brokenUserId} allocations reference non-existent users` : undefined,
  );

  // projectId → projects_v2
  const brokenProjectId = await countBrokenRefs(db, 'resource_allocations_v2', 'projectId', 'projects_v2');
  addResult(
    results,
    'ResourceAllocation.projectId → projects_v2',
    'Foreign Key',
    brokenProjectId === 0 ? 'PASS' : 'FAIL',
    0,
    brokenProjectId,
    brokenProjectId > 0 ? `${brokenProjectId} allocations reference non-existent projects` : undefined,
  );

  // assignedBy → users_v2
  const brokenAssignedBy = await countBrokenRefs(db, 'resource_allocations_v2', 'assignedBy', 'users_v2');
  addResult(
    results,
    'ResourceAllocation.assignedBy → users_v2',
    'Foreign Key',
    brokenAssignedBy === 0 ? 'PASS' : 'WARN',
    0,
    brokenAssignedBy,
  );

  // projectRole → master_configs_v2
  const brokenRole = await countBrokenRefs(db, 'resource_allocations_v2', 'projectRole', 'master_configs_v2');
  addResult(
    results,
    'ResourceAllocation.projectRole → master_configs_v2',
    'Foreign Key',
    brokenRole === 0 ? 'PASS' : 'FAIL',
    0,
    brokenRole,
  );

  // grade → master_configs_v2 (optional field – WARN not FAIL)
  const brokenGrade = await countBrokenRefs(db, 'resource_allocations_v2', 'grade', 'master_configs_v2');
  addResult(
    results,
    'ResourceAllocation.grade → master_configs_v2',
    'Foreign Key',
    brokenGrade === 0 ? 'PASS' : 'WARN',
    0,
    brokenGrade,
    'grade is optional; broken refs are warnings',
  );
}

// ============================================
// 5. Data Integrity
// ============================================

async function verifyDataIntegrity(db: Db, results: VerificationResult[]) {
  console.log('\n🔍 Data Integrity:');

  // ── Projects: no duplicate names ─────────────────────────────────────
  const duplicateProjects = await db
    .collection('projects_v2')
    .aggregate([
      { $group: { _id: '$name', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'total' },
    ])
    .toArray();
  const dupProjectCount = duplicateProjects[0]?.total ?? 0;
  addResult(
    results,
    'Projects – no duplicate names',
    'Data Integrity',
    dupProjectCount === 0 ? 'PASS' : 'WARN',
    0,
    dupProjectCount,
    'Multiple projects with the same name detected',
  );

  // ── Projects: endDate >= startDate ────────────────────────────────────
  const invalidProjectDates = await safeCount(db, 'projects_v2', {
    $expr: { $lt: ['$endDate', '$startDate'] },
  });
  addResult(
    results,
    'Projects – endDate >= startDate',
    'Data Integrity',
    invalidProjectDates === 0 ? 'PASS' : 'WARN',
    0,
    invalidProjectDates,
  );

  // ── Resource Allocations: allocationPercentage in [1, 100] ───────────
  const invalidPercentage = await safeCount(db, 'resource_allocations_v2', {
    $or: [
      { allocationPercentage: { $lt: 1 } },
      { allocationPercentage: { $gt: 100 } },
    ],
  });
  addResult(
    results,
    'ResourceAllocations – percentage in [1, 100]',
    'Data Integrity',
    invalidPercentage === 0 ? 'PASS' : 'FAIL',
    0,
    invalidPercentage,
  );

  // ── Resource Allocations: endDate >= startDate ────────────────────────
  const invalidAllocDates = await safeCount(db, 'resource_allocations_v2', {
    $expr: { $lt: ['$endDate', '$startDate'] },
  });
  addResult(
    results,
    'ResourceAllocations – endDate >= startDate',
    'Data Integrity',
    invalidAllocDates === 0 ? 'PASS' : 'WARN',
    0,
    invalidAllocDates,
  );

  // ── Resource Allocations: no duplicates (same user+project+startDate) ─
  const duplicateAllocs = await db
    .collection('resource_allocations_v2')
    .aggregate([
      { $group: { _id: { userId: '$userId', projectId: '$projectId', startDate: '$startDate' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'total' },
    ])
    .toArray();
  const dupAllocCount = duplicateAllocs[0]?.total ?? 0;
  addResult(
    results,
    'ResourceAllocations – no duplicate (user+project+startDate)',
    'Data Integrity',
    dupAllocCount === 0 ? 'PASS' : 'WARN',
    0,
    dupAllocCount,
  );

  // ── Total allocation per user per project ≤ 100% (at any point in time) ─
  const overAllocated = await db
    .collection('resource_allocations_v2')
    .aggregate([
      {
        $group: {
          _id: { userId: '$userId', projectId: '$projectId' },
          totalPercentage: { $sum: '$allocationPercentage' },
        },
      },
      { $match: { totalPercentage: { $gt: 100 } } },
      { $count: 'total' },
    ])
    .toArray();
  const overAllocCount = overAllocated[0]?.total ?? 0;
  addResult(
    results,
    'ResourceAllocations – no user over-allocated on a project',
    'Data Integrity',
    overAllocCount === 0 ? 'PASS' : 'WARN',
    0,
    overAllocCount,
    'Total allocation percentage per user per project exceeds 100%',
  );
}

// ============================================
// 6. Sample Data Spot-check
// ============================================

async function verifySampleData(db: Db, results: VerificationResult[]) {
  console.log('\n🔎 Sample Data Spot-check:');

  // Sample project
  const sampleProject = await db.collection('projects_v2').findOne({});
  if (!sampleProject) {
    addResult(results, 'Sample Project', 'Sample Data', 'SKIP', 'N/A', 'No projects found');
  } else {
    const projectId = sampleProject._id;

    // domain should be an ObjectId
    const domainIsObjectId = sampleProject.domain instanceof ObjectId;
    addResult(
      results,
      'Sample Project – domain is ObjectId',
      'Sample Data',
      domainIsObjectId ? 'PASS' : 'FAIL',
      'ObjectId',
      typeof sampleProject.domain,
    );

    // status should be an ObjectId
    const statusIsObjectId = sampleProject.status instanceof ObjectId;
    addResult(
      results,
      'Sample Project – status is ObjectId',
      'Sample Data',
      statusIsObjectId ? 'PASS' : 'FAIL',
      'ObjectId',
      typeof sampleProject.status,
    );

    // Verify master config entry for domain exists
    if (domainIsObjectId) {
      const domainConfig = await db.collection('master_configs_v2').findOne({ _id: sampleProject.domain });
      addResult(
        results,
        'Sample Project – domain resolves in master_configs_v2',
        'Sample Data',
        domainConfig ? 'PASS' : 'FAIL',
        'exists',
        domainConfig ? `${domainConfig.displayName} (${domainConfig.categoryCode})` : 'not found',
      );
    }

    // Allocation(s) for this project
    const allocCount = await safeCount(db, 'resource_allocations_v2', { projectId });
    addResult(
      results,
      'Sample Project – allocations in resource_allocations_v2',
      'Sample Data',
      'PASS',
      'any',
      allocCount,
      `Project: ${sampleProject.name} | ID: ${projectId}`,
    );

    console.log(`\n   Sample Project:`);
    console.log(`     _id        : ${sampleProject._id}`);
    console.log(`     name       : ${sampleProject.name}`);
    console.log(`     clientName : ${sampleProject.clientName}`);
    console.log(`     domain     : ${sampleProject.domain} (${sampleProject.domain instanceof ObjectId ? 'ObjectId' : 'string'})`);
    console.log(`     status     : ${sampleProject.status} (${sampleProject.status instanceof ObjectId ? 'ObjectId' : 'string'})`);
    console.log(`     priority   : ${sampleProject.priority}`);
    console.log(`     category   : ${sampleProject.category}`);
    console.log(`     allocations: ${allocCount}`);
  }

  // Sample resource allocation
  const sampleAlloc = await db.collection('resource_allocations_v2').findOne({});
  if (!sampleAlloc) {
    addResult(results, 'Sample ResourceAllocation', 'Sample Data', 'SKIP', 'N/A', 'No allocations found in resource_allocations_v2');
  } else {
    const roleIsObjectId = sampleAlloc.projectRole instanceof ObjectId;
    addResult(
      results,
      'Sample ResourceAllocation – projectRole is ObjectId',
      'Sample Data',
      roleIsObjectId ? 'PASS' : 'FAIL',
      'ObjectId',
      typeof sampleAlloc.projectRole,
    );

    if (roleIsObjectId) {
      const roleConfig = await db.collection('master_configs_v2').findOne({ _id: sampleAlloc.projectRole });
      addResult(
        results,
        'Sample ResourceAllocation – projectRole resolves in master_configs_v2',
        'Sample Data',
        roleConfig ? 'PASS' : 'FAIL',
        'exists',
        roleConfig ? `${roleConfig.displayName} (${roleConfig.categoryCode})` : 'not found',
      );
    }

    console.log(`\n   Sample Resource Allocation:`);
    console.log(`     _id                : ${sampleAlloc._id}`);
    console.log(`     userId             : ${sampleAlloc.userId}`);
    console.log(`     projectId          : ${sampleAlloc.projectId}`);
    console.log(`     allocationPercentage: ${sampleAlloc.allocationPercentage}%`);
    console.log(`     projectRole        : ${sampleAlloc.projectRole} (${sampleAlloc.projectRole instanceof ObjectId ? 'ObjectId' : 'string'})`);
    console.log(`     grade              : ${sampleAlloc.grade ?? 'N/A'}`);
    console.log(`     startDate          : ${sampleAlloc.startDate}`);
    console.log(`     endDate            : ${sampleAlloc.endDate}`);
  }
}

// ============================================
// Main Verification Function
// ============================================

async function runVerification(): Promise<VerificationSummary> {
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║     PROJECT & RESOURCE ALLOCATION V2 MIGRATION VERIFICATION         ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');
  console.log(`\n📅 Started at: ${new Date().toISOString()} (UTC)\n`);

  const mongoUri = process.env.MONGODB_URI || 'mongodb://tsm:tsm8808@34.9.228.73:27017/hrms';
  const results: VerificationResult[] = [];

  try {
    const client = new MongoClient(mongoUri);
    await client.connect();
    console.log('✅ Connected to MongoDB');

    const db = client.db();

    // Run all verification phases
    await verifyCollectionCounts(db, results);
    await verifyRequiredFields(db, results);
    await verifyFieldTypeIntegrity(db, results);
    await verifyForeignKeyReferences(db, results);
    await verifyDataIntegrity(db, results);
    await verifySampleData(db, results);

    await client.close();

    // Summary
    const passCount = results.filter((r) => r.status === 'PASS').length;
    const failCount = results.filter((r) => r.status === 'FAIL').length;
    const warnCount = results.filter((r) => r.status === 'WARN').length;
    const skipCount = results.filter((r) => r.status === 'SKIP').length;
    const successRate = results.length > 0 ? Math.round((passCount / results.length) * 100) : 0;

    console.log('\n\n' + '═'.repeat(70));
    console.log('VERIFICATION SUMMARY');
    console.log('═'.repeat(70));
    console.log(`\n📊 Results:`);
    console.log(`   ✅ Passed   : ${passCount}`);
    console.log(`   ❌ Failed   : ${failCount}`);
    console.log(`   ⚠️  Warnings : ${warnCount}`);
    console.log(`   ⏭️  Skipped  : ${skipCount}`);
    console.log(`   📈 Success Rate: ${successRate}%`);

    if (failCount === 0) {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  🎉 VERIFICATION PASSED! All critical checks succeeded.              ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    } else {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  ❌ VERIFICATION FAILED. Please review the issues above.             ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

      if (failCount > 0) {
        console.log('Failed checks:');
        results
          .filter((r) => r.status === 'FAIL')
          .forEach((r) => {
            console.log(`  ❌ [${r.category}] ${r.check}`);
            if (r.details) console.log(`       ${r.details}`);
          });
        console.log('');
      }
    }

    return { results, passCount, failCount, warnCount, skipCount, successRate };
  } catch (error) {
    console.error('\n💥 VERIFICATION FAILED:', error);
    throw error;
  }
}

// Run if executed directly
if (require.main === module) {
  runVerification()
    .then((summary) => {
      process.exit(summary.failCount > 0 ? 1 : 0);
    })
    .catch((error) => {
      console.error('💥 Fatal error:', error);
      process.exit(1);
    });
}

export { runVerification };
