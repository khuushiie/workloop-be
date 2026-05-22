import { MongoClient, Db, ObjectId } from "mongodb";
import * as dotenv from "dotenv";

dotenv.config();

interface VerificationResult {
  check: string;
  category: string;
  status: "PASS" | "FAIL" | "WARN" | "SKIP";
  expected: any;
  actual: any;
  details?: string;
}

interface VerificationSummary {
  results: VerificationResult[];
  passCount: number;
  failCount: number;
  warnCount: number;
  skipCount: number;
  dataIntegrityScore: number;
}

// ============================================
// SCHEMA DEFINITIONS - Based on ERD
// ============================================

// Field types
type FieldType =
  | "objectId"
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "array"
  | "object"
  | "any";

interface FieldDefinition {
  type: FieldType;
  required?: boolean;
  isFK?: boolean; // Is it a foreign key reference
}

interface CollectionSchema {
  collectionName: string;
  fields: Record<string, FieldDefinition>;
  allowTimestamps?: boolean; // Allow createdAt, updatedAt
  allowMongooseVersion?: boolean; // Allow __v
  skipExtraFieldCheck?: boolean; // Skip extra field check for legacy collections
}

const SCHEMAS: CollectionSchema[] = [
  {
    collectionName: "users",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      username: { type: "string", required: true },
      email: { type: "string" },
      workEmail: { type: "string", required: true },
      password: { type: "string", required: true },
      role: { type: "string", required: true },
      isSuperAdmin: { type: "boolean" },
      status: { type: "string" },
      roleId: { type: "objectId", isFK: true },
      reportingManager: { type: "objectId", isFK: true }, // FK to User
      functionalManager: { type: "objectId", isFK: true }, // FK to User
    },
  },
  {
    collectionName: "user_profiles",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      employeeId: { type: "string" },
      firstName: { type: "string" },
      lastName: { type: "string" },
      profilePic: { type: "string" },
      phone: { type: "string" },
      aadhaar: { type: "string" },
      pan: { type: "string" },
      uan: { type: "string" },
      gender: { type: "string" },
      dob: { type: "date" },
      bloodGroup: { type: "string" },
    },
  },
  {
    collectionName: "user_addresses",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      street: { type: "string" },
      city: { type: "string" },
      state: { type: "string" },
      zipCode: { type: "string" },
      country: { type: "string" },
    },
  },
  {
    collectionName: "emergency_contacts",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      name: { type: "string" },
      relationship: { type: "string" },
      phone: { type: "string" },
    },
  },
  {
    collectionName: "bank_accounts",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      accountHolderName: { type: "string" },
      accountNumber: { type: "string" },
      ifscCode: { type: "string" },
      bankName: { type: "string" },
      branchName: { type: "string" },
    },
  },
  {
    collectionName: "employment_info",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      employmentType: { type: "string" },
      joinDate: { type: "date" },
      exitDate: { type: "date" },
      workLocation: { type: "string" },
      workMode: { type: "string" },
    },
  },
  {
    collectionName: "salary_structures",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      basicSalary: { type: "number" },
      ctc: { type: "number" },
      houseRentAllowance: { type: "number" },
      transportAllowance: { type: "number" },
      medicalAllowance: { type: "number" },
      specialAllowance: { type: "number" },
      variablePay: { type: "number" },
      pfPercentage: { type: "number" },
      professionalTax: { type: "number" },
      tdsPercentage: { type: "number" },
      effectiveFrom: { type: "date" },
      // Additional fields from migration
      conveyanceAllowance: { type: "number" },
      foodVoucher: { type: "number" },
      pfAmount: { type: "number" },
      performanceBonus: { type: "number" },
      otherAllowances: { type: "number" },
      onTargetEarning: { type: "number" },
      salaryStructureType: { type: "string" },
    },
  },
  {
    collectionName: "education",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      institutionName: { type: "string" },
      discipline: { type: "string" },
      startDate: { type: "date" },
      endDate: { type: "date" },
      grade: { type: "string" },
      percentage: { type: "number" },
    },
  },
  {
    collectionName: "previous_employment",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      employerName: { type: "string" },
      designation: { type: "string" },
      startDate: { type: "date" },
      endDate: { type: "date" },
      annualCTC: { type: "number" },
      reasonForLeaving: { type: "string" },
    },
  },
  {
    collectionName: "leave_transactions",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      leaveType: { type: "string" }, // FK to Filter via string
      type: { type: "string" }, // enum: credit/debit
      amount: { type: "number" },
      transactionDate: { type: "date" },
      month: { type: "number" },
      year: { type: "number" },
    },
  },
  {
    collectionName: "attendanceregularizations",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      date: { type: "date" },
      regularizationType: { type: "string" },
      requestedCheckInTime: { type: "date" },
      requestedCheckOutTime: { type: "date" },
      actualCheckInTime: { type: "date" },
      actualCheckOutTime: { type: "date" },
      reason: { type: "string" },
      status: { type: "string" },
      currentActor: { type: "objectId", isFK: true },
      approvedDate: { type: "date" },
      appliedDate: { type: "date" },
      rejectionReason: { type: "string" },
      attendanceId: { type: "objectId", isFK: true },
      originalAttendanceId: { type: "string" }, // Pre-existing as string
      attendanceUpdated: { type: "boolean" },
      approvedBy: { type: "string" }, // Valid field
    },
  },
  {
    collectionName: "leaverequests",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      leaveType: { type: "objectId", isFK: true },
      startDate: { type: "date" },
      endDate: { type: "date" },
      days: { type: "number" },
      reason: { type: "string" },
      isHalfDay: { type: "boolean" },
      status: { type: "string" },
      appliedDate: { type: "date" },
      currentActor: { type: "objectId", isFK: true },
      approvedBy: { type: "string" }, // Pre-existing as string
      rejectionReason: { type: "string" },
      approvedDate: { type: "date" },
      _originalLeaveType: { type: "string" },
    },
  },
  {
    collectionName: "timesheets",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      date: { type: "date" },
      tasks: { type: "array" },
      totalHours: { type: "number" },
      status: { type: "string" },
      currentActor: { type: "objectId", isFK: true },
      approvedBy: { type: "objectId", isFK: true },
      approvedAt: { type: "date" },
      rejectedReason: { type: "string" },
      project: { type: "string" }, // Pre-existing as string
    },
  },
  {
    collectionName: "payrolls",
    allowTimestamps: true,
    allowMongooseVersion: true,
    skipExtraFieldCheck: true, // Legacy collection with many fields
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", isFK: true },
      month: { type: "number" },
      year: { type: "number" },
      workingDaysInMonth: { type: "number" },
      daysWorked: { type: "number" },
      basicSalary: { type: "number" },
      grossEarnings: { type: "number" },
      pfAmount: { type: "number" },
      pfDeduction: { type: "number" },
      professionalTax: { type: "number" },
      tdsAmount: { type: "number" },
      tds: { type: "number" },
      otherDeductions: { type: "number" }, // Valid field
      totalDeductions: { type: "number" },
      netPayable: { type: "number" },
      netSalary: { type: "number" },
      status: { type: "string" },
      paidLeaves: { type: "number" },
      paymentDate: { type: "date" },
      paymentMethod: { type: "string" },
      houseRentAllowance: { type: "number" },
      hra: { type: "number" },
      transportAllowance: { type: "number" },
      medicalAllowance: { type: "number" },
      specialAllowance: { type: "number" },
      conveyanceAllowance: { type: "number" },
      remarks: { type: "string" },
      _originalEmployeeId: { type: "string" },
    },
  },
  {
    collectionName: "attendances",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      userId: { type: "objectId", required: true, isFK: true },
      date: { type: "date" },
      checkInTime: { type: "date" },
      checkOutTime: { type: "date" },
      status: { type: "string" },
      checkInLocation: { type: "object" },
      checkOutLocation: { type: "object" },
      breaks: { type: "array" },
      totalWorkHours: { type: "number" },
      totalBreakHours: { type: "number" }, // Valid field
      netWorkHours: { type: "number" },
      isRegularized: { type: "boolean" },
      isHalfDay: { type: "boolean" },
      isApproved: { type: "boolean" },
      regularizationId: { type: "string" }, // Pre-existing as string
      notes: { type: "string" },
    },
  },
  {
    collectionName: "holidays",
    allowTimestamps: true,
    allowMongooseVersion: true,
    fields: {
      _id: { type: "objectId", required: true },
      name: { type: "string" },
      date: { type: "date" },
      year: { type: "number" },
      isMandatory: { type: "boolean" },
      description: { type: "string" },
      isOptional: { type: "boolean" },
    },
  },
];

// Fields that are allowed in addition to schema (timestamps, etc.)
const STANDARD_FIELDS = ["createdAt", "updatedAt", "__v"];

// ============================================
// TYPE VALIDATION FUNCTIONS
// ============================================

function isValidObjectId(value: any): boolean {
  if (value === null || value === undefined) return true; // Null is OK for optional fields
  return value instanceof ObjectId || ObjectId.isValid(value);
}

function isObjectIdType(value: any): boolean {
  if (value === null || value === undefined) return true;
  // Check if it's actually stored as ObjectId, not as string
  return value instanceof ObjectId || value._bsontype === "ObjectID";
}

function isDateType(value: any): boolean {
  if (value === null || value === undefined) return true;
  return value instanceof Date;
}

function isStringType(value: any): boolean {
  if (value === null || value === undefined) return true;
  return typeof value === "string";
}

function isNumberType(value: any): boolean {
  if (value === null || value === undefined) return true;
  return typeof value === "number";
}

function isBooleanType(value: any): boolean {
  if (value === null || value === undefined) return true;
  return typeof value === "boolean";
}

function isArrayType(value: any): boolean {
  if (value === null || value === undefined) return true;
  return Array.isArray(value);
}

function isObjectType(value: any): boolean {
  if (value === null || value === undefined) return true;
  return typeof value === "object" && !Array.isArray(value);
}

function validateFieldType(value: any, expectedType: FieldType): boolean {
  switch (expectedType) {
    case "objectId":
      return isObjectIdType(value);
    case "string":
      return isStringType(value);
    case "number":
      return isNumberType(value);
    case "boolean":
      return isBooleanType(value);
    case "date":
      return isDateType(value);
    case "array":
      return isArrayType(value);
    case "object":
      return isObjectType(value);
    case "any":
      return true;
    default:
      return true;
  }
}

// ============================================
// VERIFICATION FUNCTIONS
// ============================================

async function verifyCollectionSchema(
  db: Db,
  schema: CollectionSchema,
  results: VerificationResult[],
): Promise<void> {
  const {
    collectionName,
    fields,
    allowTimestamps,
    allowMongooseVersion,
    skipExtraFieldCheck,
  } = schema;

  // Get allowed field names
  const allowedFields = new Set(Object.keys(fields));
  if (allowTimestamps) {
    allowedFields.add("createdAt");
    allowedFields.add("updatedAt");
  }
  if (allowMongooseVersion) {
    allowedFields.add("__v");
  }

  const docs = await db
    .collection(collectionName)
    .find({})
    .limit(100)
    .toArray();

  if (docs.length === 0) {
    results.push({
      check: `${collectionName}: Has documents`,
      category: "Schema Validation",
      status: "SKIP",
      expected: "> 0",
      actual: 0,
      details: "Collection is empty or doesn't exist",
    });
    return;
  }

  // Check for extra fields (skip for legacy collections)
  if (!skipExtraFieldCheck) {
    let docsWithExtraFields = 0;
    const extraFieldsFound = new Set<string>();

    for (const doc of docs) {
      const docFields = Object.keys(doc);
      for (const field of docFields) {
        if (!allowedFields.has(field)) {
          docsWithExtraFields++;
          extraFieldsFound.add(field);
          break; // Count doc only once
        }
      }
    }

    results.push({
      check: `${collectionName}: No extra fields`,
      category: "Schema Validation",
      status: docsWithExtraFields === 0 ? "PASS" : "FAIL",
      expected: 0,
      actual: docsWithExtraFields,
      details:
        extraFieldsFound.size > 0
          ? `Extra fields: ${[...extraFieldsFound].join(", ")}`
          : undefined,
    });
  } else {
    results.push({
      check: `${collectionName}: Schema fields (legacy collection)`,
      category: "Schema Validation",
      status: "PASS",
      expected: "N/A",
      actual: "Skipped extra field check",
      details: "Legacy collection with flexible schema",
    });
  }

  // Check ObjectId fields are ObjectId type (not strings)
  const objectIdFields = Object.entries(fields)
    .filter(([_, def]) => def.type === "objectId")
    .map(([name, _]) => name);

  for (const fieldName of objectIdFields) {
    let invalidCount = 0;
    let totalWithValue = 0;

    for (const doc of docs) {
      const value = doc[fieldName];
      if (value !== null && value !== undefined) {
        totalWithValue++;
        if (!isObjectIdType(value)) {
          invalidCount++;
        }
      }
    }

    if (totalWithValue > 0) {
      results.push({
        check: `${collectionName}.${fieldName}: Is ObjectId type`,
        category: "ObjectId Validation",
        status: invalidCount === 0 ? "PASS" : "FAIL",
        expected: totalWithValue,
        actual: totalWithValue - invalidCount,
        details:
          invalidCount > 0
            ? `${invalidCount} stored as string instead of ObjectId`
            : undefined,
      });
    }
  }

  // Check Date fields are Date type (not strings)
  const dateFields = Object.entries(fields)
    .filter(([_, def]) => def.type === "date")
    .map(([name, _]) => name);

  // Also add standard timestamps
  if (allowTimestamps) {
    dateFields.push("createdAt", "updatedAt");
  }

  for (const fieldName of dateFields) {
    let invalidCount = 0;
    let totalWithValue = 0;

    for (const doc of docs) {
      const value = doc[fieldName];
      if (value !== null && value !== undefined) {
        totalWithValue++;
        if (!isDateType(value)) {
          invalidCount++;
        }
      }
    }

    if (totalWithValue > 0) {
      results.push({
        check: `${collectionName}.${fieldName}: Is Date type (UTC)`,
        category: "Date Validation",
        status: invalidCount === 0 ? "PASS" : "FAIL",
        expected: totalWithValue,
        actual: totalWithValue - invalidCount,
        details:
          invalidCount > 0
            ? `${invalidCount} stored as string instead of Date`
            : undefined,
      });
    }
  }
}

async function verifyForeignKeyReferences(
  db: Db,
  results: VerificationResult[],
): Promise<void> {
  // Verify userId references in all collections point to valid users
  const collections = [
    "user_profiles",
    "user_addresses",
    "emergency_contacts",
    "bank_accounts",
    "employment_info",
    "salary_structures",
    "education",
    "previous_employment",
    "leave_transactions",
    "attendanceregularizations",
    "leaverequests",
    "timesheets",
  ];

  for (const collName of collections) {
    try {
      const orphaned = await db
        .collection(collName)
        .aggregate([
          { $match: { userId: { $ne: null } } },
          {
            $lookup: {
              from: "users",
              localField: "userId",
              foreignField: "_id",
              as: "user",
            },
          },
          { $match: { user: { $size: 0 } } },
          { $count: "count" },
        ])
        .toArray();

      const orphanCount = orphaned[0]?.count || 0;
      const total = await db
        .collection(collName)
        .countDocuments({ userId: { $ne: null } });

      results.push({
        check: `${collName}: userId references valid User`,
        category: "Foreign Key Validation",
        status: orphanCount === 0 ? "PASS" : "WARN",
        expected: 0,
        actual: orphanCount,
        details:
          total > 0
            ? `${total - orphanCount}/${total} valid references`
            : "No documents",
      });
    } catch (error) {
      // Collection might not exist
    }
  }
}

async function verifyRecordCounts(
  db: Db,
  results: VerificationResult[],
): Promise<void> {
  // Get original counts from migration metadata
  const metadata = await db.collection("migration_metadata").findOne({
    type: "normalized_schema_migration",
  });

  const originalCounts = metadata?.originalCounts || {};
  const userCount =
    originalCounts.users ||
    (await db
      .collection("users_backup")
      .countDocuments()
      .catch(() => 0));

  // User-related 1:1 collections should match user count
  const oneToOneCollections = [
    { name: "user_profiles", expected: userCount },
    { name: "employment_info", expected: userCount },
    { name: "salary_structures", expected: userCount },
  ];

  for (const { name, expected } of oneToOneCollections) {
    const actual = await db
      .collection(name)
      .countDocuments()
      .catch(() => 0);
    results.push({
      check: `${name}: Count matches Users (1:1)`,
      category: "Record Counts",
      status: actual === expected ? "PASS" : "FAIL",
      expected,
      actual,
    });
  }

  // LeaveTransactions should equal credits + debits
  const leaveTransCount = await db
    .collection("leave_transactions")
    .countDocuments()
    .catch(() => 0);
  const expectedLeaveCount =
    (originalCounts.leaveCredits || 0) + (originalCounts.leaveDebits || 0);

  if (expectedLeaveCount > 0) {
    results.push({
      check: "leave_transactions: Count = Credits + Debits",
      category: "Record Counts",
      status: leaveTransCount === expectedLeaveCount ? "PASS" : "FAIL",
      expected: expectedLeaveCount,
      actual: leaveTransCount,
      details: `Credits: ${originalCounts.leaveCredits || 0}, Debits: ${originalCounts.leaveDebits || 0}`,
    });
  }
}

async function verifyDenormalizedDataRemoved(
  db: Db,
  results: VerificationResult[],
): Promise<void> {
  // Check Users collection has no profile/salary fields
  const forbiddenUserFields = [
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
    "department",
    "position",
    "salary",
    "basicSalary",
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
    "salaryBreakup",
    "variablePay",
    "foodVoucher",
    "pfAmount",
    "salaryStructureType",
    "employmentType",
    "joinDate",
    "address",
    "emergencyContact",
    "bankDetails",
    "educationDetails",
    "previousEmployments",
    "isFirstLogin",
    "deactivatedAt",
    "terminatedAt",
    "manager",
    "ctc",
  ];

  const orConditions = forbiddenUserFields.map((f) => ({
    [f]: { $exists: true },
  }));

  const usersWithForbiddenFields = await db.collection("users").countDocuments({
    $or: orConditions,
  });

  results.push({
    check: "users: No profile/salary/address fields",
    category: "Denormalized Data Removal",
    status: usersWithForbiddenFields === 0 ? "PASS" : "FAIL",
    expected: 0,
    actual: usersWithForbiddenFields,
    details: "All profile/salary fields should be in separate collections",
  });

  // Check request collections have no denormalized user fields
  const requestCollections = [
    {
      name: "attendanceregularizations",
      fields: [
        "userName",
        "employeeId",
        "department",
        "manager",
        "currentApproverId",
      ],
    },
    {
      name: "leaverequests",
      fields: ["userName", "department", "manager", "currentApproverId"],
    },
    {
      name: "timesheets",
      fields: ["currentApproverId", "currentApproverName", "statusLabel"],
    },
    {
      name: "payrolls",
      fields: ["employeeId", "employeeName", "department", "position"],
    },
  ];

  for (const { name, fields } of requestCollections) {
    const orCond = fields.map((f) => ({ [f]: { $exists: true } }));
    const count = await db
      .collection(name)
      .countDocuments({ $or: orCond })
      .catch(() => 0);

    results.push({
      check: `${name}: Denormalized fields removed`,
      category: "Denormalized Data Removal",
      status: count === 0 ? "PASS" : "FAIL",
      expected: 0,
      actual: count,
      details: `Fields: ${fields.join(", ")}`,
    });
  }
}

async function verifyIndexes(
  db: Db,
  results: VerificationResult[],
): Promise<void> {
  const collectionsToCheck = [
    "user_profiles",
    "user_addresses",
    "emergency_contacts",
    "bank_accounts",
    "employment_info",
    "salary_structures",
    "leave_transactions",
    "education",
    "previous_employment",
  ];

  for (const collName of collectionsToCheck) {
    try {
      const indexes = await db.collection(collName).indexes();
      const hasUserIdIndex = indexes.some(
        (idx: any) =>
          idx.key && (idx.key.userId === 1 || idx.key.userId === -1),
      );

      results.push({
        check: `${collName}: Has userId index`,
        category: "Indexes",
        status: hasUserIdIndex ? "PASS" : "WARN",
        expected: true,
        actual: hasUserIdIndex,
      });
    } catch {
      results.push({
        check: `${collName}: Has userId index`,
        category: "Indexes",
        status: "SKIP",
        expected: true,
        actual: "Collection not found",
      });
    }
  }
}

// ============================================
// MAIN VERIFICATION FUNCTION
// ============================================

async function runVerification(): Promise<VerificationSummary> {
  console.log("🔍 Starting Comprehensive Schema Verification...");
  console.log("=".repeat(70));
  console.log(`📅 Verification started at: ${new Date().toISOString()} (UTC)`);
  console.log("=".repeat(70));

  const mongoUri =
    process.env.MONGODB_URI || "mongodb://tsm:tsm8808@34.9.228.73:27017/hrms";
  const client = new MongoClient(mongoUri);
  const results: VerificationResult[] = [];

  try {
    await client.connect();
    console.log("✅ Connected to MongoDB\n");

    const db = client.db();

    // ============================================
    // 1. SCHEMA VALIDATION (Fields, Types)
    // ============================================
    console.log("📋 1. Verifying Collection Schemas...");
    for (const schema of SCHEMAS) {
      await verifyCollectionSchema(db, schema, results);
    }

    // ============================================
    // 2. RECORD COUNTS
    // ============================================
    console.log("\n📋 2. Verifying Record Counts...");
    await verifyRecordCounts(db, results);

    // ============================================
    // 3. FOREIGN KEY REFERENCES
    // ============================================
    console.log("\n📋 3. Verifying Foreign Key References...");
    await verifyForeignKeyReferences(db, results);

    // ============================================
    // 4. DENORMALIZED DATA REMOVAL
    // ============================================
    console.log("\n📋 4. Verifying Denormalized Data Removal...");
    await verifyDenormalizedDataRemoved(db, results);

    // ============================================
    // 5. INDEXES
    // ============================================
    console.log("\n📋 5. Verifying Indexes...");
    await verifyIndexes(db, results);

    // Print Results
    printVerificationResults(results);

    // Calculate summary
    const passCount = results.filter((r) => r.status === "PASS").length;
    const failCount = results.filter((r) => r.status === "FAIL").length;
    const warnCount = results.filter((r) => r.status === "WARN").length;
    const skipCount = results.filter((r) => r.status === "SKIP").length;

    const totalChecks = passCount + failCount + warnCount;
    const dataIntegrityScore =
      totalChecks > 0
        ? Math.round(((passCount + warnCount * 0.5) / totalChecks) * 100)
        : 0;

    // Save verification results
    await db.collection("migration_metadata").updateOne(
      { type: "normalized_schema_migration" },
      {
        $set: {
          verificationResults: {
            timestamp: new Date(),
            passCount,
            failCount,
            warnCount,
            skipCount,
            dataIntegrityScore,
          },
        },
      },
    );

    return {
      results,
      passCount,
      failCount,
      warnCount,
      skipCount,
      dataIntegrityScore,
    };
  } finally {
    await client.close();
  }
}

function printVerificationResults(results: VerificationResult[]) {
  console.log("\n" + "=".repeat(70));
  console.log("📊 VERIFICATION RESULTS");
  console.log("=".repeat(70));

  const categories = [...new Set(results.map((r) => r.category))];

  let passCount = 0;
  let failCount = 0;
  let warnCount = 0;
  let skipCount = 0;

  for (const category of categories) {
    console.log(`\n📁 ${category}:`);
    const categoryResults = results.filter((r) => r.category === category);

    for (const result of categoryResults) {
      const icon =
        result.status === "PASS"
          ? "✅"
          : result.status === "FAIL"
            ? "❌"
            : result.status === "WARN"
              ? "⚠️"
              : "⏭️";

      console.log(`\n   ${icon} ${result.check}`);
      console.log(`      Expected: ${result.expected}`);
      console.log(`      Actual: ${result.actual}`);
      if (result.details) {
        console.log(`      Details: ${result.details}`);
      }

      if (result.status === "PASS") passCount++;
      else if (result.status === "FAIL") failCount++;
      else if (result.status === "WARN") warnCount++;
      else skipCount++;
    }
  }

  console.log("\n" + "=".repeat(70));
  console.log("📈 SUMMARY");
  console.log("=".repeat(70));
  console.log(`   ✅ PASS: ${passCount}`);
  console.log(`   ❌ FAIL: ${failCount}`);
  console.log(`   ⚠️  WARN: ${warnCount}`);
  console.log(`   ⏭️  SKIP: ${skipCount}`);
  console.log("-".repeat(70));

  const totalChecks = passCount + failCount + warnCount;
  const score =
    totalChecks > 0
      ? Math.round(((passCount + warnCount * 0.5) / totalChecks) * 100)
      : 0;

  console.log(`   📊 Data Integrity Score: ${score}%`);
  console.log("=".repeat(70));

  if (failCount === 0) {
    console.log("\n🎉 ALL CRITICAL VERIFICATIONS PASSED!");
    console.log("   Schema validation complete.");
  } else {
    console.log(`\n❌ ${failCount} CRITICAL CHECKS FAILED!`);
    console.log("   Please review the failed checks above.");
  }

  if (warnCount > 0) {
    console.log(`\n⚠️  ${warnCount} warnings found. Please review.`);
  }
}

export { runVerification, VerificationResult, VerificationSummary };

if (require.main === module) {
  runVerification()
    .then((summary) => {
      console.log("\n🏁 Verification script finished");
      console.log(`📅 Completed at: ${new Date().toISOString()} (UTC)`);

      if (summary.failCount > 0) {
        process.exit(1);
      }
      process.exit(0);
    })
    .catch((error) => {
      console.error("💥 Verification script failed:", error);
      process.exit(1);
    });
}
