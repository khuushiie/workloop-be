import {
  Body,
  Controller,
  Get,
  Header,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiResponse as ApiResponseShape } from '../../common/interfaces/api-response.interface';
import { ResponseService } from '../../common/services/response.service';
import { AuthenticatedRequest, IAuthenticatedRequest } from '../common/interfaces';
import { JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';
import { LeaveServiceV2 } from './leave.service.v2';
import { LeaveTransactionType } from './schemas/leave-transaction.schema.v2';
import {
  CancelLeaveRequestDtoV2,
  CreateLeaveRequestDtoV2,
  CreditLeaveDtoV2,
  DebitLeaveDtoV2,
  LeaveActionDtoV2,
  LeaveBalanceQueryDtoV2,
  LeaveBalanceReportQueryDtoV2,
  LeaveBalanceReportResponseDtoV2,
  LeaveBalanceSummaryResponseDtoV2,
  LeaveQueryDtoV2,
  LeaveRequestListResponseDtoV2,
  LeaveRequestResponseDtoV2,
  LeaveTransactionDtoV2,
} from './dto';

@ApiTags('Leave V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@Controller('v2/leave')
export class LeaveControllerV2 {
  constructor(
    private readonly leaveService: LeaveServiceV2,
    private readonly responseService: ResponseService,
  ) {}

  @Post()
  @RequirePermissionV2(PermissionCodeV2.APPLY_LEAVE_MANAGE)
  @ApiOperation({
    summary: 'Create a new leave request',
    description: `
      Creates a new leave request for the authenticated user.
      If workflow is enabled, initializes the approval workflow.
      If workflow is disabled, sets status to pending_admin.
    `,
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Leave request created successfully',
    type: LeaveRequestResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Leave request overlaps',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed',
  })
  async createLeaveRequest(
    @Body() dto: CreateLeaveRequestDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseShape<LeaveRequestResponseDtoV2>> {
    const data = await this.leaveService.createLeaveRequest(dto, req.user);
    return this.responseService.created(data, 'Leave requested successfully');
  }

  @Get()
  @RequirePermissionV2(PermissionCodeV2.LEAVE_REQUESTS_VIEW)
  @ApiOperation({
    summary: 'Get leave requests',
    description: `
      Returns leave requests based on filters and user role.
      - Admin/SuperAdmin: Can see all leave requests
      - Manager: Can see only their reportees' requests (functional or reporting managers), NOT their own
      - Employee: Can see only their reportees' requests, NOT their own
      
      Search: Use the 'search' parameter to search by user name (firstName, lastName, or full name).
      Search results are filtered to only include users within the logged-in user's jurisdiction.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave requests retrieved successfully',
    type: LeaveRequestListResponseDtoV2,
  })
  async getLeaveRequests(
    @Query() query: LeaveQueryDtoV2,
    @Req() req: AuthenticatedRequest,
  ): Promise<LeaveRequestListResponseDtoV2> {
    return this.leaveService.getLeaveRequests(query, req.user);
  }

  @Get('my-leave')
  @RequirePermissionV2(PermissionCodeV2.APPLY_LEAVE_VIEW)
  @ApiOperation({
    summary: 'Get my leave requests',
    description: `
      Returns all leave requests for the authenticated user (own leaves only).
      Users can only view their own leave requests, not anyone else's.
    `,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (default: 1)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Items per page (default: 10)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'My leave requests retrieved successfully',
    type: LeaveRequestListResponseDtoV2,
  })
  async getMyLeaves(
    @Req() req: IAuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<LeaveRequestListResponseDtoV2> {
    return this.leaveService.getMyLeaves(
      req.user,
      page ? parseInt(page, 10) : undefined,
      limit ? parseInt(limit, 10) : undefined,
    );
  }

  @Put(':id/action')
  @RequirePermissionV2(PermissionCodeV2.LEAVE_REQUESTS_MANAGE)
  @ApiOperation({
    summary: 'Perform action on leave request (approve/reject)',
    description: `
      Approves or rejects a leave request.
      If workflow is enabled, processes through the workflow.
      If workflow is disabled, only admin can approve/reject.
    `,
  })
  @ApiParam({ name: 'id', description: 'Leave request ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Action performed successfully',
    type: LeaveRequestResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Leave request not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Not authorized to act',
  })
  async performAction(
    @Param('id') id: string,
    @Body() dto: LeaveActionDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<LeaveRequestResponseDtoV2> {
    return this.leaveService.performAction(id, dto, req.user);
  }

  @Put('pullback/:id')
  @RequirePermissionV2(PermissionCodeV2.APPLY_LEAVE_VIEW)
  @ApiOperation({
    summary: 'Pullback a leave request',
    description: `
      Pulls back a pending leave request.
      - Only the requester (owner) can pullback their own leave requests
      - Pullback can only be done until the leave end date (not after)
      - Pullback can only be done if the request is not approved yet (still pending)
      - After pullback, the leave balance is automatically credited back if it was deducted
    `,
  })
  @ApiParam({ name: 'id', description: 'Leave request ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave request pulled back successfully',
    type: LeaveRequestResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Leave request not found',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Only the requester can pullback their own leave',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot pullback: request is approved or pullback date has passed',
  })
  async pullbackLeaveRequest(
    @Param('id') id: string,
    @Body() dto: CancelLeaveRequestDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<LeaveRequestResponseDtoV2> {
    return this.leaveService.pullbackLeaveRequest(id, dto.reason, req.user);
  }

  @Get('balance/me')
  @ApiOperation({
    summary: 'Get my leave balance',
    description: 'Returns leave balance for the authenticated user',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave balance retrieved successfully',
    type: LeaveBalanceSummaryResponseDtoV2,
  })
  async getMyLeaveBalance(
    @Query() query: LeaveBalanceQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<LeaveBalanceSummaryResponseDtoV2> {
    return this.leaveService.getLeaveBalance(req.user.sub, query, req.user);
  }

  @Get('balance/:userId')
  @RequirePermissionV2(PermissionCodeV2.LEAVE_BALANCES_VIEW)
  @ApiOperation({
    summary: 'Get leave balance for a user',
    description: `
      Returns leave balance for a specific user.
      - Admin: Can view any user's balance
      - Manager: Can view their reportees' balance
      - Employee: Can only view their own balance
    `,
  })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave balance retrieved successfully',
    type: LeaveBalanceSummaryResponseDtoV2,
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Access denied' })
  async getLeaveBalance(
    @Param('userId') userId: string,
    @Query() query: LeaveBalanceQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<LeaveBalanceSummaryResponseDtoV2> {
    return this.leaveService.getLeaveBalance(userId, query, req.user);
  }

  @Get('balance-report')
  @RequirePermissionV2(PermissionCodeV2.REPORTS_LEAVE_BALANCE_VIEW)
  @ApiOperation({
    summary: 'Get leave balance report (paginated)',
    description: `
      Returns paginated leave balance report for all active employees only.
      Data: fullName, employeeId, workEmail, departmentName, leaveBalances (label from master config + value, 0 if none),
      pendingRequests count, totalBalance (sum of available after subtracting applied/approved).
      Admin only.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave balance report retrieved successfully',
    type: LeaveBalanceReportResponseDtoV2,
  })
  async getLeaveBalanceReport(
    @Query() query: LeaveBalanceReportQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<LeaveBalanceReportResponseDtoV2> {
    return this.leaveService.getLeaveBalanceReport(query, req.user);
  }

  @Get('balance-report/download')
  @RequirePermissionV2(PermissionCodeV2.REPORTS_LEAVE_BALANCE_VIEW)
  @Header('Content-Type', 'text/csv')
  @ApiOperation({
    summary: 'Download leave balance report as CSV',
    description: `
      Returns leave balance report for all active employees as CSV (no pagination).
      Same data as balance-report. Export limited to 10,000 rows. Admin only.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'CSV file',
    content: { 'text/csv': {} },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Admin access required',
  })
  async getLeaveBalanceReportDownload(
    @Req() req: IAuthenticatedRequest,
    @Query('year') yearStr?: string,
    @Query('search') search?: string,
    @Query('department') department?: string,
  ): Promise<StreamableFile> {
    const year = yearStr ? parseInt(yearStr, 10) : undefined;
    const csv = await this.leaveService.getLeaveBalanceReportCsv(
      { year, search, department },
      req.user,
    );
    const dateStr = new Date().toISOString().slice(0, 10);
    const buffer = Buffer.from(csv, 'utf-8');
    return new StreamableFile(buffer, {
      type: 'text/csv',
      disposition: `attachment; filename="leave-balance-report-${dateStr}.csv"`,
    });
  }

  @Post('credit')
  @RequirePermissionV2(PermissionCodeV2.LEAVE_BALANCES_MANAGE)
  @ApiOperation({
    summary: 'Credit leave to one or more users (Admin only)',
    description:
      'Manually credit leave days to one or more users. Payload includes month and year for which the balance was credited. Admin only.',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Leave credited successfully',
    schema: {
      type: 'object',
      properties: {
        credited: { type: 'number', example: 0.5 },
        count: { type: 'number', example: 1 },
        results: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              userId: { type: 'string' },
              newBalance: { type: 'number' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Admin access required',
  })
  async creditLeave(
    @Body() dto: CreditLeaveDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{
    credited: number;
    count: number;
    results: { userId: string; newBalance: number }[];
  }> {
    return this.leaveService.creditLeave(dto, req.user);
  }

  @Post('transactions')
  @RequirePermissionV2(PermissionCodeV2.LEAVE_BALANCES_MANAGE)
  @ApiOperation({
    summary: 'Create leave transaction – credit or debit (Admin only)',
    description:
      'Single API for both credit and debit. Set transactionType to "credit" or "debit"; same schema/table used for both. Payload includes month and year for which the balance applies. Admin only.',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Leave transaction created successfully',
    schema: {
      type: 'object',
      properties: {
        transactionType: {
          type: 'string',
          enum: Object.values(LeaveTransactionType),
        },
        amount: { type: 'number', example: 0.5 },
        count: { type: 'number', example: 1 },
        results: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              userId: { type: 'string' },
              newBalance: { type: 'number' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Admin access required',
  })
  async createLeaveTransaction(
    @Body() dto: LeaveTransactionDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{
    transactionType: LeaveTransactionType;
    amount: number;
    count: number;
    results: { userId: string; newBalance: number }[];
  }> {
    return this.leaveService.createLeaveTransaction(dto, req.user);
  }

  // ============================================
  // LEAVE TRANSACTIONS ENDPOINTS
  // ============================================

  @Get('credits')
  @RequirePermissionV2(PermissionCodeV2.APPLY_LEAVE_VIEW, PermissionCodeV2.LEAVE_BALANCES_VIEW)
  @ApiOperation({
    summary: 'Get all leave transactions (credits and debits)',
    description: `
      Returns all leave transactions including both credits and debits with populated user and leave type data.
      - Admin: Can view all transactions or filter by user name
      - Employee: Can only view their own transactions

      Filter by user: use userName (full name from user profile: firstName/lastName, case-insensitive partial match).
      Response includes:
      - fullName: Full name of the user
      - leaveTypeName: Name of the leave type
      - type: 'credit' or 'debit'
      - days: Number of days
      - month: Month (1-12)
      - year: Year
      - createdAt: Timestamp when the transaction was created
      - createdBy: Name of the user who created the transaction
    `,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (default: 1)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Items per page (default: 10)',
  })
  @ApiQuery({
    name: 'userName',
    required: false,
    type: String,
    description:
      'Filter by user full name (firstName/lastName from user profile, case-insensitive partial match)',
  })
  @ApiQuery({
    name: 'leaveType',
    required: false,
    type: String,
    description: 'Filter by leave type',
  })
  @ApiQuery({
    name: 'year',
    required: false,
    type: Number,
    description: 'Filter by year',
  })
  @ApiQuery({
    name: 'month',
    required: false,
    type: Number,
    description: 'Filter by month (1-12)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave transactions retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', example: '507f1f77bcf86cd799439011' },
              type: {
                type: 'string',
                enum: ['credit', 'debit'],
                example: 'credit',
              },
              fullName: {
                type: 'string',
                example: 'John Doe',
                description: 'Full name of the user',
              },
              userName: {
                type: 'string',
                example: 'John Doe',
                description: 'Same as fullName (backward compat)',
              },
              leaveTypeName: { type: 'string', example: 'Casual Leave' },
              days: { type: 'number', example: 2 },
              month: { type: 'number', example: 1 },
              year: { type: 'number', example: 2025 },
              reason: { type: 'string', example: 'Monthly credit allocation' },
              createdAt: { type: 'string', format: 'date-time' },
              createdBy: {
                type: 'string',
                example: 'Admin User',
                nullable: true,
              },
            },
          },
        },
        total: { type: 'number', example: 100 },
        page: { type: 'number', example: 1 },
        limit: { type: 'number', example: 10 },
        totalPages: { type: 'number', example: 10 },
      },
    },
  })
  async getLeaveCredits(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('userName') userName?: string,
    @Query('leaveType') leaveType?: string,
    @Query('year') year?: string,
    @Query('month') month?: string,
  ): Promise<unknown> {
    return this.leaveService.getLeaveTransactions(
      req.user,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 10,
      {
        userName: userName?.trim() || undefined,
        leaveType,
        year: year ? parseInt(year, 10) : undefined,
        month: month ? parseInt(month, 10) : undefined,
      },
    );
  }

  @Get('debits')
  @RequirePermissionV2(PermissionCodeV2.APPLY_LEAVE_VIEW, PermissionCodeV2.LEAVE_BALANCES_VIEW)
  @ApiOperation({
    summary: 'Get leave debits',
    description: `
      Returns leave debit transactions.
      - Admin: Can view all debits or filter by userId
      - Employee: Can only view their own debits
    `,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (default: 1)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Items per page (default: 10)',
  })
  @ApiQuery({
    name: 'userId',
    required: false,
    type: String,
    description: 'Filter by user ID',
  })
  @ApiQuery({
    name: 'leaveType',
    required: false,
    type: String,
    description: 'Filter by leave type',
  })
  @ApiQuery({
    name: 'year',
    required: false,
    type: Number,
    description: 'Filter by year',
  })
  @ApiQuery({
    name: 'month',
    required: false,
    type: Number,
    description: 'Filter by month',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Leave debits retrieved successfully',
  })
  async getLeaveDebits(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('userId') userId?: string,
    @Query('leaveType') leaveType?: string,
    @Query('year') year?: string,
    @Query('month') month?: string,
    @Req() req?: IAuthenticatedRequest,
  ): Promise<unknown> {
    return this.leaveService.getLeaveDebits(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 10,
      {
        userId,
        leaveType,
        year: year ? parseInt(year, 10) : undefined,
        month: month ? parseInt(month, 10) : undefined,
      },
      req?.user,
    );
  }

  @Post('debits')
  @RequirePermissionV2(PermissionCodeV2.LEAVE_BALANCES_MANAGE)
  @ApiOperation({
    summary: 'Debit leave from one or more users (Admin only)',
    description:
      'Manually debit leave days from one or more users. Payload includes month and year for which the balance was debited. Admin only.',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Leave debited successfully',
    schema: {
      type: 'object',
      properties: {
        debited: { type: 'number', example: 0.5 },
        count: { type: 'number', example: 1 },
        results: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              userId: { type: 'string' },
              newBalance: { type: 'number' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Admin access required',
  })
  async debitLeave(
    @Body() dto: DebitLeaveDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{
    debited: number;
    count: number;
    results: { userId: string; newBalance: number }[];
  }> {
    return this.leaveService.createDebit(dto, req.user);
  }
}
