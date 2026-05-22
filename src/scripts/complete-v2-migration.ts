/**
 * COMPLETE V1 TO V2 MIGRATION SCRIPT
 * 
 * This is the master script that runs all migration steps in the correct order:
 * 1. Pre-flight checks
 * 2. Seed master configurations
 * 3. Migrate V1 data to V2 collections
 * 4. Create missing approval instances
 * 5. Verify migration
 * 6. Generate final report
 * 
 * Usage:
 *   npm run migrate:complete
 */

import { MongoClient, ObjectId, Db } from 'mongodb';
import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  MasterConfigV2,
  MasterConfigSchemaV2,
  MasterConfigDocumentV2,
} from '../v2/master-config/schemas';

dotenv.config();

interface MigrationSummary {
  startTime: Date;
  endTime?: Date;
  duration?: number;
  masterConfigsSeeded: number;
  v1DataMigrated: {
    users: number;
    leaves: number;
    attendance: number;
    regularizations: number;
    timesheets: number;
    holidays: number;
    kpis: number;
    kpiSets: number;
    kpiSetAssignments: number;
    kpiSetScores: number;
  };
  approvalInstancesCreated: {
    leaves: number;
    regularizations: number;
  };
  verificationPassed: boolean;
  errors: string[];
}

// Minimal module for seeding
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MongooseModule.forRoot(
      process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms',
    ),
    MongooseModule.forFeature([
      { name: MasterConfigV2.name, schema: MasterConfigSchemaV2 },
    ]),
  ],
})
class SeedMasterConfigModule {}

async function completeV2Migration() {
  console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║            COMPLETE HRMS V1 TO V2 MIGRATION                          ║');
  console.log('║                  All-in-One Migration Script                         ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

  const summary: MigrationSummary = {
    startTime: new Date(),
    masterConfigsSeeded: 0,
    v1DataMigrated: {
      users: 0,
      leaves: 0,
      attendance: 0,
      regularizations: 0,
      timesheets: 0,
      holidays: 0,
      kpis: 0,
      kpiSets: 0,
      kpiSetAssignments: 0,
      kpiSetScores: 0,
    },
    approvalInstancesCreated: {
      leaves: 0,
      regularizations: 0,
    },
    verificationPassed: false,
    errors: [],
  };

  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const client = new MongoClient(mongoUri);

  try {
    // ============================================
    // PHASE 1: PRE-FLIGHT CHECKS
    // ============================================
    console.log('═'.repeat(70));
    console.log('PHASE 1: PRE-FLIGHT CHECKS');
    console.log('═'.repeat(70) + '\n');

    await client.connect();
    console.log('✅ Database connection established');

    const db = client.db();

    // Check if V1 data exists
    const v1UserCount = await db.collection('users').countDocuments();
    console.log(`📊 V1 Users found: ${v1UserCount}`);

    if (v1UserCount === 0) {
      throw new Error('No V1 data found. Please restore your V1 backup first.');
    }

    // Check if V2 already exists
    const v2UserCount = await db.collection('users_v2').countDocuments();
    if (v2UserCount > 0) {
      console.log(`\n⚠️  WARNING: Found ${v2UserCount} users in users_v2`);
      console.log('   V2 collections already exist. Please drop them first or use cleanup scripts.');
      throw new Error('V2 data already exists');
    }

    console.log('✅ Pre-flight checks passed\n');

    await client.close();

    // ============================================
    // PHASE 2: SEED MASTER CONFIGURATIONS
    // ============================================
    console.log('═'.repeat(70));
    console.log('PHASE 2: SEEDING MASTER CONFIGURATIONS');
    console.log('═'.repeat(70) + '\n');

    const app = await NestFactory.createApplicationContext(SeedMasterConfigModule);

    try {
      const masterConfigModel = app.get<Model<MasterConfigDocumentV2>>(
        getModelToken(MasterConfigV2.name),
      );

      const jsonPath = path.join(__dirname, 'data', 'filter-data.json');

      if (!fs.existsSync(jsonPath)) {
        throw new Error(`Master config data file not found at: ${jsonPath}`);
      }

      const rawData = fs.readFileSync(jsonPath, 'utf-8');
      const parsed = JSON.parse(rawData);

      // Deduplicate by (displayName, categoryCode) - schema has unique index on these
      const seenKey = new Set<string>();
      const configData = parsed.filter((c: any) => {
        const key = `${(c.categoryCode ?? '').toString().toLowerCase()}|${(c.displayName ?? '').toString().toLowerCase()}`;
        if (seenKey.has(key)) return false;
        seenKey.add(key);
        return true;
      });
      if (configData.length < parsed.length) {
        console.log(`📄 Deduplicated ${parsed.length} → ${configData.length} records (by displayName + categoryCode)\n`);
      }
      console.log(`📄 Found ${configData.length} master config records\n`);

      let inserted = 0;
      let updated = 0;

      for (const config of configData) {
        const existing = await masterConfigModel.findOne({
          categoryCode: config.categoryCode,
          filterCode: config.filterCode,
        });

        if (existing) {
          await masterConfigModel.updateOne(
            { categoryCode: config.categoryCode, filterCode: config.filterCode },
            {
              $set: {
                categoryName: config.categoryName,
                displayName: config.displayName,
                isActive: config.isActive !== undefined ? config.isActive : true,
              },
            },
          );
          updated++;
        } else {
          await masterConfigModel.create({
            ...config,
            isActive: config.isActive !== undefined ? config.isActive : true,
          });
          inserted++;
        }
      }

      summary.masterConfigsSeeded = inserted + updated;
      console.log(`✅ Seeded ${inserted} new configs`);
      console.log(`🔄 Updated ${updated} existing configs`);
      console.log(`📊 Total: ${summary.masterConfigsSeeded} master configs`);

      // Ensure employment_status exists for user migration (User.status is ObjectId ref to master config)
      const employmentStatusCount = await masterConfigModel.countDocuments({
        categoryCode: 'employment_status',
      });
      if (employmentStatusCount === 0) {
        await app.close();
        throw new Error(
          'No employment_status entries in master config. Ensure data/filter-data.json includes employment_status (active, inactive, terminated).',
        );
      }
      console.log(`   ✅ employment_status configs: ${employmentStatusCount} (required for User.status)\n`);

      await app.close();
    } catch (error: any) {
      await app.close();
      throw error;
    }

    // ============================================
    // PHASE 3: MIGRATE V1 TO V2 DATA
    // ============================================
    console.log('═'.repeat(70));
    console.log('PHASE 3: MIGRATING V1 DATA TO V2');
    console.log('═'.repeat(70) + '\n');

    // NOTE: This runs the enhanced migrate-v1-to-v2.ts script which:
    // - Properly handles V1 nested objects (bankDetails, address, emergencyContact)
    // - Uses master_configs_v2 for correct department/designation ObjectIds
    // - Saves bank details, addresses, and emergency contacts with proper userId linking
    // - Handles both nested and flat V1 data structures for backward compatibility
    const { runMigration } = await import('./migrate-v1-to-v2');
    await runMigration();

    // Get migration stats
    await client.connect();
    summary.v1DataMigrated.users = await db.collection('users_v2').countDocuments();
    summary.v1DataMigrated.leaves = await db.collection('leave_requests_v2').countDocuments();
    summary.v1DataMigrated.attendance = await db.collection('attendance_v2').countDocuments();
    summary.v1DataMigrated.regularizations = await db.collection('attendance_regularization_v2').countDocuments();
    summary.v1DataMigrated.timesheets = await db.collection('timesheets_v2').countDocuments();
    summary.v1DataMigrated.holidays = await db.collection('holidays_v2').countDocuments();
    summary.v1DataMigrated.kpis = await db.collection('kpis_v2').countDocuments();
    summary.v1DataMigrated.kpiSets = await db.collection('kpi_sets_v2').countDocuments();
    summary.v1DataMigrated.kpiSetAssignments = await db.collection('kpi_set_assignments_v2').countDocuments();
    summary.v1DataMigrated.kpiSetScores = await db.collection('kpi_set_scores_v2').countDocuments();
    await client.close();

    console.log('✅ V1 to V2 data migration completed\n');

    // ============================================
    // PHASE 4: CREATE APPROVAL INSTANCES
    // ============================================
    console.log('═'.repeat(70));
    console.log('PHASE 4: CREATING APPROVAL INSTANCES');
    console.log('═'.repeat(70) + '\n');

    await client.connect();

    // Ensure workflow definitions exist
    let leaveWorkflowDef = await db.collection('workflow_definitions_v2').findOne({
      requestType: 'leave',
      isActive: true,
    });

    if (!leaveWorkflowDef) {
      leaveWorkflowDef = {
        _id: new ObjectId(),
        requestType: 'leave',
        isActive: true,
        steps: [{ sequence: 1, role: 'admin', isOptional: false }],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await db.collection('workflow_definitions_v2').insertOne(leaveWorkflowDef);
      console.log('✅ Created leave workflow definition with admin approval');
    }

    let regWorkflowDef = await db.collection('workflow_definitions_v2').findOne({
      requestType: 'attendance_regularization',
      isActive: true,
    });

    if (!regWorkflowDef) {
      regWorkflowDef = {
        _id: new ObjectId(),
        requestType: 'attendance_regularization',
        isActive: true,
        steps: [{ sequence: 1, role: 'admin', requiresApproval: true }],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await db.collection('workflow_definitions_v2').insertOne(regWorkflowDef);
      console.log('✅ Created regularization workflow definition with admin approval\n');
    }

    // Process Leave Requests - Read status from V1 collection
    console.log('📋 Processing leave requests...');
    const leaveRequests = await db.collection('leave_requests_v2').find({ approvalInstanceId: null }).toArray();

    for (const leaveRequest of leaveRequests) {
      try {
        const user = await db.collection('users_v2').findOne({ _id: leaveRequest.userId });
        if (!user) {
          summary.errors.push(`Leave ${leaveRequest._id}: User not found`);
          continue;
        }

        // Get original V1 status from leaverequests collection
        const v1LeaveRequest = await db.collection('leaverequests').findOne({ _id: leaveRequest._id });
        
        // Determine status from V1 leave request status field
        let status = 'pending_admin';
        let statusLabel = 'Pending with Admin';
        let isCompleted = false;
        let isRejected = false;
        let isCancelled = false;
        let completedAt = null;

        // Check V1 status field (this is the source of truth)
        const v1Status = v1LeaveRequest ? (v1LeaveRequest.status || '').toLowerCase() : '';
        
        // Check cancelled FIRST - it takes priority over approved/rejected
        if (v1Status === 'cancelled' || v1Status === 'pullback' || v1Status === 'pulledback' || leaveRequest.cancelledBy) {
          status = 'pulled-back';
          statusLabel = 'Pulled Back';
          isCancelled = true;
          isCompleted = true;
          completedAt = leaveRequest.cancelledDate || leaveRequest.updatedAt;
        } else if (v1Status === 'approved' || v1Status === 'approved_admin') {
          status = 'approved';
          statusLabel = 'Approved';
          isCompleted = true;
          completedAt = leaveRequest.updatedAt;
        } else if (v1Status === 'rejected' || v1Status === 'rejected_admin') {
          status = 'rejected';
          statusLabel = 'Rejected';
          isRejected = true;
          isCompleted = true;
          completedAt = leaveRequest.updatedAt;
        } else {
          // Default to pending_admin for any pending status
          status = 'pending_admin';
          statusLabel = 'Pending with Admin';
        }

        const approvalInstance = {
          _id: new ObjectId(),
          requestType: 'leave',
          requestId: leaveRequest._id,
          requesterId: leaveRequest.userId,
          workflowDefinitionId: leaveWorkflowDef._id,
          status,
          statusLabel,
          currentStep: 1,
          currentActorId: null, // Admin can be anyone with admin role
          currentActorName: null,
          steps: [{
            sequence: 1,
            role: 'admin',
            actorId: null, // Admin can be anyone with admin role
            actorName: null,
            decision: isCompleted ? (isRejected ? 'rejected' : isCancelled ? 'cancelled' : 'approved') : 'pending',
            remarks: leaveRequest.rejectionReason || null,
            decidedAt: completedAt,
          }],
          isCompleted,
          isRejected,
          isCancelled,
          completedAt,
          createdAt: leaveRequest.createdAt || new Date(),
          updatedAt: leaveRequest.updatedAt || new Date(),
        };

        await db.collection('approval_instances_v2').insertOne(approvalInstance);
        await db.collection('leave_requests_v2').updateOne(
          { _id: leaveRequest._id },
          { $set: { approvalInstanceId: approvalInstance._id } }
        );

        summary.approvalInstancesCreated.leaves++;
      } catch (error: any) {
        summary.errors.push(`Leave ${leaveRequest._id}: ${error.message}`);
      }
    }

    console.log(`✅ Created ${summary.approvalInstancesCreated.leaves} leave approval instances`);

    // Process Regularizations - Read status from V1 collection
    console.log('📋 Processing attendance regularizations...');
    const regularizations = await db.collection('attendance_regularization_v2').find({ approvalInstanceId: null }).toArray();

    for (const regularization of regularizations) {
      try {
        const user = await db.collection('users_v2').findOne({ _id: regularization.userId });
        if (!user) {
          summary.errors.push(`Regularization ${regularization._id}: User not found`);
          continue;
        }

        // Get original V1 status from attendanceregularizations collection
        const v1Regularization = await db.collection('attendanceregularizations').findOne({ _id: regularization._id });
        
        // Determine status from V1 regularization status field
        let status = 'pending_admin';
        let statusLabel = 'Pending with Admin';
        let isCompleted = false;
        let isRejected = false;
        let isCancelled = false;
        let completedAt = null;

        // Check V1 status field (this is the source of truth)
        const v1Status = v1Regularization ? (v1Regularization.status || '').toLowerCase() : '';
        
        // Check cancelled FIRST - it takes priority over approved/rejected
        if (v1Status === 'cancelled' || v1Status === 'pullback' || v1Status === 'pulledback' || regularization.cancelledBy) {
          status = 'pulled-back';
          statusLabel = 'Pulled Back';
          isCancelled = true;
          isCompleted = true;
          completedAt = regularization.cancelledDate || regularization.updatedAt;
        } else if (v1Status === 'approved' || v1Status === 'approved_admin' || regularization.attendanceUpdated) {
          status = 'approved';
          statusLabel = 'Approved';
          isCompleted = true;
          completedAt = regularization.updatedAt;
        } else if (v1Status === 'rejected' || v1Status === 'rejected_admin' || regularization.rejectionReason) {
          status = 'rejected';
          statusLabel = 'Rejected';
          isRejected = true;
          isCompleted = true;
          completedAt = regularization.updatedAt;
        } else {
          // Default to pending_admin for any pending status
          status = 'pending_admin';
          statusLabel = 'Pending with Admin';
        }

        const approvalInstance = {
          _id: new ObjectId(),
          requestType: 'attendance_regularization',
          requestId: regularization._id,
          requesterId: regularization.userId,
          workflowDefinitionId: regWorkflowDef._id,
          status,
          statusLabel,
          currentStep: 1,
          currentActorId: null, // Admin can be anyone with admin role
          currentActorName: null,
          steps: [{
            sequence: 1,
            role: 'admin',
            actorId: null, // Admin can be anyone with admin role
            actorName: null,
            decision: isCompleted ? (isRejected ? 'rejected' : isCancelled ? 'cancelled' : 'approved') : 'pending',
            remarks: regularization.rejectionReason || null,
            decidedAt: completedAt,
          }],
          isCompleted,
          isRejected,
          isCancelled,
          completedAt,
          createdAt: regularization.createdAt || new Date(),
          updatedAt: regularization.updatedAt || new Date(),
        };

        await db.collection('approval_instances_v2').insertOne(approvalInstance);
        await db.collection('attendance_regularization_v2').updateOne(
          { _id: regularization._id },
          { $set: { approvalInstanceId: approvalInstance._id } }
        );

        summary.approvalInstancesCreated.regularizations++;
      } catch (error: any) {
        summary.errors.push(`Regularization ${regularization._id}: ${error.message}`);
      }
    }

    console.log(`✅ Created ${summary.approvalInstancesCreated.regularizations} regularization approval instances\n`);

    await client.close();

    // ============================================
    // PHASE 5: VERIFICATION
    // ============================================
    console.log('═'.repeat(70));
    console.log('PHASE 5: VERIFICATION');
    console.log('═'.repeat(70) + '\n');

    const { runVerification } = await import('./verify-v2-migration');
    const verificationResult = await runVerification();

    summary.verificationPassed = verificationResult.failCount === 0;

    // ============================================
    // FINAL SUMMARY
    // ============================================
    summary.endTime = new Date();
    summary.duration = Math.round((summary.endTime.getTime() - summary.startTime.getTime()) / 1000);

    console.log('\n\n' + '═'.repeat(70));
    console.log('MIGRATION COMPLETE - FINAL SUMMARY');
    console.log('═'.repeat(70) + '\n');

    console.log(`📅 Started: ${summary.startTime.toISOString()}`);
    console.log(`📅 Ended: ${summary.endTime.toISOString()}`);
    console.log(`⏱️  Duration: ${summary.duration} seconds\n`);

    console.log('📊 Master Configurations:');
    console.log(`   Seeded: ${summary.masterConfigsSeeded}\n`);

    console.log('📊 V1 Data Migrated to V2:');
    console.log(`   Users: ${summary.v1DataMigrated.users}`);
    console.log(`   Leave Requests: ${summary.v1DataMigrated.leaves}`);
    console.log(`   Attendance Records: ${summary.v1DataMigrated.attendance}`);
    console.log(`   Regularizations: ${summary.v1DataMigrated.regularizations}`);
    console.log(`   Timesheets: ${summary.v1DataMigrated.timesheets}`);
    console.log(`   Holidays: ${summary.v1DataMigrated.holidays}`);
    console.log(`   KPIs: ${summary.v1DataMigrated.kpis}`);
    console.log(`   KPI Sets: ${summary.v1DataMigrated.kpiSets}`);
    console.log(`   KPI Set Assignments: ${summary.v1DataMigrated.kpiSetAssignments}`);
    console.log(`   KPI Set Scores: ${summary.v1DataMigrated.kpiSetScores}\n`);

    console.log('📊 Approval Instances Created:');
    console.log(`   Leave Approvals: ${summary.approvalInstancesCreated.leaves}`);
    console.log(`   Regularization Approvals: ${summary.approvalInstancesCreated.regularizations}\n`);

    console.log('📊 Verification:');
    console.log(`   Status: ${summary.verificationPassed ? '✅ PASSED' : '❌ FAILED'}`);
    console.log(`   Passed Checks: ${verificationResult.passCount}`);
    console.log(`   Failed Checks: ${verificationResult.failCount}`);
    console.log(`   Warnings: ${verificationResult.warnCount}`);
    console.log(`   Success Rate: ${verificationResult.successRate}%\n`);

    if (summary.errors.length > 0) {
      console.log('⚠️  Errors Encountered:');
      summary.errors.slice(0, 10).forEach((error) => {
        console.log(`   - ${error}`);
      });
      if (summary.errors.length > 10) {
        console.log(`   ... and ${summary.errors.length - 10} more errors\n`);
      }
    }

    console.log('╔══════════════════════════════════════════════════════════════════════╗');
    if (summary.verificationPassed && summary.errors.length === 0) {
      console.log('║  🎉 MIGRATION SUCCESSFUL! Your HRMS is now running on V2.            ║');
    } else if (summary.verificationPassed && summary.errors.length > 0) {
      console.log('║  ⚠️  MIGRATION COMPLETED WITH WARNINGS. Review errors above.         ║');
    } else {
      console.log('║  ❌ MIGRATION COMPLETED WITH FAILURES. Please review and fix.        ║');
    }
    console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

    console.log('📝 Next Steps:');
    console.log('   1. Review the verification report above');
    console.log('   2. Test your V2 APIs thoroughly');
    console.log('   3. Update your frontend to use V2 endpoints');
    console.log('   4. Monitor for any issues');
    console.log('   5. Keep V1 collections as backup\n');

    process.exit(summary.verificationPassed && summary.errors.length === 0 ? 0 : 1);
  } catch (error: any) {
    summary.errors.push(`FATAL: ${error.message}`);
    console.error('\n💥 MIGRATION FAILED:', error);
    console.error('\n📝 Error Details:', error.stack);

    console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
    console.log('║  ❌ MIGRATION FAILED. Please check the error above.                  ║');
    console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

    await client.close().catch(() => {});
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  completeV2Migration();
}

export { completeV2Migration };
