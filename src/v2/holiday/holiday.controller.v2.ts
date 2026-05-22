import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { HolidayServiceV2 } from './holiday.service.v2';
import {
  BulkHolidayUploadResultDtoV2,
  CreateHolidayDtoV2,
  HolidayQueryDtoV2,
  HolidayResponseDtoV2,
  UpdateHolidayDtoV2,
} from './dto';
import { IAuthenticatedRequest } from '../common/interfaces';

@ApiTags('Holiday V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('v2/holiday')
export class HolidayControllerV2 {
  constructor(private readonly holidayService: HolidayServiceV2) {}

  @Post()
  @ApiOperation({
    summary: 'Create a new holiday',
    description: `
      Creates a new holiday scoped to the caller's organization.
      
      Validation:
      - Date and year must be consistent
      - No duplicate holidays on the same date and year within the organization
      - Year must be between 2020 and 2100
    `,
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Holiday created successfully',
    type: HolidayResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Duplicate holiday exists',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed',
  })
  async createHoliday(
    @Body() dto: CreateHolidayDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<HolidayResponseDtoV2> {
    const orgId = req.user?.organizationId;
    if (!orgId) throw new BadRequestException('organizationId is required in the user context.');
    return this.holidayService.createHoliday(dto, orgId);
  }

  @Post('bulk-upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Bulk upload holidays from a CSV file',
    description: `
      Imports holidays in bulk for the authenticated user's organization.

      Security / tenancy:
      - The holidays are always scoped to the caller's organization (taken from the JWT).
      - Super-admin / platform users (no organizationId) are forbidden from using this
        endpoint because there is no meaningful "cross-organization" holiday concept.

      CSV contract (first row is the header):
      - "Holiday Name"            (required)
      - "Date (YYYY-MM-DD)"       (required, must match Year)
      - "Year"                    (required, 1900-2100)
      - "Type (mandatory/optional)" (optional, defaults to mandatory)
      - "Description"             (optional)

      Behaviour:
      - Rows that fail validation are reported in \`data.errors\`.
      - Rows colliding with an existing holiday (same date + year in the org) or
        with an earlier row in the same file are reported in \`data.duplicates\`.
      - Valid, non-duplicate rows are imported.
    `,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'CSV file following the holiday bulk upload template',
        },
      },
      required: ['file'],
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Bulk upload processed (inspect body for partial failures)',
    type: BulkHolidayUploadResultDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid file / payload',
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'Super-admin / platform users cannot bulk upload holidays',
  })
  async bulkUploadHolidays(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: IAuthenticatedRequest,
  ): Promise<BulkHolidayUploadResultDtoV2> {
    if (!file) {
      throw new BadRequestException('No file uploaded. Use form field "file".');
    }

    const originalName = file.originalname?.toLowerCase() ?? '';
    const isCsvMime =
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      file.mimetype === 'application/csv';
    if (!originalName.endsWith('.csv') && !isCsvMime) {
      throw new BadRequestException('Only CSV files are allowed');
    }

    const orgId = req.user?.organizationId;
    if (!orgId) {
      // Super-admin / platform users deliberately do not belong to a single org.
      // Bulk upload creates org-scoped holidays; there is no sane default target.
      throw new ForbiddenException(
        'Super admin cannot bulk upload holidays. Please sign in as an organization admin.',
      );
    }

    return this.holidayService.bulkUpload(file, orgId);
  }

  @Get()
  @ApiOperation({
    summary: 'Get all holidays',
    description: `
      Returns all holidays for the caller's organization with optional filters.
      
      Filters:
      - year: Filter by specific year
      - isMandatory: Filter by mandatory/optional status
      
      Results are sorted by date in ascending order.
      No pagination - returns all matching holidays.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Holidays retrieved successfully',
    type: [HolidayResponseDtoV2],
  })
  async getHolidays(
    @Query() query: HolidayQueryDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<HolidayResponseDtoV2[]> {
    return this.holidayService.getHolidays(query, req.user?.organizationId ?? null);
  }

  @Get('current-year')
  @ApiOperation({
    summary: 'Get holidays for current year',
    description: `
      Returns all holidays for the current year within the caller's organization.
      Sorted by date in ascending order.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Current year holidays retrieved successfully',
    type: [HolidayResponseDtoV2],
  })
  async getCurrentYearHolidays(@Req() req: IAuthenticatedRequest): Promise<HolidayResponseDtoV2[]> {
    return this.holidayService.getCurrentYearHolidays(req.user?.organizationId ?? null);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get holiday by ID',
    description: 'Returns a single holiday by its ID.',
  })
  @ApiParam({
    name: 'id',
    description: 'Holiday ID',
    example: '507f1f77bcf86cd799439011',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Holiday retrieved successfully',
    type: HolidayResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Holiday not found',
  })
  async getHolidayById(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<HolidayResponseDtoV2> {
    return this.holidayService.getHolidayById(id, req.user?.organizationId);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a holiday',
    description: `
      Updates an existing holiday.
      
      Validation:
      - Date and year must be consistent
      - No duplicate holidays on the same date and year within the organization
      - Year must be between 2020 and 2100
      
      Available to all authenticated users.
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'Holiday ID',
    example: '507f1f77bcf86cd799439011',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Holiday updated successfully',
    type: HolidayResponseDtoV2,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Holiday not found',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Duplicate holiday exists',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation failed',
  })
  async updateHoliday(
    @Param('id') id: string,
    @Body() dto: UpdateHolidayDtoV2,
    @Req() req: IAuthenticatedRequest,
  ): Promise<HolidayResponseDtoV2> {
    return this.holidayService.updateHoliday(id, dto, req.user?.organizationId ?? null);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a holiday',
    description: `
      Deletes a holiday permanently.
      Available to all authenticated users.
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'Holiday ID',
    example: '507f1f77bcf86cd799439011',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Holiday deleted successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Holiday deleted successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Holiday not found',
  })
  async deleteHoliday(
    @Param('id') id: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ message: string }> {
    return this.holidayService.deleteHoliday(id, req.user?.organizationId);
  }
}
