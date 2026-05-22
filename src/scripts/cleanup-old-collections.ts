/**
 * Cleanup Old Collections Script
 *
 * This script removes backup collections and old collections that are no longer needed
 * after the migration to the normalized schema.
 */

import { MongoClient } from "mongodb";
import * as dotenv from "dotenv";

dotenv.config();

// Collections to delete
const COLLECTIONS_TO_DELETE = [
  // Backup collections created during migration
  "users_backup",

  // Old collections that were merged into leave_transactions
  "leavecredits",
  "leakedebits", // Typo version
  "leavedebit", // Singular version
  "leaveDebits", // CamelCase version
  "leavedebits", // Lowercase version

  // Old education/employment collections (data moved to new collections)
  "educationdetails",
  "previousemployments",

  // Migration metadata (optional - comment out if you want to keep)
  // "migration_metadata",
];

async function cleanupOldCollections() {
  console.log("🧹 Starting Cleanup of Old Collections...");
  console.log("=".repeat(70));
  console.log(`📅 Started at: ${new Date().toISOString()} (UTC)`);
  console.log("=".repeat(70));

  const mongoUri =
    process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms";
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    console.log("✅ Connected to MongoDB\n");

    const db = client.db();

    // Get list of all collections in the database
    const existingCollections = await db.listCollections().toArray();
    const collectionNames = existingCollections.map((c) => c.name);

    console.log("📋 Collections in database:");
    collectionNames.forEach((name) => console.log(`   - ${name}`));
    console.log("");

    // Find backup collections (collections ending with _backup)
    const backupCollections = collectionNames.filter((name) =>
      name.endsWith("_backup"),
    );

    // Combine with predefined collections to delete
    const allToDelete = [
      ...new Set([...COLLECTIONS_TO_DELETE, ...backupCollections]),
    ];

    console.log("🗑️  Collections marked for deletion:");
    let deletedCount = 0;
    let skippedCount = 0;

    for (const collectionName of allToDelete) {
      if (collectionNames.includes(collectionName)) {
        try {
          // Get document count before deletion
          const count = await db.collection(collectionName).countDocuments();

          // Drop the collection
          await db.collection(collectionName).drop();

          console.log(`   ✅ Deleted: ${collectionName} (${count} documents)`);
          deletedCount++;
        } catch (error: any) {
          console.log(
            `   ❌ Failed to delete ${collectionName}: ${error.message}`,
          );
        }
      } else {
        console.log(`   ⏭️  Skipped: ${collectionName} (not found)`);
        skippedCount++;
      }
    }

    console.log("\n" + "=".repeat(70));
    console.log("📊 CLEANUP SUMMARY");
    console.log("=".repeat(70));
    console.log(`   🗑️  Collections deleted: ${deletedCount}`);
    console.log(`   ⏭️  Collections skipped: ${skippedCount}`);
    console.log("=".repeat(70));

    // Show remaining collections
    const remainingCollections = await db.listCollections().toArray();
    console.log("\n📋 Remaining collections:");
    remainingCollections.forEach((c) => console.log(`   - ${c.name}`));

    console.log("\n🎉 Cleanup completed successfully!");
  } catch (error) {
    console.error("💥 Cleanup failed:", error);
    throw error;
  } finally {
    await client.close();
  }
}

// Run if executed directly
if (require.main === module) {
  cleanupOldCollections()
    .then(() => {
      console.log("\n🏁 Cleanup script finished");
      console.log(`📅 Completed at: ${new Date().toISOString()} (UTC)`);
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Fatal error:", error);
      process.exit(1);
    });
}

export { cleanupOldCollections };
