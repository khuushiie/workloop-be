import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PaginatedData, UsersServiceV2 } from './users.service.v2';
import {
  ActiveUsersStatusResponseDtoV2,
  CelebrationsQueryDtoV2,
  CelebrationsResponseDtoV2,
  CreateUserDtoV2,
  CurrentUserMeDtoV2,
  DashboardQueryDtoV2,
  DashboardStatsDtoV2,
  EmpStatsDtoV2,
  SendWishDtoV2,
  UpdateUserDtoV2,
  UserDashboardStatsDtoV2,
  UserDetailDtoV2,
  UserFilterItemDtoV2,
  UserListItemDtoV2,
  UserQueryDtoV2,
  UserStatsDtoV2,
} from './dto';
import { CreateUserResult } from './users.repository.v2';
import { ApiResponseDto } from '../common/dto';
import { AuthenticatedRequest, IAuthenticatedRequest } from '../common/interfaces';
import { JwtAuthGuardV2, PermissionCodeV2 } from '../common';
import { PermissionGuardV2 } from '../rbac/guards/permission.guard.v2';
import { RequirePermissionV2 } from '../rbac/decorators/require-permission.decorator.v2';

@ApiTags('Users V2')
@Controller('v2/users')
@UseGuards(JwtAuthGuardV2, PermissionGuardV2)
@ApiBearerAuth('access-token')
export class UsersControllerV2 {
  constructor(private readonly usersService: UsersServiceV2) {}

  @Post()
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE)
  @ApiOperation({
    summary: 'Create a new user with all related data',
    description: `Creates a user along with profile, address, emergency contact, bank details, 
    employment info, education, and previous employments in a single atomic transaction. 
    If any operation fails, all changes are rolled back.

    Request body includes:
    - role: string (UserRole enum: SuperAdmin | Admin | HR | Employee | Manager)
    - roleId: MongoDB ObjectId (optional; ref to roles_v2)
    - organizationId: MongoDB ObjectId (optional; ref to organizations_v2; SuperAdmin can override; otherwise from auth context)`,
  })
  @ApiBody({ type: CreateUserDtoV2 })
  @ApiResponse({
    status: 201,
    description: 'User created successfully',
    type: ApiResponseDto<CreateUserResult>,
  })
  @ApiResponse({ status: 400, description: 'Bad Request - Validation error' })
  @ApiResponse({
    status: 409,
    description: 'Conflict - Email or Employee ID already exists',
  })
  async createUser(
    @Body() createUserDto: CreateUserDtoV2,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiResponseDto<CreateUserResult>> {
    return this.usersService.createUser(createUserDto, req.user?.organizationId ?? null);
  }

  @Post('wish')
  @ApiOperation({
    summary: 'Send a birthday or work anniversary wish email to an employee',
    description: 'Sends a personalized wish email with a custom message to the target employee.',
  })
  @ApiBody({ type: SendWishDtoV2 })
  @ApiResponse({ status: 201, description: 'Wish sent successfully' })
  @ApiResponse({ status: 400, description: 'Bad Request - Validation error' })
  async sendWish(
    @Body() dto: SendWishDtoV2,
    @Req() req: AuthenticatedRequest,
  ): Promise<ApiResponseDto<null>> {
    const senderUserId = req.user?.sub;
    return this.usersService.sendWishEmail(dto.targetUserId, senderUserId, dto.type, dto.message);
  }

  @Get('filter')
  @ApiOperation({
    summary: 'Get users with only id and full name for filter/dropdown purposes',
    description: `Returns minimal user data (id and fullName) for users.
    No pagination - returns all matching users.
    Ideal for dropdowns, selects, and filter components that only need basic user info.
    
    **Access Control:**
    - Admin/Super Admin: Can see all users by default, or only reportees if reporteesOnly=true
    - Other roles: Can only see their direct reportees (functional + reporting)`,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
    type: Boolean,
    description: 'If true, includes inactive users. Default: false (only active users)',
  })
  @ApiQuery({
    name: 'reporteesOnly',
    required: false,
    type: Boolean,
    description:
      'If true, returns only direct reportees. Default: false for admins, always true for non-admins',
  })
  @ApiQuery({
    name: 'organizationId',
    required: false,
    type: String,
    description:
      'Filter users by organization. SuperAdmin can pass any org ID; non-SuperAdmin users are always scoped to their own org.',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns list of users with id and full name',
    type: [UserFilterItemDtoV2],
  })
  async getUsersForFilter(
    @Req() req: IAuthenticatedRequest,
    @Query('includeInactive') includeInactive?: string,
    @Query('reporteesOnly') reporteesOnly?: string,
    @Query('organizationId') organizationId?: string,
  ): Promise<UserFilterItemDtoV2[]> {
    const includeInactiveFlag = includeInactive === 'true';
    const reporteesOnlyFlag = reporteesOnly === 'true';
    return this.usersService.getUsersForFilter(
      includeInactiveFlag,
      reporteesOnlyFlag,
      req.user,
      organizationId,
    );
  }

  @Get('filter/all')
  @ApiOperation({
    summary: 'Get all active users in the organization (id + fullName)',
    description:
      "Returns all active users in the caller's organization. No reportee scoping. Used for participant pickers like game booking.",
  })
  @ApiResponse({
    status: 200,
    description: 'Returns list of all org users with id, empCode and fullName',
    type: [UserFilterItemDtoV2],
  })
  async getAllOrgUsersForFilter(@Req() req: IAuthenticatedRequest): Promise<UserFilterItemDtoV2[]> {
    return this.usersService.getAllOrgUsersForFilter(req.user);
  }

  @Get()
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_VIEW)
  @ApiOperation({
    summary: 'Get all users with pagination and filters',
    description: `Returns comprehensive user data including:
    - Full name, Employee ID, Email
    - Department and Designation names
    - Joining Date
    - Aadhaar and PAN numbers
    - Bank Details
    - Reporting and Functional Manager names
    - Status
    
    **Access Control:**
    - Admin/Super Admin: Can see all users by default, or only reportees if reporteesOnly=true
    - Other roles: Can only see their direct reportees (functional + reporting)
    
    Response is wrapped by global interceptor with success, message, statusCode, timestamp`,
  })
  @ApiQuery({
    name: 'reporteesOnly',
    required: false,
    type: Boolean,
    description:
      'If true, returns only direct reportees. Default: false for admins, always true for non-admins',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns paginated list of users with comprehensive data',
  })
  async findAllUsers(
    @Req() req: IAuthenticatedRequest,
    @Query() query: UserQueryDtoV2,
  ): Promise<PaginatedData<UserListItemDtoV2>> {
    return this.usersService.findAllUsers(query, req.user);
  }

  @Get('me')
  @ApiOperation({
    summary: 'Get current user (me)',
    description: `Returns minimal current user data: id, fullName, email, workEmail, role, status, roleId, reportingManagerId, functionalManagerId, reportingManagerName, functionalManagerName. No profile/address/bank/education etc.`,
  })
  @ApiResponse({
    status: 200,
    description: 'Returns current user in slim format with manager names',
    type: ApiResponseDto<{ user: CurrentUserMeDtoV2 }>,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async findCurrentUser(
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<{ user: CurrentUserMeDtoV2 }>> {
    return this.usersService.findCurrentUser(req.user.sub);
  }

  @Get('dashboard/admin-stats')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_VIEW)
  @ApiOperation({
    summary: 'Get admin dashboard stats (admin only)',
    description: `Admin only. Returns: leaveBalance (for the admin user only), timesheetHoursThisMonth, leaveApproved (current quarter), pendingTimesheetRequests. When organizationId query param is provided, scope to that org; when null/omitted, show all (SuperAdmin).`,
  })
  @ApiResponse({
    status: 200,
    description: 'Admin dashboard stats',
    type: UserDashboardStatsDtoV2,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden – only admins can access',
  })
  async getAdminDashboardStats(
    @Query() query: DashboardQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<UserDashboardStatsDtoV2>> {
    const organizationId = query.organizationId ?? req.user?.organizationId ?? null;
    return this.usersService.getAdminDashboardStats(req.user, organizationId);
  }

  @Get('emp-stats')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_VIEW)
  @ApiOperation({
    summary: 'Get employee stats (counts only)',
    description: `Returns four numbers: totalEmployees, activeEmployees, departments (active department options in master config), newThisMonth (employees created in current month). SuperAdmin users are excluded from employee counts.`,
  })
  @ApiResponse({
    status: 200,
    description: 'Employee stats (numbers only)',
    type: EmpStatsDtoV2,
  })
  async getEmpStats(@Req() req: IAuthenticatedRequest): Promise<ApiResponseDto<EmpStatsDtoV2>> {
    return this.usersService.getEmpStats(req.user?.organizationId ?? null);
  }

  @Get('stats')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_VIEW)
  @ApiOperation({
    summary: 'Get user stats for dashboard',
    description: `Returns: totalEmployees, activeEmployees, totalActiveDepartments (from master config), newEmployeesThisMonth (employees whose joining date is in the current month, UTC). SuperAdmin excluded from counts.`,
  })
  @ApiResponse({
    status: 200,
    description: 'User stats (numbers only)',
    type: UserStatsDtoV2,
  })
  async getStats(@Req() req: IAuthenticatedRequest): Promise<ApiResponseDto<UserStatsDtoV2>> {
    return this.usersService.getStats(req.user?.organizationId ?? null);
  }

  @Get('dashboard/stats')
  @ApiOperation({
    summary: 'Get dashboard stats (counts only)',
    description: `Returns: activeEmployees (count of active employees), pendingLeave (count of leave requests in any pending status: pending_l1, pending, pending_l2, submitted, pending_admin), pendingTimesheet (count of timesheets in any pending status: draft, pending_l1, pending, pending_l2, submitted, pending_admin).`,
  })
  @ApiResponse({
    status: 200,
    description: 'Dashboard stats (numbers only)',
    type: DashboardStatsDtoV2,
  })
  async getDashboardStats(
    @Query() query: DashboardQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<DashboardStatsDtoV2>> {
    const organizationId = query.organizationId ?? req.user?.organizationId ?? null;
    return this.usersService.getDashboardStats(organizationId);
  }

  @Get('dashboard/active-status')
  @ApiOperation({
    summary: 'Get active users with current attendance status',
    description:
      "Returns active employees with today's attendance status. When organizationId query param is provided, scope to that org; when null/omitted, show all (SuperAdmin).",
  })
  @ApiResponse({
    status: 200,
    description: 'Active users and status counts',
    type: ActiveUsersStatusResponseDtoV2,
  })
  async getActiveUsersStatus(
    @Query() query: DashboardQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<ActiveUsersStatusResponseDtoV2>> {
    const organizationId = query.organizationId ?? req.user?.organizationId ?? null;
    return this.usersService.getActiveUsersStatus(organizationId);
  }

  @Get('dashboard/celebrations')
  @ApiOperation({
    summary: 'Get month joiners and birthdays/anniversaries for a date',
    description:
      'Returns: monthJoiners, birthdays, anniversaries. Query param date=YYYY-MM-DD defaults to today UTC. When organizationId is provided, scope to that org; when null/omitted, show all (SuperAdmin).',
  })
  @ApiResponse({
    status: 200,
    description: 'Month joiners, birthdays, and anniversaries',
    type: CelebrationsResponseDtoV2,
  })
  async getCelebrations(
    @Query() query: CelebrationsQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<CelebrationsResponseDtoV2>> {
    const organizationId = query.organizationId ?? req.user?.organizationId ?? null;
    return this.usersService.getCelebrations(query.date, organizationId);
  }

  @Get('bulk/template')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE)
  @ApiOperation({
    summary: 'Download bulk user upload template',
    description:
      'Returns an Excel template with headers (including Phone and Date of Birth), example row, and reference tables of allowed values (org-scoped) for bulk user creation.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Excel template file',
  })
  async downloadBulkTemplate(
    @Res() res: Response,
    @Req() req: IAuthenticatedRequest,
  ): Promise<void> {
    const organizationId = req.user?.organizationId ?? null;
    const buffer = await this.usersService.downloadBulkTemplate(organizationId);
    const dateStamp = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="bulk_user_template_${dateStamp}.xlsx"`,
      'Content-Length': buffer.length,
    });
    res.status(HttpStatus.OK).send(buffer);
  }

  @Get('download')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_VIEW)
  @ApiOperation({
    summary: 'Download employee list as Excel',
    description:
      'Returns an Excel file containing all employees (non-paginated) matching the applied filters.',
  })
  @ApiQuery({
    name: 'name',
    required: false,
    type: String,
    description: 'Filter by employee name',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    type: String,
    description: 'Filter by status master config ID',
  })
  @ApiQuery({
    name: 'department',
    required: false,
    type: String,
    description: 'Filter by department master config ID',
  })
  @ApiQuery({
    name: 'employmentType',
    required: false,
    type: String,
    description: 'Filter by employment type master config ID',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Excel file' })
  async downloadEmployeeExcel(
    @Res() res: Response,
    @Req() req: IAuthenticatedRequest,
    @Query('name') name?: string,
    @Query('status') status?: string,
    @Query('department') department?: string,
    @Query('employmentType') employmentType?: string,
  ): Promise<void> {
    const buffer = await this.usersService.downloadEmployeeExcel(
      { name, status, department, employmentType },
      req.user,
    );
    const dateStamp = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Employees_${dateStamp}.xlsx"`,
      'Content-Length': buffer.length,
    });
    res.status(HttpStatus.OK).send(buffer);
  }

  @Post('bulk')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE)
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Bulk create users from Excel',
    description:
      'Uploads an Excel file with user data. Uses labels instead of IDs for Status, Role, Gender, Department, etc. ' +
      'On success returns JSON with counts. On partial/full failure returns a downloadable Excel file containing ' +
      'the failed rows with field-wise error annotations and correction hints. The user can fix the errors in the ' +
      'Excel and re-upload — error annotation rows are automatically ignored during re-upload.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Upload had failures — returns Excel error report as downloadable file. Check X-Bulk-Upload-* headers for counts.',
  })
  @ApiResponse({
    status: 201,
    description: 'All rows imported — JSON with totalRows, created, failed, and message',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Invalid file or validation errors',
  })
  async bulkUploadUsers(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: IAuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    if (!file?.buffer) {
      throw new BadRequestException('No file uploaded. Use form field "file".');
    }
    const organizationId = req.user?.organizationId ?? null;
    const result = await this.usersService.bulkUploadUsers(file.buffer as Buffer, organizationId);

    if (result.errorFileBuffer) {
      const dateStamp = new Date().toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="bulk_upload_errors_${dateStamp}.xlsx"`,
        'Content-Length': String(result.errorFileBuffer.length),
        'X-Bulk-Upload-Total': String(result.totalRows),
        'X-Bulk-Upload-Created': String(result.created),
        'X-Bulk-Upload-Failed': String(result.failed),
        'X-Bulk-Upload-Message': result.message,
      });
      res.status(HttpStatus.OK).send(result.errorFileBuffer);
      return;
    }

    const { errorFileBuffer: _, ...data } = result;
    res.status(HttpStatus.CREATED).json(ApiResponseDto.success(data, 'Bulk upload completed'));
  }

  @Get(':id')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_MANAGEMENT_VIEW,
    PermissionCodeV2.EMPLOYEE_PROFILE_VIEW,
  )
  @ApiOperation({
    summary: 'Get user by ID with all details',
    description: `Returns comprehensive user data including:
    - Basic info (email, role, roleName, status)
    - Profile (name, phone, gender, DOB, etc.)
    - Employment info (join date, work location, employment type)
    - Address, Emergency contact, Bank details
    - Education history and Previous employments`,
  })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'Returns comprehensive user details',
    type: ApiResponseDto<UserDetailDtoV2>,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async findUserById(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<UserDetailDtoV2>> {
    return this.usersService.findUserById(id, undefined, req.user?.organizationId ?? null);
  }

  @Put(':id')
  @RequirePermissionV2(
    PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE,
    PermissionCodeV2.EMPLOYEE_PROFILE_MANAGE,
  )
  @ApiOperation({
    summary: 'Update user and related data',
    description: `Updates user along with profile, address, emergency contact, bank details, 
    employment info, education, and previous employments. All fields are optional for partial updates.
    For education and previous employments arrays, include 'id' to update existing records, 
    or omit 'id' to create new ones.`,
  })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiBody({ type: UpdateUserDtoV2 })
  @ApiResponse({
    status: 200,
    description: 'User updated successfully',
    type: ApiResponseDto<UserDetailDtoV2>,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({
    status: 409,
    description: 'Conflict - Email or Employee ID already exists',
  })
  async updateUser(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<UserDetailDtoV2>> {
    return this.usersService.updateUser(id, updateUserDto, req.user?.organizationId ?? null);
  }

  @Delete(':id')
  @RequirePermissionV2(PermissionCodeV2.EMPLOYEE_MANAGEMENT_MANAGE)
  @ApiOperation({
    summary: 'Delete user and all related data',
    description: `Permanently deletes user and all associated data including:
    - User profile
    - Addresses
    - Emergency contacts
    - Bank accounts
    - Employment info
    - Salary structures
    - Education records
    - Previous employments`,
  })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiQuery({
    name: 'retain_license',
    required: false,
    description:
      'When true or omitted, purchased seats (userLimit) stay the same. Set to false to decrease purchased seats by one (not below the plan minimum).',
    enum: ['true', 'false'],
  })
  @ApiResponse({
    status: 200,
    description: 'User deleted successfully',
    type: ApiResponseDto,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async deleteUser(
    @Param('id') id: string,
    @Query('retain_license') retainLicenseQuery: string | undefined,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ApiResponseDto<{ deleted: boolean }>> {
    const retainLicense = retainLicenseQuery?.toLowerCase() !== 'false';
    return this.usersService.deleteUser(
      id,
      req.user?.organizationId ?? null,
      retainLicense,
      req.user?.sub ?? null,
    );
  }
}
