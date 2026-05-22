/**
 * V2 Migration Verification Script
 * 
 * Verifies the V1 to V2 migration was successful by checking:
 * - Collection counts
 * - Required fields
 * - Foreign key references
 * - Data integrity
 * 
 * Usage:
 *   npm run migrate:verify:v2
 */

import { MongoClient, Db, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

export interface VerificationResult {
  check: string;
  category: string;
  status: 'PASS' | 'FAIL' | 'WARN' | 'SKIP';
  expected: any;
  actual: any;
  details?: string;
}

export interface VerificationSummary {
  results: VerificationResult[];
  passCount: number;
  failCount: number;
  warnCount: number;
  skipCount: number;
  successRate: number;
}

function addResult(
  results: VerificationResult[],
  check: string,
  category: string,
  status: 'PASS' | 'FAIL' | 'WARN' | 'SKIP',
  expected: any,
  actual: any,
  details?: string,
) {
  results.push({ check, category, status, expected, actual, details });
  
  const icon = {
    PASS: '✅',
    FAIL: '❌',
    WARN: '⚠️',
    SKIP: '⏭️',
  }[status];
  
  console.log(`   ${icon} ${check}: ${status} (Expected: ${expected}, Actual: ${actual})`);
  if (details) {
    console.log(`      ${details}`);
  }
}

async function verifyCollectionCounts(db: Db, results: VerificationResult[]) {
  console.log('\n📊 Collection Count Verification:');
  
  const v1Counts = {
    users: await safeCount(db, 'users'),
    educationDetails: await safeCount(db, 'education_details'),
    previousEmploymentDetails: await safeCount(db, 'previous_employment_details'),
    leaveCredits: await safeCount(db, 'leavecredits'),
    leaveDebits: await safeCount(db, 'leakedebits'),
    leaveRequests: await safeCount(db, 'leaverequests'),
    attendanceRegularizations: await safeCount(db, 'attendanceregularizations'),
    attendances: await safeCount(db, 'attendances'),
    masterConfigs: await safeCount(db, 'filters'),
    featureFlags: await safeCount(db, 'featureflags'),
    workflowDefinitions: await safeCount(db, 'workflow_definitions'),
    approvalInstances: await safeCount(db, 'approval_instances'),
  };

  const v2Counts = {
    users: await safeCount(db, 'users_v2'),
    userProfiles: await safeCount(db, 'user_profiles_v2'),
    userAddresses: await safeCount(db, 'user_addresses_v2'),
    emergencyContacts: await safeCount(db, 'emergency_contacts_v2'),
    bankAccounts: await safeCount(db, 'bank_accounts_v2'),
    employmentInfo: await safeCount(db, 'employment_info_v2'),
    salaryStructures: await safeCount(db, 'salary_structures_v2'),
    educations: await safeCount(db, 'educations_v2'),
    previousEmployments: await safeCount(db, 'previous_employments_v2'),
    leaveCredits: await safeCount(db, 'leave_transactions_v2', { type: 'credit' }),
    leaveDebits: await safeCount(db, 'leave_transactions_v2', { type: 'debit' }),
    leaveRequests: await safeCount(db, 'leave_requests_v2'),
    attendanceRegularizations: await safeCount(db, 'attendance_regularization_v2'),
    attendances: await safeCount(db, 'attendance_v2'),
    masterConfigs: await safeCount(db, 'master_configs_v2'),
    featureFlags: await safeCount(db, 'feature_flags_v2'),
    workflowDefinitions: await safeCount(db, 'workflow_definitions_v2'),
    approvalInstances: await safeCount(db, 'approval_instances_v2'),
  };

  // Verify users
  addResult(
    results,
    'Users Collection',
    'Count',
    v1Counts.users === v2Counts.users ? 'PASS' : 'FAIL',
    v1Counts.users,
    v2Counts.users,
  );

  // Verify user profiles
  addResult(
    results,
    'User Profiles Collection',
    'Count',
    v1Counts.users === v2Counts.userProfiles ? 'PASS' : 'WARN',
    v1Counts.users,
    v2Counts.userProfiles,
    'Each user should have a profile',
  );

  // Verify education
  if (v1Counts.educationDetails > 0) {
    addResult(
      results,
      'Education Collection',
      'Count',
      v1Counts.educationDetails === v2Counts.educations ? 'PASS' : 'WARN',
      v1Counts.educationDetails,
      v2Counts.educations,
    );
  }

  // Verify previous employment
  if (v1Counts.previousEmploymentDetails > 0) {
    addResult(
      results,
      'Previous Employment Collection',
      'Count',
      v1Counts.previousEmploymentDetails === v2Counts.previousEmployments ? 'PASS' : 'WARN',
      v1Counts.previousEmploymentDetails,
      v2Counts.previousEmployments,
    );
  }

  // Verify leave credits
  if (v1Counts.leaveCredits > 0) {
    addResult(
      results,
      'Leave Credits Collection',
      'Count',
      v1Counts.leaveCredits === v2Counts.leaveCredits ? 'PASS' : 'WARN',
      v1Counts.leaveCredits,
      v2Counts.leaveCredits,
    );
  }

  // Verify leave debits
  if (v1Counts.leaveDebits > 0) {
    addResult(
      results,
      'Leave Debits Collection',
      'Count',
      v1Counts.leaveDebits === v2Counts.leaveDebits ? 'PASS' : 'WARN',
      v1Counts.leaveDebits,
      v2Counts.leaveDebits,
    );
  }

  // Verify leave requests
  if (v1Counts.leaveRequests > 0) {
    addResult(
      results,
      'Leave Requests Collection',
      'Count',
      v1Counts.leaveRequests === v2Counts.leaveRequests ? 'PASS' : 'WARN',
      v1Counts.leaveRequests,
      v2Counts.leaveRequests,
    );
  }

  // Verify attendance regularizations
  if (v1Counts.attendanceRegularizations > 0) {
    addResult(
      results,
      'Attendance Regularizations Collection',
      'Count',
      v1Counts.attendanceRegularizations === v2Counts.attendanceRegularizations ? 'PASS' : 'WARN',
      v1Counts.attendanceRegularizations,
      v2Counts.attendanceRegularizations,
    );
  }

  // Verify attendance
  if (v1Counts.attendances > 0) {
    addResult(
      results,
      'Attendance Collection',
      'Count',
      v1Counts.attendances === v2Counts.attendances ? 'PASS' : 'WARN',
      v1Counts.attendances,
      v2Counts.attendances,
    );
  }

  // Verify master configs
  if (v1Counts.masterConfigs > 0) {
    addResult(
      results,
      'Master Configs Collection',
      'Count',
      v1Counts.masterConfigs === v2Counts.masterConfigs ? 'PASS' : 'WARN',
      v1Counts.masterConfigs,
      v2Counts.masterConfigs,
    );
  }

  // Verify feature flags
  if (v1Counts.featureFlags > 0) {
    addResult(
      results,
      'Feature Flags Collection',
      'Count',
      v1Counts.featureFlags === v2Counts.featureFlags ? 'PASS' : 'WARN',
      v1Counts.featureFlags,
      v2Counts.featureFlags,
    );
  }

  // Verify workflow definitions
  if (v1Counts.workflowDefinitions > 0) {
    addResult(
      results,
      'Workflow Definitions Collection',
      'Count',
      v1Counts.workflowDefinitions === v2Counts.workflowDefinitions ? 'PASS' : 'WARN',
      v1Counts.workflowDefinitions,
      v2Counts.workflowDefinitions,
    );
  }

  // Verify approval instances
  if (v1Counts.approvalInstances > 0) {
    addResult(
      results,
      'Approval Instances Collection',
      'Count',
      v1Counts.approvalInstances === v2Counts.approvalInstances ? 'PASS' : 'WARN',
      v1Counts.approvalInstances,
      v2Counts.approvalInstances,
    );
  }
}

async function verifyForeignKeyReferences(db: Db, results: VerificationResult[]) {
  console.log('\n🔗 Foreign Key Reference Verification:');

  // Verify user_profiles_v2 userId references users_v2
  const userProfilesWithInvalidUserId = await db
    .collection('user_profiles_v2')
    .aggregate([
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      {
        $match: {
          user: { $eq: [] },
        },
      },
      {
        $count: 'count',
      },
    ])
    .toArray();

  const invalidUserProfileRefs = userProfilesWithInvalidUserId[0]?.count || 0;
  addResult(
    results,
    'User Profiles → Users',
    'Foreign Key',
    invalidUserProfileRefs === 0 ? 'PASS' : 'FAIL',
    0,
    invalidUserProfileRefs,
    'All user profiles should reference valid users',
  );

  // Verify leave_requests_v2 userId references users_v2
  const leaveRequestsWithInvalidUserId = await db
    .collection('leave_requests_v2')
    .aggregate([
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      {
        $match: {
          user: { $eq: [] },
        },
      },
      {
        $count: 'count',
      },
    ])
    .toArray();

  const invalidLeaveUserRefs = leaveRequestsWithInvalidUserId[0]?.count || 0;
  addResult(
    results,
    'Leave Requests → Users',
    'Foreign Key',
    invalidLeaveUserRefs === 0 ? 'PASS' : 'FAIL',
    0,
    invalidLeaveUserRefs,
    'All leave requests should reference valid users',
  );

  // Verify leave_requests_v2 leaveType references master_configs_v2
  const leaveRequestsWithInvalidLeaveType = await db
    .collection('leave_requests_v2')
    .aggregate([
      {
        $lookup: {
          from: 'master_configs_v2',
          localField: 'leaveType',
          foreignField: '_id',
          as: 'config',
        },
      },
      {
        $match: {
          config: { $eq: [] },
        },
      },
      {
        $count: 'count',
      },
    ])
    .toArray();

  const invalidLeaveTypeRefs = leaveRequestsWithInvalidLeaveType[0]?.count || 0;
  addResult(
    results,
    'Leave Requests → Master Configs',
    'Foreign Key',
    invalidLeaveTypeRefs === 0 ? 'PASS' : 'FAIL',
    0,
    invalidLeaveTypeRefs,
    'All leave requests should reference valid leave types',
  );

  // Verify attendance_regularization_v2 userId references users_v2
  const regularizationsWithInvalidUserId = await db
    .collection('attendance_regularization_v2')
    .aggregate([
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      {
        $match: {
          user: { $eq: [] },
        },
      },
      {
        $count: 'count',
      },
    ])
    .toArray();

  const invalidRegUserRefs = regularizationsWithInvalidUserId[0]?.count || 0;
  addResult(
    results,
    'Attendance Regularizations → Users',
    'Foreign Key',
    invalidRegUserRefs === 0 ? 'PASS' : 'FAIL',
    0,
    invalidRegUserRefs,
    'All regularizations should reference valid users',
  );
}

async function verifyRequiredFields(db: Db, results: VerificationResult[]) {
  console.log('\n📋 Required Fields Verification:');

  // Verify users_v2 required fields
  const usersWithoutEmail = await db.collection('users_v2').countDocuments({
    $or: [{ email: null }, { email: '' }, { email: { $exists: false } }],
  });
  addResult(
    results,
    'Users - Email Required',
    'Required Field',
    usersWithoutEmail === 0 ? 'PASS' : 'FAIL',
    0,
    usersWithoutEmail,
  );

  const usersWithoutRole = await db.collection('users_v2').countDocuments({
    $or: [{ role: null }, { role: '' }, { role: { $exists: false } }],
  });
  addResult(
    results,
    'Users - Role Required',
    'Required Field',
    usersWithoutRole === 0 ? 'PASS' : 'FAIL',
    0,
    usersWithoutRole,
  );

  // Verify user_profiles_v2 has userId
  const profilesWithoutUserId = await db.collection('user_profiles_v2').countDocuments({
    $or: [{ userId: null }, { userId: { $exists: false } }],
  });
  addResult(
    results,
    'User Profiles - UserId Required',
    'Required Field',
    profilesWithoutUserId === 0 ? 'PASS' : 'FAIL',
    0,
    profilesWithoutUserId,
  );

  // Verify leave_requests_v2 required fields
  const leaveRequestsWithoutUser = await db.collection('leave_requests_v2').countDocuments({
    $or: [{ userId: null }, { userId: { $exists: false } }],
  });
  addResult(
    results,
    'Leave Requests - UserId Required',
    'Required Field',
    leaveRequestsWithoutUser === 0 ? 'PASS' : 'FAIL',
    0,
    leaveRequestsWithoutUser,
  );

  const leaveRequestsWithoutLeaveType = await db.collection('leave_requests_v2').countDocuments({
    $or: [{ leaveType: null }, { leaveType: { $exists: false } }],
  });
  addResult(
    results,
    'Leave Requests - LeaveType Required',
    'Required Field',
    leaveRequestsWithoutLeaveType === 0 ? 'PASS' : 'FAIL',
    0,
    leaveRequestsWithoutLeaveType,
  );

  const leaveRequestsWithoutDates = await db.collection('leave_requests_v2').countDocuments({
    $or: [
      { startDate: null },
      { startDate: { $exists: false } },
      { endDate: null },
      { endDate: { $exists: false } },
    ],
  });
  addResult(
    results,
    'Leave Requests - Dates Required',
    'Required Field',
    leaveRequestsWithoutDates === 0 ? 'PASS' : 'FAIL',
    0,
    leaveRequestsWithoutDates,
  );

  // Verify attendance_regularization_v2 required fields
  const regularizationsWithoutUser = await db.collection('attendance_regularization_v2').countDocuments({
    $or: [{ userId: null }, { userId: { $exists: false } }],
  });
  addResult(
    results,
    'Attendance Regularizations - UserId Required',
    'Required Field',
    regularizationsWithoutUser === 0 ? 'PASS' : 'FAIL',
    0,
    regularizationsWithoutUser,
  );
}

async function verifyDataIntegrity(db: Db, results: VerificationResult[]) {
  console.log('\n🔍 Data Integrity Verification:');

  // Check for duplicate user profiles
  const duplicateProfiles = await db
    .collection('user_profiles_v2')
    .aggregate([
      { $group: { _id: '$userId', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'total' },
    ])
    .toArray();

  const duplicateProfileCount = duplicateProfiles[0]?.total || 0;
  addResult(
    results,
    'User Profiles - No Duplicates',
    'Data Integrity',
    duplicateProfileCount === 0 ? 'PASS' : 'FAIL',
    0,
    duplicateProfileCount,
    'Each user should have only one profile',
  );

  // Check leave balance consistency
  const totalLeaveRequestDays = await db
    .collection('leave_requests_v2')
    .aggregate([
      { $group: { _id: null, total: { $sum: '$days' } } },
    ])
    .toArray();

  const totalDebitDays = await db
    .collection('leave_transactions_v2')
    .aggregate([
      { $match: { type: 'debit' } },
      { $group: { _id: null, total: { $sum: '$days' } } },
    ])
    .toArray();

  const requestDays = totalLeaveRequestDays[0]?.total || 0;
  const debitDays = totalDebitDays[0]?.total || 0;

  addResult(
    results,
    'Leave Balance Consistency',
    'Data Integrity',
    debitDays <= requestDays ? 'PASS' : 'WARN',
    `<= ${requestDays}`,
    debitDays,
    'Total debits should not exceed total leave request days',
  );

  // Check for orphaned profiles (profiles without users)
  const orphanedProfiles = await db
    .collection('user_profiles_v2')
    .aggregate([
      {
        $lookup: {
          from: 'users_v2',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      {
        $match: {
          user: { $eq: [] },
        },
      },
      {
        $count: 'count',
      },
    ])
    .toArray();

  const orphanedProfileCount = orphanedProfiles[0]?.count || 0;
  addResult(
    results,
    'No Orphaned Profiles',
    'Data Integrity',
    orphanedProfileCount === 0 ? 'PASS' : 'FAIL',
    0,
    orphanedProfileCount,
    'All profiles should have a corresponding user',
  );
}

async function verifySampleData(db: Db, results: VerificationResult[]) {
  console.log('\n🔎 Sample Data Verification:');

  // Get sample user and verify all related data
  const sampleUser = await db.collection('users_v2').findOne({});
  if (!sampleUser) {
    addResult(results, 'Sample User', 'Data', 'SKIP', 'N/A', 'No users found');
    return;
  }

  const userId = sampleUser._id;

  // Check profile exists
  const profile = await db.collection('user_profiles_v2').findOne({ userId });
  addResult(
    results,
    'Sample User Has Profile',
    'Sample Data',
    profile ? 'PASS' : 'WARN',
    'exists',
    profile ? 'exists' : 'missing',
  );

  // Check if user has any leaves
  const leaveCount = await db.collection('leave_requests_v2').countDocuments({ userId });
  addResult(
    results,
    'Sample User Leave Requests',
    'Sample Data',
    'PASS',
    'any',
    leaveCount,
    'Check if user has leave requests',
  );

  console.log(`\n   Sample User ID: ${userId}`);
  console.log(`   Email: ${sampleUser.email}`);
  console.log(`   Role: ${sampleUser.role}`);
  console.log(`   Profile: ${profile ? 'Found' : 'Not Found'}`);
  console.log(`   Leave Requests: ${leaveCount}`);
}

async function safeCount(db: Db, collectionName: string, filter?: any): Promise<number> {
  try {
    return await db.collection(collectionName).countDocuments(filter || {});
  } catch {
    return 0;
  }
}

// ============================================
// Main Verification Function
// ============================================

async function runVerification(): Promise<VerificationSummary> {
  console.log('\n');
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║                V2 MIGRATION VERIFICATION                             ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');
  console.log(`\n📅 Started at: ${new Date().toISOString()} (UTC)\n`);

  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const results: VerificationResult[] = [];

  try {
    const client = new MongoClient(mongoUri);
    await client.connect();
    console.log('✅ Connected to MongoDB');

    const db = client.db();

    await verifyCollectionCounts(db, results);
    await verifyForeignKeyReferences(db, results);
    await verifyRequiredFields(db, results);
    await verifyDataIntegrity(db, results);
    await verifySampleData(db, results);

    await client.close();

    // Calculate summary
    const passCount = results.filter((r) => r.status === 'PASS').length;
    const failCount = results.filter((r) => r.status === 'FAIL').length;
    const warnCount = results.filter((r) => r.status === 'WARN').length;
    const skipCount = results.filter((r) => r.status === 'SKIP').length;
    const successRate = Math.round((passCount / results.length) * 100);

    console.log('\n\n' + '═'.repeat(70));
    console.log('VERIFICATION SUMMARY');
    console.log('═'.repeat(70));
    console.log(`\n📊 Results:`);
    console.log(`   ✅ Passed: ${passCount}`);
    console.log(`   ❌ Failed: ${failCount}`);
    console.log(`   ⚠️  Warnings: ${warnCount}`);
    console.log(`   ⏭️  Skipped: ${skipCount}`);
    console.log(`   📈 Success Rate: ${successRate}%`);

    if (failCount === 0) {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  🎉 VERIFICATION SUCCESSFUL! All critical checks passed.             ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    } else {
      console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║  ⚠️  VERIFICATION FAILED. Please review the issues above.            ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝\n');
    }

    return {
      results,
      passCount,
      failCount,
      warnCount,
      skipCount,
      successRate,
    };
  } catch (error) {
    console.error('\n💥 VERIFICATION FAILED:', error);
    throw error;
  }
}

// Run if executed directly
if (require.main === module) {
  runVerification()
    .then((summary) => {
      process.exit(summary.failCount > 0 ? 1 : 0);
    })
    .catch((error) => {
      console.error('💥 Fatal error:', error);
      process.exit(1);
    });
}

export { runVerification };
