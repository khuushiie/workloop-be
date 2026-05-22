/**
 * Fix Date Types Script
 *
 * This script converts date fields that are stored as strings to proper Date objects (UTC)
 */

import { MongoClient, Db } from "mongodb";
import * as dotenv from "dotenv";

dotenv.config();

interface FixStats {
  collection: string;
  field: string;
  processed: number;
  fixed: number;
  errors: number;
}

/**
 * Convert string to UTC Date if it's a valid date string
 */
function toUTCDate(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value; // Already a Date

  try {
    const date = new Date(value);
    if (isNaN(date.getTime())) return null;
    return date;
  } catch {
    return null;
  }
}

async function fixDateTypes() {
  console.log("🔧 Starting Date Type Fix Script...");
  console.log("=".repeat(70));
  console.log(`📅 Started at: ${new Date().toISOString()} (UTC)`);
  console.log("=".repeat(70));

  const mongoUri =
    process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms";
  const client = new MongoClient(mongoUri);
  const allStats: FixStats[] = [];

  try {
    await client.connect();
    console.log("✅ Connected to MongoDB\n");

    const db = client.db();

    // ============================================
    // Fix LeaveRequests date fields
    // ============================================
    console.log("📦 Fixing LeaveRequests date fields...");

    const leaveRequestDateFields = [
      "startDate",
      "endDate",
      "appliedDate",
      "approvedDate",
    ];

    for (const field of leaveRequestDateFields) {
      const stats = await fixDateField(db, "leaverequests", field);
      allStats.push(stats);
      console.log(
        `   ${field}: Fixed ${stats.fixed}/${stats.processed} records`,
      );
    }

    // ============================================
    // Fix Attendance date fields
    // ============================================
    console.log("\n📦 Fixing Attendance date fields...");

    const attendanceDateFields = ["date", "checkInTime", "checkOutTime"];

    for (const field of attendanceDateFields) {
      const stats = await fixDateField(db, "attendances", field);
      allStats.push(stats);
      console.log(
        `   ${field}: Fixed ${stats.fixed}/${stats.processed} records`,
      );
    }

    // ============================================
    // Fix AttendanceRegularization date fields
    // ============================================
    console.log("\n📦 Fixing AttendanceRegularization date fields...");

    const regularizationDateFields = [
      "date",
      "requestedCheckInTime",
      "requestedCheckOutTime",
      "actualCheckInTime",
      "actualCheckOutTime",
      "appliedDate",
      "approvedDate",
    ];

    for (const field of regularizationDateFields) {
      const stats = await fixDateField(db, "attendanceregularizations", field);
      allStats.push(stats);
      if (stats.fixed > 0) {
        console.log(
          `   ${field}: Fixed ${stats.fixed}/${stats.processed} records`,
        );
      }
    }

    // ============================================
    // Fix Timesheet date fields
    // ============================================
    console.log("\n📦 Fixing Timesheet date fields...");

    const timesheetDateFields = ["date", "approvedAt"];

    for (const field of timesheetDateFields) {
      const stats = await fixDateField(db, "timesheets", field);
      allStats.push(stats);
      if (stats.fixed > 0) {
        console.log(
          `   ${field}: Fixed ${stats.fixed}/${stats.processed} records`,
        );
      }
    }

    // ============================================
    // Fix Payroll date fields
    // ============================================
    console.log("\n📦 Fixing Payroll date fields...");

    const payrollDateFields = ["paymentDate"];

    for (const field of payrollDateFields) {
      const stats = await fixDateField(db, "payrolls", field);
      allStats.push(stats);
      if (stats.fixed > 0) {
        console.log(
          `   ${field}: Fixed ${stats.fixed}/${stats.processed} records`,
        );
      }
    }

    // Print Summary
    console.log("\n" + "=".repeat(70));
    console.log("📊 FIX SUMMARY");
    console.log("=".repeat(70));

    let totalFixed = 0;
    let totalErrors = 0;

    for (const stats of allStats) {
      if (stats.fixed > 0 || stats.errors > 0) {
        console.log(
          `   ${stats.collection}.${stats.field}: ${stats.fixed} fixed, ${stats.errors} errors`,
        );
        totalFixed += stats.fixed;
        totalErrors += stats.errors;
      }
    }

    console.log("-".repeat(70));
    console.log(`   Total: ${totalFixed} fields fixed, ${totalErrors} errors`);
    console.log("=".repeat(70));

    if (totalErrors === 0 && totalFixed > 0) {
      console.log("\n🎉 Date type fixes completed successfully!");
    } else if (totalFixed === 0) {
      console.log(
        "\n✅ No date fixes needed - all dates are already proper Date type.",
      );
    } else {
      console.log(`\n⚠️  Fixes completed with ${totalErrors} errors.`);
    }
  } catch (error) {
    console.error("💥 Fix script failed:", error);
    throw error;
  } finally {
    await client.close();
  }
}

async function fixDateField(
  db: Db,
  collectionName: string,
  fieldName: string,
): Promise<FixStats> {
  const stats: FixStats = {
    collection: collectionName,
    field: fieldName,
    processed: 0,
    fixed: 0,
    errors: 0,
  };

  try {
    // Find documents where the field exists and is a string (not Date)
    const docs = await db
      .collection(collectionName)
      .find({
        [fieldName]: {
          $exists: true,
          $ne: null,
          $type: "string", // Only strings, not dates
        },
      })
      .toArray();

    stats.processed = docs.length;

    for (const doc of docs) {
      try {
        const value = doc[fieldName];
        const dateValue = toUTCDate(value);

        if (dateValue) {
          await db
            .collection(collectionName)
            .updateOne({ _id: doc._id }, { $set: { [fieldName]: dateValue } });
          stats.fixed++;
        }
      } catch (error: any) {
        stats.errors++;
      }
    }
  } catch (error: any) {
    // Collection might not exist
  }

  return stats;
}

// Run if executed directly
if (require.main === module) {
  fixDateTypes()
    .then(() => {
      console.log("\n🏁 Fix script finished");
      console.log(`📅 Completed at: ${new Date().toISOString()} (UTC)`);
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Fatal error:", error);
      process.exit(1);
    });
}

export { fixDateTypes };
