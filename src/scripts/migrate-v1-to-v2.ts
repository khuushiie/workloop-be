/**
 * V1 to V2 Migration Script
 *
 * Migrates all data from V1 collections to V2 normalized architecture.
 * This script matches the exact V2 schema structure implemented in the application.
 *
 * Usage:
 *   npm run migrate:v1-to-v2
 *   or
 *   npx ts-node -r tsconfig-paths/register src/scripts/migrate-v1-to-v2.ts
 */

import { MongoClient, Db, ObjectId } from "mongodb";
import * as dotenv from "dotenv";
import * as crypto from "crypto";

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
  userProfiles: number;
  educationDetails: number;
  previousEmploymentDetails: number;
  leaveCredits: number;
  leaveDebits: number;
  leaveRequests: number;
  attendanceRegularizations: number;
  attendances: number;
  timesheets: number;
  holidays: number;
  masterConfigs: number;
  featureFlags: number;
  workflowDefinitions: number;
  approvalInstances: number;
  kpis: number;
  kpiSets: number;
  setAssignments: number;
  setScores: number;
}

// ============================================
// Helper Functions
// ============================================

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
    if (ObjectId.isValid(value)) {
      return new ObjectId(value);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Generate a deterministic ObjectId from a seed string.
 * Used when original _id is missing/invalid to prevent duplicates on re-runs.
 */
function deterministicObjectId(seed: string): ObjectId {
  const hash = crypto.createHash("md5").update(seed).digest("hex");
  // Take first 24 chars of hash to create ObjectId (ObjectId is 24 hex chars)
  return new ObjectId(hash.substring(0, 24));
}

/** Return numeric value if valid number, else undefined (for ?? fallback). */
function toNumber(value: any): number | undefined {
  if (value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** IST offset in ms (UTC+5:30) */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Converts a time string in HH:MM (IST) to a UTC Date.
 * Uses the timesheet date to get the calendar day in IST, then combines with time and converts to UTC.
 */
function parseISTTimeStringToUTC(
  sheetDate: Date,
  timeStr: string,
): Date | null {
  if (!timeStr || typeof timeStr !== "string") return null;
  const parts = timeStr.trim().split(":");
  const h = parseInt(parts[0], 10);
  const m = parts.length >= 2 ? parseInt(parts[1], 10) : 0;
  if (isNaN(h) || isNaN(m)) return null;
  const sheetTime = toUTCDate(sheetDate)?.getTime();
  if (sheetTime == null || isNaN(sheetTime)) return null;
  const istMoment = new Date(sheetTime + IST_OFFSET_MS);
  const y = istMoment.getUTCFullYear();
  const mo = istMoment.getUTCMonth();
  const day = istMoment.getUTCDate();
  const istTimeMs = Date.UTC(y, mo, day, h, m, 0, 0);
  return new Date(istTimeMs - IST_OFFSET_MS);
}

async function safeCount(
  db: Db,
  collectionName: string,
  filter?: any,
): Promise<number> {
  try {
    return await db.collection(collectionName).countDocuments(filter || {});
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

/**
 * Build a map from display name / filter code (lowercase) to ObjectId for a category.
 * Uses v1 "filters" collection so it works when users are migrated before master_configs_v2.
 * Each config is indexed by both displayName and filterCode so lookup works whether v1 stored name or code.
 */
function buildMasterConfigMapByCategory(
  filters: any[],
  categoryCode: string,
): Map<string, ObjectId> {
  const map = new Map<string, ObjectId>();
  const categoryLower = categoryCode.toLowerCase();
  for (const f of filters) {
    const cat = (f.categoryCode ?? f.code ?? "").toString().toLowerCase();
    if (cat !== categoryLower) continue;
    const id = toObjectId(f._id);
    if (!id) continue;
    const displayName = (f.displayName ?? f.name ?? "")
      .toString()
      .trim()
      .toLowerCase();
    const filterCode = (f.filterCode ?? f.value ?? "")
      .toString()
      .trim()
      .toLowerCase();
    if (displayName) map.set(displayName, id);
    if (filterCode) map.set(filterCode, id);
  }
  return map;
}

/**
 * Load master config maps from master_configs_v2 for the given category codes.
 * Returns a map: categoryCode -> (displayName/filterCode lowercase -> ObjectId).
 * Use for resolving V1 string values (e.g. employmentType, workMode, department) to V2 ObjectIds.
 */
async function loadMasterConfigMaps(
  db: Db,
  categoryCodes: string[],
): Promise<Map<string, Map<string, ObjectId>>> {
  const result = new Map<string, Map<string, ObjectId>>();
  const exists = await collectionExists(db, "master_configs_v2");
  if (!exists) return result;
  const configs = await db.collection("master_configs_v2").find({}).toArray();
  for (const categoryCode of categoryCodes) {
    result.set(
      categoryCode.toLowerCase(),
      buildMasterConfigMapByCategory(configs, categoryCode),
    );
  }
  return result;
}

function printStats(stats: MigrationStats) {
  console.log(`\n📊 ${stats.collection}:`);
  console.log(`   Processed: ${stats.processed}`);
  console.log(`   ✅ Success: ${stats.success}`);
  console.log(`   ⏭️  Skipped: ${stats.skipped}`);
  console.log(`   ❌ Errors: ${stats.errors}`);
  if (stats.errors > 0 && stats.errorDetails.length > 0) {
    console.log(`   Error samples (first 5):`);
    stats.errorDetails.slice(0, 5).forEach((err) => {
      console.log(`     - ${err.id}: ${err.error}`);
    });
  }
}

// ============================================
// Migration Functions
// ============================================

/**
 * Step 1: Migrate Users Collection to users_v2
 */
async function migrateUsers(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "users_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "users_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  // Build department/designation/employment_status name/code -> ObjectId maps.
  // Priority: Use master_configs_v2 if it exists (correct ObjectIds), otherwise use v1 filters.
  // In v1, user.department, user.designation, and user.status are often strings; V2 stores ObjectIds.
  let departmentMap = new Map<string, ObjectId>();
  let designationMap = new Map<string, ObjectId>();
  let statusMap = new Map<string, ObjectId>();
  try {
    // Check if master_configs_v2 already exists (seeded or partially migrated)
    const masterConfigsExist = await collectionExists(db, "master_configs_v2");

    if (masterConfigsExist) {
      console.log(
        "   📂 Using master_configs_v2 for department/designation/employment_status mapping...",
      );
      const masterConfigs = await db
        .collection("master_configs_v2")
        .find({})
        .toArray();
      departmentMap = buildMasterConfigMapByCategory(
        masterConfigs,
        "department",
      );
      designationMap = buildMasterConfigMapByCategory(
        masterConfigs,
        "designation",
      );
      statusMap = buildMasterConfigMapByCategory(
        masterConfigs,
        "employment_status",
      );
    } else {
      console.log(
        "   📂 Using V1 filters collection for department/designation/employment_status mapping...",
      );
      const filters = await db.collection("filters").find({}).toArray();
      departmentMap = buildMasterConfigMapByCategory(filters, "department");
      designationMap = buildMasterConfigMapByCategory(filters, "designation");
      statusMap = buildMasterConfigMapByCategory(filters, "employment_status");
    }

    if (
      departmentMap.size > 0 ||
      designationMap.size > 0 ||
      statusMap.size > 0
    ) {
      console.log(
        `   ✅ Resolved department: ${departmentMap.size}, designation: ${designationMap.size}, employment_status: ${statusMap.size} entries`,
      );
    }
  } catch (error) {
    console.log(
      "   ℹ️  Error reading filters/master_configs; department/designation/status may be null",
      error,
    );
  }

  const users = await db.collection("users").find({}).toArray();
  stats.processed = users.length;

  // User.status in V2 is ObjectId ref to master_configs_v2 (employment_status). Never save string or null.
  if (users.length > 0 && statusMap.size === 0) {
    throw new Error(
      "employment_status not found in master_configs_v2 (or V1 filters). Run Phase 2 of migrate:complete first to seed master config from data/filter-data.json.",
    );
  }

  for (const user of users) {
    try {
      // Resolve department: v1 may store name/code string; fallback to ObjectId if already an id
      let departmentId: ObjectId | null = toObjectId(user.department);
      if (!departmentId && user.department != null) {
        const key = String(user.department).trim().toLowerCase();
        departmentId = departmentMap.get(key) ?? null;
      }

      // Resolve designation: v1 used "position" (name/code string); fallback to designation
      const designationValue = user.position ?? user.designation;
      let designationId: ObjectId | null = toObjectId(designationValue);
      if (!designationId && designationValue != null) {
        const key = String(designationValue).trim().toLowerCase();
        designationId = designationMap.get(key) ?? null;
      }

      // Resolve status: v1 stores string (active/inactive/terminated); V2 stores ObjectId (employment_status master config)
      const statusStr = (user.status || "active")
        .toString()
        .trim()
        .toLowerCase();
      let statusId: ObjectId | null =
        statusMap.get(statusStr) ?? statusMap.get("active") ?? null;
      if (!statusId && statusMap.size > 0) {
        statusId = statusMap.get("active") ?? Array.from(statusMap.values())[0];
      }
      if (!statusId) {
        throw new Error(
          `User ${user._id}: could not resolve status "${String(user.status)}" to employment_status ObjectId. Ensure employment_status (active/inactive/terminated) is seeded.`,
        );
      }

      const userV2 = {
        _id: toObjectId(user._id),
        email: user.email || `user${user._id}@example.com`,
        workEmail:
          user.workEmail || user.email || `user${user._id}@example.com`,
        password: user.password,
        role: user.role || "Employee",
        roleId: toObjectId(user.roleId),
        status: statusId,
        isFirstLogin:
          user.isFirstLogin !== undefined ? user.isFirstLogin : true,
        reportingManagerId: toObjectId(user.reportingManager),
        functionalManagerId: toObjectId(user.functionalManager),
        department: departmentId,
        designation: designationId,
        createdAt: toUTCDate(user.createdAt) || new Date(),
        updatedAt: toUTCDate(user.updatedAt) || new Date(),
      };

      await db.collection("users_v2").insertOne(userV2);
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

  return stats;
}

/**
 * Step 2: Migrate User Profiles to user_profiles_v2
 */
async function migrateUserProfiles(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "user_profiles_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "user_profiles_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let genderMap = new Map<string, ObjectId>();
  try {
    const masterConfigsExist = await collectionExists(db, "master_configs_v2");
    if (masterConfigsExist) {
      const masterConfigs = await db
        .collection("master_configs_v2")
        .find({})
        .toArray();
      genderMap = buildMasterConfigMapByCategory(masterConfigs, "gender");
    } else {
      const filters = await db.collection("filters").find({}).toArray();
      genderMap = buildMasterConfigMapByCategory(filters, "gender");
    }
  } catch (e) {
    console.warn(
      "   ⚠️  Could not load gender map; profile.gender will be null.",
    );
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

      const rawGender =
        user.gender != null ? String(user.gender).trim().toLowerCase() : "";
      const genderId = rawGender ? (genderMap.get(rawGender) ?? null) : null;

      const profile = {
        _id: new ObjectId(),
        userId: userId,
        employeeId: user.employeeId || null,
        firstName: user.firstName || null,
        lastName: user.lastName || null,
        profilePic: user.profilePic || null,
        phone: user.phone || null,
        Aadhaar: user.aadharCardNo || user.Aadhaar || null,
        PAN: user.panCardNo || user.PAN || null,
        UAN: user.uanNumber || user.UAN || null,
        gender: genderId,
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

  return stats;
}

/**
 * Step 3: Migrate User Addresses to user_addresses_v2
 */
async function migrateUserAddresses(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "user_addresses_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "user_addresses_v2");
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
      if (!userId) continue;

      // V1 stores address in a nested object 'address'
      // Also check for flat properties for backward compatibility
      const addressObj = user.address || {};

      // Skip if no address data
      if (
        !addressObj.street &&
        !addressObj.city &&
        !user.currentAddress &&
        !user.permanentAddress &&
        !user.addressLine1
      ) {
        stats.skipped++;
        continue;
      }

      const addressV2 = {
        _id: new ObjectId(),
        userId: userId,
        street:
          addressObj.street ||
          user.addressLine1 ||
          user.street ||
          user.currentAddress ||
          null,
        city: addressObj.city || user.city || null,
        state: addressObj.state || user.state || null,
        zipCode: addressObj.zipCode || user.pincode || user.zipCode || null,
        country: addressObj.country || user.country || null,
        createdAt: toUTCDate(user.createdAt) || new Date(),
        updatedAt: toUTCDate(user.updatedAt) || new Date(),
      };

      await db.collection("user_addresses_v2").insertOne(addressV2);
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

  return stats;
}

/**
 * Step 4: Migrate Emergency Contacts to emergency_contacts_v2
 * Resolves V1 relationship string to master_configs_v2 id (categoryCode: relationship).
 */
async function migrateEmergencyContacts(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "emergency_contacts_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "emergency_contacts_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  // Build displayName/filterCode -> _id map from master_configs_v2 (relationship category)
  const relationshipConfigs = await db
    .collection("master_configs_v2")
    .find({ categoryCode: "relationship" })
    .toArray();
  const relationshipMap = new Map<string, ObjectId>();
  for (const c of relationshipConfigs) {
    const id = c._id instanceof ObjectId ? c._id : new ObjectId(String(c._id));
    const displayName = (c.displayName || "").toString().trim();
    const filterCode = (c.filterCode || "").toString().toLowerCase().trim();
    if (displayName) relationshipMap.set(displayName, id);
    if (filterCode) relationshipMap.set(filterCode, id);
  }

  const users = await db.collection("users").find({}).toArray();
  stats.processed = users.length;

  for (const user of users) {
    try {
      const userId = toObjectId(user._id);
      if (!userId) continue;

      // V1 may store emergency contact in a nested object 'emergencyContact'
      // Also check for flat properties for backward compatibility
      const emergencyContactObj = user.emergencyContact || {};

      const contactName = emergencyContactObj.name || user.emergencyContactName;
      const contactPhone =
        emergencyContactObj.phone ||
        user.emergencyContactNumber ||
        user.emergencyContactPhone;
      const relationshipStr = (
        emergencyContactObj.relationship ||
        user.emergencyContactRelation ||
        user.emergencyContactRelationship ||
        ""
      )
        .toString()
        .trim();

      // Skip if no emergency contact data (name and phone are required)
      if (!contactName || !contactPhone) {
        stats.skipped++;
        continue;
      }

      const relationshipId = relationshipStr
        ? (relationshipMap.get(relationshipStr) ??
          relationshipMap.get(relationshipStr.toLowerCase()))
        : null;

      const contactV2 = {
        _id: new ObjectId(),
        userId: userId,
        name: contactName || "",
        phone: contactPhone || "",
        ...(relationshipId && { relationshipId }),
        createdAt: toUTCDate(user.createdAt) || new Date(),
        updatedAt: toUTCDate(user.updatedAt) || new Date(),
      };

      await db.collection("emergency_contacts_v2").insertOne(contactV2);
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

  return stats;
}

/**
 * Step 5: Migrate Bank Details to bank_details_v2
 * Migrates bank account information from V1 users collection to V2 bank_details_v2 collection
 * with proper userId reference for fetching user details
 */
async function migrateBankDetails(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "bank_details_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "bank_details_v2");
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
          error: "Invalid userId",
        });
        continue;
      }

      // V1 stores bank details in a nested object 'bankDetails'
      // Also check for flat properties for backward compatibility
      const bankDetailsObj = user.bankDetails || {};

      // Check if there's any bank account data (nested object or flat properties)
      const hasAccountNumber =
        bankDetailsObj.accountNumber ||
        user.bankAccountNumber ||
        user.accountNumber;
      const hasAccountHolderName =
        bankDetailsObj.accountHolderName || user.accountHolderName;
      const hasIfscCode = bankDetailsObj.ifscCode || user.ifscCode;
      const hasBankName = bankDetailsObj.bankName || user.bankName;
      const hasBranchName =
        bankDetailsObj.branchName || user.branchName || user.branch;

      // Skip if no bank account data at all
      if (
        !hasAccountNumber &&
        !hasAccountHolderName &&
        !hasIfscCode &&
        !hasBankName &&
        !hasBranchName
      ) {
        stats.skipped++;
        continue;
      }

      const bankDetailsV2 = {
        _id: new ObjectId(),
        userId: userId,
        accountHolderName:
          bankDetailsObj.accountHolderName || user.accountHolderName || null,
        accountNumber:
          bankDetailsObj.accountNumber ||
          user.bankAccountNumber ||
          user.accountNumber ||
          null,
        ifscCode: bankDetailsObj.ifscCode || user.ifscCode || null,
        bankName: bankDetailsObj.bankName || user.bankName || null,
        branchName:
          bankDetailsObj.branchName || user.branchName || user.branch || null,
        createdAt: toUTCDate(user.createdAt) || new Date(),
        updatedAt: toUTCDate(user.updatedAt) || new Date(),
      };

      await db.collection("bank_details_v2").insertOne(bankDetailsV2);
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

  return stats;
}

/**
 * Step 6: Migrate Employment Info to employment_info_v2
 * Resolves V1 string employmentType and workMode to master_configs_v2 ObjectIds.
 */
async function migrateEmploymentInfo(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "employment_info_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "employment_info_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  const maps = await loadMasterConfigMaps(db, ["employment_type", "work_mode"]);
  const employmentTypeMap =
    maps.get("employment_type") ?? new Map<string, ObjectId>();
  const workModeMap = maps.get("work_mode") ?? new Map<string, ObjectId>();
  if (employmentTypeMap.size > 0 || workModeMap.size > 0) {
    console.log(
      `   ✅ Resolved employment_type map: ${employmentTypeMap.size} entries, work_mode map: ${workModeMap.size} entries`,
    );
  }

  const users = await db.collection("users").find({}).toArray();
  stats.processed = users.length;

  for (const user of users) {
    try {
      const userId = toObjectId(user._id);
      if (!userId) continue;

      // Resolve employmentType: V1 may be string (display name or filter code) or ObjectId
      let employmentTypeId: ObjectId | null = toObjectId(user.employmentType);
      if (!employmentTypeId && user.employmentType != null) {
        const key = String(user.employmentType)
          .trim()
          .toLowerCase()
          .replace(/\s+/g, "_");
        employmentTypeId =
          employmentTypeMap.get(key) ??
          employmentTypeMap.get(
            String(user.employmentType).trim().toLowerCase(),
          ) ??
          // V1 often used "permanent"; map to permanent config or fallback to full_time
          (key === "permanent"
            ? (employmentTypeMap.get("full_time") ?? null)
            : null) ??
          null;
      }

      // Resolve workMode: V1 may be string (display name or filter code) or ObjectId
      let workModeId: ObjectId | null = toObjectId(user.workMode);
      if (!workModeId && user.workMode != null) {
        const key = String(user.workMode)
          .trim()
          .toLowerCase()
          .replace(/\s+/g, "_");
        workModeId =
          workModeMap.get(key) ??
          workModeMap.get(String(user.workMode).trim().toLowerCase()) ??
          null;
      }

      const employment = {
        _id: new ObjectId(),
        userId: userId,
        employmentType: employmentTypeId ?? undefined,
        joinDate: toUTCDate(user.joinDate || user.joiningDate) || new Date(),
        exitDate: toUTCDate(user.exitDate || user.lastWorkingDay),
        workLocation: user.workLocation || null,
        workMode: workModeId ?? undefined,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("employment_info_v2").insertOne(employment);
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

  return stats;
}

/**
 * Step 7: Migrate Salary Structures to salary_structures_v2
 */
async function migrateSalaryStructures(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "salary_structures_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "salary_structures_v2");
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
      if (!userId) continue;

      // Skip if no salary data
      if (!user.salary && !user.basicSalary && !user.ctc) {
        stats.skipped++;
        continue;
      }

      const salary = {
        _id: new ObjectId(),
        userId: userId,
        basicSalary: user.basicSalary || user.basic || 0,
        ctc: user.ctc || user.salary || 0,
        houseRentAllowance: user.hra || user.houseRentAllowance || 0,
        transportAllowance:
          user.conveyanceAllowance || user.transportAllowance || 0,
        medicalAllowance: user.medicalAllowance || 0,
        specialAllowance: user.specialAllowance || 0,
        variablePay: user.variablePay || 0,
        pfPercentage: user.pfPercentage || user.providentFundPercentage || 12,
        professionalTax: user.professionalTax || user.pt || 200,
        tdsPercentage: user.tdsPercentage || 10,
        effectiveFrom:
          toUTCDate(user.salaryEffectiveFrom) ||
          toUTCDate(user.joinDate) ||
          new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection("salary_structures_v2").insertOne(salary);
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

  return stats;
}

/**
 * Step 8: Migrate Education to educations_v2
 */
async function migrateEducation(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "educations_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "educations_v2");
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
  } catch (error) {
    console.log("   ℹ️  No education_details collection found");
    return stats;
  }

  stats.processed = educationDocs.length;

  for (const edu of educationDocs) {
    try {
      const userId = toObjectId(edu.userId || edu.user);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const education = {
        _id: toObjectId(edu._id) || new ObjectId(),
        userId: userId,
        institutionName:
          edu.institutionName || edu.institution || edu.university || "",
        discipline:
          edu.discipline || edu.fieldOfStudy || edu.specialization || null,
        startDate: toUTCDate(
          edu.startDate || edu.startYear ? `${edu.startYear}-01-01` : null,
        ),
        endDate: toUTCDate(
          edu.endDate || edu.endYear ? `${edu.endYear}-12-31` : null,
        ),
        grade: edu.grade || null,
        percentage: edu.percentage || edu.score || null,
        createdAt: toUTCDate(edu.createdAt) || new Date(),
        updatedAt: toUTCDate(edu.updatedAt) || new Date(),
      };

      await db.collection("educations_v2").insertOne(education);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(edu._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 9: Migrate Previous Employment to previous_employments_v2
 */
async function migratePreviousEmployment(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "previous_employments_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "previous_employments_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let prevEmpDocs: any[] = [];
  try {
    prevEmpDocs = await db
      .collection("previous_employment_details")
      .find({})
      .toArray();
  } catch (error) {
    console.log("   ℹ️  No previous_employment_details collection found");
    return stats;
  }

  stats.processed = prevEmpDocs.length;

  for (const prevEmp of prevEmpDocs) {
    try {
      const userId = toObjectId(prevEmp.userId || prevEmp.user);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const employment = {
        _id: toObjectId(prevEmp._id) || new ObjectId(),
        userId: userId,
        employerName:
          prevEmp.employerName || prevEmp.companyName || prevEmp.company || "",
        designation: prevEmp.designation || prevEmp.position || null,
        startDate: toUTCDate(prevEmp.startDate || prevEmp.from),
        endDate: toUTCDate(prevEmp.endDate || prevEmp.to),
        annualCTC: prevEmp.annualCTC || prevEmp.ctc || null,
        reasonForLeaving: prevEmp.reasonForLeaving || null,
        createdAt: toUTCDate(prevEmp.createdAt) || new Date(),
        updatedAt: toUTCDate(prevEmp.updatedAt) || new Date(),
      };

      await db.collection("previous_employments_v2").insertOne(employment);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(prevEmp._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 10: Migrate Leave Credits to leave_transactions_v2
 */
async function migrateLeaveCredits(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "leave_transactions_v2 (credits)",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCreditCount = await safeCount(db, "leave_transactions_v2", {
    type: "credit",
  });
  if (existingCreditCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCreditCount} credit records. Skipping...`,
    );
    stats.skipped = existingCreditCount;
    return stats;
  }

  let credits: any[] = [];
  try {
    credits = await db.collection("leavecredits").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No leavecredits collection found");
    return stats;
  }

  // Build leave type mapping: filterCode, displayName, and lowercased variants so V1 values match
  const masterConfigs = await db
    .collection("master_configs_v2")
    .find({ categoryCode: "leave_type" })
    .toArray();

  const leaveTypeMap = new Map<string, ObjectId>();
  masterConfigs.forEach((config: any) => {
    const rawId = config.id ?? config._id;
    const id = rawId instanceof ObjectId ? rawId : new ObjectId(String(rawId));
    leaveTypeMap.set(String(config.filterCode || "").trim(), id);
    leaveTypeMap.set(
      String(config.filterCode || "")
        .trim()
        .toLowerCase(),
      id,
    );
    if (config.displayName) {
      leaveTypeMap.set(String(config.displayName).trim(), id);
      leaveTypeMap.set(String(config.displayName).trim().toLowerCase(), id);
    }
  });

  // Add legacy mappings for V1 leave types
  const lwpConfig = masterConfigs.find((c: any) => c.filterCode === "lwp");
  if (lwpConfig) {
    const lwpRawId = lwpConfig.id ?? lwpConfig._id;
    const lwpId =
      lwpRawId instanceof ObjectId ? lwpRawId : new ObjectId(String(lwpRawId));
    leaveTypeMap.set("loss_of_pay", lwpId);
    leaveTypeMap.set("lop", lwpId);
    leaveTypeMap.set("loss of pay", lwpId);
    leaveTypeMap.set("leave_without_pay", lwpId);
  }

  stats.processed = credits.length;

  for (const credit of credits) {
    try {
      const userId = toObjectId(credit.userId || credit.user);

      if (!userId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(credit._id),
          error: `Invalid userId: ${credit.userId || credit.user}`,
        });
        continue;
      }

      // Map V1 leave type string to V2 master config ObjectId (exact, then lowercased)
      let leaveType: ObjectId | null = null;
      if (credit.leaveType) {
        leaveType = toObjectId(credit.leaveType);
        if (!leaveType && typeof credit.leaveType === "string") {
          const raw = String(credit.leaveType).trim();
          leaveType =
            leaveTypeMap.get(raw) ??
            leaveTypeMap.get(raw.toLowerCase()) ??
            null;
        }
      }

      if (!leaveType) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(credit._id),
          error: `Invalid leaveType: ${credit.leaveType} (no matching master config found)`,
        });
        continue;
      }

      const createdAt =
        toUTCDate(
          credit.transactionDate || credit.creditedDate || credit.createdAt,
        ) || new Date();

      // V1 leavecredits schema uses "credited"; also support days, credits, amount
      const creditDays =
        toNumber(credit.days) ??
        toNumber(credit.credits) ??
        toNumber(credit.credited) ??
        toNumber(credit.amount) ??
        0;

      const month = credit.month || createdAt.getUTCMonth() + 1;
      const year = credit.year || createdAt.getUTCFullYear();

      // Use original _id if valid, otherwise generate deterministic _id from content
      // to prevent duplicates if migration runs multiple times
      let recordId = toObjectId(credit._id);
      if (!recordId) {
        const seed = `credit-${userId.toString()}-${leaveType.toString()}-${creditDays}-${month}-${year}-${createdAt.getTime()}`;
        recordId = deterministicObjectId(seed);
      }

      const creditV2 = {
        _id: recordId,
        type: "credit",
        userId: userId,
        leaveType: leaveType,
        days: creditDays,
        reason: credit.reason || null,
        month: month,
        year: year,
        createdBy: toObjectId(credit.creditedBy),
        createdAt: createdAt,
        updatedAt: toUTCDate(credit.updatedAt) || new Date(),
      };

      await db.collection("leave_transactions_v2").insertOne(creditV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(credit._id),
        error: error.message,
      });
    }
  }

  // Print error details if any
  if (stats.errors > 0 && stats.errorDetails.length > 0) {
    console.log(`\n   ❌ Error samples (first 10):`);
    stats.errorDetails.slice(0, 10).forEach((err) => {
      console.log(`      ${err.id}: ${err.error}`);
    });
  }

  return stats;
}

/**
 * Step 11: Migrate Leave Debits to leave_transactions_v2
 */
async function migrateLeaveDebits(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "leave_transactions_v2 (debits)",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingDebitCount = await safeCount(db, "leave_transactions_v2", {
    type: "debit",
  });
  if (existingDebitCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingDebitCount} debit records. Skipping...`,
    );
    stats.skipped = existingDebitCount;
    return stats;
  }

  let debits: any[] = [];
  try {
    debits = await db.collection("leakedebits").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No leakedebits collection found");
    return stats;
  }

  // Build leave type mapping (same as credits: filterCode, displayName, lowercased)
  const masterConfigs = await db
    .collection("master_configs_v2")
    .find({ categoryCode: "leave_type" })
    .toArray();

  const leaveTypeMap = new Map<string, ObjectId>();
  masterConfigs.forEach((config: any) => {
    const rawId = config.id ?? config._id;
    const id = rawId instanceof ObjectId ? rawId : new ObjectId(String(rawId));
    leaveTypeMap.set(String(config.filterCode || "").trim(), id);
    leaveTypeMap.set(
      String(config.filterCode || "")
        .trim()
        .toLowerCase(),
      id,
    );
    if (config.displayName) {
      leaveTypeMap.set(String(config.displayName).trim(), id);
      leaveTypeMap.set(String(config.displayName).trim().toLowerCase(), id);
    }
  });

  const lwpConfig = masterConfigs.find((c: any) => c.filterCode === "lwp");
  if (lwpConfig) {
    const lwpRawId = lwpConfig.id ?? lwpConfig._id;
    const lwpId =
      lwpRawId instanceof ObjectId ? lwpRawId : new ObjectId(String(lwpRawId));
    leaveTypeMap.set("loss_of_pay", lwpId);
    leaveTypeMap.set("lop", lwpId);
    leaveTypeMap.set("loss of pay", lwpId);
    leaveTypeMap.set("leave_without_pay", lwpId);
  }

  stats.processed = debits.length;

  for (const debit of debits) {
    try {
      const userId = toObjectId(debit.userId || debit.user);

      let leaveType: ObjectId | null = null;
      if (debit.leaveType) {
        leaveType = toObjectId(debit.leaveType);
        if (!leaveType && typeof debit.leaveType === "string") {
          const raw = String(debit.leaveType).trim();
          leaveType =
            leaveTypeMap.get(raw) ??
            leaveTypeMap.get(raw.toLowerCase()) ??
            null;
        }
      }

      if (!userId || !leaveType) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(debit._id),
          error: `Invalid userId or leaveType`,
        });
        continue;
      }

      const createdAt =
        toUTCDate(
          debit.transactionDate || debit.debitedDate || debit.createdAt,
        ) || new Date();

      const debitDays =
        toNumber(debit.days) ??
        toNumber(debit.debits) ??
        toNumber(debit.Debited) ??
        toNumber(debit.debited) ??
        toNumber(debit.amount) ??
        0;

      const month = debit.month || createdAt.getUTCMonth() + 1;
      const year = debit.year || createdAt.getUTCFullYear();

      let recordId = toObjectId(debit._id);
      if (!recordId) {
        const seed = `debit-${userId.toString()}-${leaveType.toString()}-${debitDays}-${month}-${year}-${createdAt.getTime()}`;
        recordId = deterministicObjectId(seed);
      }

      const debitV2 = {
        _id: recordId,
        type: "debit",
        userId: userId,
        leaveType: leaveType,
        days: debitDays,
        reason: debit.reason || null,
        month: month,
        year: year,
        createdAt: createdAt,
        updatedAt: toUTCDate(debit.updatedAt) || new Date(),
      };

      await db.collection("leave_transactions_v2").insertOne(debitV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(debit._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 12: Migrate Leave Requests to leave_requests_v2
 */
async function migrateLeaveRequests(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "leave_requests_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "leave_requests_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let requests: any[] = [];
  try {
    requests = await db.collection("leaverequests").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No leaverequests collection found");
    return stats;
  }

  // Build leave type mapping (filterCode, displayName, lowercased)
  const masterConfigs = await db
    .collection("master_configs_v2")
    .find({ categoryCode: "leave_type" })
    .toArray();

  const leaveTypeMap = new Map<string, ObjectId>();
  masterConfigs.forEach((config: any) => {
    const rawId = config.id ?? config._id;
    const id = rawId instanceof ObjectId ? rawId : new ObjectId(String(rawId));
    leaveTypeMap.set(String(config.filterCode || "").trim(), id);
    leaveTypeMap.set(
      String(config.filterCode || "")
        .trim()
        .toLowerCase(),
      id,
    );
    if (config.displayName) {
      leaveTypeMap.set(String(config.displayName).trim(), id);
      leaveTypeMap.set(String(config.displayName).trim().toLowerCase(), id);
    }
  });

  const lwpConfig = masterConfigs.find((c: any) => c.filterCode === "lwp");
  if (lwpConfig) {
    const lwpRawId = lwpConfig.id ?? lwpConfig._id;
    const lwpId =
      lwpRawId instanceof ObjectId ? lwpRawId : new ObjectId(String(lwpRawId));
    leaveTypeMap.set("loss_of_pay", lwpId);
    leaveTypeMap.set("lop", lwpId);
    leaveTypeMap.set("loss of pay", lwpId);
    leaveTypeMap.set("leave_without_pay", lwpId);
  }

  const departmentMaps = await loadMasterConfigMaps(db, ["department"]);
  const departmentMap =
    departmentMaps.get("department") ?? new Map<string, ObjectId>();

  stats.processed = requests.length;

  for (const request of requests) {
    try {
      const userId = toObjectId(request.userId || request.user);

      if (!userId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(request._id),
          error: `Invalid userId: ${request.userId || request.user}`,
        });
        continue;
      }

      let leaveType: ObjectId | null = null;
      if (request.leaveType) {
        leaveType = toObjectId(request.leaveType);
        if (!leaveType && typeof request.leaveType === "string") {
          const raw = String(request.leaveType).trim();
          leaveType =
            leaveTypeMap.get(raw) ??
            leaveTypeMap.get(raw.toLowerCase()) ??
            null;
        }
      }

      if (!leaveType) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(request._id),
          error: `Invalid leaveType: ${request.leaveType} (no matching master config found)`,
        });
        continue;
      }

      // Resolve department: V1 may be string (department name/code) or ObjectId
      let departmentId: ObjectId | null = toObjectId(request.department);
      if (!departmentId && request.department != null) {
        const key = String(request.department).trim().toLowerCase();
        departmentId = departmentMap.get(key) ?? null;
      }

      const requestV2 = {
        _id: toObjectId(request._id) || new ObjectId(),
        userId: userId,
        leaveType: leaveType,
        startDate: toUTCDate(request.startDate || request.from) || new Date(),
        endDate: toUTCDate(request.endDate || request.to) || new Date(),
        days: request.days || request.numberOfDays || 1,
        reason: request.reason || "",
        isHalfDay: request.isHalfDay || false,
        halfDayType: request.halfDayType || null,
        approvalInstanceId: toObjectId(request.approvalInstanceId),
        rejectionReason:
          request.rejectionReason || request.rejectedReason || null,
        ...(departmentId && { department: departmentId }),
        createdAt: toUTCDate(request.createdAt) || new Date(),
        updatedAt: toUTCDate(request.updatedAt) || new Date(),
      };

      await db.collection("leave_requests_v2").insertOne(requestV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(request._id),
        error: error.message,
      });
    }
  }

  // Print error details if any
  if (stats.errors > 0 && stats.errorDetails.length > 0) {
    console.log(`\n   ❌ Error samples (first 10):`);
    stats.errorDetails.slice(0, 10).forEach((err) => {
      console.log(`      ${err.id}: ${err.error}`);
    });
  }

  return stats;
}

/**
 * Step 13: Migrate Attendance Regularizations to attendance_regularization_v2
 */
async function migrateAttendanceRegularizations(
  db: Db,
): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "attendance_regularization_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "attendance_regularization_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let regularizations: any[] = [];
  try {
    regularizations = await db
      .collection("attendanceregularizations")
      .find({})
      .toArray();
  } catch (error) {
    console.log("   ℹ️  No attendanceregularizations collection found");
    return stats;
  }

  stats.processed = regularizations.length;

  // Fetch master config for regularization types to map string enums to ObjectIds
  console.log("   📦 Fetching master config for regularization types...");
  const masterConfigs = await db
    .collection("master_configs_v2")
    .find({ categoryCode: "attendance_regularization_reason", isActive: true })
    .toArray();

  if (masterConfigs.length === 0) {
    console.log(
      "   ⚠️  No master config found for attendance_regularization_reason category!",
    );
    console.log(
      "   ⚠️  Please seed master config first. Skipping regularization migration...",
    );
    return stats;
  }

  // Build mapping from filterCode to ObjectId
  const filterCodeToObjectId = new Map<string, ObjectId>();
  masterConfigs.forEach((config: any) => {
    filterCodeToObjectId.set(config.filterCode, config._id);
  });

  // Find fallback "other" type for unmapped values
  const otherTypeId = filterCodeToObjectId.get("other");
  console.log(
    `   ✅ Found ${masterConfigs.length} regularization type mappings`,
  );

  for (const reg of regularizations) {
    try {
      const userId = toObjectId(reg.userId || reg.user);
      if (!userId) {
        stats.errors++;
        continue;
      }

      // Map old string enum to ObjectId from master config
      const oldType = reg.regularizationType || reg.type || "other";
      let regularizationTypeId = filterCodeToObjectId.get(oldType);

      if (!regularizationTypeId) {
        // Try fallback to "other"
        if (otherTypeId) {
          console.log(
            `   ⚠️  No mapping found for "${oldType}", using "other" as fallback`,
          );
          regularizationTypeId = otherTypeId;
        } else {
          console.log(
            `   ❌ No mapping found for "${oldType}" and no fallback available, skipping...`,
          );
          stats.errors++;
          stats.errorDetails.push({
            id: String(reg._id),
            error: `No master config mapping found for regularizationType: "${oldType}"`,
          });
          continue;
        }
      }

      const regV2 = {
        _id: toObjectId(reg._id) || new ObjectId(),
        userId: userId,
        date: toUTCDate(reg.date) || new Date(),
        regularizationType: regularizationTypeId, // Now using ObjectId from master config
        requestedCheckInTime: toUTCDate(
          reg.requestedCheckInTime || reg.checkInTime,
        ),
        requestedCheckOutTime: toUTCDate(
          reg.requestedCheckOutTime || reg.checkOutTime,
        ),
        actualCheckInTime: toUTCDate(reg.actualCheckInTime),
        actualCheckOutTime: toUTCDate(reg.actualCheckOutTime),
        reason: reg.reason || "",
        approvalInstanceId: toObjectId(reg.approvalInstanceId),
        rejectionReason: reg.rejectionReason || null,
        cancelledBy: toObjectId(reg.cancelledBy),
        cancelledDate: toUTCDate(reg.cancelledDate),
        originalAttendanceId: toObjectId(
          reg.originalAttendanceId || reg.attendanceId,
        ),
        attendanceUpdated: reg.attendanceUpdated || false,
        createdAt: toUTCDate(reg.createdAt) || new Date(),
        updatedAt: toUTCDate(reg.updatedAt) || new Date(),
      };

      await db.collection("attendance_regularization_v2").insertOne(regV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(reg._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 14: Migrate Attendances to attendance_v2
 */
async function migrateAttendances(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "attendance_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "attendance_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let attendances: any[] = [];
  try {
    attendances = await db.collection("attendances").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No attendances collection found");
    return stats;
  }

  stats.processed = attendances.length;

  for (const att of attendances) {
    try {
      const userId = toObjectId(att.userId || att.user);
      if (!userId) {
        stats.errors++;
        continue;
      }

      const attV2 = {
        _id: toObjectId(att._id) || new ObjectId(),
        userId: userId,
        date: toUTCDate(att.date) || new Date(),
        checkInTime: toUTCDate(att.checkInTime || att.checkIn),
        checkOutTime: toUTCDate(att.checkOutTime || att.checkOut),
        status: att.status || "present",
        checkInLocation: att.checkInLocation || att.location || null,
        checkOutLocation: att.checkOutLocation || null,
        breaks: att.breaks || [],
        totalWorkHours:
          att.workingHours || att.totalHours || att.totalWorkHours || 0,
        netWorkHours:
          att.netWorkHours || att.workingHours || att.totalHours || 0,
        isRegularized: att.isRegularized || false,
        notes: att.notes || null,
        createdAt: toUTCDate(att.createdAt) || new Date(),
        updatedAt: toUTCDate(att.updatedAt) || new Date(),
      };

      await db.collection("attendance_v2").insertOne(attV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(att._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 15: Migrate Timesheets to timesheets_v2
 * Converts task startTime/endTime from IST string (HH:MM) to UTC Date for consistency.
 */
async function migrateTimesheets(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "timesheets_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "timesheets_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let timesheets: any[] = [];
  try {
    timesheets = await db.collection("timesheets").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No timesheets collection found");
    return stats;
  }

  stats.processed = timesheets.length;

  for (const ts of timesheets) {
    try {
      const userId = toObjectId(ts.userId);
      if (!userId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(ts._id),
          error: "Invalid userId",
        });
        continue;
      }

      const sheetDate = toUTCDate(ts.date) || new Date();
      const tasksV2: any[] = [];

      for (const task of ts.tasks || []) {
        const startTimeUtc = parseISTTimeStringToUTC(sheetDate, task.startTime);
        const endTimeUtc = parseISTTimeStringToUTC(sheetDate, task.endTime);
        if (!startTimeUtc || !endTimeUtc) {
          continue;
        }
        tasksV2.push({
          _id: toObjectId(task._id) || new ObjectId(),
          name: task.name || "",
          startTime: startTimeUtc,
          endTime: endTimeUtc,
          hours: typeof task.hours === "number" ? task.hours : 0,
          breakMinutes: task.breakMinutes,
          description: task.description || undefined,
          project: task.project || undefined,
        });
      }

      // Map V1 status to V2 status with proper handling of all status variants
      let status = (ts.status || "draft").toString().toLowerCase().trim();

      // Map pulledback/pullback/cancelled to pulled-back
      if (
        status === "pullback" ||
        status === "pulledback" ||
        status === "cancelled"
      ) {
        status = "pulled-back";
      }

      // Map approved_admin to approved
      if (status === "approved_admin") {
        status = "approved";
      }

      // Map rejected_admin to rejected
      if (status === "rejected_admin") {
        status = "rejected";
      }

      const validStatuses = new Set([
        "draft",
        "submitted",
        "approved",
        "rejected",
        "pending_l1",
        "pending_l2",
        "pending_admin",
        "pending",
        "rejected_l1",
        "rejected_l2",
        "pulled-back",
      ]);
      const statusV2 = validStatuses.has(status) ? status : "draft";

      const tsV2 = {
        _id: toObjectId(ts._id) || new ObjectId(),
        userId,
        date: sheetDate,
        tasks: tasksV2,
        totalHours: typeof ts.totalHours === "number" ? ts.totalHours : 0,
        status: statusV2,
        statusLabel: ts.statusLabel || undefined,
        approvalInstanceId: toObjectId(ts.approvalInstanceId),
        actorId: toObjectId(ts.actorId),
        approvedById: toObjectId(ts.approvedBy),
        approvedAt: toUTCDate(ts.approvedAt),
        rejectedReason: ts.rejectedReason || undefined,
        createdAt: toUTCDate(ts.createdAt) || new Date(),
        updatedAt: toUTCDate(ts.updatedAt) || new Date(),
      };

      await db.collection("timesheets_v2").insertOne(tsV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(ts._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 16: Migrate Holidays to holidays_v2
 */
async function migrateHolidays(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "holidays_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "holidays_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let holidays: any[] = [];
  try {
    holidays = await db.collection("holidays").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No holidays collection found");
    return stats;
  }

  stats.processed = holidays.length;

  for (const h of holidays) {
    try {
      const dateUtc = toUTCDate(h.date);
      if (!dateUtc) {
        stats.errors++;
        stats.errorDetails.push({ id: String(h._id), error: "Invalid date" });
        continue;
      }

      const year =
        typeof h.year === "number" ? h.year : dateUtc.getUTCFullYear();

      const hV2 = {
        _id: toObjectId(h._id) || new ObjectId(),
        name: h.name || "",
        date: dateUtc,
        year,
        isMandatory: h.isMandatory !== undefined ? !!h.isMandatory : true,
        description: h.description || undefined,
        createdAt: toUTCDate(h.createdAt) || new Date(),
        updatedAt: toUTCDate(h.updatedAt) || new Date(),
      };

      await db.collection("holidays_v2").insertOne(hV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(h._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 17: Migrate Master Configs to master_configs_v2
 */
async function migrateMasterConfigs(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "master_configs_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "master_configs_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let configs: any[] = [];
  try {
    configs = await db.collection("filters").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No filters collection found");
    return stats;
  }

  stats.processed = configs.length;

  for (const config of configs) {
    try {
      const configV2 = {
        _id: toObjectId(config._id) || new ObjectId(),
        categoryName: config.categoryName || config.category || "",
        categoryCode: config.categoryCode || config.code || "",
        displayName: config.displayName || config.name || "",
        filterCode: config.filterCode || config.value || "",
        isActive: config.isActive !== undefined ? config.isActive : true,
        createdAt: toUTCDate(config.createdAt) || new Date(),
        updatedAt: toUTCDate(config.updatedAt) || new Date(),
      };

      await db.collection("master_configs_v2").insertOne(configV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(config._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 18: Migrate Feature Flags to feature_flags_v2
 */
async function migrateFeatureFlags(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "feature_flags_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "feature_flags_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let flags: any[] = [];
  try {
    flags = await db.collection("featureflags").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No featureflags collection found");
    return stats;
  }

  stats.processed = flags.length;

  for (const flag of flags) {
    try {
      const flagV2 = {
        _id: toObjectId(flag._id) || new ObjectId(),
        key: flag.key || flag.name || "",
        name: flag.name || flag.key || "",
        enabled: flag.enabled !== undefined ? flag.enabled : false,
        description: flag.description || null,
        category: flag.category || flag.module || "ui_visibility",
        createdAt: toUTCDate(flag.createdAt) || new Date(),
        updatedAt: toUTCDate(flag.updatedAt) || new Date(),
      };

      await db.collection("feature_flags_v2").insertOne(flagV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(flag._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 19: Migrate Workflow Definitions to workflow_definitions_v2
 */
async function migrateWorkflowDefinitions(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "workflow_definitions_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "workflow_definitions_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let definitions: any[] = [];
  try {
    definitions = await db
      .collection("workflow_definitions")
      .find({})
      .toArray();
  } catch (error) {
    console.log("   ℹ️  No workflow_definitions collection found");
    return stats;
  }

  stats.processed = definitions.length;

  for (const def of definitions) {
    try {
      const defV2 = {
        _id: toObjectId(def._id) || new ObjectId(),
        requestType: def.requestType || def.type || "",
        isActive: def.isActive !== undefined ? def.isActive : true,
        steps: def.steps || [],
        createdAt: toUTCDate(def.createdAt) || new Date(),
        updatedAt: toUTCDate(def.updatedAt) || new Date(),
      };

      await db.collection("workflow_definitions_v2").insertOne(defV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(def._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Map V1 approval instance status to V2 status
 */
function mapApprovalStatus(v1Status: string): string {
  if (!v1Status) {
    return "pending";
  }

  const statusLower = v1Status.toLowerCase().trim();

  // Map pulledback/cancelled to pulled-back
  if (
    statusLower === "pullback" ||
    statusLower === "pulledback" ||
    statusLower === "pulled-back" ||
    statusLower === "cancelled"
  ) {
    return "pulled-back";
  }

  // Map approved_admin to approved (NOT pending_admin)
  if (statusLower === "approved_admin" || statusLower === "approved") {
    return "approved";
  }

  // Map rejected_admin to rejected
  if (statusLower === "rejected_admin" || statusLower === "rejected") {
    return "rejected";
  }

  // Map pending_admin to pending (normalize admin pending statuses)
  if (statusLower === "pending_admin") {
    return "pending";
  }

  // Return original status for other cases (pending_l1, pending_l2, pending, etc.)
  return v1Status;
}

/**
 * Step 20: Migrate Approval Instances to approval_instances_v2
 */
async function migrateApprovalInstances(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "approval_instances_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "approval_instances_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let instances: any[] = [];
  try {
    instances = await db.collection("approval_instances").find({}).toArray();
  } catch (error) {
    console.log("   ℹ️  No approval_instances collection found");
    return stats;
  }

  stats.processed = instances.length;

  for (const instance of instances) {
    try {
      let finalStatus = mapApprovalStatus(instance.status);
      let isCancelled = instance.isCancelled || false;
      
      // CRITICAL: Check if the actual request was cancelled (overrides approval instance status)
      // This handles cases where leave/regularization was approved then later cancelled
      const requestType = instance.requestType || instance.type || "";
      const requestId = toObjectId(instance.requestId);
      
      if (requestId && (requestType === "leave" || requestType === "attendance_regularization")) {
        try {
          let actualRequest = null;
          let actualStatus = "";
          
          if (requestType === "leave") {
            actualRequest = await db.collection("leaverequests").findOne({ _id: requestId });
            actualStatus = actualRequest ? (actualRequest.status || "").toLowerCase() : "";
            
            // Check if leave was cancelled
            if (actualStatus === "cancelled" || actualStatus === "pullback" || actualStatus === "pulledback" || actualRequest?.cancelledBy) {
              finalStatus = "pulled-back";
              isCancelled = true;
            }
          } else if (requestType === "attendance_regularization") {
            actualRequest = await db.collection("attendanceregularizations").findOne({ _id: requestId });
            actualStatus = actualRequest ? (actualRequest.status || "").toLowerCase() : "";
            
            // Check if regularization was cancelled
            if (actualStatus === "cancelled" || actualStatus === "pullback" || actualStatus === "pulledback" || actualRequest?.cancelledBy) {
              finalStatus = "pulled-back";
              isCancelled = true;
            }
          }
        } catch (lookupError) {
          // If lookup fails, use the original status from approval instance
          console.log(`   ⚠️  Could not lookup actual request status for ${instance._id}`);
        }
      }
      
      const instanceV2 = {
        _id: toObjectId(instance._id) || new ObjectId(),
        requestType: requestType,
        requestId: requestId,
        requesterId: toObjectId(instance.requesterId || instance.requester),
        workflowDefinitionId: toObjectId(instance.workflowDefinitionId),
        status: finalStatus,
        statusLabel: isCancelled ? "Pulled Back" : instance.statusLabel || null,
        currentStep: instance.currentStep || 0,
        currentActorId: toObjectId(instance.currentActorId),
        currentActorName: instance.currentActorName || null,
        steps: instance.steps || [],
        isCompleted: isCancelled || instance.isCompleted || false,
        isRejected: instance.isRejected || false,
        isCancelled: isCancelled,
        completedAt: toUTCDate(instance.completedAt),
        createdAt: toUTCDate(instance.createdAt) || new Date(),
        updatedAt: toUTCDate(instance.updatedAt) || new Date(),
      };

      await db.collection("approval_instances_v2").insertOne(instanceV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({
        id: String(instance._id),
        error: error.message,
      });
    }
  }

  return stats;
}

/**
 * Step 21: Migrate KPIs to kpis_v2
 */
async function migrateKpis(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "kpis_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "kpis_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let kpis: any[] = [];
  try {
    kpis = await db.collection("kpis").find({}).toArray();
  } catch {
    console.log("   ℹ️  No kpis collection found");
    return stats;
  }

  stats.processed = kpis.length;

  for (const kpi of kpis) {
    try {
      const kpiV2 = {
        _id: toObjectId(kpi._id) || new ObjectId(),
        code: kpi.code || "",
        name: kpi.name || "",
        description: kpi.description ?? undefined,
        category: kpi.category ?? undefined,
        isActive: kpi.isActive !== undefined ? kpi.isActive : true,
        createdAt: toUTCDate(kpi.createdAt) || new Date(),
        updatedAt: toUTCDate(kpi.updatedAt) || new Date(),
      };

      await db.collection("kpis_v2").insertOne(kpiV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({ id: String(kpi._id), error: error.message });
    }
  }

  return stats;
}

/**
 * Step 22: Migrate KPI Sets to kpi_sets_v2
 */
async function migrateKpiSets(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "kpi_sets_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "kpi_sets_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let sets: any[] = [];
  try {
    sets = await db.collection("kpisets").find({}).toArray();
  } catch {
    console.log("   ℹ️  No kpisets collection found");
    return stats;
  }

  stats.processed = sets.length;

  for (const set of sets) {
    try {
      const kpiIds = (set.kpis || [])
        .map((id: any) => toObjectId(id))
        .filter(Boolean);
      if (kpiIds.length === 0) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(set._id),
          error: "No valid KPI ids in set",
        });
        continue;
      }

      const setV2 = {
        _id: toObjectId(set._id) || new ObjectId(),
        code: set.code || "",

        name: set.name || "",
        description: set.description ?? undefined,
        timeline: set.timeline || "MONTHLY",
        kpiIds,
        points: set.points ?? 1,
        isActive: set.isActive !== undefined ? set.isActive : true,
        minKpisToComplete: set.minKpisToComplete ?? undefined,
        createdAt: toUTCDate(set.createdAt) || new Date(),
        updatedAt: toUTCDate(set.updatedAt) || new Date(),
      };

      await db.collection("kpi_sets_v2").insertOne(setV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({ id: String(set._id), error: error.message });
    }
  }

  return stats;
}

/**
 * Step 23: Migrate Set Assignments to kpi_set_assignments_v2
 */
async function migrateKpiSetAssignments(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "kpi_set_assignments_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "kpi_set_assignments_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let assignments: any[] = [];
  try {
    assignments = await db.collection("setassignments").find({}).toArray();
  } catch {
    console.log("   ℹ️  No setassignments collection found");
    return stats;
  }

  stats.processed = assignments.length;

  for (const a of assignments) {
    try {
      const userId = toObjectId(a.userId);
      const setId = toObjectId(a.setId);
      if (!userId || !setId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(a._id),
          error: "Invalid userId or setId",
        });
        continue;
      }

      const assignmentV2 = {
        _id: toObjectId(a._id) || new ObjectId(),
        userId,
        setId,
        status: a.status || "ACTIVE",
        assignedDate: toUTCDate(a.assignedDate) || new Date(),
        assignedBy: undefined,
        createdAt: toUTCDate(a.createdAt) || new Date(),
        updatedAt: toUTCDate(a.updatedAt) || new Date(),
      };

      await db.collection("kpi_set_assignments_v2").insertOne(assignmentV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({ id: String(a._id), error: error.message });
    }
  }

  return stats;
}

/**
 * Step 24: Migrate Set Scores (KPI scores) to kpi_set_scores_v2
 */
async function migrateKpiSetScores(db: Db): Promise<MigrationStats> {
  const stats: MigrationStats = {
    collection: "kpi_set_scores_v2",
    processed: 0,
    success: 0,
    skipped: 0,
    errors: 0,
    errorDetails: [],
  };

  const existingCount = await safeCount(db, "kpi_set_scores_v2");
  if (existingCount > 0) {
    console.log(
      `   ⚠️  Collection already has ${existingCount} records. Skipping...`,
    );
    stats.skipped = existingCount;
    return stats;
  }

  let scores: any[] = [];
  try {
    scores = await db.collection("setscores").find({}).toArray();
  } catch {
    console.log("   ℹ️  No setscores collection found");
    return stats;
  }

  stats.processed = scores.length;

  for (const s of scores) {
    try {
      const userId = toObjectId(s.userId);
      const setId = toObjectId(s.setId);
      if (!userId || !setId) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(s._id),
          error: "Invalid userId or setId",
        });
        continue;
      }

      // V1: kpiCompletionStatus is Map<string, { isCompleted, comment? }> stored as object
      // V2: kpiCompletionStatus is array of { kpiId, isCompleted }
      const rawStatus = s.kpiCompletionStatus || s.updatedScores || {};
      const statusObj =
        typeof rawStatus === "object" && !Array.isArray(rawStatus)
          ? rawStatus
          : {};
      const kpiCompletionStatus = Object.entries(statusObj)
        .map(([kpiIdStr, val]: [string, any]) => {
          const kpiId = toObjectId(kpiIdStr);
          return kpiId ? { kpiId, isCompleted: !!val?.isCompleted } : null;
        })
        .filter(
          (item): item is { kpiId: ObjectId; isCompleted: boolean } =>
            item != null,
        );

      if (kpiCompletionStatus.length === 0) {
        stats.errors++;
        stats.errorDetails.push({
          id: String(s._id),
          error: "No valid kpiCompletionStatus items",
        });
        continue;
      }

      // V1 approval: PENDING_L2 | APPROVED; V2: PENDING | APPROVED | REJECTED
      const v1Approval = (s.approvalStatus || "").toLowerCase();
      const approvalStatus =
        v1Approval === "approved"
          ? "APPROVED"
          : v1Approval === "rejected"
            ? "REJECTED"
            : "PENDING";

      const scoreV2 = {
        _id: toObjectId(s._id) || new ObjectId(),
        userId,
        setId,
        kpiCompletionStatus,
        pointsEarned: s.pointsEarned ?? 0,
        period: s.period || "unknown",
        comment: s.comment ?? undefined,
        periodStart: toUTCDate(s.periodStart) || new Date(),
        periodEnd: toUTCDate(s.periodEnd) || new Date(),
        approvalStatus,
        approvedById:
          approvalStatus === "APPROVED" ? toObjectId(s.approvedBy) : undefined,
        approvedAt:
          approvalStatus === "APPROVED" && (s.scoredAt || s.updatedAt)
            ? toUTCDate(s.scoredAt || s.updatedAt)
            : undefined,
        createdAt: toUTCDate(s.createdAt) || new Date(),
        updatedAt: toUTCDate(s.updatedAt) || new Date(),
      };

      await db.collection("kpi_set_scores_v2").insertOne(scoreV2);
      stats.success++;
    } catch (error: any) {
      if (error.code === 11000) {
        stats.skipped++;
        continue;
      }
      stats.errors++;
      stats.errorDetails.push({ id: String(s._id), error: error.message });
    }
  }

  return stats;
}

// ============================================
// Main Migration Function
// ============================================

async function runMigration() {
  console.log("\n");
  console.log(
    "╔══════════════════════════════════════════════════════════════════════╗",
  );
  console.log(
    "║                   V1 to V2 DATABASE MIGRATION                        ║",
  );
  console.log(
    "║              Migrating to V2 Architecture                            ║",
  );
  console.log(
    "╚══════════════════════════════════════════════════════════════════════╝",
  );
  console.log(`\n📅 Started at: ${new Date().toISOString()} (UTC)\n`);

  const startTime = Date.now();
  const mongoUri = process.env.MONGODB_URI || "mongodb://localhost:27017/hrms";

  try {
    const client = new MongoClient(mongoUri);
    await client.connect();
    console.log("✅ Connected to MongoDB");

    const db = client.db();
    const allStats: MigrationStats[] = [];

    // Get original counts
    const originalCounts: OriginalCounts = {
      users: await safeCount(db, "users"),
      userProfiles: 0, // Will be created from users
      educationDetails: await safeCount(db, "education_details"),
      previousEmploymentDetails: await safeCount(
        db,
        "previous_employment_details",
      ),
      leaveCredits: await safeCount(db, "leavecredits"),
      leaveDebits: await safeCount(db, "leakedebits"),
      leaveRequests: await safeCount(db, "leaverequests"),
      attendanceRegularizations: await safeCount(
        db,
        "attendanceregularizations",
      ),
      attendances: await safeCount(db, "attendances"),
      timesheets: await safeCount(db, "timesheets"),
      holidays: await safeCount(db, "holidays"),
      masterConfigs: await safeCount(db, "filters"),
      featureFlags: await safeCount(db, "featureflags"),
      workflowDefinitions: await safeCount(db, "workflow_definitions"),
      approvalInstances: await safeCount(db, "approval_instances"),
      kpis: await safeCount(db, "kpis"),
      kpiSets: await safeCount(db, "kpisets"),
      setAssignments: await safeCount(db, "setassignments"),
      setScores: await safeCount(db, "setscores"),
    };

    console.log("\n📊 Original V1 Collection Counts:");
    console.log(`   Users: ${originalCounts.users}`);
    console.log(`   Education Details: ${originalCounts.educationDetails}`);
    console.log(
      `   Previous Employment: ${originalCounts.previousEmploymentDetails}`,
    );
    console.log(`   Leave Credits: ${originalCounts.leaveCredits}`);
    console.log(`   Leave Debits: ${originalCounts.leaveDebits}`);
    console.log(`   Leave Requests: ${originalCounts.leaveRequests}`);
    console.log(
      `   Attendance Regularizations: ${originalCounts.attendanceRegularizations}`,
    );
    console.log(`   Attendances: ${originalCounts.attendances}`);
    console.log(`   Timesheets: ${originalCounts.timesheets}`);
    console.log(`   Holidays: ${originalCounts.holidays}`);
    console.log(`   Master Configs: ${originalCounts.masterConfigs}`);
    console.log(`   Feature Flags: ${originalCounts.featureFlags}`);
    console.log(
      `   Workflow Definitions: ${originalCounts.workflowDefinitions}`,
    );
    console.log(`   Approval Instances: ${originalCounts.approvalInstances}`);
    console.log(`   KPIs: ${originalCounts.kpis}`);
    console.log(`   KPI Sets: ${originalCounts.kpiSets}`);
    console.log(`   Set Assignments: ${originalCounts.setAssignments}`);
    console.log(`   Set Scores (KPI scores): ${originalCounts.setScores}`);

    if (originalCounts.users === 0) {
      console.log("\n⚠️  No users found in database. Nothing to migrate.");
      await client.close();
      return;
    }

    // Store migration metadata
    await db.collection("migration_metadata").updateOne(
      { type: "v1_to_v2_migration" },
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
    // Run All Migrations
    // ============================================

    console.log("\n\n" + "═".repeat(70));
    console.log("STARTING MIGRATION PROCESS");
    console.log("═".repeat(70));

    console.log("\n📦 Step 1: Migrating Users to users_v2...");
    allStats.push(await migrateUsers(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 2: Migrating User Profiles to user_profiles_v2...");
    allStats.push(await migrateUserProfiles(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 3: Migrating User Addresses to user_addresses_v2...",
    );
    allStats.push(await migrateUserAddresses(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 4: Migrating Emergency Contacts to emergency_contacts_v2...",
    );
    allStats.push(await migrateEmergencyContacts(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 5: Migrating Bank Details to bank_details_v2...");
    allStats.push(await migrateBankDetails(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 6: Migrating Employment Info to employment_info_v2...",
    );
    allStats.push(await migrateEmploymentInfo(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 7: Migrating Salary Structures to salary_structures_v2...",
    );
    allStats.push(await migrateSalaryStructures(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 8: Migrating Education to educations_v2...");
    allStats.push(await migrateEducation(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 9: Migrating Previous Employment to previous_employments_v2...",
    );
    allStats.push(await migratePreviousEmployment(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 10: Migrating Leave Credits to leave_transactions_v2...",
    );
    allStats.push(await migrateLeaveCredits(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 11: Migrating Leave Debits to leave_transactions_v2...",
    );
    allStats.push(await migrateLeaveDebits(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 12: Migrating Leave Requests to leave_requests_v2...",
    );
    allStats.push(await migrateLeaveRequests(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 13: Migrating Attendance Regularizations to attendance_regularization_v2...",
    );
    allStats.push(await migrateAttendanceRegularizations(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 14: Migrating Attendances to attendance_v2...");
    allStats.push(await migrateAttendances(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 15: Migrating Timesheets to timesheets_v2...");
    allStats.push(await migrateTimesheets(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 16: Migrating Holidays to holidays_v2...");
    allStats.push(await migrateHolidays(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 17: Migrating Master Configs to master_configs_v2...",
    );
    allStats.push(await migrateMasterConfigs(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 18: Migrating Feature Flags to feature_flags_v2...");
    allStats.push(await migrateFeatureFlags(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 19: Migrating Workflow Definitions to workflow_definitions_v2...",
    );
    allStats.push(await migrateWorkflowDefinitions(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 20: Migrating Approval Instances to approval_instances_v2...",
    );
    allStats.push(await migrateApprovalInstances(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 21: Migrating KPIs to kpis_v2...");
    allStats.push(await migrateKpis(db));
    printStats(allStats[allStats.length - 1]);

    console.log("\n📦 Step 22: Migrating KPI Sets to kpi_sets_v2...");
    allStats.push(await migrateKpiSets(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 23: Migrating Set Assignments to kpi_set_assignments_v2...",
    );
    allStats.push(await migrateKpiSetAssignments(db));
    printStats(allStats[allStats.length - 1]);

    console.log(
      "\n📦 Step 24: Migrating Set Scores (KPI scores) to kpi_set_scores_v2...",
    );
    allStats.push(await migrateKpiSetScores(db));
    printStats(allStats[allStats.length - 1]);

    // Update migration metadata
    await db.collection("migration_metadata").updateOne(
      { type: "v1_to_v2_migration" },
      {
        $set: {
          completedAt: new Date(),
          status: "completed",
          stats: allStats,
        },
      },
    );

    // ============================================
    // Final Summary
    // ============================================

    const endTime = Date.now();
    const duration = Math.round((endTime - startTime) / 1000);

    console.log("\n\n" + "═".repeat(70));
    console.log("MIGRATION SUMMARY");
    console.log("═".repeat(70));

    let totalProcessed = 0;
    let totalSuccess = 0;
    let totalSkipped = 0;
    let totalErrors = 0;

    allStats.forEach((stat) => {
      totalProcessed += stat.processed;
      totalSuccess += stat.success;
      totalSkipped += stat.skipped;
      totalErrors += stat.errors;
    });

    console.log(`\n📊 Overall Statistics:`);
    console.log(`   Total Processed: ${totalProcessed}`);
    console.log(`   ✅ Total Success: ${totalSuccess}`);
    console.log(`   ⏭️  Total Skipped: ${totalSkipped}`);
    console.log(`   ❌ Total Errors: ${totalErrors}`);

    console.log(`\n📅 Completed at: ${new Date().toISOString()} (UTC)`);
    console.log(`⏱️  Total Duration: ${duration} seconds`);

    if (totalErrors === 0) {
      console.log(
        "\n╔══════════════════════════════════════════════════════════════════════╗",
      );
      console.log(
        "║  🎉 MIGRATION SUCCESSFUL! All data migrated to V2 architecture.      ║",
      );
      console.log(
        "╚══════════════════════════════════════════════════════════════════════╝\n",
      );
    } else {
      console.log(
        "\n╔══════════════════════════════════════════════════════════════════════╗",
      );
      console.log(
        "║  ⚠️  MIGRATION COMPLETED WITH ERRORS. Please review the log above.   ║",
      );
      console.log(
        "╚══════════════════════════════════════════════════════════════════════╝\n",
      );
    }

    await client.close();
  } catch (error) {
    console.error("\n💥 MIGRATION FAILED:", error);
    throw error;
  }
}

// Run if executed directly
if (require.main === module) {
  runMigration()
    .then(() => {
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Fatal error:", error);
      process.exit(1);
    });
}

export { runMigration };
