import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { WorkflowRole } from "../common/enum/workflow.enum";
import {
  WorkflowDefinition,
  WorkflowDefinitionDocument,
} from "./schemas/workflow-definition.schema";
import { User, UserDocument } from "../users/schemas/user.schema";
import { WorkflowStepAssignment } from "./interfaces/workflow.types";
import { UserRole } from "src/common/enum/user-role.enum";

@Injectable()
export class WorkflowResolver {
  constructor(
    @InjectModel(WorkflowDefinition.name)
    private readonly definitionModel: Model<WorkflowDefinitionDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async resolveStepsForEmployee(
    definition: WorkflowDefinition,
    employeeId: Types.ObjectId,
  ): Promise<WorkflowStepAssignment[]> {
    const employee = await this.userModel
      .findById(employeeId)
      .populate("reportingManager", "firstName lastName username email")
      .populate("functionalManager", "firstName lastName username email")
      .select(
        "firstName lastName reportingManager functionalManager department position username email",
      )
      .exec();

    if (!employee) {
      throw new NotFoundException(
        `Employee ${employeeId.toHexString()} not found`,
      );
    }

    const adminUsers = await this.userModel
      .find({ role: UserRole.ADMIN })
      .select("firstName lastName username email")
      .exec();

    const adminUser = adminUsers[0];

    const steps: WorkflowStepAssignment[] = [];

    for (const stepDef of definition.steps.sort(
      (a, b) => a.sequence - b.sequence,
    )) {
      const { approverId, approverName } = this.resolveApprover(
        stepDef.role,
        employee,
        adminUser,
      );

      if (this.shouldSkipDuplicateStep(steps, stepDef.role, approverId)) {
        continue;
      }

      if (!approverId && stepDef.isOptional) {
        if (stepDef.fallbackRole) {
          const fallback = this.resolveApprover(
            stepDef.fallbackRole,
            employee,
            adminUser,
          );
          if (!fallback.approverId && stepDef.isOptional) {
            continue;
          }
          if (
            this.shouldSkipDuplicateStep(
              steps,
              stepDef.fallbackRole,
              fallback.approverId ?? null,
            )
          ) {
            continue;
          }
          steps.push({
            sequence: stepDef.sequence,
            role: stepDef.fallbackRole,
            isOptional: stepDef.isOptional,
            fallbackRole: undefined,
            approverId: fallback.approverId ?? null,
            approverName: fallback.approverName ?? null,
          });
          continue;
        }
        continue;
      }

      steps.push({
        sequence: stepDef.sequence,
        role: stepDef.role,
        isOptional: stepDef.isOptional,
        fallbackRole: stepDef.fallbackRole,
        approverId: approverId ?? null,
        approverName: approverName ?? null,
      });
    }

    return steps;
  }

  private shouldSkipDuplicateStep(
    existingSteps: WorkflowStepAssignment[],
    role: WorkflowRole,
    approverId?: Types.ObjectId | null,
  ): boolean {
    if (!approverId) {
      return false;
    }

    if (role === WorkflowRole.ADMIN_POOL) {
      return false;
    }

    const managerRoles = [
      WorkflowRole.REPORTING_MANAGER,
      WorkflowRole.FUNCTIONAL_MANAGER,
    ];

    if (!managerRoles.includes(role)) {
      return false;
    }

    const approverHex = approverId.toHexString();

    for (let i = existingSteps.length - 1; i >= 0; i -= 1) {
      const step = existingSteps[i];
      if (!step.approverId) {
        continue;
      }
      const stepApproverHex = step.approverId.toHexString();
      if (stepApproverHex !== approverHex) {
        break;
      }
      if (managerRoles.includes(step.role) && step.role !== role) {
        return true;
      }
      if (step.role === role) {
        return true;
      }
      break;
    }

    return false;
  }

  private resolveApprover(
    role: WorkflowRole,
    employee: UserDocument,
    adminUser?: UserDocument,
  ): { approverId?: Types.ObjectId | null; approverName?: string | null } {
    switch (role) {
      case WorkflowRole.REPORTING_MANAGER:
        return this.extractManagerInfo(
          employee.reportingManager as unknown as
            | string
            | Types.ObjectId
            | UserDocument
            | null,
        );
      case WorkflowRole.FUNCTIONAL_MANAGER:
        return this.extractManagerInfo(
          employee.functionalManager as unknown as
            | string
            | Types.ObjectId
            | UserDocument
            | null,
        );
      case WorkflowRole.ADMIN_POOL:
        if (!adminUser) {
          return { approverId: null, approverName: null };
        }
        return {
          approverId: adminUser._id as Types.ObjectId,
          approverName: this.buildName(adminUser),
        };
      default:
        return { approverId: null, approverName: null };
    }
  }

  private extractManagerInfo(
    manager: string | Types.ObjectId | UserDocument | null | undefined,
  ): { approverId?: Types.ObjectId | null; approverName?: string | null } {
    if (!manager) {
      return { approverId: null, approverName: null };
    }
    if (typeof manager === "string") {
      if (Types.ObjectId.isValid(manager)) {
        return { approverId: new Types.ObjectId(manager), approverName: null };
      }
      return { approverId: null, approverName: null };
    }
    if (manager instanceof Types.ObjectId) {
      return { approverId: manager as Types.ObjectId, approverName: null };
    }
    const doc = manager as UserDocument;
    if (doc && doc._id) {
      return {
        approverId: doc._id as Types.ObjectId,
        approverName: this.buildName(doc),
      };
    }
    return { approverId: null, approverName: null };
  }

  private buildName(user: UserDocument): string {
    const first = user.firstName ?? "";
    const last = user.lastName ?? "";
    return [first, last].filter(Boolean).join(" ").trim() || user.username;
  }
}
