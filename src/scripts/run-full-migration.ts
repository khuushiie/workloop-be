/**
 * Full Migration Runner
 *
 * This script runs the complete migration process:
 * 1. Creates backup of existing data
 * 2. Runs the migration to normalized schema
 * 3. Runs comprehensive verification
 * 4. Reports final status
 *
 * Usage:
 *   npx ts-node src/scripts/run-full-migration.ts
 *
 * Or with npm script:
 *   npm run migrate:normalized
 */

import { MongoClient } from "mongodb";
import * as dotenv from "dotenv";

// Load environment variables
dotenv.config();

async function runFullMigration() {
  console.log("\n");
  console.log(
    "╔══════════════════════════════════════════════════════════════════════╗",
  );
  console.log(
    "║                    HRMS DATABASE MIGRATION                            ║",
  );
  console.log(
    "║              Migrating to Normalized Schema                          ║",
  );
  console.log(
    "╚══════════════════════════════════════════════════════════════════════╝",
  );
  console.log(`\n📅 Started at: ${new Date().toISOString()} (UTC)\n`);

  const startTime = Date.now();
  const mongoUri =
    process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms";

  try {
    // ============================================
    // PHASE 1: PRE-MIGRATION CHECKS
    // ============================================
    console.log("═".repeat(70));
    console.log("PHASE 1: PRE-MIGRATION CHECKS");
    console.log("═".repeat(70));

    const client = new MongoClient(mongoUri);
    await client.connect();
    console.log("\n✅ Database connection established");

    const db = client.db();

    // Check if migration already ran
    const metadata = await db.collection("migration_metadata").findOne({
      type: "normalized_schema_migration",
      status: "completed",
    });

    if (metadata) {
      console.log(
        "\n⚠️  WARNING: Migration appears to have already been completed!",
      );
      console.log(`   Last migration: ${metadata.completedAt}`);

      const userProfileCount = await db
        .collection("user_profiles")
        .countDocuments();
      if (userProfileCount > 0) {
        console.log(`\n   Current user_profiles count: ${userProfileCount}`);
        console.log("\n   To re-run migration, please:");
        console.log(
          "   1. Drop the new collections (user_profiles, employment_info, etc.)",
        );
        console.log("   2. Delete the migration_metadata document");
        console.log("   3. Run this script again");
        console.log("\n   Skipping migration, running verification only...");

        await client.close();

        // Run verification only
        const { runVerification } = await import("./verify-migration");
        const verificationResult = await runVerification();

        return verificationResult;
      }
    }

    // Store original counts
    const originalCounts = {
      users: await db.collection("users").countDocuments(),
      attendances: await db
        .collection("attendances")
        .countDocuments()
        .catch(() => 0),
      leaverequests: await db
        .collection("leaverequests")
        .countDocuments()
        .catch(() => 0),
      timesheets: await db
        .collection("timesheets")
        .countDocuments()
        .catch(() => 0),
      payrolls: await db
        .collection("payrolls")
        .countDocuments()
        .catch(() => 0),
    };

    console.log("\n📊 Current Database Status:");
    console.log(`   Users: ${originalCounts.users}`);
    console.log(`   Attendances: ${originalCounts.attendances}`);
    console.log(`   Leave Requests: ${originalCounts.leaverequests}`);
    console.log(`   Timesheets: ${originalCounts.timesheets}`);
    console.log(`   Payrolls: ${originalCounts.payrolls}`);

    if (originalCounts.users === 0) {
      console.log("\n⚠️  No users found in database. Nothing to migrate.");
      await client.close();
      return;
    }

    await client.close();

    // ============================================
    // PHASE 2: RUN MIGRATION
    // ============================================
    console.log("\n\n" + "═".repeat(70));
    console.log("PHASE 2: RUNNING MIGRATION");
    console.log("═".repeat(70) + "\n");

    const { runMigration } = await import("./migrate-to-normalized-schema");
    await runMigration();

    // ============================================
    // PHASE 3: RUN VERIFICATION
    // ============================================
    console.log("\n\n" + "═".repeat(70));
    console.log("PHASE 3: RUNNING VERIFICATION");
    console.log("═".repeat(70) + "\n");

    const { runVerification } = await import("./verify-migration");
    const verificationResult = await runVerification();

    // ============================================
    // FINAL REPORT
    // ============================================
    const endTime = Date.now();
    const duration = Math.round((endTime - startTime) / 1000);

    console.log("\n\n" + "═".repeat(70));
    console.log("MIGRATION COMPLETE");
    console.log("═".repeat(70));
    console.log(`\n📅 Completed at: ${new Date().toISOString()} (UTC)`);
    console.log(`⏱️  Total Duration: ${duration} seconds`);
    console.log(`\n📊 Verification Summary:`);
    console.log(`   ✅ Passed: ${verificationResult.passCount}`);
    console.log(`   ❌ Failed: ${verificationResult.failCount}`);
    console.log(`   ⚠️  Warnings: ${verificationResult.warnCount}`);
    console.log(`   ⏭️  Skipped: ${verificationResult.skipCount}`);
    console.log(
      `   📊 Data Integrity Score: ${verificationResult.dataIntegrityScore}%`,
    );

    if (verificationResult.failCount === 0) {
      console.log(
        "\n╔══════════════════════════════════════════════════════════════════════╗",
      );
      console.log(
        "║  🎉 MIGRATION SUCCESSFUL! All critical checks passed.                 ║",
      );
      console.log(
        "╚══════════════════════════════════════════════════════════════════════╝\n",
      );
    } else {
      console.log(
        "\n╔══════════════════════════════════════════════════════════════════════╗",
      );
      console.log(
        "║  ⚠️  MIGRATION COMPLETED WITH ISSUES. Please review failed checks.    ║",
      );
      console.log(
        "╚══════════════════════════════════════════════════════════════════════╝\n",
      );
    }

    return verificationResult;
  } catch (error) {
    console.error("\n💥 MIGRATION FAILED:", error);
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
      console.error("💥 Fatal error:", error);
      process.exit(1);
    });
}

export { runFullMigration };
