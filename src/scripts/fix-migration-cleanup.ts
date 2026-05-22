/**
 * Fix Migration Cleanup Script
 *
 * This script fixes the migration by:
 * 1. Updating salary_structures with missing fields from users_backup
 * 2. Removing remaining salary/profile fields from users collection
 */

import { MongoClient, Db, ObjectId } from "mongodb";
import * as dotenv from "dotenv";

dotenv.config();

/**
 * Convert any date value to UTC Date object
 */
function toUTCDate(value: any): Date | null {
  if (!value) return null;

  try {
    const date = new Date(value);
    if (isNaN(date.getTime())) return null;
    return date;
  } catch {
    return null;
  }
}

function toObjectId(value: any): ObjectId | null {
  if (!value) return null;
  try {
    if (value instanceof ObjectId) return value;
    if (ObjectId.isValid(value)) return new ObjectId(value);
    return null;
  } catch {
    return null;
  }
}

async function runFixMigration() {
  console.log("🔧 Starting Migration Fix Script...");
  console.log("=".repeat(70));
  console.log(`📅 Started at: ${new Date().toISOString()} (UTC)`);
  console.log("=".repeat(70));

  const mongoUri =
    process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms";
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    console.log("✅ Connected to MongoDB");

    const db = client.db();

    // ============================================
    // STEP 1: Update salary_structures with missing fields
    // ============================================
    console.log(
      "\n📦 Step 1: Updating salary_structures with missing fields from backup...",
    );

    const backupUsers = await db.collection("users_backup").find({}).toArray();
    let salaryUpdated = 0;
    let salaryErrors = 0;

    for (const user of backupUsers) {
      try {
        const userId = toObjectId(user._id);
        if (!userId) continue;

        // Update salary_structures with any additional fields
        const updateFields: Record<string, any> = {};

        // Map fields that might exist in the user document
        if (user.basicSalary !== undefined)
          updateFields.basicSalary = user.basicSalary;
        if (user.foodVoucher !== undefined)
          updateFields.foodVoucher = user.foodVoucher;
        if (user.hra !== undefined) updateFields.houseRentAllowance = user.hra;
        if (user.pfAmount !== undefined) updateFields.pfAmount = user.pfAmount;
        if (user.salaryStructureType !== undefined)
          updateFields.salaryStructureType = user.salaryStructureType;
        if (user.variablePay !== undefined)
          updateFields.variablePay = user.variablePay;

        // Also check for other salary-related fields
        if (user.conveyanceAllowance !== undefined)
          updateFields.conveyanceAllowance = user.conveyanceAllowance;
        if (user.foodAllowance !== undefined)
          updateFields.foodAllowance = user.foodAllowance;
        if (user.providentFund !== undefined)
          updateFields.providentFund = user.providentFund;
        if (user.onTargetEarning !== undefined)
          updateFields.onTargetEarning = user.onTargetEarning;
        if (user.ctc !== undefined) updateFields.ctc = user.ctc;

        // Check salaryBreakup for additional fields
        if (user.salaryBreakup) {
          if (user.salaryBreakup.foodVoucher !== undefined) {
            updateFields.foodVoucher = user.salaryBreakup.foodVoucher;
          }
          if (user.salaryBreakup.conveyanceAllowance !== undefined) {
            updateFields.conveyanceAllowance =
              user.salaryBreakup.conveyanceAllowance;
          }
          if (user.salaryBreakup.providentFund !== undefined) {
            updateFields.providentFund = user.salaryBreakup.providentFund;
          }
          if (user.salaryBreakup.onTargetEarning !== undefined) {
            updateFields.onTargetEarning = user.salaryBreakup.onTargetEarning;
          }
        }

        if (Object.keys(updateFields).length > 0) {
          updateFields.updatedAt = new Date();

          await db
            .collection("salary_structures")
            .updateOne({ userId: userId }, { $set: updateFields });
          salaryUpdated++;
        }
      } catch (error: any) {
        salaryErrors++;
        console.log(
          `   ⚠️  Error updating salary for user ${user._id}: ${error.message}`,
        );
      }
    }

    console.log(`   ✅ Updated ${salaryUpdated} salary structures`);
    if (salaryErrors > 0) {
      console.log(`   ⚠️  ${salaryErrors} errors`);
    }

    // ============================================
    // STEP 2: Remove ALL remaining fields from users
    // ============================================
    console.log(
      "\n📦 Step 2: Removing remaining denormalized fields from users...",
    );

    // Complete list of all fields that should be removed
    const allFieldsToRemove = [
      // Profile fields (already removed but double-check)
      "employeeId",
      "firstName",
      "lastName",
      "name",
      "phone",
      "gender",
      "bloodGroup",
      "uanNumber",
      "dob",
      "aadharCardNo",
      "panCardNo",
      "profilePic",

      // Employment fields
      "department",
      "position",
      "employmentType",
      "joinDate",
      "deactivatedAt",
      "terminatedAt",
      "isFirstLogin",

      // Address/Contact fields
      "address",
      "emergencyContact",
      "bankDetails",

      // Education/Employment history
      "educationDetails",
      "previousEmployments",

      // Manager fields (we keep reportingManager and functionalManager as ObjectId refs)
      "manager",

      // ALL salary-related fields - comprehensive list
      "salary",
      "basicSalary",
      "salaryBreakup",
      "salaryStructureType",
      "pfPercentage",
      "professionalTax",
      "tdsPercentage",
      "houseRentAllowance",
      "hra",
      "transportAllowance",
      "medicalAllowance",
      "specialAllowance",
      "performanceBonus",
      "otherAllowances",
      "variablePay",
      "foodVoucher",
      "foodAllowance",
      "pfAmount",
      "conveyanceAllowance",
      "providentFund",
      "onTargetEarning",
      "ctc",

      // Any other legacy fields
      "grossSalary",
      "netSalary",
      "monthlyGross",
      "annualCTC",
    ];

    const unsetObj: Record<string, string> = {};
    for (const field of allFieldsToRemove) {
      unsetObj[field] = "";
    }

    const result = await db
      .collection("users")
      .updateMany({}, { $unset: unsetObj });

    console.log(`   ✅ Cleaned ${result.modifiedCount} user records`);

    // ============================================
    // STEP 3: Verify the cleanup
    // ============================================
    console.log("\n📦 Step 3: Verifying cleanup...");

    // Check if any salary fields still exist
    const usersWithSalaryFields = await db.collection("users").countDocuments({
      $or: [
        { basicSalary: { $exists: true } },
        { foodVoucher: { $exists: true } },
        { hra: { $exists: true } },
        { pfAmount: { $exists: true } },
        { salaryStructureType: { $exists: true } },
        { variablePay: { $exists: true } },
        { salary: { $exists: true } },
        { salaryBreakup: { $exists: true } },
        { manager: { $exists: true } },
      ],
    });

    if (usersWithSalaryFields === 0) {
      console.log(
        "   ✅ All salary/profile fields successfully removed from users",
      );
    } else {
      console.log(
        `   ⚠️  ${usersWithSalaryFields} users still have salary fields`,
      );

      // Show sample of what's left
      const sample = await db.collection("users").findOne({
        $or: [
          { basicSalary: { $exists: true } },
          { foodVoucher: { $exists: true } },
          { hra: { $exists: true } },
          { pfAmount: { $exists: true } },
          { variablePay: { $exists: true } },
        ],
      });

      if (sample) {
        console.log("   Sample user with remaining fields:");
        const remainingFields = Object.keys(sample).filter((k) =>
          allFieldsToRemove.includes(k),
        );
        console.log(`   Fields: ${remainingFields.join(", ")}`);
      }
    }

    // Check what fields exist in a sample user
    console.log("\n📦 Step 4: Showing sample cleaned user structure...");
    const sampleUser = await db.collection("users").findOne({});
    if (sampleUser) {
      console.log(
        "   Current user fields:",
        Object.keys(sampleUser).join(", "),
      );
    }

    // Update migration metadata
    await db.collection("migration_metadata").updateOne(
      { type: "normalized_schema_migration" },
      {
        $set: {
          fixAppliedAt: new Date(),
          fixStatus: "completed",
        },
      },
    );

    console.log("\n" + "=".repeat(70));
    console.log("🎉 Migration fix completed!");
    console.log("=".repeat(70));
  } catch (error) {
    console.error("💥 Fix migration failed:", error);
    throw error;
  } finally {
    await client.close();
  }
}

// Run if executed directly
if (require.main === module) {
  runFixMigration()
    .then(() => {
      console.log("\n🏁 Fix script finished");
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Fatal error:", error);
      process.exit(1);
    });
}

export { runFixMigration };
