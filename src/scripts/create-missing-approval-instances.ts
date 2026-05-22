/**
 * Post-Migration Script: Create Missing Approval Instances
 * 
 * Creates approval instances for leave requests and attendance regularizations
 * that were migrated from V1 without approval instances.
 */
import { MongoClient, ObjectId } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

interface Stats {
  leaveRequests: {
    total: number;
    withoutApproval: number;
    created: number;
    errors: number;
  };
  regularizations: {
    total: number;
    withoutApproval: number;
    created: number;
    errors: number;
  };
}

async function createMissingApprovalInstances() {
  console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║        CREATE MISSING APPROVAL INSTANCES FOR V2 DATA                ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/hrms';
  const client = new MongoClient(mongoUri);

  const stats: Stats = {
    leaveRequests: { total: 0, withoutApproval: 0, created: 0, errors: 0 },
    regularizations: { total: 0, withoutApproval: 0, created: 0, errors: 0 },
  };

  try {
    await client.connect();
    console.log('✅ Connected to MongoDB\n');

    const db = client.db();

    // ============================================
    // 1. Get Workflow Definition for Leave
    // ============================================
    let leaveWorkflowDef = await db.collection('workflow_definitions_v2').findOne({
      requestType: 'leave',
      isActive: true,
    });

    if (!leaveWorkflowDef) {
      console.log('⚠️  No leave workflow definition found. Creating default...');
      leaveWorkflowDef = {
        _id: new ObjectId(),
        requestType: 'leave',
        isActive: true,
        steps: [
          {
            sequence: 1,
            role: 'admin',
            requiresApproval: true,
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await db.collection('workflow_definitions_v2').insertOne(leaveWorkflowDef);
      console.log('✅ Created default leave workflow definition with admin approval\n');
    }

    // ============================================
    // 2. Get Workflow Definition for Regularization
    // ============================================
    let regWorkflowDef = await db.collection('workflow_definitions_v2').findOne({
      requestType: 'attendance_regularization',
      isActive: true,
    });

    if (!regWorkflowDef) {
      console.log('⚠️  No regularization workflow definition found. Creating default...');
      regWorkflowDef = {
        _id: new ObjectId(),
        requestType: 'attendance_regularization',
        isActive: true,
        steps: [
          {
            sequence: 1,
            role: 'admin',
            requiresApproval: true,
          },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await db.collection('workflow_definitions_v2').insertOne(regWorkflowDef);
      console.log('✅ Created default regularization workflow definition with admin approval\n');
    }

    // ============================================
    // 3. Process Leave Requests
    // ============================================
    console.log('═'.repeat(70));
    console.log('PROCESSING LEAVE REQUESTS');
    console.log('═'.repeat(70) + '\n');

    const leaveRequests = await db.collection('leave_requests_v2').find({}).toArray();
    stats.leaveRequests.total = leaveRequests.length;

    console.log(`📊 Total leave requests: ${leaveRequests.length}`);

    const leaveRequestsWithoutApproval = leaveRequests.filter((lr: any) => !lr.approvalInstanceId);
    stats.leaveRequests.withoutApproval = leaveRequestsWithoutApproval.length;

    console.log(`⚠️  Leave requests without approval instance: ${leaveRequestsWithoutApproval.length}\n`);

    if (leaveRequestsWithoutApproval.length > 0) {
      console.log('Creating approval instances for leave requests...\n');

      for (const leaveRequest of leaveRequestsWithoutApproval) {
        try {
          // Get user to find reporting manager
          const user = await db.collection('users_v2').findOne({ _id: leaveRequest.userId });
          
          if (!user) {
            console.log(`❌ User not found for leave request ${leaveRequest._id}`);
            stats.leaveRequests.errors++;
            continue;
          }

          // Get original V1 status from leaverequests collection
          const v1LeaveRequest = await db.collection('leaverequests').findOne({ _id: leaveRequest._id });

          // Determine status based on V1 leave request status field
          let status = 'pending_admin';
          let statusLabel = 'Pending with Admin';
          let isCompleted = false;
          let isRejected = false;
          let isCancelled = false;
          let currentStep = 1;
          let completedAt = null;

          // Check V1 status field (this is the source of truth)
          const v1Status = v1LeaveRequest ? (v1LeaveRequest.status || '').toLowerCase() : '';
          
          // CHECK CANCELLATION FIRST - cancelledBy overrides status
          if (v1Status === 'cancelled' || v1Status === 'pullback' || v1Status === 'pulledback' || leaveRequest.cancelledBy || v1LeaveRequest?.cancelledBy) {
            status = 'pulled-back';
            statusLabel = 'Pulled Back';
            isCancelled = true;
            isCompleted = true;
            completedAt = leaveRequest.cancelledDate || v1LeaveRequest?.cancelledDate || leaveRequest.updatedAt;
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

          // Create approval instance
          const approvalInstance = {
            _id: new ObjectId(),
            requestType: 'leave',
            requestId: leaveRequest._id,
            requesterId: leaveRequest.userId,
            workflowDefinitionId: leaveWorkflowDef._id,
            status: status,
            statusLabel: statusLabel,
            currentStep: currentStep,
            currentActorId: null, // Admin can be anyone with admin role
            currentActorName: null,
            steps: [
              {
                sequence: 1,
                role: 'admin',
                actorId: null, // Admin can be anyone with admin role
                actorName: null,
                decision: isCompleted ? (isRejected ? 'rejected' : isCancelled ? 'cancelled' : 'approved') : 'pending',
                remarks: leaveRequest.rejectionReason || null,
                decidedAt: completedAt,
              },
            ],
            isCompleted: isCompleted,
            isRejected: isRejected,
            isCancelled: isCancelled,
            completedAt: completedAt,
            createdAt: leaveRequest.createdAt || new Date(),
            updatedAt: leaveRequest.updatedAt || new Date(),
          };

          await db.collection('approval_instances_v2').insertOne(approvalInstance);

          // Update leave request with approval instance ID
          await db.collection('leave_requests_v2').updateOne(
            { _id: leaveRequest._id },
            { $set: { approvalInstanceId: approvalInstance._id } }
          );

          stats.leaveRequests.created++;
          console.log(`✅ Created approval instance for leave request ${leaveRequest._id} (${status})`);
        } catch (error: any) {
          console.error(`❌ Error creating approval for leave ${leaveRequest._id}:`, error.message);
          stats.leaveRequests.errors++;
        }
      }
    }

    // ============================================
    // 4. Process Attendance Regularizations
    // ============================================
    console.log('\n' + '═'.repeat(70));
    console.log('PROCESSING ATTENDANCE REGULARIZATIONS');
    console.log('═'.repeat(70) + '\n');

    const regularizations = await db.collection('attendance_regularization_v2').find({}).toArray();
    stats.regularizations.total = regularizations.length;

    console.log(`📊 Total regularizations: ${regularizations.length}`);

    const regularizationsWithoutApproval = regularizations.filter((reg: any) => !reg.approvalInstanceId);
    stats.regularizations.withoutApproval = regularizationsWithoutApproval.length;

    console.log(`⚠️  Regularizations without approval instance: ${regularizationsWithoutApproval.length}\n`);

    if (regularizationsWithoutApproval.length > 0) {
      console.log('Creating approval instances for regularizations...\n');

      for (const regularization of regularizationsWithoutApproval) {
        try {
          // Get user to find reporting manager
          const user = await db.collection('users_v2').findOne({ _id: regularization.userId });
          
          if (!user) {
            console.log(`❌ User not found for regularization ${regularization._id}`);
            stats.regularizations.errors++;
            continue;
          }

          // Get original V1 status from attendanceregularizations collection
          const v1Regularization = await db.collection('attendanceregularizations').findOne({ _id: regularization._id });

          // Determine status based on V1 regularization status field
          let status = 'pending_admin';
          let statusLabel = 'Pending with Admin';
          let isCompleted = false;
          let isRejected = false;
          let isCancelled = false;
          let currentStep = 1;
          let completedAt = null;

          // Check V1 status field (this is the source of truth)
          const v1Status = v1Regularization ? (v1Regularization.status || '').toLowerCase() : '';
          
          if (v1Status === 'approved' || v1Status === 'approved_admin' || regularization.attendanceUpdated) {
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
          } else if (v1Status === 'cancelled' || v1Status === 'pullback' || v1Status === 'pulledback' || regularization.cancelledBy) {
            status = 'pulled-back';
            statusLabel = 'Pulled Back';
            isCancelled = true;
            isCompleted = true;
            completedAt = regularization.cancelledDate || regularization.updatedAt;
          } else {
            // Default to pending_admin for any pending status
            status = 'pending_admin';
            statusLabel = 'Pending with Admin';
          }

          // Create approval instance
          const approvalInstance = {
            _id: new ObjectId(),
            requestType: 'attendance_regularization',
            requestId: regularization._id,
            requesterId: regularization.userId,
            workflowDefinitionId: regWorkflowDef._id,
            status: status,
            statusLabel: statusLabel,
            currentStep: currentStep,
            currentActorId: null, // Admin can be anyone with admin role
            currentActorName: null,
            steps: [
              {
                sequence: 1,
                role: 'admin',
                actorId: null, // Admin can be anyone with admin role
                actorName: null,
                decision: isCompleted ? (isRejected ? 'rejected' : isCancelled ? 'cancelled' : 'approved') : 'pending',
                remarks: regularization.rejectionReason || null,
                decidedAt: completedAt,
              },
            ],
            isCompleted: isCompleted,
            isRejected: isRejected,
            isCancelled: isCancelled,
            completedAt: completedAt,
            createdAt: regularization.createdAt || new Date(),
            updatedAt: regularization.updatedAt || new Date(),
          };

          await db.collection('approval_instances_v2').insertOne(approvalInstance);
          // Update regularization with approval instance ID
          await db.collection('attendance_regularization_v2').updateOne(
            { _id: regularization._id },
            { $set: { approvalInstanceId: approvalInstance._id } }
          );

          stats.regularizations.created++;
          console.log(`✅ Created approval instance for regularization ${regularization._id} (${status})`);
        } catch (error: any) {
          console.error(`❌ Error creating approval for regularization ${regularization._id}:`, error.message);
          stats.regularizations.errors++;
        }
      }
    }

    // ============================================
    // 5. Final Summary
    // ============================================
    console.log('\n' + '═'.repeat(70));
    console.log('SUMMARY');
    console.log('═'.repeat(70) + '\n');

    console.log('📊 Leave Requests:');
    console.log(`   Total: ${stats.leaveRequests.total}`);
    console.log(`   Without Approval: ${stats.leaveRequests.withoutApproval}`);
    console.log(`   ✅ Created: ${stats.leaveRequests.created}`);
    console.log(`   ❌ Errors: ${stats.leaveRequests.errors}`);

    console.log('\n📊 Attendance Regularizations:');
    console.log(`   Total: ${stats.regularizations.total}`);
    console.log(`   Without Approval: ${stats.regularizations.withoutApproval}`);
    console.log(`   ✅ Created: ${stats.regularizations.created}`);
    console.log(`   ❌ Errors: ${stats.regularizations.errors}`);

    const totalCreated = stats.leaveRequests.created + stats.regularizations.created;
    const totalErrors = stats.leaveRequests.errors + stats.regularizations.errors;

    console.log('\n╔══════════════════════════════════════════════════════════════════════╗');
    if (totalErrors === 0) {
      console.log(`║  🎉 SUCCESS! Created ${totalCreated} approval instances.                    ║`);
    } else {
      console.log(`║  ⚠️  COMPLETED WITH ${totalErrors} ERRORS. Created ${totalCreated} approval instances.    ║`);
    }
    console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

    await client.close();
    process.exit(totalErrors > 0 ? 1 : 0);
  } catch (error) {
    console.error('\n💥 FATAL ERROR:', error);
    await client.close();
    process.exit(1);
  }
}

createMissingApprovalInstances();
