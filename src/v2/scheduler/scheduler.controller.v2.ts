import { Body, Controller, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuardV2 } from '../common';
import { SchedulerServiceV2 } from './scheduler.service.v2';
import { TestCreditLeavesDto } from './dto';

@ApiTags('Scheduler V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2)
@Controller('v2/scheduler')
export class SchedulerControllerV2 {
  constructor(private readonly schedulerService: SchedulerServiceV2) {}

  @Post('test/credit-leaves')
  @ApiOperation({
    summary: 'Test endpoint to manually trigger leave credits for specific users',
    description:
      'This endpoint allows admins to manually trigger the leave credit functionality for specific users, ' +
      'regardless of the scheduled cron time. This is useful for testing the leave credit logic.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave credits processed successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Leave credits processed successfully',
        },
        results: {
          type: 'object',
          properties: {
            processed: { type: 'number', example: 5 },
            credited: { type: 'number', example: 3 },
            skipped: { type: 'number', example: 2 },
            details: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  userId: {
                    type: 'string',
                    example: '507f1f77bcf86cd799439011',
                  },
                  username: { type: 'string', example: 'john.doe' },
                  credit: { type: 'number', example: 2 },
                  reason: {
                    type: 'string',
                    example: 'Credited 2 earned leaves',
                  },
                },
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Unauthorized' })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Forbidden - Insufficient Permissions',
  })
  async testCreditLeaves(@Body() dto: TestCreditLeavesDto) {
    const results = await this.schedulerService.creditLeavesForSpecificUsers(dto.userIds);
    return {
      message: 'Leave credits processed successfully',
      results,
    };
  }
}
