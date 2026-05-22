import { Controller, Get, HttpStatus, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuardV2 } from '../common';
import { JobDescriptionServiceV2 } from './job-description.service.v2';

@ApiTags('Job Description V2')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuardV2)
@Controller('v2/job-descriptions')
export class JobDescriptionControllerV2 {
  constructor(private readonly jobDescriptionService: JobDescriptionServiceV2) {}

  @Get()
  @ApiOperation({
    summary: 'Get job descriptions (openings) from Right1',
    description:
      'Proxies to Right1 getJobDescriptions. Returns all openings for referral job selection.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Optional search query (job title, location, company)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of job descriptions',
    schema: {
      type: 'object',
      properties: {
        jobDescriptions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'number' },
              title: { type: 'string' },
              description: { type: 'string' },
              created_at: { type: 'string' },
              rounds: { type: 'array' },
              interviewers: { type: 'array' },
            },
          },
        },
      },
    },
  })
  async getJobDescriptions(@Query('search') search?: string) {
    return this.jobDescriptionService.getJobDescriptions(search);
  }
}
