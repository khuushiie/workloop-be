#!/usr/bin/env ts-node

/**
 * NOTICE: This seed script is OBSOLETE.
 *
 * With the dynamic workflow V2 refactor, workflow definitions are now created
 * dynamically via the POST /api/v2/workflow/definitions endpoint.
 *
 * Workflow definitions now require:
 * - moduleId (from PermissionV2)
 * - steps with groupId (from ApprovalGroupV2)
 * - canAdminApproveMidFlow
 * - isActive (MasterConfig reference)
 *
 * To seed workflow definitions, use the API to create them with proper
 * module and group references.
 *
 * Example curl:
 *   POST /api/v2/workflow/definitions
 *   {
 *     "name": "Leave Workflow",
 *     "description": "Leave approval workflow",
 *     "moduleId": "<moduleId from PermissionV2>",
 *     "isActive": "<MasterConfig ID>",
 *     "canAdminApproveMidFlow": true,
 *     "steps": [
 *       { "groupId": "<ApprovalGroupV2 ID>", "sequence": 1, "canBeSkipped": false },
 *       { "groupId": "<ApprovalGroupV2 ID>", "sequence": 2, "canBeSkipped": true }
 *     ]
 *   }
 */

console.log('⚠️  This seed script is obsolete after the dynamic workflow V2 refactor.');
console.log('   Workflow definitions are now created via the API.');
console.log('   Use POST /api/v2/workflow/definitions to create workflow definitions.');
console.log('   See the script source for more details.');
