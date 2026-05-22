import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  KpiAssignment,
  KpiAssignmentDocument,
} from "../kpi/schemas/assignment.schema";
import { KpiScore, KpiScoreDocument } from "../kpi/schemas/score.schema";
import { Types } from "mongoose";

async function migrateAllKpiData() {
  console.log("🚀 Starting comprehensive KPI data migration...");
  console.log(
    "This will migrate both KPI assignments and scores to use ObjectIds",
  );

  try {
    // Create NestJS application context
    const app = await NestFactory.createApplicationContext(AppModule);

    // Get the models
    const kpiAssignmentModel = app.get<Model<KpiAssignmentDocument>>(
      getModelToken(KpiAssignment.name),
    );
    const kpiScoreModel = app.get<Model<KpiScoreDocument>>(
      getModelToken(KpiScore.name),
    );

    let totalMigrated = 0;
    let totalErrors = 0;
    const allErrors: string[] = [];

    // ===== MIGRATE KPI ASSIGNMENTS =====
    console.log("\n📋 === MIGRATING KPI ASSIGNMENTS ===");

    const assignments = await kpiAssignmentModel.find({}).lean();
    console.log(`Found ${assignments.length} KPI assignments`);

    let assignmentMigratedCount = 0;
    let assignmentErrorCount = 0;

    for (const assignment of assignments) {
      try {
        const assignmentId = assignment._id;
        const currentUserId = assignment.userId;
        const currentKpiId = assignment.kpiId;

        let userIdNeedsMigration = false;
        let kpiIdNeedsMigration = false;

        // Check userId
        if (typeof currentUserId === "string") {
          if (Types.ObjectId.isValid(currentUserId)) {
            userIdNeedsMigration = true;
          } else {
            console.error(
              `❌ Assignment ${assignmentId}: Invalid userId string: ${currentUserId}`,
            );
            allErrors.push(
              `Assignment ${assignmentId}: Invalid userId string: ${currentUserId}`,
            );
            assignmentErrorCount++;
            continue;
          }
        }

        // Check kpiId
        if (typeof currentKpiId === "string") {
          if (Types.ObjectId.isValid(currentKpiId)) {
            kpiIdNeedsMigration = true;
          } else {
            console.error(
              `❌ Assignment ${assignmentId}: Invalid kpiId string: ${currentKpiId}`,
            );
            allErrors.push(
              `Assignment ${assignmentId}: Invalid kpiId string: ${currentKpiId}`,
            );
            assignmentErrorCount++;
            continue;
          }
        }

        // Only update if migration is needed
        if (userIdNeedsMigration || kpiIdNeedsMigration) {
          const updateData: any = {};

          if (userIdNeedsMigration) {
            updateData.userId = new Types.ObjectId(
              currentUserId as unknown as string,
            );
          }

          if (kpiIdNeedsMigration) {
            updateData.kpiId = new Types.ObjectId(
              currentKpiId as unknown as string,
            );
          }

          await kpiAssignmentModel.updateOne(
            { _id: assignmentId },
            { $set: updateData },
          );

          assignmentMigratedCount++;
          console.log(`✅ Migrated assignment ${assignmentId}`);
        }
      } catch (error) {
        console.error(
          `❌ Error migrating assignment ${assignment._id}:`,
          error,
        );
        allErrors.push(`Assignment ${assignment._id}: ${error.message}`);
        assignmentErrorCount++;
      }
    }

    // ===== MIGRATE KPI SCORES =====
    console.log("\n📊 === MIGRATING KPI SCORES ===");

    const scores = await kpiScoreModel.find({}).lean();
    console.log(`Found ${scores.length} KPI scores`);

    let scoreMigratedCount = 0;
    let scoreErrorCount = 0;

    for (const score of scores) {
      try {
        const scoreId = score._id;
        const currentUserId = score.userId;
        const currentKpiId = score.kpiId;

        let userIdNeedsMigration = false;
        let kpiIdNeedsMigration = false;

        // Check userId
        if (typeof currentUserId === "string") {
          if (Types.ObjectId.isValid(currentUserId)) {
            userIdNeedsMigration = true;
          } else {
            console.error(
              `❌ Score ${scoreId}: Invalid userId string: ${currentUserId}`,
            );
            allErrors.push(
              `Score ${scoreId}: Invalid userId string: ${currentUserId}`,
            );
            scoreErrorCount++;
            continue;
          }
        }

        // Check kpiId
        if (typeof currentKpiId === "string") {
          if (Types.ObjectId.isValid(currentKpiId)) {
            kpiIdNeedsMigration = true;
          } else {
            console.error(
              `❌ Score ${scoreId}: Invalid kpiId string: ${currentKpiId}`,
            );
            allErrors.push(
              `Score ${scoreId}: Invalid kpiId string: ${currentKpiId}`,
            );
            scoreErrorCount++;
            continue;
          }
        }

        // Only update if migration is needed
        if (userIdNeedsMigration || kpiIdNeedsMigration) {
          const updateData: any = {};

          if (userIdNeedsMigration) {
            updateData.userId = new Types.ObjectId(
              currentUserId as unknown as string,
            );
          }

          if (kpiIdNeedsMigration) {
            updateData.kpiId = new Types.ObjectId(
              currentKpiId as unknown as string,
            );
          }

          await kpiScoreModel.updateOne({ _id: scoreId }, { $set: updateData });

          scoreMigratedCount++;
          console.log(`✅ Migrated score ${scoreId}`);
        }
      } catch (error) {
        console.error(`❌ Error migrating score ${score._id}:`, error);
        allErrors.push(`Score ${score._id}: ${error.message}`);
        scoreErrorCount++;
      }
    }

    // ===== SUMMARY =====
    totalMigrated = assignmentMigratedCount + scoreMigratedCount;
    totalErrors = assignmentErrorCount + scoreErrorCount;

    console.log("\n📈 === MIGRATION SUMMARY ===");
    console.log(`KPI Assignments:`);
    console.log(`  - Total processed: ${assignments.length}`);
    console.log(`  - Migrated: ${assignmentMigratedCount}`);
    console.log(
      `  - Already correct: ${assignments.length - assignmentMigratedCount - assignmentErrorCount}`,
    );
    console.log(`  - Errors: ${assignmentErrorCount}`);

    console.log(`\nKPI Scores:`);
    console.log(`  - Total processed: ${scores.length}`);
    console.log(`  - Migrated: ${scoreMigratedCount}`);
    console.log(
      `  - Already correct: ${scores.length - scoreMigratedCount - scoreErrorCount}`,
    );
    console.log(`  - Errors: ${scoreErrorCount}`);

    console.log(`\nOverall:`);
    console.log(
      `  - Total records processed: ${assignments.length + scores.length}`,
    );
    console.log(`  - Total migrated: ${totalMigrated}`);
    console.log(`  - Total errors: ${totalErrors}`);

    if (allErrors.length > 0) {
      console.log("\n❌ Errors encountered:");
      allErrors.forEach((error) => console.log(`  - ${error}`));
    }

    // ===== VERIFICATION =====
    console.log("\n🔍 === VERIFICATION ===");

    // Verify assignments
    const assignmentVerification = await kpiAssignmentModel
      .find({
        $or: [{ userId: { $type: "string" } }, { kpiId: { $type: "string" } }],
      })
      .lean();

    // Verify scores
    const scoreVerification = await kpiScoreModel
      .find({
        $or: [{ userId: { $type: "string" } }, { kpiId: { $type: "string" } }],
      })
      .lean();

    if (assignmentVerification.length === 0 && scoreVerification.length === 0) {
      console.log(
        "✅ Verification successful: All KPI data now uses ObjectIds",
      );
    } else {
      console.log(`❌ Verification failed:`);
      if (assignmentVerification.length > 0) {
        console.log(
          `  - ${assignmentVerification.length} assignments still have string IDs`,
        );
      }
      if (scoreVerification.length > 0) {
        console.log(
          `  - ${scoreVerification.length} scores still have string IDs`,
        );
      }
    }

    await app.close();
    console.log("\n🏁 Migration completed!");
  } catch (error) {
    console.error("💥 Migration failed:", error);
    process.exit(1);
  }
}

// Run the migration
if (require.main === module) {
  migrateAllKpiData()
    .then(() => {
      console.log("Migration script finished");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Migration script failed:", error);
      process.exit(1);
    });
}

export { migrateAllKpiData };
