import { IsEnum, IsOptional, IsString, MaxLength } from "class-validator";
import {
  WorkflowDecision,
  WorkflowRole,
} from "../../common/enum/workflow.enum";

export class PerformApprovalActionDto {
  @IsEnum(WorkflowDecision)
  action: WorkflowDecision;

  @IsEnum(WorkflowRole)
  actorRole: WorkflowRole;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  remarks?: string;
}
