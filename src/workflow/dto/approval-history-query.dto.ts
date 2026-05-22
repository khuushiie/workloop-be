import { IsEnum, IsNumber, IsOptional } from "class-validator";
import { ApprovalRequestType } from "../../common/enum/workflow.enum";
import { Type } from "class-transformer";

export class ApprovalHistoryQueryDto {
  @IsOptional()
  @IsEnum(ApprovalRequestType, {
    message: "requestType must be a valid approval request type",
  })
  requestType?: ApprovalRequestType;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;
}
