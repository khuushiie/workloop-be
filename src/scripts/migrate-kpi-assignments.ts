import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  KpiAssignment,
  KpiAssignmentDocument,
} from "../kpi/schemas/assignment.schema";
import { Types } from "mongoose";

async function migrateKpiAssignments() {
  console.log("🚀 Starting KPI Assignments migration...");

  try {
    // Create NestJS application context
    const app = await NestFactory.createApplicationContext(AppModule);

    // Get the KpiAssignment model
    const kpiAssignmentModel = app.get<Model<KpiAssignmentDocument>>(
      getModelToken(KpiAssignment.name),
    );

    console.log("📊 Fetching all KPI assignments...");

    // Find all assignments where userId might be stored as string
    const assignments = await kpiAssignmentModel.find({}).lean();

    console.log(`Found ${assignments.length} total assignments`);

    let migratedCount = 0;
    let errorCount = 0;
    const errors: string[] = [];

    for (const assignment of assignments) {
      try {
        const assignmentId = assignment._id;
        const currentUserId = assignment.userId;
        const currentKpiId = assignment.kpiId;

        // Check if userId is already an ObjectId
        let userIdNeedsMigration = false;
        let kpiIdNeedsMigration = false;

        // Check userId
        if (typeof currentUserId === "string") {
          if (Types.ObjectId.isValid(currentUserId)) {
            userIdNeedsMigration = true;
            console.log(
              `📝 Assignment ${assignmentId}: userId needs migration from string to ObjectId`,
            );
          } else {
            console.error(
              `❌ Assignment ${assignmentId}: Invalid userId string: ${currentUserId}`,
            );
            errors.push(
              `Assignment ${assignmentId}: Invalid userId string: ${currentUserId}`,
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
              `📝 Assignment ${assignmentId}: kpiId needs migration from string to ObjectId`,
            );
          } else {
            console.error(
              `❌ Assignment ${assignmentId}: Invalid kpiId string: ${currentKpiId}`,
            );
            errors.push(
              `Assignment ${assignmentId}: Invalid kpiId string: ${currentKpiId}`,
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

          // Update the assignment
          await kpiAssignmentModel.updateOne(
            { _id: assignmentId },
            { $set: updateData },
          );

          migratedCount++;
          console.log(`✅ Migrated assignment ${assignmentId}`);
        } else {
          console.log(`✓ Assignment ${assignmentId}: Already using ObjectIds`);
        }
      } catch (error) {
        console.error(
          `❌ Error migrating assignment ${assignment._id}:`,
          error,
        );
        errors.push(`Assignment ${assignment._id}: ${error.message}`);
        errorCount++;
      }
    }

    console.log("\n📈 Migration Summary:");
    console.log(`Total assignments processed: ${assignments.length}`);
    console.log(`Successfully migrated: ${migratedCount}`);
    console.log(
      `Already correct: ${assignments.length - migratedCount - errorCount}`,
    );
    console.log(`Errors: ${errorCount}`);

    if (errors.length > 0) {
      console.log("\n❌ Errors encountered:");
      errors.forEach((error) => console.log(`  - ${error}`));
    }

    // Verify the migration
    console.log("\n🔍 Verifying migration...");
    const verificationQuery = await kpiAssignmentModel
      .find({
        $or: [{ userId: { $type: "string" } }, { kpiId: { $type: "string" } }],
      })
      .lean();

    if (verificationQuery.length === 0) {
      console.log(
        "✅ Verification successful: All assignments now use ObjectIds",
      );
    } else {
      console.log(
        `❌ Verification failed: ${verificationQuery.length} assignments still have string IDs`,
      );
      verificationQuery.forEach((assignment) => {
        console.log(
          `  - Assignment ${assignment._id}: userId type: ${typeof assignment.userId}, kpiId type: ${typeof assignment.kpiId}`,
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
  migrateKpiAssignments()
    .then(() => {
      console.log("Migration script finished");
      process.exit(0);
    })
    .catch((error) => {
      console.error("Migration script failed:", error);
      process.exit(1);
    });
}

export { migrateKpiAssignments };
