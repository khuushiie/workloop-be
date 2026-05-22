import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { KpiScore, KpiScoreDocument } from "../kpi/schemas/score.schema";
import { Types } from "mongoose";

async function migrateKpiScores() {
  console.log("🚀 Starting KPI Scores migration...");

  try {
    // Create NestJS application context
    const app = await NestFactory.createApplicationContext(AppModule);

    // Get the KpiScore model
    const kpiScoreModel = app.get<Model<KpiScoreDocument>>(
      getModelToken(KpiScore.name),
    );

    console.log("📊 Fetching all KPI scores...");

    // Find all scores where userId or kpiId might be stored as string
    const scores = await kpiScoreModel.find({}).lean();

    console.log(`Found ${scores.length} total scores`);

    let migratedCount = 0;
    let errorCount = 0;
    const errors: string[] = [];

    for (const score of scores) {
      try {
        const scoreId = score._id;
        const currentUserId = score.userId;
        const currentKpiId = score.kpiId;

        // Check if userId is already an ObjectId
        let userIdNeedsMigration = false;
        let kpiIdNeedsMigration = false;

        // Check userId
        if (typeof currentUserId === "string") {
          if (Types.ObjectId.isValid(currentUserId)) {
            userIdNeedsMigration = true;
            console.log(
              `📝 Score ${scoreId}: userId needs migration from string to ObjectId`,
            );
          } else {
            console.error(
              `❌ Score ${scoreId}: Invalid userId string: ${currentUserId}`,
            );
            errors.push(
              `Score ${scoreId}: Invalid userId string: ${currentUserId}`,
            );
            errorCount++;
            continue;
          }
        }

        // Check kpiId
        if (typeof currentKpiId === "string") {
          if (Types.ObjectId.isValid(currentKpiId)) {
            kpiIdNeedsMigration = true;
            console.log(
              `📝 Score ${scoreId}: kpiId needs migration from string to ObjectId`,
            );
          } else {
            console.error(
              `❌ Score ${scoreId}: Invalid kpiId string: ${currentKpiId}`,
            );
            errors.push(
              `Score ${scoreId}: Invalid kpiId string: ${currentKpiId}`,
            );
            errorCount++;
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

          // Update the score
          await kpiScoreModel.updateOne({ _id: scoreId }, { $set: updateData });

          migratedCount++;
          console.log(`✅ Migrated score ${scoreId}`);
        } else {
          console.log(`✓ Score ${scoreId}: Already using ObjectIds`);
        }
      } catch (error) {
        console.error(`❌ Error migrating score ${score._id}:`, error);
        errors.push(`Score ${score._id}: ${error.message}`);
        errorCount++;
      }
    }

    console.log("\n📈 Migration Summary:");
    console.log(`Total scores processed: ${scores.length}`);
    console.log(`Successfully migrated: ${migratedCount}`);
    console.log(
      `Already correct: ${scores.length - migratedCount - errorCount}`,
    );
    console.log(`Errors: ${errorCount}`);

    if (errors.length > 0) {
      console.log("\n❌ Errors encountered:");
      errors.forEach((error) => console.log(`  - ${error}`));
    }

    // Verify the migration
    console.log("\n🔍 Verifying migration...");
    const verificationQuery = await kpiScoreModel
      .find({
        $or: [{ userId: { $type: "string" } }, { kpiId: { $type: "string" } }],
      })
      .lean();

    if (verificationQuery.length === 0) {
      console.log("✅ Verification successful: All scores now use ObjectIds");
    } else {
      console.log(
        `❌ Verification failed: ${verificationQuery.length} scores still have string IDs`,
      );
      verificationQuery.forEach((score) => {
        console.log(
          `  - Score ${score._id}: userId type: ${typeof score.userId}, kpiId type: ${typeof score.kpiId}`,
        );
      });
    }

    await app.close();
    console.log("🏁 Migration completed!");
  } catch (error) {
    console.error("💥 Migration failed:", error);
    process.exit(1);
  }
}

// Run the migration
if (require.main === module) {
  migrateKpiScores()
    .then(() => {
      console.log("Migration script finished");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Migration script failed:", error);
      process.exit(1);
    });
}

export { migrateKpiScores };
