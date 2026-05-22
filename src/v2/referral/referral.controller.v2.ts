import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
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
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IAuthenticatedRequest, JwtAuthGuardV2 } from '../common';
import {
  PaginatedReferralStatusResponse,
  ReferralDetailsResponse,
  ReferralServiceV2,
} from './referral.service.v2';
import { SubmitReferralDtoV2 } from './dto';

@ApiTags('Referral V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2)
@Controller('v2/referrals')
export class ReferralControllerV2 {
  constructor(private readonly referralService: ReferralServiceV2) {}

  @Post()
  @UseInterceptors(FileInterceptor('resume'))
  @ApiOperation({
    summary: 'Submit a referral',
    description:
      'Submit candidate details and resume. Backend validates, stores resume temporarily, creates ZIP, calls external API, stores external ID and user ID, then cleans up. No PII stored in HRMS.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['jobId', 'resume'],
      properties: {
        jobId: {
          type: 'string',
          description: 'Job ID from Right1 openings (required)',
        },
        resume: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Referral submitted; returns external ID and status',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string', example: 'REF-EXT-12345' },
        status: { type: 'string', example: 'Received' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Validation error or missing resume',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'External API or save failure',
  })
  async submitReferral(
    @Body() dto: SubmitReferralDtoV2,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: IAuthenticatedRequest,
  ): Promise<{ id: string; status: string }> {
    return this.referralService.submitReferral(dto, file, req.user);
  }

  @Get('status')
  @ApiOperation({
    summary: 'Track my referral statuses',
    description:
      'Returns all referrals for the current user with candidate details and status info from the external system.',
  })
  @ApiQuery({ name: 'page_size', required: false, type: Number })
  @ApiQuery({ name: 'page_token', required: false, type: String })
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Paginated list of referrals with candidate info, status, timestamps, and round count',
    schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              candidateName: { type: 'string', nullable: true },
              candidateEmail: { type: 'string', nullable: true },
              status: { type: 'string' },
              referredAt: {
                type: 'string',
                format: 'date-time',
                nullable: true,
              },
              lastActedAt: {
                type: 'string',
                format: 'date-time',
                nullable: true,
              },
              totalRounds: { type: 'integer' },
            },
          },
        },
        hasNext: { type: 'boolean' },
        nextPageToken: { type: 'string', nullable: true },
      },
    },
  })
  async getMyReferralStatuses(
    @Req() req: IAuthenticatedRequest,
    @Query('page_size') pageSize?: string,
    @Query('page_token') pageToken?: string,
  ): Promise<PaginatedReferralStatusResponse> {
    const parsedPageSize = pageSize ? Number.parseInt(pageSize, 10) : 20;
    return this.referralService.getMyReferralStatuses(
      req.user,
      Number.isNaN(parsedPageSize) ? 20 : parsedPageSize,
      pageToken,
    );
  }

  @Get(':referenceId/details')
  @ApiOperation({
    summary: 'Get full referral details by reference ID',
    description:
      'Returns candidate details, full audit trail (who updated status and when), resume details, job details with rounds, and all metadata. Validates the referral belongs to the current user.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Full referral details including audit trail, resume, and job info',
    schema: {
      type: 'object',
      properties: {
        referenceId: { type: 'string' },
        currentStatus: { type: 'string' },
        candidateName: { type: 'string', nullable: true },
        candidateEmail: { type: 'string', nullable: true },
        referredAt: { type: 'string', format: 'date-time', nullable: true },
        lastActedAt: { type: 'string', format: 'date-time', nullable: true },
        hrmsUserId: { type: 'string', nullable: true },
        totalRounds: { type: 'integer' },
        statusHistory: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              timestamp: {
                type: 'string',
                format: 'date-time',
                nullable: true,
              },
              note: { type: 'string', nullable: true },
              updatedBy: { type: 'string', nullable: true },
            },
          },
        },
        resumeDetails: {
          type: 'object',
          nullable: true,
          properties: {
            id: { type: 'integer' },
            name: { type: 'string', nullable: true },
            email: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            college: { type: 'string', nullable: true },
            graduationYear: { type: 'integer', nullable: true },
            skills: { type: 'array', items: { type: 'string' } },
            certification: { type: 'array', items: { type: 'string' } },
            experience: { type: 'integer', nullable: true },
            internExperience: { type: 'object', nullable: true },
            sourceFile: { type: 'string', nullable: true },
          },
        },
        jobDetails: {
          type: 'object',
          nullable: true,
          properties: {
            id: { type: 'integer' },
            title: { type: 'string' },
            description: { type: 'string', nullable: true },
            location: { type: 'string', nullable: true },
            companyName: { type: 'string', nullable: true },
            experienceRequired: { type: 'string', nullable: true },
            rounds: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'integer' },
                  title: { type: 'string' },
                },
              },
            },
            totalRounds: { type: 'integer' },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Referral not found or access denied',
  })
  async getReferralDetails(
    @Param('referenceId') referenceId: string,
    @Req() req: IAuthenticatedRequest,
  ): Promise<ReferralDetailsResponse> {
    return this.referralService.getReferralDetails(referenceId, req.user);
  }
}
