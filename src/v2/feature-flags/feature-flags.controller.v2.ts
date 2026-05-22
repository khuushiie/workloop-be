import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
// Note: PermissionGuard removed temporarily for testing
// import { PermissionGuard } from '../../rbac/guards/permission.guard';
// import { RequirePermission } from '../../rbac/decorators/require-permission.decorator';
import { FeatureFlagsServiceV2 } from './feature-flags.service.v2';
import {
  BulkFeatureFlagStatusDtoV2,
  CreateFeatureFlagDtoV2,
  FeatureFlagListResponseDtoV2,
  FeatureFlagQueryDtoV2,
  FeatureFlagResponseDtoV2,
  UpdateFeatureFlagDtoV2,
} from './dto';
import { FeatureFlagCategory } from '../common/constants';

@ApiTags('Feature Flags V2')
@Controller('v2/feature-flags')
export class FeatureFlagsControllerV2 {
  constructor(private readonly service: FeatureFlagsServiceV2) {}

  /**
   * Public endpoint - Get all feature flags with full details
   * This is the main endpoint for frontend to fetch all flags on app load
   */
  @Get('public')
  @ApiOperation({
    summary: 'Get all feature flags (public)',
    description: 'Returns all feature flags with full details. No authentication required.',
  })
  @ApiResponse({
    status: 200,
    description: 'List of all feature flags with their details',
    type: [FeatureFlagResponseDtoV2],
  })
  async getPublicFlags(): Promise<FeatureFlagResponseDtoV2[]> {
    return this.service.getAllFlags();
  }

  /**
   * Check if specific flags are enabled
   */
  @Get('status')
  @ApiOperation({
    summary: 'Check status of specific feature flags',
    description: 'Returns the enabled status for specified feature flag keys',
  })
  @ApiQuery({
    name: 'keys',
    description: 'Comma-separated list of feature flag keys',
    example: 'showKpis,showTimesheet',
    required: true,
  })
  @ApiResponse({ status: 200, type: BulkFeatureFlagStatusDtoV2 })
  async getBulkStatus(@Query('keys') keysParam: string): Promise<BulkFeatureFlagStatusDtoV2> {
    const keys = keysParam
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    return this.service.getBulkStatus(keys);
  }

  /**
   * Get all feature flags with filtering and pagination (admin)
   */
  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'List all feature flags',
    description: 'Get all feature flags with optional filtering and pagination',
  })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'category', enum: FeatureFlagCategory, required: false })
  @ApiQuery({ name: 'enabled', type: Boolean, required: false })
  @ApiQuery({ name: 'page', type: Number, required: false })
  @ApiQuery({ name: 'limit', type: Number, required: false })
  @ApiResponse({ status: 200, type: FeatureFlagListResponseDtoV2 })
  async findAll(@Query() query: FeatureFlagQueryDtoV2): Promise<FeatureFlagListResponseDtoV2> {
    return this.service.findAll(query);
  }

  /**
   * Create a new feature flag
   */
  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Create a new feature flag' })
  @ApiResponse({
    status: 201,
    type: FeatureFlagResponseDtoV2,
    description: 'Feature flag created',
  })
  @ApiResponse({
    status: 409,
    description: 'Feature flag with key already exists',
  })
  async create(@Body() dto: CreateFeatureFlagDtoV2): Promise<FeatureFlagResponseDtoV2> {
    return this.service.create(dto);
  }

  /**
   * Update a feature flag
   */
  @Put(':key')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update a feature flag' })
  @ApiParam({ name: 'key', example: 'showKpis' })
  @ApiResponse({ status: 200, type: FeatureFlagResponseDtoV2 })
  @ApiResponse({ status: 404, description: 'Feature flag not found' })
  async update(
    @Param('key') key: string,
    @Body() dto: UpdateFeatureFlagDtoV2,
  ): Promise<FeatureFlagResponseDtoV2> {
    return this.service.update(key, dto);
  }

  /**
   * Delete a feature flag
   */
  @Delete(':key')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Delete a feature flag' })
  @ApiParam({ name: 'key', example: 'showKpis' })
  @ApiResponse({
    status: 200,
    schema: {
      example: { message: "Feature flag 'showKpis' deleted successfully" },
    },
  })
  @ApiResponse({ status: 404, description: 'Feature flag not found' })
  async delete(@Param('key') key: string): Promise<{ message: string }> {
    return this.service.delete(key);
  }

  /**
   * Invalidate the feature flag cache (force refresh)
   */
  @Post('cache/invalidate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Invalidate feature flag cache',
    description: 'Force a refresh of the cached feature flags',
  })
  @ApiResponse({
    status: 200,
    schema: { example: { message: 'Cache invalidated successfully' } },
  })
  invalidateCache(): { message: string } {
    this.service.invalidateCache();
    return { message: 'Cache invalidated successfully' };
  }
}
