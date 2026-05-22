import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

const RIGHT1_GET_JOB_DESCRIPTIONS = '/api/job-description/getJobDescriptions';

export interface JobDescriptionItem {
  id: number;
  title: string;
  description: string;
  created_at: string;
  company_name?: string;
  location?: string;
  experience_required?: string;
  rounds?: { id: number; title: string }[];
  interviewers?: { id: number; name: string }[];
}

export interface JobDescriptionsResponse {
  jobDescriptions: JobDescriptionItem[];
}

@Injectable()
export class JobDescriptionServiceV2 {
  private readonly logger = new Logger(JobDescriptionServiceV2.name);

  constructor(private readonly config: ConfigService) {}

  private getRight1Config(): { baseUrl: string; apiKey: string } {
    const baseUrl = this.config.get<string>('RIGHT1_API_BASE_URL');
    const apiKey = this.config.get<string>('RIGHT1_API_KEY');
    if (!baseUrl || !apiKey) {
      throw new InternalServerErrorException(
        'Right1 integration not configured (RIGHT1_API_BASE_URL, RIGHT1_API_KEY).',
      );
    }
    return { baseUrl: baseUrl.replace(/\/$/, ''), apiKey };
  }

  async getJobDescriptions(searchQuery?: string): Promise<JobDescriptionsResponse> {
    const { baseUrl, apiKey } = this.getRight1Config();
    try {
      const res = await axios.post<JobDescriptionsResponse>(
        `${baseUrl}${RIGHT1_GET_JOB_DESCRIPTIONS}`,
        { searchQuery: searchQuery?.trim() || null },
        {
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey,
          },
          timeout: 15000,
        },
      );
      return res.data ?? { jobDescriptions: [] };
    } catch (err) {
      const e = err as Error & { response?: { data?: { detail?: string } } };
      const msg =
        typeof e?.response?.data?.detail === 'string'
          ? e.response.data.detail
          : (e?.message ?? 'Unknown error');
      this.logger.warn(`Right1 getJobDescriptions failed: ${msg}`);

      if (e?.response?.data?.detail) {
        throw new InternalServerErrorException(e.response.data.detail);
      }

      throw new InternalServerErrorException('Could not fetch job descriptions. Please try again.');
    }
  }
}
