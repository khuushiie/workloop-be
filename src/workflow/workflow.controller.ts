import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  Request,
} from "@nestjs/common";
import { Types } from "mongoose";
import { WorkflowService } from "./workflow.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { ApprovalRequestType } from "../common/enum/workflow.enum";
import { PendingApprovalsQueryDto } from "./dto/pending-approvals-query.dto";
import { ApprovalHistoryQueryDto } from "./dto/approval-history-query.dto";

@Controller("approvals")
@UseGuards(JwtAuthGuard)
export class WorkflowController {
  constructor(private readonly workflowService: WorkflowService) {}

  @Get("pending")
  async getPendingApprovals(
    @Request() req,
    @Query() query: PendingApprovalsQueryDto,
  ) {
    const userId = new Types.ObjectId(req.user.sub);
    const instances = await this.workflowService.findPendingApprovals(
      userId,
      query.requestType,
    );

    return {
      data: instances,
      meta: {
        count: instances.length,
      },
    };
  }

  @Get("history")
  async getApprovalHistory(
    @Request() req,
    @Query() query: ApprovalHistoryQueryDto,
  ) {
    const userId = new Types.ObjectId(req.user.sub);
    const actions = await this.workflowService.findApprovalHistory(
      userId,
      query.requestType,
      query.limit,
    );

    return {
      data: actions,
      meta: {
        count: actions.length,
      },
    };
  }

  @Get(":requestType/:requestId/history")
  async getHistory(
    @Param("requestType") requestType: ApprovalRequestType,
    @Param("requestId") requestId: string,
  ) {
    const history = await this.workflowService.getActionHistory(
      requestType,
      requestId,
    );
    return {
      data: history,
      meta: {
        count: history.length,
      },
    };
  }
}
