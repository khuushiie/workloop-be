# Update Leave Workflow Script

## Overview

This script (`updateLeaveWorkflow.ts`) updates the workflow_v2 definition for leave requests to ensure multi-level approval with both reporting_manager and functional_manager in the approval pool.

## What It Does

The script performs the following actions:

1. **Connects to the database** and finds the existing leave workflow definition
2. **Updates or creates** a workflow definition with a 2-step approval process:
   - **Step 1**: Reporting Manager (L1) - First level approval
   - **Step 2**: Functional Manager (L2) - Second level approval
3. **Configures fallback** to Admin if either manager is not assigned
4. **Activates the workflow** to ensure it's ready to use

## Workflow Configuration

The script configures the following workflow:

```
Employee submits leave request
    ↓
Step 1: Reporting Manager (L1) approves/rejects
    ↓ (if approved)
Step 2: Functional Manager (L2) approves/rejects
    ↓ (if approved)
Leave request approved
```

### Important Features:

- **Optional Steps**: Both steps are marked as `isOptional: true`, meaning if the manager is not assigned, it will fallback to Admin
- **Fallback Role**: If either Reporting Manager or Functional Manager is not available, the workflow falls back to Admin approval
- **Admin Override**: Admin can approve/reject at any step, bypassing the remaining workflow

## How to Run

### Option 1: Using npm script (Recommended)

```bash
npm run update:leave-workflow
```

### Option 2: Direct execution

```bash
ts-node -r tsconfig-paths/register src/scripts/updateLeaveWorkflow.ts
```

## Prerequisites

- Ensure `.env` file is properly configured with MongoDB connection details
- Ensure database is accessible
- Ensure you have necessary permissions to update workflow definitions

## Environment Variables

The script uses the following environment variable:
- `MONGODB_URI` - MongoDB connection string (default: `mongodb://tsm:tsm8808@34.9.228.73:27017/hrms`)

## Expected Output

When the script runs successfully, you should see:

```
🚀 Updating Leave Workflow Definition for Multi-Level Approval...
======================================================================
✅ Found existing leave workflow definition
   Current steps: X
   ...
📝 Updating workflow to enforce multi-level approval...
✅ Successfully updated leave workflow definition

📋 Updated workflow configuration:
   Total steps: 2
   Step 1: reporting_manager (sequence: 1, optional: true, fallback: admin)
   Step 2: functional_manager (sequence: 2, optional: true, fallback: admin)

======================================================================
✅ Leave workflow update completed successfully!
======================================================================

ℹ️  Multi-level approval flow:
   1. Leave request submitted by employee
   2. First approval from Reporting Manager (L1)
   3. Second approval from Functional Manager (L2)
   4. If any manager is not assigned, workflow falls back to Admin
   5. Admin can approve/reject at any step
======================================================================
```

## Error Handling

If the script fails, check:
1. Database connectivity
2. MongoDB URI is correct in `.env` file
3. Workflow definition schema is compatible
4. Database permissions

## Database Changes

The script modifies the `workflow_definitions_v2` collection:
- Updates the document with `requestType: 'leave'`
- Modifies the `steps` array with the new multi-level approval configuration
- Sets `isActive: true` to activate the workflow

## Related Files

- **Workflow Schema**: `src/v2/workflow/schemas/workflow-definition.schema.v2.ts`
- **Workflow Constants**: `src/v2/common/constants/workflow.constants.ts`
- **Workflow Service**: `src/v2/workflow/workflow.service.v2.ts`
- **Workflow Repository**: `src/v2/workflow/workflow.repository.v2.ts`

## Notes

- This script is **idempotent** - running it multiple times will have the same effect
- Existing approval instances are **not affected** - only new leave requests will use the updated workflow
- The script does not modify any existing leave requests or their approval status
- Admin users always have the ability to approve/reject at any step, regardless of workflow configuration

## Troubleshooting

### Issue: "Failed to update leave workflow"
- Check database connection
- Verify MongoDB URI in `.env` file
- Ensure MongoDB server is running

### Issue: "Workflow definition has no steps configured"
- The script should create steps automatically
- Check if there are any schema validation errors

### Issue: Changes not reflecting in the application
- Restart the backend server
- Clear any caches
- Verify the workflow feature flag is enabled

## Support

For issues or questions, please refer to:
- Main README in the project root
- Workflow v2 documentation
- Backend development team
