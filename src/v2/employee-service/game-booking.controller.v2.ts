import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IAuthenticatedRequest, JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { GameBookingServiceV2 } from './game-booking.service.v2';
import { WorkflowDecision } from '../common/constants';
import {
  CreateGameBookingDtoV2,
  FilterGameBookingDtoV2,
  GameBookingListItemDtoV2,
  GameBookingListResponseDtoV2,
  MyBookingsResponseDtoV2,
} from './dto';

@ApiTags('Game Booking V2')
@Controller('v2/game-booking')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
export class GameBookingControllerV2 {
  constructor(private readonly gameBookingService: GameBookingServiceV2) {}

  // ============================================================
  // BOOKINGS
  // ============================================================

  @Post()
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_MANAGE,
    PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE,
  )
  @ApiOperation({
    summary: 'Create a game booking',
    description:
      'Create a booking for a recreational facility. Creator is auto-added as participant.',
  })
  @ApiResponse({ status: 201, description: 'Booking created' })
  @ApiResponse({ status: 400, description: 'Conflict or invalid data' })
  createBooking(
    @Body() dto: CreateGameBookingDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<GameBookingListItemDtoV2> {
    return this.gameBookingService.createBooking(dto, req.user);
  }

  @Get()
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE,
  )
  @ApiOperation({ summary: 'List bookings with filters (admin)' })
  @ApiResponse({
    status: 200,
    description: 'Paginated list of bookings',
    type: GameBookingListResponseDtoV2,
  })
  findAll(
    @Query() filterDto: FilterGameBookingDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<GameBookingListResponseDtoV2> {
    return this.gameBookingService.findAllBookings(filterDto, req.user?.organizationId);
  }

  @Get('my-bookings')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
  )
  @ApiOperation({ summary: 'Get my bookings (created + participating)' })
  @ApiResponse({
    status: 200,
    description: 'My bookings',
    type: MyBookingsResponseDtoV2,
  })
  findMyBookings(@Req() req: IAuthenticatedRequest): Promise<MyBookingsResponseDtoV2> {
    return this.gameBookingService.findMyBookings(req.user.sub, req.user?.organizationId);
  }

  @Get(':id')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_VIEW,
  )
  @ApiOperation({ summary: 'Get booking by ID' })
  @ApiParam({ name: 'id', description: 'Booking ID' })
  @ApiResponse({ status: 200, description: 'Booking details' })
  @ApiResponse({ status: 404, description: 'Not found' })
  findOne(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<GameBookingListItemDtoV2> {
    return this.gameBookingService.findBookingById(id, req.user?.organizationId);
  }

  @Patch(':id/action')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE)
  @ApiOperation({ summary: 'Approve or reject a booking (workflow action)' })
  @ApiParam({ name: 'id', description: 'Booking ID' })
  @ApiResponse({ status: 200, description: 'Action performed' })
  @ApiResponse({ status: 400, description: 'Invalid action' })
  performAction(
    @Param('id') id: string,
    @Body() body: { decision: WorkflowDecision; remarks?: string },
    @Req() req: IAuthenticatedRequest,
  ): Promise<GameBookingListItemDtoV2> {
    return this.gameBookingService.performAction(id, body.decision, req.user, body.remarks);
  }

  @Patch(':id/cancel')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_MANAGE,
    PermissionCodeV2.EMPLOYEE_SERVICE_MANAGE,
  )
  @ApiOperation({ summary: 'Cancel a booking' })
  @ApiParam({ name: 'id', description: 'Booking ID' })
  @ApiResponse({ status: 200, description: 'Booking cancelled' })
  cancel(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<GameBookingListItemDtoV2> {
    return this.gameBookingService.cancelBooking(id, req.user);
  }

  @Get(':id/can-act')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_SERVICE_VIEW,
    PermissionCodeV2.EMPLOYEE_SELF_SERVICE_VIEW,
  )
  @ApiOperation({ summary: 'Check if current user can act on this booking' })
  @ApiParam({ name: 'id', description: 'Booking ID' })
  @ApiResponse({ status: 200, description: 'Can act result' })
  canAct(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ canAct: boolean; groupName: string | null }> {
    return this.gameBookingService.canUserAct(id, req.user.sub);
  }
}
