import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Attendance } from "../attendance/schemas/attendance.schema";

async function fixAttendanceUserIds() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const attendanceModel = app.get<Model<Attendance>>(
    getModelToken(Attendance.name),
  );

  console.log("Starting attendance userId field standardization...");

  try {
    // Find all attendance records where userId is a string instead of ObjectId
    const attendanceRecords = await attendanceModel.find({}).exec();

    let stringUserIdCount = 0;
    let objectIdCount = 0;
    let invalidCount = 0;
    let fixedCount = 0;

    console.log(`Found ${attendanceRecords.length} total attendance records`);

    for (const record of attendanceRecords) {
      const userId = record.userId;

      // Check if userId is already an ObjectId
      if (Types.ObjectId.isValid(userId) && userId instanceof Types.ObjectId) {
        objectIdCount++;
        continue;
      }

      // Check if userId is a string that can be converted to ObjectId
      if (typeof userId === "string" && Types.ObjectId.isValid(userId)) {
        stringUserIdCount++;

        try {
          // Convert string to ObjectId
          await attendanceModel.updateOne(
            { _id: record._id },
            { $set: { userId: new Types.ObjectId(userId) } },
          );
          fixedCount++;

          if (fixedCount % 50 === 0) {
            console.log(`Fixed ${fixedCount} records so far...`);
          }
        } catch (error) {
          console.error(`Failed to fix record ${record._id}:`, error.message);
          invalidCount++;
        }
      } else {
        console.warn(`Invalid userId found in record ${record._id}: ${userId}`);
        invalidCount++;
      }
    }

    console.log("\n=== Attendance userId Standardization Results ===");
    console.log(`Total records processed: ${attendanceRecords.length}`);
    console.log(`Records with ObjectId userId: ${objectIdCount}`);
    console.log(`Records with string userId (fixed): ${fixedCount}`);
    console.log(`Records with invalid userId: ${invalidCount}`);
    console.log("=== Standardization Complete ===");

    // Verify the fix by checking a few sample records
    const sampleRecords = await attendanceModel.find({}).limit(5).exec();
    console.log("\nSample records after fix:");
    sampleRecords.forEach((record, index) => {
      console.log(
        `${index + 1}. Record ${record._id}: userId type = ${typeof record.userId}, isObjectId = ${record.userId instanceof Types.ObjectId}`,
      );
    });
  } catch (error) {
    console.error("Error during attendance userId standardization:", error);
  } finally {
    await app.close();
  }
}

// Run the script
fixAttendanceUserIds()
  .then(() => {
    console.log("Script completed successfully");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Script failed:", error);
    process.exit(1);
  });
