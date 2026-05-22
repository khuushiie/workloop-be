import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { IAuthenticatedRequest } from '../common/interfaces/authenticated-request.interface';
import { WorkflowServiceV2 } from './workflow.service.v2';
import { ApiResponseDto } from '../common/dto';
import { WorkflowDecision } from '../common/constants/workflow.constants';
import {
  ActionBodyDtoV2,
  ApprovalActionResponseDtoV2,
  ApprovalInstanceResponseDtoV2,
  CreateWorkflowDefinitionDtoV2,
  DefinitionsQueryDtoV2,
  PendingApprovalsQueryDtoV2,
  UpdateWorkflowDefinitionDtoV2,
  WorkflowDefinitionListResponseDtoV2,
  WorkflowDefinitionResponseDtoV2,
  WorkflowStatusResponseDtoV2,
} from './dto';
import { ApprovalInstanceDocumentV2, ApprovalStepV2 } from './schemas/approval-instance.schema.v2';
import { WorkflowDefinitionDocumentV2 } from './schemas/workflow-definition.schema.v2';

/**
 * WorkflowControllerV2
 *
 * REST API endpoints for dynamic group-based approval workflow management.
 */
@ApiTags('Workflow V2')
@Controller('v2/workflow')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('access-token')
export class WorkflowControllerV2 {
  constructor(private readonly workflowService: WorkflowServiceV2) {}

  // ============================================================
  // PENDING APPROVALS
  // ============================================================

  @Get('pending')
  @ApiOperation({
    summary: 'Get my pending approvals',
    description: 'Returns all approval requests pending action from the current user',
  })
  @ApiResponse({ status: 200, description: 'List of pending approvals' })
  async getPendingApprovals(
    @Request() req: IAuthenticatedRequest,
    @Query() query: PendingApprovalsQueryDtoV2,
  ): Promise<ApiResponseDto<ApprovalInstanceResponseDtoV2[]>> {
    const userId = req.user?.sub;
    const instances = await this.workflowService.findPendingForActor(userId, query.moduleId);
    const mapped = instances.map((instance) => this.mapInstanceToResponse(instance));
    return ApiResponseDto.success(mapped, `Found ${mapped.length} pending approvals`);
  }

  // ============================================================
  // APPROVAL INSTANCE DETAILS (requestId only - no moduleId needed)
  // ============================================================

  @Get('instance/:requestId')
  @ApiOperation({
    summary: 'Get approval instance details',
    description:
      'Returns the approval instance for a specific request (requestId = domain entity _id)',
  })
  @ApiParam({
    name: 'requestId',
    description: 'ID of the request (leave/timesheet/AR)',
  })
  @ApiResponse({ status: 200, description: 'Approval instance details' })
  async getApprovalInstance(
    @Param('requestId') requestId: string,
  ): Promise<ApiResponseDto<ApprovalInstanceResponseDtoV2 | null>> {
    const instance = await this.workflowService.findByRequestId(requestId);

    if (!instance) {
      return ApiResponseDto.success(null, 'No approval instance found');
    }

    return ApiResponseDto.success(
      this.mapInstanceToResponse(instance),
      'Approval instance retrieved',
    );
  }

  @Get('instance/:requestId/status')
  @ApiOperation({
    summary: 'Get workflow status',
    description: 'Returns minimal status info for a request',
  })
  @ApiParam({ name: 'requestId', description: 'ID of the request' })
  @ApiResponse({ status: 200, description: 'Workflow status' })
  async getStatus(
    @Param('requestId') requestId: string,
  ): Promise<ApiResponseDto<WorkflowStatusResponseDtoV2 | null>> {
    const status = await this.workflowService.getStatus(requestId);

    if (!status) {
      return ApiResponseDto.success(null, 'No workflow found');
    }

    return ApiResponseDto.success(status, 'Status retrieved');
  }

  @Get('instance/:requestId/history')
  @ApiOperation({
    summary: 'Get action history',
    description: 'Returns the audit trail of all actions on an approval request',
  })
  @ApiParam({ name: 'requestId', description: 'ID of the request' })
  @ApiResponse({ status: 200, description: 'Action history' })
  async getActionHistory(
    @Param('requestId') requestId: string,
  ): Promise<ApiResponseDto<ApprovalActionResponseDtoV2[]>> {
    const steps = await this.workflowService.getActionHistory(requestId);
    const instance = await this.workflowService.findByRequestId(requestId);

    const mapped: ApprovalActionResponseDtoV2[] = steps.map((step) => ({
      id: '',
      approvalInstanceId: instance?._id?.toString() ?? '',
      moduleId: instance?.moduleId?.toString() ?? '',
      requestId,
      stepSequence: step.stepSequence,
      groupId: step.groupId,
      groupName: step.groupName,
      actorId: step.actorId,
      actorName: step.actorName,
      decision: step.decision,
      statusAfter: instance?.status ?? '',
      remarks: step.remarks,
      createdAt: step.decidedAt ?? new Date(),
    }));

    return ApiResponseDto.success(mapped, `Found ${mapped.length} actions`);
  }

  @Get('instance/:requestId/can-act')
  @ApiOperation({
    summary: 'Check if current user can act',
    description: 'Returns whether the current user can perform an action on this request',
  })
  @ApiParam({ name: 'requestId', description: 'ID of the request' })
  async canAct(
    @Request() req: IAuthenticatedRequest,
    @Param('requestId') requestId: string,
  ): Promise<
    ApiResponseDto<{
      canAct: boolean;
      groupId: string | null;
      groupName: string | null;
    }>
  > {
    const userId = req.user?.sub;
    const result = await this.workflowService.canUserAct(requestId, userId);

    return ApiResponseDto.success(
      {
        canAct: result.canAct,
        groupId: result.groupId?.toString() ?? null,
        groupName: result.groupName,
      },
      'Authorization check complete',
    );
  }

  @Post('instance/:requestId/action')
  @ApiOperation({
    summary: 'Perform workflow action',
    description: 'Approve, reject, or cancel a request',
  })
  @ApiParam({ name: 'requestId', description: 'ID of the request' })
  @ApiResponse({ status: 200, description: 'Action performed successfully' })
  async performAction(
    @Request() req: IAuthenticatedRequest,
    @Param('requestId') requestId: string,
    @Body() body: ActionBodyDtoV2,
  ): Promise<ApiResponseDto<ApprovalInstanceResponseDtoV2>> {
    const userId = req.user?.sub;

    if (
      ![WorkflowDecision.APPROVED, WorkflowDecision.REJECTED, WorkflowDecision.CANCELLED].includes(
        body.decision,
      )
    ) {
      return ApiResponseDto.error('Invalid decision. Must be approved, rejected, or cancelled');
    }

    const { canAct } = await this.workflowService.canUserAct(requestId, userId);

    if (!canAct) {
      return ApiResponseDto.error('You are not authorized to act on this request');
    }

    const instance = await this.workflowService.performAction({
      requestId,
      actorId: userId,
      decision: body.decision,
      remarks: body.remarks,
    });

    return ApiResponseDto.success(
      this.mapInstanceToResponse(instance),
      `Request ${body.decision} successfully`,
    );
  }

  // ============================================================
  // WORKFLOW DEFINITIONS (ADMIN)
  // ============================================================

  @Get('definitions')
  @ApiOperation({
    summary: 'Get all workflow definitions',
    description:
      'Returns workflow definitions. Use ?moduleId= to filter by module. Only one per module is active.',
  })
  @ApiResponse({ status: 200, description: 'List of workflow definitions' })
  async getDefinitions(
    @Request() req: IAuthenticatedRequest,
    @Query() query: DefinitionsQueryDtoV2,
  ): Promise<ApiResponseDto<WorkflowDefinitionListResponseDtoV2>> {
    const definitions = await this.workflowService.getAllDefinitions(
      req.user?.organizationId ?? undefined,
      query.moduleId,
    );

    const moduleIds = definitions
      .map((d) => d.moduleId)
      .filter((id): id is NonNullable<typeof id> => id != null);
    const permissionCodeMap = await this.workflowService.getPermissionCodeByModuleIds(moduleIds);

    const mapped = definitions.map((def) => {
      const docDef = def as WorkflowDefinitionDocumentV2;
      const moduleIdStr = def.moduleId?.toString() ?? '';
      const permissionCode = permissionCodeMap.get(moduleIdStr) ?? '';
      return {
        id: docDef._id?.toString() ?? '',
        name: def.name ?? '',
        description: def.description,
        moduleId: moduleIdStr,
        permissionCode,
        isActive: def.isActive ?? false,
        canAdminApproveMidFlow: def.canAdminApproveMidFlow ?? false,
        steps: def.steps.map((step) => ({
          groupId: step.groupId?.toString() ?? '',
          sequence: step.sequence,
          canBeSkipped: step.canBeSkipped ?? false,
        })),
        createdAt: docDef.createdAt,
        updatedAt: docDef.updatedAt,
      };
    });

    const active = mapped.filter((w) => w.isActive).length;
    const inactive = mapped.length - active;

    return ApiResponseDto.success(
      {
        definitions: mapped,
        stats: {
          total_workflows: mapped.length,
          active,
          inactive,
        },
      },
      `Found ${mapped.length} definitions`,
    );
  }

  @Post('definitions')
  @ApiOperation({
    summary: 'Create workflow definition',
    description: 'Create a new workflow definition (admin only)',
  })
  @ApiResponse({ status: 201, description: 'Definition created' })
  async createDefinition(
    @Request() req: IAuthenticatedRequest,
    @Body() body: CreateWorkflowDefinitionDtoV2,
  ): Promise<ApiResponseDto<WorkflowDefinitionResponseDtoV2>> {
    if (!req.user?.organizationId) {
      return ApiResponseDto.error('organizationId is required in the user context.');
    }
    const definition = await this.workflowService.createDefinition({
      name: body.name,
      description: body.description,
      permissionCode: body.permissionCode,
      organizationId: req.user.organizationId,
      isActive: body.isActive,
      canAdminApproveMidFlow: body.canAdminApproveMidFlow,
      steps: body.steps,
    });

    const docDef = definition as WorkflowDefinitionDocumentV2;
    const moduleIdStr = definition.moduleId?.toString() ?? '';
    const permissionCodeMap =
      definition.moduleId != null
        ? await this.workflowService.getPermissionCodeByModuleIds([definition.moduleId])
        : new Map<string, string>();
    const permissionCode = permissionCodeMap.get(moduleIdStr) ?? '';

    return ApiResponseDto.success(
      {
        id: docDef._id?.toString() ?? '',
        name: definition.name ?? '',
        description: definition.description,
        moduleId: moduleIdStr,
        permissionCode,
        isActive: definition.isActive ?? false,
        canAdminApproveMidFlow: definition.canAdminApproveMidFlow ?? false,
        steps: definition.steps.map((step) => ({
          groupId: step.groupId?.toString() ?? '',
          sequence: step.sequence,
          canBeSkipped: step.canBeSkipped ?? false,
        })),
        createdAt: docDef.createdAt,
        updatedAt: docDef.updatedAt,
      },
      'Definition created',
    );
  }

  @Put('definitions/:id')
  @ApiOperation({
    summary: 'Update workflow definition',
    description: 'Update an existing workflow definition (admin only)',
  })
  @ApiParam({ name: 'id', description: 'Definition ID' })
  @ApiResponse({ status: 200, description: 'Definition updated' })
  async updateDefinition(
    @Request() req: IAuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: UpdateWorkflowDefinitionDtoV2,
  ): Promise<ApiResponseDto<WorkflowDefinitionResponseDtoV2 | null>> {
    const definition = await this.workflowService.updateDefinition(
      id,
      body,
      req.user?.organizationId ?? undefined,
    );

    if (!definition) {
      return ApiResponseDto.error('Definition not found');
    }

    const docDef = definition as WorkflowDefinitionDocumentV2;
    const moduleIdStr = definition.moduleId?.toString() ?? '';
    const permissionCodeMap =
      definition.moduleId != null
        ? await this.workflowService.getPermissionCodeByModuleIds([definition.moduleId])
        : new Map<string, string>();
    const permissionCode = permissionCodeMap.get(moduleIdStr) ?? '';

    return ApiResponseDto.success(
      {
        id: docDef._id?.toString() ?? '',
        name: definition.name ?? '',
        description: definition.description,
        moduleId: moduleIdStr,
        permissionCode,
        isActive: definition.isActive ?? false,
        canAdminApproveMidFlow: definition.canAdminApproveMidFlow ?? false,
        steps: definition.steps.map((step) => ({
          groupId: step.groupId?.toString() ?? '',
          sequence: step.sequence,
          canBeSkipped: step.canBeSkipped ?? false,
        })),
        createdAt: docDef.createdAt,
        updatedAt: docDef.updatedAt,
      },
      'Definition updated',
    );
  }

  @Delete('definitions/:id')
  @ApiOperation({
    summary: 'Delete workflow definition (soft delete)',
    description:
      'Soft deletes a workflow definition. Fails if any approval requests are in progress.',
  })
  @ApiParam({ name: 'id', description: 'Definition ID' })
  @ApiResponse({ status: 200, description: 'Definition soft deleted' })
  @ApiResponse({
    status: 400,
    description: 'Cannot delete - approval requests in progress',
  })
  @ApiResponse({ status: 404, description: 'Definition not found' })
  async deleteDefinition(
    @Request() req: IAuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<ApiResponseDto<WorkflowDefinitionResponseDtoV2 | null>> {
    if (!req.user?.organizationId) {
      return ApiResponseDto.error('organizationId is required in the user context.');
    }

    const definition = await this.workflowService.deleteDefinition(id, req.user.organizationId);

    if (!definition) {
      return ApiResponseDto.error('Definition not found');
    }

    const docDef = definition as WorkflowDefinitionDocumentV2;
    const moduleIdStr = definition.moduleId?.toString() ?? '';
    const permissionCodeMap =
      definition.moduleId != null
        ? await this.workflowService.getPermissionCodeByModuleIds([definition.moduleId])
        : new Map<string, string>();
    const permissionCode = permissionCodeMap.get(moduleIdStr) ?? '';

    return ApiResponseDto.success(
      {
        id: docDef._id?.toString() ?? '',
        name: definition.name ?? '',
        description: definition.description,
        moduleId: moduleIdStr,
        permissionCode,
        isActive: definition.isActive ?? false,
        canAdminApproveMidFlow: definition.canAdminApproveMidFlow ?? false,
        steps: definition.steps.map((step) => ({
          groupId: step.groupId?.toString() ?? '',
          sequence: step.sequence,
          canBeSkipped: step.canBeSkipped ?? false,
        })),
        createdAt: docDef.createdAt,
        updatedAt: docDef.updatedAt,
      },
      'Workflow definition deleted successfully',
    );
  }

  // ============================================================
  // MAPPING HELPERS
  // ============================================================

  private mapInstanceToResponse(
    instance: ApprovalInstanceDocumentV2,
  ): ApprovalInstanceResponseDtoV2 {
    return {
      id: instance._id?.toString() ?? '',
      moduleId: instance.moduleId?.toString() ?? '',
      requestId: instance.requestId?.toString() ?? '',
      requesterId: instance.requesterId?.toString() ?? '',
      steps: instance.steps.map((step: ApprovalStepV2) => ({
        sequence: step.sequence,
        ...(step.groupId != null ? { groupId: step.groupId.toString() } : {}),
        groupName: step.groupName,
        actorId: step.actorId?.toString(),
        actorName: step.actorName,
        decision: step.decision,
        canBeSkipped: step.canBeSkipped ?? false,
        decidedAt: step.decidedAt,
        remarks: step.remarks,
      })),
      status: instance.status,
      statusLabel: instance.statusLabel,
      currentSequence: instance.currentSequence,
      currentActorIds: (instance.currentActorIds ?? []).map((id) => id.toString()),
      canAdminApproveMidFlow: instance.canAdminApproveMidFlow ?? false,
      isCompleted: instance.isCompleted,
      isRejected: instance.isRejected,
      completedAt: instance.completedAt,
      metadata: instance.metadata,
      createdAt: instance.createdAt,
      updatedAt: instance.updatedAt,
    };
  }
}
