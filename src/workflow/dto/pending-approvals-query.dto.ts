import { IsEnum, IsOptional, IsString } from "class-validator";
import { ApprovalRequestType } from "../../common/enum/workflow.enum";

export class PendingApprovalsQueryDto {
  @IsOptional()
  @IsEnum(ApprovalRequestType, {
    message: "requestType must be a valid approval request type",
  })
  requestType?: ApprovalRequestType;

  @IsOptional()
  @IsString()
  search?: string;
}
