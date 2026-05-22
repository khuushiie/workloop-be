import { MongoClient, Db, ObjectId } from "mongodb";
import * as dotenv from "dotenv";

// Load environment variables
dotenv.config();

interface MigrationStats {
  collection: string;
  processed: number;
  success: number;
  skipped: number;
  errors: number;
  errorDetails: Array<{ id: string; error: string }>;
}

interface OriginalCounts {
  users: number;
  educationDetails: number;
  previousEmploymentDetails: number;
  leaveCredits: number;
  leaveDebits: number;
  attendanceRegularizations: number;
  leaveRequests: number;
  attendances: number;
  timesheets: number;
  payrolls: number;
  surveys: number;
  surveyTemplates: number;
  surveyResponses: number;
  holidays: number;
  featureFlags: number;
  masterConfigs: number;
  workflowDefinitions: number;
  approvalInstances: number;
}

/**
 * Convert any date value to UTC Date object
 */
function toUTCDate(value: any): Date | null {
  if (!value) return null;

  try {
    const date = new Date(value);
    if (isNaN(date.getTime())) return null;

    // Return as Date object (MongoDB stores in UTC)
    return date;
  } catch {
    return null;
  }
}

/**
 * Convert string to ObjectId if valid, otherwise return null
 */
function toObjectId(value: any): ObjectId | null {
  if (!value) return null;

  try {
    if (value instanceof ObjectId) return value;
    if (ObjectId.isValid(value)) {
      return new ObjectId(value);
    }
    return null;
  } catch {
    return null;
  }
}

async function runMigration() {
  console.log("🚀 Starting HRMS Database Migration to Normalized Schema...");
  console.log("=".repeat(70));
  console.log(`📅 Migration started at: ${new Date().toISOString()} (UTC)`);
  console.log("=".repeat(70));

  const mongoUri =
    process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms";
  const client = new MongoClient(mongoUri);
  const stats: MigrationStats[] = [];

  try {
    await client.connect();
    console.log("✅ Connected to MongoDB");

    const db = client.db();

    // ============================================
    // STEP 0: Store original counts & create backup
    // ============================================
    console.log("\n📦 Step 0: Creating backup and storing original counts...");

    const originalCounts: OriginalCounts = {
      users: await db.collection("users").countDocuments(),
      educationDetails: await safeCount(db, "education_details"),
      previousEmploymentDetails: await safeCount(
        db,
        "previous_employment_details",
      ),
      leaveCredits: await safeCount(db, "leavecredits"),
      leaveDebits: await safeCount(db, "leakedebits"),
      attendanceRegularizations: await safeCount(
        db,
        "attendanceregularizations",
      ),
      leaveRequests: await safeCount(db, "leaverequests"),
      attendances: await safeCount(db, "attendances"),
      timesheets: await safeCount(db, "timesheets"),
      payrolls: await safeCount(db, "payrolls"),
      surveys: await safeCount(db, "surveys"),
      surveyTemplates: await safeCount(db, "surveytemplates"),
      surveyResponses: await safeCount(db, "surveyresponses"),
      holidays: await safeCount(db, "holidays"),
      featureFlags: await safeCount(db, "featureflags"),
      masterConfigs: await safeCount(db, "filters"),
      workflowDefinitions: await safeCount(db, "workflow_definitions"),
      approvalInstances: await safeCount(db, "approval_instances"),
    };

    console.log("📊 Original counts:");
    console.log(`   Users: ${originalCounts.users}`);
    console.log(`   Education Details: ${originalCounts.educationDetails}`);
    console.log(
      `   Previous Employment: ${originalCounts.previousEmploymentDetails}`,
    );
    console.log(`   Leave Credits: ${originalCounts.leaveCredits}`);
    console.log(`   Leave Debits: ${originalCounts.leaveDebits}`);
    console.log(
      `   Attendance Regularizations: ${originalCounts.attendanceRegularizations}`,
    );
    console.log(`   Leave Requests: ${originalCounts.leaveRequests}`);
    console.log(`   Attendances: ${originalCounts.attendances}`);
    console.log(`   Master Configs: ${originalCounts.masterConfigs}`);
    console.log(`   Feature Flags: ${originalCounts.featureFlags}`);
    console.log(`   Workflow Definitions: ${originalCounts.workflowDefinitions}`);
    console.log(`   Approval Instances: ${originalCounts.approvalInstances}`);

    // Create backup of users collection
    const backupExists = await collectionExists(db, "users_backup");
    if (!backupExists) {
      const users = await db.collection("users").find({}).toArray();
      if (users.length > 0) {
        await db.collection("users_backup").insertMany(users);
      }
      console.log("✅ Backup created: users_backup");
    } else {
      console.log("ℹ️  Backup already exists: users_backup");
    }

    // Store original counts in migration metadata
    await db.collection("migration_metadata").updateOne(
      { type: "normalized_schema_migration" },
      {
        $set: {
          originalCounts,
          startedAt: new Date(),
          status: "in_progress",
        },
      },
      { upsert: true },
    );

    // ============================================
    // STEP 1: Create UserProfile Collection
    // ============================================
    console.log("\n📦 Step 1: Creating UserProfile Collection...");
    const profileStats = await createUserProfiles(db);
    stats.push(profileStats);

    // ============================================
    // STEP 2: Create UserAddress Collection
    // ============================================
    console.log("\n📦 Step 2: Creating UserAddress Collection...");
    const addressStats = await createUserAddresses(db);
    stats.push(addressStats);

    // ============================================
    // STEP 3: Create EmergencyContact Collection
    // ============================================
    console.log("\n📦 Step 3: Creating EmergencyContact Collection...");
    const emergencyStats = await createEmergencyContacts(db);
    stats.push(emergencyStats);

    // ============================================
    // STEP 4: Create BankAccount Collection
    // ============================================
    console.log("\n📦 Step 4: Creating BankAccount Collection...");
    const bankStats = await createBankAccounts(db);
    stats.push(bankStats);

    // ============================================
    // STEP 5: Create EmploymentInfo Collection
    // ============================================
    console.log("\n📦 Step 5: Creating EmploymentInfo Collection...");
    const employmentStats = await createEmploymentInfo(db);
    stats.push(employmentStats);

    // ============================================
    // STEP 6: Create SalaryStructure Collection
    // ============================================
    console.log("\n📦 Step 6: Creating SalaryStructure Collection...");
    const salaryStats = await createSalaryStructures(db);
    stats.push(salaryStats);

    // ============================================
    // STEP 7: Migrate Education Collection
    // ============================================
    console.log("\n📦 Step 7: Migrating Education Collection...");
    const educationStats = await migrateEducation(db);
    stats.push(educationStats);

    // ============================================
    // STEP 8: Migrate PreviousEmployment Collection
    // ============================================
    console.log("\n📦 Step 8: Migrating PreviousEmployment Collection...");
    const prevEmpStats = await migratePreviousEmployment(db);
    stats.push(prevEmpStats);

    // ============================================
    // STEP 9: Merge Leave Transactions
    // ============================================
    console.log("\n📦 Step 9: Merging Leave Transactions...");
    const leaveStats = await mergeLeaveTransactions(db);
    stats.push(leaveStats);

    // ============================================
    // STEP 10: Update AttendanceRegularization
    // ============================================
    console.log("\n📦 Step 10: Updating AttendanceRegularization...");
    const regularizationStats = await updateAttendanceRegularization(db);
    stats.push(regularizationStats);

    // ============================================
    // STEP 11: Update LeaveRequest
    // ============================================
    console.log("\n📦 Step 11: Updating LeaveRequest...");
    const leaveReqStats = await updateLeaveRequest(db);
    stats.push(leaveReqStats);

    // ============================================
    // STEP 12: Update Timesheet
    // ============================================
    console.log("\n📦 Step 12: Updating Timesheet...");
    const timesheetStats = await updateTimesheet(db);
    stats.push(timesheetStats);

    // ============================================
    // STEP 13: Update Payroll
    // ============================================
    console.log("\n📦 Step 13: Updating Payroll...");
    const payrollStats = await updatePayroll(db);
    stats.push(payrollStats);

    // ============================================
    // STEP 14: Update KPI Collections
    // ============================================
    console.log("\n📦 Step 14: Updating KPI Collections...");
    const kpiStats = await updateKpiCollections(db);
    stats.push(kpiStats);

    // ============================================
    // STEP 15: Update Survey Collections
    // ============================================
    console.log("\n📦 Step 15: Updating Survey Collections...");
    const surveyStats = await updateSurveyCollections(db);
    stats.push(surveyStats);

    // ============================================
    // STEP 16: Update Holiday Collection
    // ============================================
    console.log("\n📦 Step 16: Updating Holiday Collection...");
    const holidayStats = await updateHolidayCollection(db);
    stats.push(holidayStats);

    // ============================================
    // STEP 17: Update FeatureFlag Collection
    // ============================================
    console.log("\n📦 Step 17: Updating FeatureFlag Collection...");
    const featureFlagStats = await updateFeatureFlagCollection(db);
    stats.push(featureFlagStats);

    // ============================================
    // STEP 18: Clean up User Collection
    // ============================================
    console.log("\n📦 Step 18: Cleaning up User Collection...");
    const userStats = await cleanupUserCollection(db);
    stats.push(userStats);

    // ============================================
    // STEP 19: Create Indexes
    // ============================================
    console.log("\n📦 Step 19: Creating indexes...");
    await createIndexes(db);

    // Update migration metadata
    await db.collection("migration_metadata").updateOne(
      { type: "normalized_schema_migration" },
      {
        $set: {
          completedAt: new Date(),
          status: "completed",
          stats,
        },
      },
    );

    // Print Summary
    printMigrationSummary(stats);

    // Return original counts for verification
    return { originalCounts, stats };
  } catch (error) {
    console.error("💥 Migration failed:", error);
    throw error;
  } finally {
    await client.close();
  }
}

// =============================================
// Helper Functions
// =============================================

async function safeCount(db: Db, collectionName: string): Promise<number> {
  try {
    return await db.collection(collectionName).countDocuments();
  } catch {
    return 0;
  }
}

async function collectionExists(
  db: Db,
  collectionName: string,
): Promise<boolean> {
  const collections = await db
    .listCollections({ name: collectionName })
    .toArray();
  return collections.length > 0;
}

// =============================================
// Individual Migration Functions
// =============================================

async function createUserProfiles(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "user_profiles_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  // Check if collection already has data
  const existingCount = await safeCount(db, "user_profiles_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  const users = await db.collection("users").find({}).toArray();
  stats.processed = users.length;

  for (const user of users) {
    try {
      const userId = toObjectId(user._id);
      if (!userId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(user._id),
          error: "Invalid user _id",
        });
        continue;
      }

      const profile = {
        _id: new ObjectId(),
        userId: userId,
        employeeId: user.employeeId || null,
        firstName: user.firstName || null,
        lastName: user.lastName || null,
        profilePic: user.profilePic || null,
        phone: user.phone || null,
        Aadhaar: user.aadharCardNo || null,
        PAN: user.panCardNo || null,
        UAN: user.uanNumber || null,
        gender: user.gender || null,
        dob: toUTCDate(user.dob),
        bloodGroup: user.bloodGroup || null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("user_profiles_v2").insertOne(profile);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(user._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Created ${stats.success} user profiles`);
  return stats;
}

async function createUserAddresses(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "user_addresses",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "user_addresses");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  const users = await db
    .collection("users")
    .find({
      address: { $exists: true, $ne: null },
    })
    .toArray();

  stats.processed = users.length;

  for (const user of users) {
    try {
      if (!user.address || typeof user.address !== "object") {
        stats.skipped++;
        continue;
      }

      const hasData =
        user.address.street ||
        user.address.city ||
        user.address.state ||
        user.address.zipCode ||
        user.address.country;

      if (!hasData) {
        stats.skipped++;
        continue;
      }

      const userId = toObjectId(user._id);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const address = {
        _id: new ObjectId(),
        userId: userId,
        street: user.address.street || null,
        city: user.address.city || null,
        state: user.address.state || null,
        zipCode: user.address.zipCode || null,
        country: user.address.country || null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("user_addresses").insertOne(address);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(user._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Created ${stats.success} user addresses`);
  return stats;
}

async function createEmergencyContacts(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "emergency_contacts",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "emergency_contacts");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  const users = await db
    .collection("users")
    .find({
      emergencyContact: { $exists: true, $ne: null },
    })
    .toArray();

  stats.processed = users.length;

  for (const user of users) {
    try {
      if (!user.emergencyContact || typeof user.emergencyContact !== "object") {
        stats.skipped++;
        continue;
      }

      const hasData =
        user.emergencyContact.name ||
        user.emergencyContact.relationship ||
        user.emergencyContact.phone;

      if (!hasData) {
        stats.skipped++;
        continue;
      }

      const userId = toObjectId(user._id);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const contact = {
        _id: new ObjectId(),
        userId: userId,
        name: user.emergencyContact.name || null,
        relationship: user.emergencyContact.relationship || null,
        phone: user.emergencyContact.phone || null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("emergency_contacts").insertOne(contact);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(user._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Created ${stats.success} emergency contacts`);
  return stats;
}

async function createBankAccounts(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "bank_accounts",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "bank_accounts");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  const users = await db
    .collection("users")
    .find({
      bankDetails: { $exists: true, $ne: null },
    })
    .toArray();

  stats.processed = users.length;

  for (const user of users) {
    try {
      if (!user.bankDetails || typeof user.bankDetails !== "object") {
        stats.skipped++;
        continue;
      }

      const hasData =
        user.bankDetails.accountHolderName ||
        user.bankDetails.accountNumber ||
        user.bankDetails.ifscCode ||
        user.bankDetails.bankName;

      if (!hasData) {
        stats.skipped++;
        continue;
      }

      const userId = toObjectId(user._id);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const bank = {
        _id: new ObjectId(),
        userId: userId,
        accountHolderName: user.bankDetails.accountHolderName || null,
        accountNumber: user.bankDetails.accountNumber || null,
        ifscCode: user.bankDetails.ifscCode || null,
        bankName: user.bankDetails.bankName || null,
        branchName: user.bankDetails.branchName || null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("bank_accounts").insertOne(bank);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(user._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Created ${stats.success} bank accounts`);
  return stats;
}

async function createEmploymentInfo(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "employment_info",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "employment_info");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  const users = await db.collection("users").find({}).toArray();
  stats.processed = users.length;

  for (const user of users) {
    try {
      const userId = toObjectId(user._id);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const employment = {
        _id: new ObjectId(),
        userId: userId,
        employmentType: user.employmentType || null,
        joinDate: toUTCDate(user.joinDate),
        exitDate: toUTCDate(user.terminatedAt || user.deactivatedAt),
        workLocation: null,
        workMode: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("employment_info").insertOne(employment);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(user._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Created ${stats.success} employment info records`);
  return stats;
}

async function createSalaryStructures(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "salary_structures",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "salary_structures");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  const users = await db.collection("users").find({}).toArray();
  stats.processed = users.length;

  for (const user of users) {
    try {
      const userId = toObjectId(user._id);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const salaryBreakup = user.salaryBreakup || {};

      const salary = {
        _id: new ObjectId(),
        userId: userId,
        // Basic salary - check multiple possible field names
        basicSalary:
          user.basicSalary || salaryBreakup.basic || user.salary || 0,
        ctc: user.ctc || salaryBreakup.ctc || 0,
        // House Rent Allowance - check hra and houseRentAllowance
        houseRentAllowance:
          user.hra ||
          salaryBreakup.houseRentAllowance ||
          user.houseRentAllowance ||
          0,
        transportAllowance:
          user.transportAllowance || salaryBreakup.transportAllowance || 0,
        medicalAllowance:
          user.medicalAllowance || salaryBreakup.medicalAllowance || 0,
        specialAllowance:
          user.specialAllowance || salaryBreakup.specialAllowance || 0,
        conveyanceAllowance:
          user.conveyanceAllowance || salaryBreakup.conveyanceAllowance || 0,
        // Food voucher
        foodVoucher: user.foodVoucher || salaryBreakup.foodVoucher || 0,
        // Variable pay
        variablePay: user.variablePay || salaryBreakup.variablePay || 0,
        // PF - check both percentage and amount
        pfPercentage: user.pfPercentage ?? 12,
        pfAmount: user.pfAmount || salaryBreakup.providentFund || 0,
        professionalTax: user.professionalTax ?? 200,
        tdsPercentage: user.tdsPercentage ?? 10,
        // Performance bonus and other allowances
        performanceBonus: user.performanceBonus || 0,
        otherAllowances: user.otherAllowances || 0,
        // On target earning
        onTargetEarning:
          user.onTargetEarning || salaryBreakup.onTargetEarning || 0,
        // Salary structure type
        salaryStructureType: user.salaryStructureType || "monthly",
        effectiveFrom: toUTCDate(user.joinDate) || new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("salary_structures").insertOne(salary);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(user._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Created ${stats.success} salary structures`);
  return stats;
}

async function migrateEducation(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "education",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "education");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let educationDocs: any[] = [];
  try {
    educationDocs = await db.collection("education_details").find({}).toArray();
  } catch {
    console.log("   ℹ️  education_details collection not found");
    return stats;
  }

  stats.processed = educationDocs.length;

  for (const doc of educationDocs) {
    try {
      const userId = toObjectId(doc.user);
      if (!userId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(doc._id),
          error: "Invalid user reference",
        });
        continue;
      }

      const education = {
        _id: new ObjectId(),
        userId: userId,
        institutionName: doc.institutionName || null,
        discipline: doc.discipline || null,
        startDate: toUTCDate(doc.startDate),
        endDate: toUTCDate(doc.endDate),
        grade: doc.grade || null,
        percentage: null,
        createdAt: toUTCDate(doc.createdAt) || new Date(),
        updatedAt: toUTCDate(doc.updatedAt) || new Date(),
      };

      await db.collection("education").insertOne(education);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(doc._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Migrated ${stats.success} education records`);
  return stats;
}

async function migratePreviousEmployment(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "previous_employment",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "previous_employment");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let docs: any[] = [];
  try {
    docs = await db
      .collection("previous_employment_details")
      .find({})
      .toArray();
  } catch {
    console.log("   ℹ️  previous_employment_details collection not found");
    return stats;
  }

  stats.processed = docs.length;

  for (const doc of docs) {
    try {
      const userId = toObjectId(doc.user);
      if (!userId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(doc._id),
          error: "Invalid user reference",
        });
        continue;
      }

      const employment = {
        _id: new ObjectId(),
        userId: userId,
        employerName: doc.employerName || null,
        designation: doc.designation || null,
        startDate: toUTCDate(doc.startDate),
        endDate: toUTCDate(doc.endDate),
        annualCTC: doc.annualCTC || null,
        reasonForLeaving: doc.breakReason || null,
        createdAt: toUTCDate(doc.createdAt) || new Date(),
        updatedAt: toUTCDate(doc.updatedAt) || new Date(),
      };

      await db.collection("previous_employment").insertOne(employment);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(doc._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Migrated ${stats.success} previous employment records`);
  return stats;
}

async function mergeLeaveTransactions(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "leave_transactions",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "leave_transactions");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  // Process credits
  let credits: any[] = [];
  try {
    credits = await db.collection("leavecredits").find({}).toArray();
  } catch {
    console.log("   ℹ️  leavecredits collection not found");
  }
  stats.processed += credits.length;

  for (const credit of credits) {
    try {
      const userId = toObjectId(credit.userId);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const transaction = {
        _id: new ObjectId(),
        userId: userId,
        leaveType: credit.leaveType || null,
        type: "credit",
        amount: credit.credited || 0,
        transactionDate: toUTCDate(credit.creditedOn),
        month: credit.month || null,
        year: credit.year || null,
        createdAt: toUTCDate(credit.createdAt) || new Date(),
        updatedAt: toUTCDate(credit.updatedAt) || new Date(),
      };

      await db.collection("leave_transactions").insertOne(transaction);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(credit._id),
        error: error.message,
      });
    }
  }

  // Process debits
  let debits: any[] = [];
  try {
    debits = await db.collection("leakedebits").find({}).toArray();
  } catch {
    console.log("   ℹ️  leakedebits collection not found");
  }
  stats.processed += debits.length;

  for (const debit of debits) {
    try {
      const userId = toObjectId(debit.userId);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const transaction = {
        _id: new ObjectId(),
        userId: userId,
        leaveType: debit.leaveType || null,
        type: "debit",
        amount: debit.Debited || 0,
        transactionDate: toUTCDate(debit.DebitedOn),
        month: debit.month || null,
        year: debit.year || null,
        createdAt: toUTCDate(debit.createdAt) || new Date(),
        updatedAt: toUTCDate(debit.updatedAt) || new Date(),
      };

      await db.collection("leave_transactions").insertOne(transaction);
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(debit._id),
        error: error.message,
      });
    }
  }

  console.log(
    `   ✅ Created ${stats.success} leave transactions (${credits.length} credits + ${debits.length} debits)`,
  );
  return stats;
}

async function updateAttendanceRegularization(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "attendanceregularizations",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  // Check if already migrated
  const hasNewField = await db
    .collection("attendanceregularizations")
    .countDocuments({
      currentActor: { $exists: true },
    });

  if (hasNewField > 0) {
    console.log(
      `   ⚠️  Already migrated (${hasNewField} records have currentActor). Skipping...`,
    );
    stats.skipped = hasNewField;
    return stats;
  }

  const docs = await db
    .collection("attendanceregularizations")
    .find({})
    .toArray();
  stats.processed = docs.length;

  for (const doc of docs) {
    try {
      const currentActor = toObjectId(doc.currentApproverId);

      await db.collection("attendanceregularizations").updateOne(
        { _id: doc._id },
        {
          $set: {
            currentActor: currentActor,
          },
          $unset: {
            currentApproverId: "",
            userName: "",
            employeeId: "",
            department: "",
            manager: "",
          },
        },
      );
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(doc._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Updated ${stats.success} attendance regularizations`);
  return stats;
}

async function updateLeaveRequest(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "leaverequests",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  // Check if already migrated
  const hasNewField = await db.collection("leaverequests").countDocuments({
    currentActor: { $exists: true },
  });

  if (hasNewField > 0) {
    console.log(
      `   ⚠️  Already migrated (${hasNewField} records have currentActor). Skipping...`,
    );
    stats.skipped = hasNewField;
    return stats;
  }

  // Create mapping of leaveType strings to Filter IDs
  const filters = await db
    .collection("filters")
    .find({
      categoryCode: "leave_type",
    })
    .toArray();

  const leaveTypeMap = new Map<string, ObjectId>();
  for (const filter of filters) {
    if (filter.displayName) {
      leaveTypeMap.set(filter.displayName.toLowerCase(), filter._id);
    }
    if (filter.filterCode) {
      leaveTypeMap.set(filter.filterCode.toLowerCase(), filter._id);
    }
  }

  const requests = await db.collection("leaverequests").find({}).toArray();
  stats.processed = requests.length;

  for (const request of requests) {
    try {
      const originalLeaveType = request.leaveType;
      const leaveTypeRef = originalLeaveType
        ? leaveTypeMap.get(originalLeaveType.toLowerCase()) || null
        : null;
      const currentActor = toObjectId(request.currentApproverId);
      const userId = toObjectId(request.userId);

      await db.collection("leaverequests").updateOne(
        { _id: request._id },
        {
          $set: {
            userId: userId,
            leaveType: leaveTypeRef,
            currentActor: currentActor,
            _originalLeaveType: originalLeaveType,
          },
          $unset: {
            currentApproverId: "",
            userName: "",
            department: "",
            manager: "",
          },
        },
      );
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(request._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Updated ${stats.success} leave requests`);
  return stats;
}

async function updateTimesheet(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "timesheets",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  // Check if already migrated
  const hasNewField = await db.collection("timesheets").countDocuments({
    currentActor: { $exists: true },
  });

  if (hasNewField > 0) {
    console.log(
      `   ⚠️  Already migrated (${hasNewField} records have currentActor). Skipping...`,
    );
    stats.skipped = hasNewField;
    return stats;
  }

  const docs = await db.collection("timesheets").find({}).toArray();
  stats.processed = docs.length;

  for (const doc of docs) {
    try {
      const currentActor = toObjectId(doc.currentApproverId);

      await db.collection("timesheets").updateOne(
        { _id: doc._id },
        {
          $set: {
            currentActor: currentActor,
          },
          $unset: {
            currentApproverId: "",
            currentApproverName: "",
            statusLabel: "",
          },
        },
      );
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(doc._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Updated ${stats.success} timesheets`);
  return stats;
}

async function updatePayroll(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "payrolls",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  // Check if already migrated
  const hasUserId = await db.collection("payrolls").countDocuments({
    userId: { $type: "objectId" },
  });

  const totalPayrolls = await safeCount(db, "payrolls");
  if (hasUserId === totalPayrolls && totalPayrolls > 0) {
    console.log(
      `   ⚠️  Already migrated (${hasUserId} records have userId as ObjectId). Skipping...`,
    );
    stats.skipped = hasUserId;
    return stats;
  }

  // Create mapping of employeeId to userId
  const users = await db.collection("users").find({}).toArray();
  const employeeToUserMap = new Map<string, ObjectId>();
  for (const user of users) {
    if (user.employeeId) {
      employeeToUserMap.set(user.employeeId, user._id);
    }
  }

  const payrolls = await db.collection("payrolls").find({}).toArray();
  stats.processed = payrolls.length;

  for (const payroll of payrolls) {
    try {
      const userId = employeeToUserMap.get(payroll.employeeId) || null;

      // Parse month from "YYYY-MM" format to integer
      let monthInt: number | null = null;
      if (payroll.month && typeof payroll.month === "string") {
        const parts = payroll.month.split("-");
        if (parts.length === 2) {
          monthInt = parseInt(parts[1], 10);
        }
      } else if (typeof payroll.month === "number") {
        monthInt = payroll.month;
      }

      await db.collection("payrolls").updateOne(
        { _id: payroll._id },
        {
          $set: {
            userId: userId,
            basicSalary: payroll.monthlySalary || payroll.basicSalary || 0,
            pfAmount: payroll.pfDeductionAmount || payroll.pfAmount || 0,
            tdsAmount: payroll.tdsDeductionAmount || payroll.tdsAmount || 0,
            netPayable:
              payroll.finalAmount ||
              payroll.amountPayable ||
              payroll.netPayable ||
              0,
            month: monthInt,
            grossEarnings:
              (payroll.monthlySalary || 0) +
              (payroll.houseRentAllowance || 0) +
              (payroll.transportAllowance || 0) +
              (payroll.medicalAllowance || 0) +
              (payroll.specialAllowance || 0) +
              (payroll.bonuses || 0),
            totalDeductions:
              (payroll.pfDeductionAmount || 0) +
              (payroll.professionalTax || 0) +
              (payroll.tdsDeductionAmount || 0) +
              (payroll.deductions || 0),
            paidLeaves: payroll.paidLeaves || 0,
            _originalEmployeeId: payroll.employeeId,
          },
          $unset: {
            employeeId: "",
            employeeName: "",
            monthlySalary: "",
            pfDeductionAmount: "",
            pfDeductionPercentage: "",
            tdsDeductionAmount: "",
            finalAmount: "",
            amountPayable: "",
            proRatedSalary: "",
            bonuses: "",
            deductions: "",
            conveyanceAllowance: "",
            performanceBonus: "",
            otherAllowances: "",
            foodVoucher: "",
            variablePay: "",
            department: "",
            position: "",
          },
        },
      );
      stats.success++;
    } catch (error: any) {
      stats.errors++;
      stats.errorDetails.push({
        id: String(payroll._id),
        error: error.message,
      });
    }
  }

  console.log(`   ✅ Updated ${stats.success} payrolls`);
  return stats;
}

async function updateKpiCollections(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "kpi_collections",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const kpiSetCount = await safeCount(db, "kpisets");
  stats.processed += kpiSetCount;
  stats.success += kpiSetCount;

  // Copy SetAssignment to KpiSetAssignment
  const kpiAssignmentExists = await safeCount(db, "kpi_set_assignments");
  if (kpiAssignmentExists === 0) {
    try {
      const setAssignments = await db
        .collection("setassignments")
        .find({})
        .toArray();

      for (const assignment of setAssignments) {
        await db.collection("kpi_set_assignments").insertOne({
          _id: new ObjectId(),
          userId: toObjectId(assignment.userId),
          setId: toObjectId(assignment.setId),
          status: assignment.status,
          assignedDate: toUTCDate(assignment.assignedDate),
          assignedBy: null,
          createdAt: toUTCDate(assignment.createdAt) || new Date(),
          updatedAt: toUTCDate(assignment.updatedAt) || new Date(),
        });
      }

      stats.processed += setAssignments.length;
      stats.success += setAssignments.length;
      console.log(`   ✅ Created ${setAssignments.length} KPI set assignments`);
    } catch (error: any) {
      console.log(`   ℹ️  setassignments: ${error.message}`);
    }
  } else {
    console.log(
      `   ⚠️  kpi_set_assignments already has ${kpiAssignmentExists} records. Skipping...`,
    );
    stats.skipped += kpiAssignmentExists;
  }

  // Copy SetScore to KpiSetScore
  const kpiScoreExists = await safeCount(db, "kpi_set_scores");
  if (kpiScoreExists === 0) {
    try {
      const setScores = await db.collection("setscores").find({}).toArray();

      for (const score of setScores) {
        await db.collection("kpi_set_scores").insertOne({
          _id: new ObjectId(),
          userId: toObjectId(score.userId),
          setId: toObjectId(score.setId),
          kpiCompletionStatus: score.kpiCompletionStatus,
          pointsEarned: score.pointsEarned || 0,
          period: score.period,
          comment: score.comment,
          periodStart: toUTCDate(score.periodStart),
          periodEnd: toUTCDate(score.periodEnd),
          approvalStatus: score.approvalStatus,
          approvedBy: toObjectId(score.approvedBy),
          createdAt: toUTCDate(score.createdAt) || new Date(),
          updatedAt: toUTCDate(score.updatedAt) || new Date(),
        });
      }

      stats.processed += setScores.length;
      stats.success += setScores.length;
      console.log(`   ✅ Created ${setScores.length} KPI set scores`);
    } catch (error: any) {
      console.log(`   ℹ️  setscores: ${error.message}`);
    }
  } else {
    console.log(
      `   ⚠️  kpi_set_scores already has ${kpiScoreExists} records. Skipping...`,
    );
    stats.skipped += kpiScoreExists;
  }

  return stats;
}

async function updateSurveyCollections(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "surveys",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  // Update Survey
  try {
    const surveyHasNewField = await db.collection("surveys").countDocuments({
      surveyJson: { $exists: true },
    });

    if (surveyHasNewField === 0) {
      const surveyResult = await db
        .collection("surveys")
        .updateMany({ survey_json: { $exists: true } }, [
          {
            $set: {
              surveyJson: "$survey_json",
              template: null,
              createdBy: null,
            },
          },
          {
            $unset: ["survey_json"],
          },
        ]);
      stats.processed += surveyResult.matchedCount;
      stats.success += surveyResult.modifiedCount;
      console.log(`   ✅ Updated ${surveyResult.modifiedCount} surveys`);
    } else {
      console.log(`   ⚠️  Surveys already migrated. Skipping...`);
      stats.skipped += surveyHasNewField;
    }
  } catch (error: any) {
    console.log(`   ℹ️  surveys: ${error.message}`);
  }

  // Update SurveyTemplate
  try {
    const templateHasNewField = await db
      .collection("surveytemplates")
      .countDocuments({
        surveyJson: { $exists: true },
      });

    if (templateHasNewField === 0) {
      const templateResult = await db
        .collection("surveytemplates")
        .updateMany({ survey_json: { $exists: true } }, [
          {
            $set: {
              surveyJson: "$survey_json",
              createdBy: "$created_by",
            },
          },
          {
            $unset: ["survey_json", "created_by"],
          },
        ]);
      stats.processed += templateResult.matchedCount;
      stats.success += templateResult.modifiedCount;
      console.log(
        `   ✅ Updated ${templateResult.modifiedCount} survey templates`,
      );
    } else {
      console.log(`   ⚠️  Survey templates already migrated. Skipping...`);
      stats.skipped += templateHasNewField;
    }
  } catch (error: any) {
    console.log(`   ℹ️  surveytemplates: ${error.message}`);
  }

  // Update SurveyResponse
  try {
    const responses = await db
      .collection("surveyresponses")
      .find({
        user: { $exists: true },
      })
      .toArray();

    for (const response of responses) {
      await db.collection("surveyresponses").updateOne(
        { _id: response._id },
        {
          $set: {
            userId: toObjectId(response.user),
            survey: toObjectId(response.survey),
          },
          $unset: {
            user: "",
          },
        },
      );
      stats.success++;
    }
    stats.processed += responses.length;
    if (responses.length > 0) {
      console.log(`   ✅ Updated ${responses.length} survey responses`);
    }
  } catch (error: any) {
    console.log(`   ℹ️  surveyresponses: ${error.message}`);
  }

  return stats;
}

async function updateHolidayCollection(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "holidays",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  try {
    const result = await db
      .collection("holidays")
      .updateMany(
        { isOptional: { $exists: false } },
        { $set: { isOptional: false } },
      );

    stats.processed = result.matchedCount;
    stats.success = result.modifiedCount;

    if (result.modifiedCount > 0) {
      console.log(`   ✅ Updated ${result.modifiedCount} holidays`);
    } else {
      console.log(`   ⚠️  Holidays already have isOptional field`);
    }
  } catch (error: any) {
    console.log(`   ℹ️  holidays: ${error.message}`);
  }

  return stats;
}

async function updateFeatureFlagCollection(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "featureflags",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  try {
    const hasKeyField = await db.collection("featureflags").countDocuments({
      key: { $exists: true },
    });

    if (hasKeyField > 0) {
      const result = await db
        .collection("featureflags")
        .updateMany({ key: { $exists: true } }, [
          {
            $set: {
              name: { $ifNull: ["$name", "$key"] },
            },
          },
          {
            $unset: ["key"],
          },
        ]);

      stats.processed = result.matchedCount;
      stats.success = result.modifiedCount;
      console.log(`   ✅ Updated ${result.modifiedCount} feature flags`);
    } else {
      console.log(
        `   ⚠️  Feature flags already migrated or no 'key' field found`,
      );
    }
  } catch (error: any) {
    console.log(`   ℹ️  featureflags: ${error.message}`);
  }

  return stats;
}

async function cleanupUserCollection(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "users",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  // Complete list of ALL fields that should be removed from users
  const fieldsToRemove = [
    // Profile fields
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

    // Address/Contact/Bank fields
    "address",
    "emergencyContact",
    "bankDetails",

    // Education/Employment history
    "educationDetails",
    "previousEmployments",

    // Manager field (keep reportingManager and functionalManager as ObjectId refs)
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
    "grossSalary",
    "netSalary",
    "monthlyGross",
    "annualCTC",
  ];

  const unsetObj: Record<string, string> = {};
  for (const field of fieldsToRemove) {
    unsetObj[field] = "";
  }

  const result = await db
    .collection("users")
    .updateMany({}, { $unset: unsetObj });

  stats.processed = result.matchedCount;
  stats.success = result.modifiedCount;

  console.log(`   ✅ Cleaned up ${result.modifiedCount} user records`);
  return stats;
}

async function createIndexes(db: Db): Promise<void> {
  console.log("   Creating indexes...");

  try {
    await db
      .collection("user_profiles")
      .createIndex({ userId: 1 }, { unique: true });
    await db
      .collection("user_profiles")
      .createIndex({ employeeId: 1 }, { unique: true, sparse: true });
    await db.collection("user_addresses").createIndex({ userId: 1 });
    await db.collection("emergency_contacts").createIndex({ userId: 1 });
    await db.collection("bank_accounts").createIndex({ userId: 1 });
    await db
      .collection("employment_info")
      .createIndex({ userId: 1 }, { unique: true });
    await db
      .collection("salary_structures")
      .createIndex({ userId: 1, effectiveFrom: -1 });
    await db
      .collection("leave_transactions")
      .createIndex({ userId: 1, year: 1, month: 1 });
    await db.collection("education").createIndex({ userId: 1 });
    await db.collection("previous_employment").createIndex({ userId: 1 });
    await db
      .collection("kpi_set_assignments")
      .createIndex({ userId: 1, setId: 1 });
    await db
      .collection("kpi_set_scores")
      .createIndex({ userId: 1, setId: 1, periodStart: 1 });

    console.log("   ✅ Indexes created successfully");
  } catch (error: any) {
    console.log(`   ⚠️  Some indexes may already exist: ${error.message}`);
  }
}

function printMigrationSummary(stats: MigrationStats[]) {
  console.log("\n" + "=".repeat(70));
  console.log("📊 MIGRATION SUMMARY");
  console.log("=".repeat(70));

  let totalProcessed = 0;
  let totalSuccess = 0;
  let totalSkipped = 0;
  let totalErrors = 0;

  for (const stat of stats) {
    console.log(`\n📁 ${stat.collection}:`);
    console.log(`   Processed: ${stat.processed}`);
    console.log(`   Success: ${stat.success}`);
    console.log(`   Skipped: ${stat.skipped}`);
    console.log(`   Errors: ${stat.errors}`);

    if (stat.errorDetails.length > 0 && stat.errorDetails.length <= 5) {
      console.log("   Error Details:");
      for (const err of stat.errorDetails) {
        console.log(`     - ${err.id}: ${err.error}`);
      }
    } else if (stat.errorDetails.length > 5) {
      console.log(
        `   (${stat.errorDetails.length} errors - check logs for details)`,
      );
    }

    totalProcessed += stat.processed;
    totalSuccess += stat.success;
    totalSkipped += stat.skipped;
    totalErrors += stat.errors;
  }

  console.log("\n" + "-".repeat(70));
  console.log(
    `📈 TOTAL: ${totalProcessed} processed, ${totalSuccess} success, ${totalSkipped} skipped, ${totalErrors} errors`,
  );
  console.log("=".repeat(70));

  if (totalErrors === 0) {
    console.log("\n🎉 Migration completed successfully!");
  } else {
    console.log(
      `\n⚠️  Migration completed with ${totalErrors} errors. Please review.`,
    );
  }
}

// Export for use by other scripts
export { runMigration, OriginalCounts };

// Run migration if this script is executed directly
if (require.main === module) {
  runMigration()
    .then(() => {
      console.log("\n🏁 Migration script finished");
      console.log(`📅 Completed at: ${new Date().toISOString()} (UTC)`);
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Migration script failed:", error);
      process.exit(1);
    });
}
