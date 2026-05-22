import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SchedulerService } from './scheduler.service';
import { TestCreditLeavesDto } from './dto/test-credit-leaves.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../common/enum/user-role.enum';

@ApiTags('scheduler')
@Controller('scheduler')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class SchedulerController {
  constructor(private readonly schedulerService: SchedulerService) {}

  @Post('test/credit-leaves')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Test endpoint to manually trigger leave credits for specific users',
    description: 
      'This endpoint allows admins to manually trigger the leave credit functionality for specific users, ' +
      'regardless of the scheduled cron time. This is useful for testing the leave credit logic. ' +
      'The endpoint will credit earned leaves based on the current month and previous month LWP history.'
  })
  @ApiResponse({
    status: 200,
    description: 'Leave credits processed successfully',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Leave credits processed successfully' },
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
                  userId: { type: 'string', example: '507f1f77bcf86cd799439011' },
                  username: { type: 'string', example: 'john.doe' },
                  credit: { type: 'number', example: 2 },
                  reason: { type: 'string', example: 'Credited 2 earned leaves' }
                }
              }
            }
          }
        }
      }
    }
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async testCreditLeaves(@Body() dto: TestCreditLeavesDto) {
    const results = await this.schedulerService.creditLeavesForSpecificUsers(dto.userIds);
    
    return {
      message: 'Leave credits processed successfully',
      results
    };
  }
}

