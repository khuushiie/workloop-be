import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { getModelToken } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Attendance,
  AttendanceDocument,
} from "../attendance/schemas/attendance.schema";
import {
  AttendanceRegularization,
  AttendanceRegularizationDocument,
} from "../attendance/schemas/attendance-regularization.schema";
import { DateTime } from "luxon";

/**
 * Timezone Migration Script
 *
 * Detects and converts IST-stored dates to proper UTC format
 *
 * Usage:
 *   npm run migrate:timezone -- --dry-run    # Preview changes without applying
 *   npm run migrate:timezone                 # Apply migration
 */

const IST_TIMEZONE = "Asia/Kolkata";
const OFFICE_START_HOUR_IST = 10;
const OFFICE_START_MINUTE_IST = 30;

interface DetectionResult {
  recordId: string;
  type: "ATTENDANCE" | "AR";
  status:
    | "DEFINITELY_IST_STORED"
    | "LIKELY_IST_STORED"
    | "CORRECT_UTC"
    | "NEEDS_REVIEW";
  confidence: number; // 0-100
  reason: string;
  originalValue: any;
  convertedValue?: any;
  issues: string[];
}

interface MigrationStats {
  totalAttendance: number;
  totalAR: number;
  definitelyIST: number;
  likelyIST: number;
  correctUTC: number;
  needsReview: number;
  errors: number;
  converted: number;
}

/**
 * Create UTC Date from IST date string and time string
 */
function createUTCFromIST(dateStr: string, timeStr: string): Date {
  const [hours, minutes] = timeStr.split(":").map(Number);
  const [year, month, day] = dateStr.split("-").map(Number);

  const istDateTime = DateTime.fromObject(
    {
      year,
      month,
      day,
      hour: hours,
      minute: minutes,
      second: 0,
      millisecond: 0,
    },
    { zone: IST_TIMEZONE },
  );

  return istDateTime.toUTC().toJSDate();
}

/**
 * Convert IST-stored date to proper UTC
 */
function convertISTStoredToUTC(istStoredDate: Date): Date {
  const year = istStoredDate.getUTCFullYear();
  const month = istStoredDate.getUTCMonth();
  const day = istStoredDate.getUTCDate();
  const hour = istStoredDate.getUTCHours();
  const minute = istStoredDate.getUTCMinutes();
  const second = istStoredDate.getUTCSeconds();
  const millisecond = istStoredDate.getUTCMilliseconds();

  const istDateTime = DateTime.fromObject(
    {
      year,
      month: month + 1,
      day,
      hour,
      minute,
      second,
      millisecond,
    },
    { zone: IST_TIMEZONE },
  );

  return istDateTime.toUTC().toJSDate();
}

/**
 * Format UTC date as IST string for display
 */
function formatIST(
  utcDate: Date,
  format: string = "yyyy-MM-dd HH:mm:ss",
): string {
  return DateTime.fromJSDate(utcDate).setZone(IST_TIMEZONE).toFormat(format);
}

/**
 * Detect if attendance record has IST-stored dates
 */
function detectAttendanceIST(
  attendance: any,
  arRecords: Map<string, any[]>,
): DetectionResult {
  const recordId = attendance._id.toString();
  let suspiciousScore = 0;
  const issues: string[] = [];
  let confidence = 0;
  let status: DetectionResult["status"] = "CORRECT_UTC";
  let reason = "";

  // 1. Check-in time analysis (PRIMARY INDICATOR)
  const checkInTime = new Date(attendance.checkInTime);
  const checkInUTC = checkInTime.getUTCHours();
  const checkInMinute = checkInTime.getUTCMinutes();
  const checkInIST = formatIST(checkInTime, "HH:mm");

  // Expected: 05:00-06:30 UTC (10:30-12:00 IST)
  // Suspicious: 10:30-12:00 UTC (likely IST stored as UTC)
  if (checkInUTC === 10 && checkInMinute === 30) {
    suspiciousScore += 15;
    issues.push(
      `Check-in at exactly 10:30 UTC (should be ~05:00 UTC for 10:30 IST)`,
    );
    status = "DEFINITELY_IST_STORED";
    confidence = 95;
    reason = "Check-in time exactly matches IST office start time in UTC";
  } else if (checkInUTC >= 10 && checkInUTC <= 12) {
    suspiciousScore += 8;
    issues.push(
      `Check-in in suspicious UTC range (${checkInUTC}:${checkInMinute.toString().padStart(2, "0")} UTC = ${checkInIST} IST)`,
    );
    if (status === "CORRECT_UTC") {
      status = "LIKELY_IST_STORED";
      confidence = 70;
      reason = `Check-in time in suspicious UTC range (${checkInUTC}:${checkInMinute.toString().padStart(2, "0")} UTC)`;
    }
  } else if (checkInUTC >= 5 && checkInUTC <= 6) {
    suspiciousScore -= 5; // Looks correct
    if (status === "CORRECT_UTC") {
      confidence = 85;
      reason = `Check-in time in expected UTC range (${checkInUTC}:${checkInMinute.toString().padStart(2, "0")} UTC = ${checkInIST} IST)`;
    }
  }

  // 2. Break time analysis
  if (attendance.breaks && attendance.breaks.length > 0) {
    for (const breakItem of attendance.breaks) {
      if (breakItem.type === "lunch" && breakItem.startTime) {
        const breakStart = new Date(breakItem.startTime);
        const breakStartUTC = breakStart.getUTCHours();
        const breakStartIST = formatIST(breakStart, "HH:mm");

        // Expected: 07:00-09:00 UTC (12:30-14:30 IST)
        // Suspicious: 12:30-14:30 UTC (likely IST stored)
        if (breakStartUTC >= 12 && breakStartUTC <= 14) {
          suspiciousScore += 5;
          issues.push(
            `Lunch break at suspicious UTC time (${breakStartUTC}:${breakStart.getUTCMinutes().toString().padStart(2, "0")} UTC = ${breakStartIST} IST)`,
          );
          if (status === "CORRECT_UTC") {
            status = "LIKELY_IST_STORED";
            confidence = 65;
            reason = `Lunch break time in suspicious UTC range`;
          }
        } else if (breakStartUTC >= 7 && breakStartUTC <= 9) {
          suspiciousScore -= 2; // Correct lunch time
        }
      }
    }
  }

  // 3. Work hours validation
  if (attendance.checkOutTime) {
    const checkOutTime = new Date(attendance.checkOutTime);
    const workHours =
      (checkOutTime.getTime() - checkInTime.getTime()) / (1000 * 60 * 60);

    if (workHours < 2 && suspiciousScore > 0) {
      suspiciousScore += 3;
      issues.push(
        `Work hours too short (${workHours.toFixed(2)} hours) with suspicious check-in`,
      );
    }
    if (workHours > 18) {
      suspiciousScore += 10;
      issues.push(`Impossible work hours (${workHours.toFixed(2)} hours)`);
      status = "DEFINITELY_IST_STORED";
      confidence = 90;
      reason = `Impossible work hours detected`;
    }
  }

  // 4. Cross-reference with AR records (HIGHEST CONFIDENCE)
  const attendanceDate = formatIST(new Date(attendance.date), "yyyy-MM-dd");
  const userId = attendance.userId.toString();
  const arKey = `${userId}_${attendanceDate}`;
  const arRecordsForDate = arRecords.get(arKey) || [];

  if (arRecordsForDate.length > 0) {
    for (const arRecord of arRecordsForDate) {
      if (arRecord.requestedCheckInTime) {
        const requestedHour = parseInt(
          arRecord.requestedCheckInTime.split(":")[0],
        );
        const requestedMinute = parseInt(
          arRecord.requestedCheckInTime.split(":")[1],
        );

        // If UTC hour:minute matches IST hour:minute → DEFINITELY IST-stored
        if (checkInUTC === requestedHour && checkInMinute === requestedMinute) {
          suspiciousScore += 20;
          status = "DEFINITELY_IST_STORED";
          confidence = 99;
          reason = `AR record confirms: requested ${arRecord.requestedCheckInTime} IST matches UTC time`;
          issues.push(
            `AR cross-reference: requested ${arRecord.requestedCheckInTime} IST = stored ${checkInUTC}:${checkInMinute.toString().padStart(2, "0")} UTC`,
          );
        }
      }
    }
  }

  // Final decision
  if (suspiciousScore >= 20) {
    status = "DEFINITELY_IST_STORED";
    confidence = Math.min(confidence || 95, 99);
  } else if (suspiciousScore >= 8) {
    status = "LIKELY_IST_STORED";
    confidence = Math.max(confidence || 70, 70);
  } else if (suspiciousScore <= -5) {
    status = "CORRECT_UTC";
    confidence = Math.max(confidence || 85, 85);
  } else if (suspiciousScore > 0) {
    status = "NEEDS_REVIEW";
    confidence = 50;
    reason = reason || "Multiple indicators suggest review needed";
  }

  return {
    recordId,
    type: "ATTENDANCE",
    status,
    confidence,
    reason,
    originalValue: {
      checkInTime: attendance.checkInTime,
      checkOutTime: attendance.checkOutTime,
      date: attendance.date,
    },
    issues,
  };
}

/**
 * Detect and normalize AR record date issues
 */
function detectARDateIssues(arRecord: any): DetectionResult {
  const recordId = arRecord._id.toString();
  const issues: string[] = [];
  let needsConversion = false;
  const conversions: any = {};

  // Helper to convert string date to UTC Date object
  const convertDateField = (value: any, fieldName: string): Date | null => {
    if (!value) return null;

    if (value instanceof Date) {
      // Already a Date object, no conversion needed
      return null;
    }

    if (typeof value === "string") {
      // Ugly format from previous migration
      if (value.includes("GMT+0530") || value.includes("India Standard Time")) {
        const parsed = new Date(value);
        const converted = DateTime.fromJSDate(parsed)
          .setZone(IST_TIMEZONE)
          .startOf("day")
          .toUTC()
          .toJSDate();
        issues.push(`${fieldName}: ugly format -> Date object`);
        return converted;
      }

      // Plain date string (YYYY-MM-DD)
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const converted = DateTime.fromISO(value, { zone: IST_TIMEZONE })
          .startOf("day")
          .toUTC()
          .toJSDate();
        issues.push(`${fieldName}: plain string "${value}" -> Date object`);
        return converted;
      }

      // ISO string (already UTC)
      if (value.includes("T")) {
        const converted = new Date(value);
        issues.push(`${fieldName}: ISO string -> Date object`);
        return converted;
      }
    }

    return null;
  };

  // Helper to convert date + time strings to UTC Date object
  const convertDateTimeField = (
    dateValue: any,
    timeValue: any,
    fieldName: string,
  ): Date | null => {
    if (!dateValue || !timeValue) return null;

    // If already a Date object, no conversion needed
    if (timeValue instanceof Date) {
      return null;
    }

    // Get the date string
    let dateStr: string;
    if (dateValue instanceof Date) {
      dateStr = DateTime.fromJSDate(dateValue)
        .setZone(IST_TIMEZONE)
        .toFormat("yyyy-MM-dd");
    } else if (typeof dateValue === "string") {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
        dateStr = dateValue;
      } else {
        // Parse ISO or other format
        const dt = DateTime.fromISO(dateValue, { zone: IST_TIMEZONE });
        dateStr = dt.toFormat("yyyy-MM-dd");
      }
    } else {
      return null;
    }

    // Get the time string
    let timeStr: string;
    if (typeof timeValue === "string") {
      if (/^\d{1,2}:\d{2}$/.test(timeValue)) {
        timeStr = timeValue;
      } else {
        return null;
      }
    } else {
      return null;
    }

    // Combine date + time in IST, then convert to UTC
    const [hours, minutes] = timeStr.split(":").map(Number);
    const [year, month, day] = dateStr.split("-").map(Number);

    const istDateTime = DateTime.fromObject(
      {
        year,
        month,
        day,
        hour: hours,
        minute: minutes,
        second: 0,
        millisecond: 0,
      },
      { zone: IST_TIMEZONE },
    );

    issues.push(`${fieldName}: "${dateStr} ${timeStr}" IST -> Date object UTC`);
    return istDateTime.toUTC().toJSDate();
  };

  // Convert date field
  const dateConverted = convertDateField(arRecord.date, "date");
  if (dateConverted) {
    needsConversion = true;
    conversions.date = dateConverted;
  }

  // Convert appliedDate field
  const appliedDateConverted = convertDateField(
    arRecord.appliedDate,
    "appliedDate",
  );
  if (appliedDateConverted) {
    needsConversion = true;
    conversions.appliedDate = appliedDateConverted;
  }

  // Convert approvedDate field (optional)
  if (arRecord.approvedDate) {
    const approvedDateConverted = convertDateField(
      arRecord.approvedDate,
      "approvedDate",
    );
    if (approvedDateConverted) {
      needsConversion = true;
      conversions.approvedDate = approvedDateConverted;
    }
  }

  // Convert cancelledDate field (optional)
  if (arRecord.cancelledDate) {
    const cancelledDateConverted = convertDateField(
      arRecord.cancelledDate,
      "cancelledDate",
    );
    if (cancelledDateConverted) {
      needsConversion = true;
      conversions.cancelledDate = cancelledDateConverted;
    }
  }

  // Convert requestedCheckInTime (date + time)
  const checkInConverted = convertDateTimeField(
    arRecord.date,
    arRecord.requestedCheckInTime,
    "requestedCheckInTime",
  );
  if (checkInConverted) {
    needsConversion = true;
    conversions.requestedCheckInTime = checkInConverted;
  }

  // Convert requestedCheckOutTime (date + time)
  const checkOutConverted = convertDateTimeField(
    arRecord.date,
    arRecord.requestedCheckOutTime,
    "requestedCheckOutTime",
  );
  if (checkOutConverted) {
    needsConversion = true;
    conversions.requestedCheckOutTime = checkOutConverted;
  }

  // Convert actualCheckInTime (optional, date + time)
  if (arRecord.actualCheckInTime) {
    const actualCheckInConverted = convertDateTimeField(
      arRecord.date,
      arRecord.actualCheckInTime,
      "actualCheckInTime",
    );
    if (actualCheckInConverted) {
      needsConversion = true;
      conversions.actualCheckInTime = actualCheckInConverted;
    }
  }

  // Convert actualCheckOutTime (optional, date + time)
  if (arRecord.actualCheckOutTime) {
    const actualCheckOutConverted = convertDateTimeField(
      arRecord.date,
      arRecord.actualCheckOutTime,
      "actualCheckOutTime",
    );
    if (actualCheckOutConverted) {
      needsConversion = true;
      conversions.actualCheckOutTime = actualCheckOutConverted;
    }
  }

  return {
    recordId,
    type: "AR",
    status: needsConversion ? "LIKELY_IST_STORED" : "CORRECT_UTC",
    confidence: needsConversion ? 80 : 90,
    reason: needsConversion
      ? "Date fields need normalization to UTC"
      : "Date fields already in correct format",
    originalValue: {
      date: arRecord.date,
      appliedDate: arRecord.appliedDate,
      approvedDate: arRecord.approvedDate,
      requestedCheckInTime: arRecord.requestedCheckInTime,
      requestedCheckOutTime: arRecord.requestedCheckOutTime,
      actualCheckInTime: arRecord.actualCheckInTime,
      actualCheckOutTime: arRecord.actualCheckOutTime,
    },
    convertedValue:
      Object.keys(conversions).length > 0 ? conversions : undefined,
    issues,
  };
}

/**
 * Main migration function
 */
async function migrateTimezone(dryRun: boolean = false) {
  console.log("🚀 Starting Timezone Migration Script");
  console.log(
    `Mode: ${dryRun ? "🔍 DRY RUN (no changes will be applied)" : "✏️  LIVE (changes will be applied)"}\n`,
  );

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const attendanceModel = app.get<Model<AttendanceDocument>>(
      getModelToken(Attendance.name),
    );
    const arModel = app.get<Model<AttendanceRegularizationDocument>>(
      getModelToken(AttendanceRegularization.name),
    );

    const stats: MigrationStats = {
      totalAttendance: 0,
      totalAR: 0,
      definitelyIST: 0,
      likelyIST: 0,
      correctUTC: 0,
      needsReview: 0,
      errors: 0,
      converted: 0,
    };

    // Step 1: Load AR records for cross-reference
    console.log("📊 Loading AR records for cross-reference...");
    const arRecords = await arModel.find({}).lean();
    const arMap = new Map<string, any[]>();

    for (const ar of arRecords) {
      const userId = ar.userId?.toString() || "";
      const date =
        typeof ar.date === "string"
          ? ar.date
          : formatIST(new Date(ar.date), "yyyy-MM-dd");
      const key = `${userId}_${date}`;
      if (!arMap.has(key)) {
        arMap.set(key, []);
      }
      arMap.get(key)!.push(ar);
    }
    console.log(
      `✅ Loaded ${arRecords.length} AR records for cross-reference\n`,
    );

    // Step 2: Analyze Attendance records
    console.log("📊 Analyzing Attendance records...");
    const attendanceRecords = await attendanceModel.find({}).lean();
    stats.totalAttendance = attendanceRecords.length;
    console.log(`Found ${attendanceRecords.length} attendance records\n`);

    const attendanceDetections: DetectionResult[] = [];
    let processed = 0;

    for (const attendance of attendanceRecords) {
      processed++;
      if (processed % 1000 === 0) {
        console.log(
          `  Processed ${processed}/${attendanceRecords.length} attendance records...`,
        );
      }

      try {
        const detection = detectAttendanceIST(attendance, arMap);
        attendanceDetections.push(detection);

        switch (detection.status) {
          case "DEFINITELY_IST_STORED":
            stats.definitelyIST++;
            break;
          case "LIKELY_IST_STORED":
            stats.likelyIST++;
            break;
          case "CORRECT_UTC":
            stats.correctUTC++;
            break;
          case "NEEDS_REVIEW":
            stats.needsReview++;
            break;
        }
      } catch (error) {
        stats.errors++;
        console.error(
          `  ❌ Error processing attendance ${attendance._id}:`,
          error.message,
        );
      }
    }

    console.log(`✅ Analyzed ${attendanceRecords.length} attendance records\n`);

    // Step 3: Analyze AR records
    console.log("📊 Analyzing AR records...");
    stats.totalAR = arRecords.length;
    console.log(`Found ${arRecords.length} AR records\n`);

    const arDetections: DetectionResult[] = [];

    for (const ar of arRecords) {
      try {
        const detection = detectARDateIssues(ar);
        arDetections.push(detection);

        if (detection.status === "LIKELY_IST_STORED") {
          stats.likelyIST++;
        } else {
          stats.correctUTC++;
        }
      } catch (error) {
        stats.errors++;
        console.error(`  ❌ Error processing AR ${ar._id}:`, error.message);
      }
    }

    console.log(`✅ Analyzed ${arRecords.length} AR records\n`);

    // Step 4: Print summary
    console.log("\n" + "=".repeat(80));
    console.log("📈 MIGRATION SUMMARY");
    console.log("=".repeat(80));
    console.log(`Total Attendance Records: ${stats.totalAttendance}`);
    console.log(`  - Definitely IST-Stored: ${stats.definitelyIST}`);
    console.log(`  - Likely IST-Stored: ${stats.likelyIST}`);
    console.log(`  - Correct UTC: ${stats.correctUTC}`);
    console.log(`  - Needs Review: ${stats.needsReview}`);
    console.log(`\nTotal AR Records: ${stats.totalAR}`);
    console.log(
      `  - Needs Normalization: ${arDetections.filter((d) => d.status === "LIKELY_IST_STORED").length}`,
    );
    console.log(
      `  - Already Correct: ${arDetections.filter((d) => d.status === "CORRECT_UTC").length}`,
    );
    console.log(`\nTotal Errors: ${stats.errors}`);

    // Step 5: Show sample detections
    console.log("\n" + "=".repeat(80));
    console.log("🔍 SAMPLE DETECTIONS (First 10 IST-stored records)");
    console.log("=".repeat(80));

    const istStored = attendanceDetections
      .filter(
        (d) =>
          d.status === "DEFINITELY_IST_STORED" ||
          d.status === "LIKELY_IST_STORED",
      )
      .slice(0, 10);

    for (const detection of istStored) {
      console.log(`\n📋 Record: ${detection.recordId}`);
      console.log(
        `   Status: ${detection.status} (Confidence: ${detection.confidence}%)`,
      );
      console.log(`   Reason: ${detection.reason}`);
      if (detection.issues.length > 0) {
        console.log(`   Issues:`);
        detection.issues.forEach((issue) => console.log(`     - ${issue}`));
      }
      console.log(
        `   Original Check-in: ${detection.originalValue.checkInTime}`,
      );
      if (detection.originalValue.checkInTime) {
        const original = new Date(detection.originalValue.checkInTime);
        const converted = convertISTStoredToUTC(original);
        console.log(
          `   Converted Check-in: ${converted.toISOString()} (${formatIST(converted, "HH:mm")} IST)`,
        );
      }
    }

    // Step 6: Apply migrations (if not dry run)
    if (!dryRun) {
      console.log("\n" + "=".repeat(80));
      console.log("✏️  APPLYING MIGRATIONS");
      console.log("=".repeat(80));

      // Migrate Attendance records
      let attendanceConverted = 0;
      for (const detection of attendanceDetections) {
        if (
          detection.status === "DEFINITELY_IST_STORED" ||
          detection.status === "LIKELY_IST_STORED"
        ) {
          try {
            const attendance = await attendanceModel.findById(
              detection.recordId,
            );
            if (!attendance) {
              console.error(`  ⚠️  Attendance ${detection.recordId} not found`);
              continue;
            }

            const updates: any = {};

            // Convert check-in time
            if (attendance.checkInTime) {
              const original = new Date(attendance.checkInTime);
              const converted = convertISTStoredToUTC(original);
              updates.checkInTime = converted;
            }

            // Convert check-out time
            if (attendance.checkOutTime) {
              const original = new Date(attendance.checkOutTime);
              const converted = convertISTStoredToUTC(original);
              updates.checkOutTime = converted;
            }

            // Convert date
            if (attendance.date) {
              const original = new Date(attendance.date);
              const converted = convertISTStoredToUTC(original);
              // Set to start of day in IST
              const dateStr = formatIST(converted, "yyyy-MM-dd");
              updates.date = DateTime.fromISO(dateStr, { zone: IST_TIMEZONE })
                .startOf("day")
                .toUTC()
                .toJSDate();
            }

            // Convert break times
            if (attendance.breaks && attendance.breaks.length > 0) {
              updates.breaks = attendance.breaks.map((breakItem: any) => ({
                ...breakItem,
                startTime: breakItem.startTime
                  ? convertISTStoredToUTC(new Date(breakItem.startTime))
                  : breakItem.startTime,
                endTime: breakItem.endTime
                  ? convertISTStoredToUTC(new Date(breakItem.endTime))
                  : breakItem.endTime,
              }));
            }

            await attendanceModel.updateOne(
              { _id: detection.recordId },
              { $set: updates },
            );
            attendanceConverted++;
            stats.converted++;

            if (attendanceConverted % 100 === 0) {
              console.log(
                `  ✅ Converted ${attendanceConverted} attendance records...`,
              );
            }
          } catch (error) {
            console.error(
              `  ❌ Error converting attendance ${detection.recordId}:`,
              error.message,
            );
            stats.errors++;
          }
        }
      }

      console.log(`\n✅ Converted ${attendanceConverted} attendance records`);

      // Migrate AR records
      // IMPORTANT: AR schema now expects Date objects for all date/time fields
      let arConverted = 0;
      for (const detection of arDetections) {
        if (
          detection.status === "LIKELY_IST_STORED" &&
          detection.convertedValue
        ) {
          try {
            // All conversions should already be Date objects
            await arModel.updateOne(
              { _id: detection.recordId },
              { $set: detection.convertedValue },
            );
            arConverted++;
            stats.converted++;

            if (arConverted % 100 === 0) {
              console.log(`  ✅ Converted ${arConverted} AR records...`);
            }
          } catch (error) {
            console.error(
              `  ❌ Error converting AR ${detection.recordId}:`,
              error.message,
            );
            stats.errors++;
          }
        }
      }

      console.log(`✅ Converted ${arConverted} AR records`);
    } else {
      console.log("\n🔍 DRY RUN MODE - No changes applied");
      console.log(
        `   Would convert: ${stats.definitelyIST + stats.likelyIST} records`,
      );
    }

    console.log("\n" + "=".repeat(80));
    console.log("✅ MIGRATION COMPLETE");
    console.log("=".repeat(80));
    console.log(`Total Records Converted: ${stats.converted}`);
    console.log(`Total Errors: ${stats.errors}`);
  } catch (error) {
    console.error("❌ Migration failed:", error);
    throw error;
  } finally {
    await app.close();
  }
}

// Run migration
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run") || args.includes("-d");

migrateTimezone(dryRun)
  .then(() => {
    console.log("\n✅ Script completed successfully");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n❌ Script failed:", error);
    process.exit(1);
  });
