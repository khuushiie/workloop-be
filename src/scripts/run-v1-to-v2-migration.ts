/**
 * V1 to V2 Full Migration Runner
 * 
 * Runs the complete V1 to V2 migration process:
 * 1. Pre-migration checks
 * 2. Runs migration to V2 architecture
 * 3. Runs verification
 * 4. Reports final status
 * 
 * Usage:
 *   npm run migrate:v1-to-v2:full
 */

import { MongoClient } from 'mongodb';
import * as dotenv from 'dotenv';
import type { VerificationSummary } from './verify-v2-migration';

dotenv.config();

async function runFullMigration(): Promise<VerificationSummary | undefined> {
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║              HRMS V1 TO V2 FULL MIGRATION                            ║');
  console.log('║         Migrating to V2 Architecture with Verification              ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');
  console.log(`\n📅 Started at: ${new Date().toISOString()} (UTC)\n`);

  const startTime = Date.now();
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';

  try {
    // ============================================
    // PHASE 1: PRE-MIGRATION CHECKS
    // ============================================
    console.log('═'.repeat(70));
    console.log('PHASE 1: PRE-MIGRATION CHECKS');
    console.log('═'.repeat(70));

    const client = new MongoClient(mongoUri);
    await client.connect();
    console.log('\n✅ Database connection established');

    const db = client.db();

    // Check if migration already ran
    const metadata = await db.collection('migration_metadata').findOne({
      type: 'v1_to_v2_migration',
      status: 'completed',
    });

    if (metadata) {
      console.log('\n⚠️  WARNING: V2 Migration appears to have already been completed!');
      console.log(`   Last migration: ${metadata.completedAt}`);

      const usersV2Count = await db.collection('users_v2').countDocuments();
      if (usersV2Count > 0) {
        console.log(`\n   Current users_v2 count: ${usersV2Count}`);
        console.log('\n   To re-run migration, please:');
        console.log('   1. Drop all V2 collections (users_v2, user_profiles_v2, etc.)');
        console.log('   2. Delete the migration_metadata document with type "v1_to_v2_migration"');
        console.log('   3. Run this script again');
        console.log('\n   Skipping migration, running verification only...');

        await client.close();

        // Run verification only
        const { runVerification } = await import('./verify-v2-migration');
        const verificationResult = await runVerification();

        return verificationResult;
      }
    }

    // Check V1 data exists
    const v1UserCount = await db.collection('users').countDocuments();
    console.log(`\n📊 V1 Database Status:`);
    console.log(`   Users (V1): ${v1UserCount}`);

    if (v1UserCount === 0) {
      console.log('\n⚠️  No V1 users found in database. Nothing to migrate.');
      await client.close();
      return undefined;
    }

    await client.close();

    // ============================================
    // PHASE 2: RUN MIGRATION
    // ============================================
    console.log('\n\n' + '═'.repeat(70));
    console.log('PHASE 2: RUNNING MIGRATION');
    console.log('═'.repeat(70) + '\n');

    const { runMigration } = await import('./migrate-v1-to-v2');
    await runMigration();

    // ============================================
    // PHASE 3: RUN VERIFICATION
    // ============================================
    console.log('\n\n' + '═'.repeat(70));
    console.log('PHASE 3: RUNNING VERIFICATION');
    console.log('═'.repeat(70) + '\n');

    const { runVerification } = await import('./verify-v2-migration');
    const verificationResult = await runVerification();

    // ============================================
    // FINAL REPORT
    // ============================================
    const endTime = Date.now();
    const duration = Math.round((endTime - startTime) / 1000);

    console.log('\n\n' + '═'.repeat(70));
    console.log('MIGRATION COMPLETE');
    console.log('═'.repeat(70));
    console.log(`\n📅 Completed at: ${new Date().toISOString()} (UTC)`);
    console.log(`⏱️  Total Duration: ${duration} seconds`);
    console.log(`\n📊 Verification Summary:`);
    console.log(`   ✅ Passed: ${verificationResult.passCount}`);
    console.log(`   ❌ Failed: ${verificationResult.failCount}`);
    console.log(`   ⚠️  Warnings: ${verificationResult.warnCount}`);
    console.log(`   ⏭️  Skipped: ${verificationResult.skipCount}`);
    console.log(`   📈 Success Rate: ${verificationResult.successRate}%`);

    if (verificationResult.failCount === 0) {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  🎉 V2 MIGRATION SUCCESSFUL! All critical checks passed.             ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    } else {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  ⚠️  MIGRATION COMPLETED WITH ISSUES. Please review failed checks.   ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    }

    return verificationResult;
  } catch (error) {
    console.error('\n💥 MIGRATION FAILED:', error);
    throw error;
  }
}

// Run if executed directly
if (require.main === module) {
  runFullMigration()
    .then((result) => {
      if (result && result.failCount > 0) {
        process.exit(1);
      }
      process.exit(0);
    })
    .catch((error) => {
      console.error('💥 Fatal error:', error);
      process.exit(1);
    });
}

export { runFullMigration };
