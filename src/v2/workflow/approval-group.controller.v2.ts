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
import {
  ApiResponseDto,
  createPaginatedResponse,
  GroupQueryDto,
  PaginatedResponseDto,
} from '../common/dto';
import { ApprovalGroupServiceV2 } from './approval-group.service.v2';
import {
  ApprovalGroupResponseDtoV2,
  CreateApprovalGroupDtoV2,
  UpdateApprovalGroupDtoV2,
} from './dto/approval-group.dto.v2';

@ApiTags('Workflow V2 - Approval Groups')
@Controller('v2/workflow/groups')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('access-token')
export class ApprovalGroupControllerV2 {
  constructor(private readonly approvalGroupService: ApprovalGroupServiceV2) {}

  @Post()
  @ApiOperation({
    summary: 'Create approval group',
    description: 'Create a new approval group with members',
  })
  @ApiResponse({ status: 201, description: 'Group created' })
  async create(
    @Request() req: IAuthenticatedRequest,
    @Body() dto: CreateApprovalGroupDtoV2,
  ): Promise<ApiResponseDto<ApprovalGroupResponseDtoV2>> {
    if (!req.user?.organizationId) {
      return ApiResponseDto.error('organizationId is required in the user context.');
    }
    const group = await this.approvalGroupService.create(dto, req.user.organizationId);
    return ApiResponseDto.success(group, 'Approval group created');
  }

  @Get()
  @ApiOperation({
    summary: 'Get all approval groups',
    description: 'Returns all approval groups for the organization',
  })
  @ApiResponse({ status: 200, description: 'List of groups' })
  async findAll(
    @Request() req: IAuthenticatedRequest,
    @Query() query: GroupQueryDto,
  ): Promise<PaginatedResponseDto<ApprovalGroupResponseDtoV2>> {
    const { items, total } = await this.approvalGroupService.findAll(
      req.user?.organizationId ?? undefined,
      query,
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    return createPaginatedResponse(items, total, page, limit, `Found ${total} approval groups`);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Get approval groups stats',
    description: 'Returns count of total, active and inactive groups',
  })
  @ApiResponse({ status: 200, description: 'Approval Group Stats' })
  async getStats(
    @Request() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<{ total: number; active: number; inactive: number }>> {
    const stats = await this.approvalGroupService.getStats(req.user?.organizationId ?? undefined);
    return ApiResponseDto.success(stats, 'Stats retrieved');
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get approval group by ID',
    description: 'Returns a single approval group',
  })
  @ApiParam({ name: 'id', description: 'Group ID' })
  @ApiResponse({ status: 200, description: 'Group details' })
  async findById(
    @Request() req: IAuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<ApiResponseDto<ApprovalGroupResponseDtoV2>> {
    const group = await this.approvalGroupService.findById(
      id,
      req.user?.organizationId ?? undefined,
    );
    return ApiResponseDto.success(group, 'Approval group retrieved');
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Update approval group',
    description: 'Update an existing approval group',
  })
  @ApiParam({ name: 'id', description: 'Group ID' })
  @ApiResponse({ status: 200, description: 'Group updated' })
  async update(
    @Request() req: IAuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateApprovalGroupDtoV2,
  ): Promise<ApiResponseDto<ApprovalGroupResponseDtoV2>> {
    const group = await this.approvalGroupService.update(
      id,
      dto,
      req.user?.organizationId ?? undefined,
    );
    return ApiResponseDto.success(group, 'Approval group updated');
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete approval group',
    description: 'Delete an approval group',
  })
  @ApiParam({ name: 'id', description: 'Group ID' })
  @ApiResponse({ status: 200, description: 'Group deleted' })
  async delete(
    @Request() req: IAuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<ApiResponseDto<null>> {
    await this.approvalGroupService.delete(id, req.user?.organizationId ?? undefined);
    return ApiResponseDto.success(null, 'Approval group deleted');
  }
}
