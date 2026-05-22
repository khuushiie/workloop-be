import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { InjectConnection } from "@nestjs/mongoose";
import { Connection } from "mongoose";

/**
 * Migration Script: Archive Old Individual KPI Data
 *
 * This script archives the old individual KPI assignments and scores to backup collections
 * before switching to the new set-based KPI system.
 *
 * Usage: npm run migration:archive-kpi-data
 */

async function archiveOldKpiData() {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const connection = app.get(Connection);
    const db = connection.db;

    console.log("🔄 Starting KPI data migration...\n");

    // Archive user_kpi_assignments
    console.log("📦 Archiving user_kpi_assignments...");
    const assignmentsCollection = db.collection("kpiassignments");
    const assignmentsCount = await assignmentsCollection.countDocuments();

    if (assignmentsCount > 0) {
      const assignments = await assignmentsCollection.find({}).toArray();
      await db.collection("kpiassignments_archived").insertMany(assignments);
      console.log(`✅ Archived ${assignmentsCount} KPI assignments`);
    } else {
      console.log("ℹ️  No KPI assignments to archive");
    }

    // Archive kpi_scores
    console.log("\n📦 Archiving kpi_scores...");
    const scoresCollection = db.collection("kpiscores");
    const scoresCount = await scoresCollection.countDocuments();

    if (scoresCount > 0) {
      const scores = await scoresCollection.find({}).toArray();
      await db.collection("kpiscores_archived").insertMany(scores);
      console.log(`✅ Archived ${scoresCount} KPI scores`);
    } else {
      console.log("ℹ️  No KPI scores to archive");
    }

    // Clear original collections
    console.log("\n🧹 Clearing original collections...");

    if (assignmentsCount > 0) {
      await assignmentsCollection.deleteMany({});
      console.log("✅ Cleared kpiassignments collection");
    }

    if (scoresCount > 0) {
      await scoresCollection.deleteMany({});
      console.log("✅ Cleared kpiscores collection");
    }

    console.log("\n✨ Migration completed successfully!");
    console.log(`\nSummary:`);
    console.log(`  - Assignments archived: ${assignmentsCount}`);
    console.log(`  - Scores archived: ${scoresCount}`);
    console.log(`\nArchived data can be found in:`);
    console.log(`  - kpiassignments_archived`);
    console.log(`  - kpiscores_archived`);
  } catch (error) {
    console.error("❌ Migration failed:", error);
    throw error;
  } finally {
    await app.close();
  }
}

// Run the migration
archiveOldKpiData()
  .then(() => {
    console.log("\n👋 Exiting...");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n💥 Fatal error:", error);
    process.exit(1);
  });
