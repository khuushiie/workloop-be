import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Permission,
  PermissionDocument,
} from "../rbac/schemas/permission.schema";
import { Role, RoleDocument } from "../rbac/schemas/role.schema";
import { PermissionHierarchyService } from "../rbac/services/permission-hierarchy.service";
import { HierarchyValidationService } from "../rbac/services/hierarchy-validation.service";

type ActionDef = {
  code: string;
  name: string;
  order?: number;
  legacyCodes?: string[];
};

type SubmoduleDef = {
  code: string;
  name: string;
  order?: number;
  actions: ActionDef[];
};

type ModuleDef = {
  code: string;
  name: string;
  order?: number;
  actions?: ActionDef[];
  submodules?: SubmoduleDef[];
};

@Injectable()
export class RbacPermissionsCommand {
  constructor(
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    private readonly hierarchyService: PermissionHierarchyService,
    private readonly validationService: HierarchyValidationService,
  ) {}

  private readonly structure: ModuleDef[] = [
    // 1. Admin Config (order: 20)
    {
      code: "ADMIN_CONFIG",
      name: "Admin Config",
      order: 20,
      submodules: [
        {
          code: "ADMIN_LEAVE_BALANCES",
          name: "Leave Balance",
          order: 10,
          actions: [
            {
              code: "LEAVE_BALANCES_VIEW",
              name: "View",
            },
            {
              code: "LEAVE_BALANCES_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_CONFIG_ACCESS_RIGHTS",
          name: "Access Right Management",
          order: 20,
          actions: [
            {
              code: "ACCESS_RIGHTS_VIEW",
              name: "View",
            },
            {
              code: "ACCESS_RIGHTS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_CONFIG_MASTER",
          name: "Control Center",
          order: 30,
          actions: [
            {
              code: "ADMIN_CONFIG_FEATURE_FLAGS_VIEW",
              name: "View",
            },
            {
              code: "ADMIN_CONFIG_FEATURE_FLAGS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_HOLIDAY_MANAGEMENT",
          name: "Holiday Management",
          order: 40,
          actions: [
            {
              code: "HOLIDAY_VIEW",
              name: "View",
            },
            {
              code: "HOLIDAY_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "MASTER_CONFIG",
          name: "Master Config",
          order: 50,
          actions: [
            {
              code: "MASTER_CONFIG_VIEW",
              name: "View",
            },
            {
              code: "MASTER_CONFIG_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_KPI_ASSIGNMENTS",
          name: "KPI Assignment",
          order: 60,
          actions: [
            {
              code: "KPI_ASSIGNMENTS_VIEW",
              name: "View",
            },
            {
              code: "KPI_ASSIGNMENTS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_PAYROLL",
          name: "Payroll Management",
          order: 70,
          actions: [
            {
              code: "PAYROLL_VIEW",
              name: "View",
            },
            {
              code: "PAYROLL_MANAGE",
              name: "View & Edit",
            },
          ],
        },
      ],
    },
    // 2. Employee Management (order: 30)
    {
      code: "ADMIN_EMPLOYEE_MANAGEMENT",
      name: "Employee Management",
      order: 30,
      actions: [
        {
          code: "EMPLOYEES_VIEW",
          name: "View",
        },
        {
          code: "EMPLOYEES_MANAGE",
          name: "View & Edit",
        },
      ],
    },
    // 3. My Profile (order: 40)
    {
      code: "USER_EMPLOYEE_PROFILE",
      name: "My Profile",
      order: 40,
      actions: [
        {
          code: "MY_EMPLOYEE_PROFILE_VIEW",
          name: "View",
        },
        {
          code: "MY_EMPLOYEE_PROFILE_MANAGE",
          name: "View & Edit",
        },
      ],
    },
    // 4. Leave Attendance (order: 50)
    {
      code: "LEAVE_ATTENDANCE",
      name: "Leave & Attendance",
      order: 50,
      submodules: [
        {
          code: "USER_APPLY_LEAVE",
          name: "Apply Leave",
          order: 10,
          actions: [
            {
              code: "MY_LEAVE_REQUESTS_VIEW",
              name: "View",
            },
            {
              code: "MY_LEAVE_REQUESTS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "USER_ATTENDANCE_REGULARIZATION",
          name: "Apply AR",
          order: 20,
          actions: [
            {
              code: "MY_ATTENDANCE_REGULARIZATION_VIEW",
              name: "View",
            },
            {
              code: "MY_ATTENDANCE_REGULARIZATION_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_REGULARIZATION_MANAGEMENT",
          name: "Regularization Management",
          order: 25,
          actions: [
            {
              code: "ADMIN_REGULARIZATION_MANAGEMENT_VIEW",
              name: "View",
            },
            {
              code: "ADMIN_REGULARIZATION_MANAGEMENT_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "TEAM_AR_APPROVALS",
          name: "Team AR Approvals",
          order: 30,
          actions: [
            {
              code: "TEAM_AR_APPROVALS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_LEAVE_APPROVALS",
          name: "Leave Approvals",
          order: 40,
          actions: [
            {
              code: "LEAVE_REQUESTS_VIEW",
              name: "View",
            },
            {
              code: "LEAVE_REQUESTS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "TEAM_LEAVE_APPROVALS",
          name: "Team Leave Approvals",
          order: 45,
          actions: [
            {
              code: "TEAM_LEAVE_APPROVALS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_CREATE_LEAVE",
          name: "Create Leave",
          order: 50,
          actions: [
            {
              code: "ADMIN_CREATE_LEAVE_VIEW",
              name: "View",
            },
            {
              code: "ADMIN_CREATE_LEAVE_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "USER_MY_ATTENDANCE",
          name: "My Attendance",
          order: 60,
          actions: [
            {
              code: "MY_ATTENDANCE_VIEW",
              name: "View",
            },
            {
              code: "MY_ATTENDANCE_MANAGE",
              name: "View & Edit",
            },
          ],
        },
      ],
    },
    // 5. Timesheet (order: 60)
    {
      code: "TIMESHEET",
      name: "Timesheet",
      order: 60,
      submodules: [
        {
          code: "USER_MY_TIMESHEETS",
          name: "My Timesheet",
          order: 10,
          actions: [
            {
              code: "TIMESHEET_MY_VIEW",
              name: "View",
            },
            {
              code: "TIMESHEET_MY_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_TIMESHEET_APPROVAL",
          name: "Timesheet Approvals",
          order: 20,
          actions: [
            {
              code: "TIMESHEET_APPROVALS_VIEW",
              name: "View",
            },
            {
              code: "TIMESHEET_APPROVALS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "TEAM_TIMESHEET_APPROVALS",
          name: "Team Timesheet Approvals",
          order: 30,
          actions: [
            {
              code: "TEAM_TIMESHEET_APPROVALS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_TIMESHEET_MANAGEMENT",
          name: "Timesheet Management",
          order: 40,
          actions: [
            {
              code: "TIMESHEET_MANAGEMENT_VIEW",
              name: "View",
            },
            {
              code: "TIMESHEET_MANAGEMENT_MANAGE",
              name: "View & Edit",
            },
          ],
        },
      ],
    },
    // 6. Performance (order: 70)
    {
      code: "PERFORMANCE",
      name: "Performance",
      order: 70,
      submodules: [
        {
          code: "USER_MY_PERFORMANCE",
          name: "My Performance",
          order: 10,
          actions: [
            {
              code: "MY_PERFORMANCE_VIEW",
              name: "View",
            },
            {
              code: "MY_PERFORMANCE_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_KPI_SCORING",
          name: "KPI Scoring",
          order: 20,
          actions: [
            {
              code: "KPI_SCORES_VIEW",
              name: "View",
            },
            {
              code: "KPI_SCORES_MANAGE",
              name: "View & Edit",
            },
          ],
        },
      ],
    },
    // 7. Reports (order: 80)
    {
      code: "ADMIN_REPORTS",
      name: "Reports",
      order: 80,
      submodules: [
        {
          code: "ADMIN_REPORTS_ATTENDANCE",
          name: "Attendance Report",
          order: 10,
          actions: [
            {
              code: "REPORTS_ATTENDANCE_VIEW",
              name: "View",
            },
            {
              code: "REPORTS_ATTENDANCE_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_REPORTS_REGULARIZATION",
          name: "Regularization Report",
          order: 20,
          actions: [
            {
              code: "REPORTS_REGULARIZATION_VIEW",
              name: "View",
            },
            {
              code: "REPORTS_REGULARIZATION_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_REPORTS_LEAVE_BALANCE",
          name: "Leave Balance Report",
          order: 30,
          actions: [
            {
              code: "REPORTS_LEAVE_BALANCE_VIEW",
              name: "View",
            },
            {
              code: "REPORTS_LEAVE_BALANCE_MANAGE",
              name: "View & Edit",
            },
          ],
        },
      ],
    },
    // 8. Surveys (order: 90)
    {
      code: "SURVEYS",
      name: "Surveys",
      order: 90,
      submodules: [
        {
          code: "USER_SURVEYS",
          name: "My Surveys",
          order: 10,
          actions: [
            {
              code: "MY_SURVEYS_VIEW",
              name: "View",
            },
            {
              code: "MY_SURVEYS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_SURVEY_CAMPAIGNS",
          name: "Survey Creation",
          order: 20,
          actions: [
            {
              code: "SURVEY_CAMPAIGNS_VIEW",
              name: "View",
            },
            {
              code: "SURVEY_CAMPAIGNS_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_SURVEY_RESPONSES",
          name: "Survey Responses",
          order: 30,
          actions: [
            {
              code: "SURVEY_RESPONSE_VIEW",
              name: "View",
            },
            {
              code: "SURVEY_RESPONSE_MANAGE",
              name: "View & Edit",
            },
          ],
        },
        {
          code: "ADMIN_SURVEY_TEMPLATES",
          name: "Survey Templates",
          order: 40,
          actions: [
            {
              code: "SURVEY_TEMPLATE_VIEW",
              name: "View",
            },
            {
              code: "SURVEY_TEMPLATE_MANAGE",
              name: "View & Edit",
            },
          ],
        },
      ],
    },
    // 9. Config Management (order: 142 — matches DB seed)
    {
      code: "CONFIG_MANAGEMENT",
      name: "CONFIG MANAGEMENT",
      order: 142,
      submodules: [
        {
          code: "WEEK_OFF_CONFIG",
          name: "WEEK OFF CONFIG",
          order: 10,
          actions: [
            {
              code: "WEEK_OFF_CONFIG_VIEW",
              name: "View",
            },
            {
              code: "WEEK_OFF_CONFIG_MANAGE",
              name: "View & Edit",
            },
          ],
        },
      ],
    },
  ];

  private readonly legacyRoleMappings = new Map<string, string[]>([
    [
      "LEAVE_VIEW",
      ["LEAVE_REQUESTS_VIEW", "LEAVE_BALANCES_VIEW", "LEAVE_BALANCES_MANAGE"],
    ],
    ["LEAVE_CREDITS_VIEW", ["LEAVE_BALANCES_VIEW"]],
    ["LEAVE_CREDITS_MANAGE", ["LEAVE_BALANCES_MANAGE"]],
    ["EMPLOYEES_VIEW", ["EMPLOYEES_VIEW", "EMPLOYEES_MANAGE"]],
    [
      "TIMESHEET_VIEW",
      [
        "TIMESHEET_MANAGEMENT_VIEW",
        "TIMESHEET_APPROVALS_VIEW",
        "TIMESHEET_MY_VIEW",
      ],
    ],
    ["TIMESHEET_MY_VIEW", ["TIMESHEET_MY_VIEW", "MY_EMPLOYEE_PROFILE_VIEW"]],
    ["MY_ATTENDANCE_VIEW", ["MY_ATTENDANCE_VIEW", "MY_EMPLOYEE_PROFILE_VIEW"]],
    ["SURVEY_VIEW", ["SURVEY_CAMPAIGNS_VIEW"]],
    ["KPI_VIEW", ["KPI_ASSIGNMENTS_VIEW", "KPI_SCORES_VIEW"]],
    [
      "REPORTS_VIEW",
      [
        "REPORTS_ATTENDANCE_VIEW",
        "REPORTS_REGULARIZATION_VIEW",
        "REPORTS_LEAVE_BALANCE_VIEW",
      ],
    ],
    ["ADMIN_CONFIG_VIEW", ["ADMIN_CONFIG_FEATURE_FLAGS_VIEW"]],
    [
      "ATTENDANCE_VIEW",
      ["ATTENDANCE_VIEW", "ADMIN_REGULARIZATION_MANAGEMENT_VIEW"],
    ],
  ]);

  private readonly legacyRootCodes = [
    "EMPLOYEES",
    "LEAVE",
    "TIMESHEET",
    "PAYROLL",
    "HOLIDAY",
    "KPI",
    "SURVEY",
    "REPORTS",
    "ACCESS_RIGHTS",
    "USERS",
  ];

  private readonly legacyDeprecatedCodes = [
    "ADMIN_EMPLOYEE_DIRECTORY",
    "ADMIN_LEAVE_REQUESTS",
    "ADMIN_ATTENDANCE_OVERVIEW",
    "ADMIN_ATTENDANCE_REPORTS",
    "ADMIN_LEAVE_MANAGEMENT",
    "USER_ATTENDANCE",
  ];

  private async removeLegacyModules(): Promise<void> {
    const roots = await this.permissionModel
      .find({
        code: {
          $in: [...this.legacyRootCodes, ...this.legacyDeprecatedCodes],
        },
      })
      .select({ _id: 1 })
      .lean();
    if (!roots.length) return;
    const toDelete = new Set<string>(roots.map((r: any) => String(r._id)));
    const queue = [...toDelete];
    while (queue.length) {
      const id = queue.pop()!;
      const children = await this.permissionModel
        .find({ parentId: id })
        .select({ _id: 1 })
        .lean();
      for (const child of children) {
        const cid = String(child._id);
        if (!toDelete.has(cid)) {
          toDelete.add(cid);
          queue.push(cid);
        }
      }
    }
    if (toDelete.size) {
      await this.permissionModel.deleteMany({
        _id: { $in: Array.from(toDelete) },
      });
    }
  }

  private async migrateRolePermissionCodes(): Promise<number> {
    const roles = await this.roleModel.find().lean();
    let updated = 0;

    for (const role of roles) {
      const existingCodes = new Set<string>(role.permissionCodes || []);
      let touched = false;

      for (const [legacy, replacements] of this.legacyRoleMappings) {
        if (existingCodes.has(legacy)) {
          existingCodes.delete(legacy);
          replacements.forEach((code) => existingCodes.add(code));
          touched = true;
        }
      }

      if (touched) {
        await this.roleModel.updateOne(
          { _id: role._id },
          { $set: { permissionCodes: Array.from(existingCodes) } },
        );
        updated += 1;
      }
    }

    return updated;
  }

  /**
   * Fix parent-child relationships for migrated modules/submodules
   * This ensures that modules that were moved from standalone to submodules
   * have their parentId correctly set without changing permission codes
   */
  private async fixParentChildRelationships(): Promise<number> {
    let fixed = 0;

    // Rebuild code-to-ID map after first pass to get latest IDs
    const allPermissions = await this.permissionModel.find().lean();
    const codeToIdMap = new Map<string, string>();
    allPermissions.forEach((p) => codeToIdMap.set(p.code, String(p._id)));

    // Build expected parent-child relationships from structure
    // Map: permissionCode -> expectedParentCode (null for root modules)
    const expectedRelationships = new Map<string, string | null>();

    for (const moduleDef of this.structure) {
      // Module should have parentId = null
      expectedRelationships.set(moduleDef.code, null);

      if (moduleDef.submodules?.length) {
        for (const submodule of moduleDef.submodules) {
          // Submodule should have parentId = moduleId (stored as parent code)
          expectedRelationships.set(submodule.code, moduleDef.code);

          // Actions under submodule should have parentId = submoduleId (stored as parent code)
          for (const action of submodule.actions) {
            expectedRelationships.set(action.code, submodule.code);
          }
        }
      }

      if (moduleDef.actions?.length) {
        // Actions directly under module should have parentId = moduleId (stored as parent code)
        for (const action of moduleDef.actions) {
          expectedRelationships.set(action.code, moduleDef.code);
        }
      }
    }

    // Fix any mismatched relationships
    for (const perm of allPermissions) {
      const expectedParentCode = expectedRelationships.get(perm.code);
      if (expectedParentCode === undefined) continue; // Not in our structure, skip

      const currentParentId = perm.parentId ? String(perm.parentId) : null;
      const expectedParentId = expectedParentCode
        ? codeToIdMap.get(expectedParentCode) || null
        : null;

      // Fix parentId if mismatch
      if (currentParentId !== expectedParentId) {
        if (expectedParentId) {
          const isCircular =
            await this.validationService.wouldCreateCircularReference(
              String(perm._id),
              String(expectedParentId),
            );
          if (isCircular) {
            console.error(
              `Skipping fix for permission "${perm.code}": Setting parentId would create a circular reference`,
            );
            continue;
          }
        }

        await this.permissionModel.updateOne(
          { _id: perm._id },
          { $set: { parentId: expectedParentId } },
        );
        fixed += 1;
      }

      // Also fix type if needed (MODULE -> SUBMODULE for migrated items)
      const expectedType = this.getExpectedType(perm.code);
      if (expectedType && perm.type !== expectedType) {
        await this.permissionModel.updateOne(
          { _id: perm._id },
          { $set: { type: expectedType } },
        );
        fixed += 1;
      }
    }

    return fixed;
  }

  /**
   * Get expected type for a permission code based on structure
   */
  private getExpectedType(
    code: string,
  ): "MODULE" | "SUBMODULE" | "ACTION" | null {
    for (const moduleDef of this.structure) {
      if (moduleDef.code === code) return "MODULE";

      if (moduleDef.submodules?.length) {
        for (const submodule of moduleDef.submodules) {
          if (submodule.code === code) return "SUBMODULE";
          for (const action of submodule.actions) {
            if (action.code === code) return "ACTION";
          }
        }
      }

      if (moduleDef.actions?.length) {
        for (const action of moduleDef.actions) {
          if (action.code === code) return "ACTION";
        }
      }
    }
    return null;
  }

  /**
   * Migrate permission type if it exists with a different type
   * This handles cases where permissions need to be converted from MODULE to SUBMODULE, etc.
   */
  private async migratePermissionTypeIfNeeded(
    code: string,
    expectedType: "MODULE" | "SUBMODULE" | "ACTION",
  ): Promise<void> {
    const existing = await this.permissionModel.findOne({ code }).lean();

    if (existing && existing.type !== expectedType) {
      // Check for circular reference if we're setting a parent
      if (existing.parentId) {
        const wouldCreateCycle =
          await this.validationService.wouldCreateCircularReference(
            String(existing._id),
            String(existing.parentId),
          );
        if (wouldCreateCycle) {
          console.warn(
            `⚠️  Skipping type migration for "${code}": Would create circular reference`,
          );
          return;
        }
      }

      await this.permissionModel.updateOne(
        { _id: existing._id },
        { $set: { type: expectedType } },
      );
      console.log(
        `✓ Migrated permission "${code}" from "${existing.type}" to "${expectedType}"`,
      );
    }
  }

  async seedModulesWithViewOnly(clearLegacy = false): Promise<void> {
    if (clearLegacy) {
      await this.removeLegacyModules();
    }
    let createdOrUpdated = 0;

    // First pass: Create/update all permissions
    for (const moduleDef of this.structure) {
      // Migrate type if permission exists with different type
      await this.migratePermissionTypeIfNeeded(moduleDef.code, "MODULE");

      const moduleId = await this.hierarchyService.upsertPermission({
        code: moduleDef.code,
        name: moduleDef.name,
        type: "MODULE",
        order: moduleDef.order,
        parentId: null,
      });
      createdOrUpdated += 1;

      if (moduleDef.actions?.length) {
        for (const action of moduleDef.actions) {
          // Migrate type if permission exists with different type
          await this.migratePermissionTypeIfNeeded(action.code, "ACTION");

          await this.hierarchyService.upsertPermission({
            code: action.code,
            name: action.name,
            type: "ACTION",
            order: action.order,
            parentId: moduleId,
            legacyCodes: action.legacyCodes,
          });
          createdOrUpdated += 1;
        }
      }

      if (moduleDef.submodules?.length) {
        for (const submodule of moduleDef.submodules) {
          // Migrate type if permission exists with different type
          await this.migratePermissionTypeIfNeeded(submodule.code, "SUBMODULE");

          const submoduleId = await this.hierarchyService.upsertPermission({
            code: submodule.code,
            name: submodule.name,
            type: "SUBMODULE",
            order: submodule.order,
            parentId: moduleId,
          });
          createdOrUpdated += 1;

          for (const action of submodule.actions) {
            // Migrate type if permission exists with different type
            await this.migratePermissionTypeIfNeeded(action.code, "ACTION");

            await this.hierarchyService.upsertPermission({
              code: action.code,
              name: action.name,
              type: "ACTION",
              order: action.order,
              parentId: submoduleId,
              legacyCodes: action.legacyCodes,
            });
            createdOrUpdated += 1;
          }
        }
      }
    }

    // Second pass: Fix any parent-child relationship mismatches
    const relationshipsFixed = await this.fixParentChildRelationships();

    const rolesUpdated = await this.migrateRolePermissionCodes();

    console.log(
      `Seeded permission hierarchy for ${this.structure.length} modules.`,
    );
    console.log(`   Documents affected or ensured: ${createdOrUpdated}`);
    if (relationshipsFixed > 0) {
      console.log(
        `   Fixed ${relationshipsFixed} parent-child relationship(s).`,
      );
    }
    if (rolesUpdated) {
      console.log(
        `   Expanded legacy role permission codes for ${rolesUpdated} role(s).`,
      );
    }
  }
}
