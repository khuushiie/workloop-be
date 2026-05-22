import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import axios from 'axios';
import FormData from 'form-data';
import { IAuthenticatedRequest } from '../common/interfaces';
import { SubmitReferralDtoV2 } from './dto';
import { ReferralRepositoryV2 } from './referral.repository.v2';

const RIGHT1_UPLOAD_REFERRAL = '/api/resume/upload_referral/';
const RIGHT1_GET_REFERRAL = '/api/referrals';

export interface ReferralStatusItem {
  id: string;
  candidateName: string | null;
  candidateEmail: string | null;
  status: string;
  referredAt: string | null;
  lastActedAt: string | null;
  totalRounds: number;
}

export interface PaginatedReferralStatusResponse {
  data: ReferralStatusItem[];
  hasNext: boolean;
  nextPageToken: string | null;
}

export interface StatusHistoryEntry {
  status: string;
  timestamp: string | null;
  note: string | null;
  updatedBy: string | null;
}

export interface ResumeDetails {
  id: number;
  name: string | null;
  email: string | null;
  phone: string | null;
  college: string | null;
  graduationYear: number | null;
  skills: string[];
  certification: string[];
  experience: number | null;
  internExperience: unknown;
  sourceFile: string | null;
}

export interface JobDetails {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  companyName: string | null;
  experienceRequired: string | null;
  rounds: { id: number; title: string }[];
  totalRounds: number;
}

export interface ReferralDetailsResponse {
  referenceId: string;
  currentStatus: string;
  candidateName: string | null;
  candidateEmail: string | null;
  referredAt: string | null;
  lastActedAt: string | null;
  hrmsUserId: string | null;
  totalRounds: number;
  statusHistory: StatusHistoryEntry[];
  resumeDetails: ResumeDetails | null;
  jobDetails: JobDetails | null;
}

@Injectable()
export class ReferralServiceV2 {
  private readonly logger = new Logger(ReferralServiceV2.name);

  constructor(
    private readonly referralRepository: ReferralRepositoryV2,
    private readonly config: ConfigService,
  ) {}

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

  /**
   * Submit referral: send resume to Right1 upload_referral, store reference_id + user_id in HRMS.
   */
  async submitReferral(
    dto: SubmitReferralDtoV2,
    file: Express.Multer.File,
    user: IAuthenticatedRequest['user'],
  ): Promise<{ id: string; status: string }> {
    if (!file?.buffer && !file?.path) {
      throw new BadRequestException('Resume file is required.');
    }

    const jobId = dto.jobId?.trim();
    if (!jobId) {
      throw new BadRequestException('Job ID is required. Please select a job from the openings.');
    }

    const { baseUrl, apiKey } = this.getRight1Config();

    const form = new FormData();
    form.append('file', file.buffer || fs.createReadStream(file.path), {
      filename: file.originalname || 'resume.pdf',
      contentType: file.mimetype || 'application/pdf',
    });
    form.append('jobId', jobId);

    let response: { data: { reference_id: string; status: string } };
    try {
      response = await axios.post<{ reference_id: string; status: string }>(
        `${baseUrl}${RIGHT1_UPLOAD_REFERRAL}`,
        form,
        {
          headers: {
            ...form.getHeaders(),
            'X-API-Key': apiKey,
            'X-HRMS-User-Id': user.sub,
          },
          timeout: 120000,
        },
      );
    } catch (apiErr: unknown) {
      const err = apiErr as Error & {
        response?: { data?: { detail?: string } };
      };
      const msg =
        typeof err?.response?.data?.detail === 'string'
          ? err.response.data.detail
          : (err?.message ?? 'Unknown error');
      this.logger.warn(`Right1 upload_referral failed: ${msg}`);

      // Surface the actual error message from Right1 if available
      if (err?.response?.data?.detail) {
        throw new BadRequestException(err.response.data.detail);
      }

      throw new InternalServerErrorException('Referral could not be submitted. Please try again.');
    }

    const refId = response.data?.reference_id;
    if (!refId) {
      throw new InternalServerErrorException(
        'Invalid response from recruitment system (no reference_id).',
      );
    }

    let saved = false;
    for (let attempt = 1; attempt <= 3 && !saved; attempt++) {
      try {
        await this.referralRepository.createReferral(refId, user.sub);
        saved = true;
      } catch (dbErr) {
        this.logger.error(
          `DB save failed for referral ${refId} (attempt ${attempt}/3): ${(dbErr as Error).message}`,
        );
        if (attempt === 3) {
          throw new InternalServerErrorException(
            'Referral was received but we could not save your reference. Contact support with ID: ' +
              refId,
          );
        }
        await new Promise((r) => setTimeout(r, 500 * attempt));
      }
    }

    return {
      id: refId,
      status: response.data?.status || 'Received',
    };
  }

  /**
   * Track referral status: fetch referrals for user from Right1, returning paginated results.
   */
  async getMyReferralStatuses(
    user: IAuthenticatedRequest['user'],
    pageSize: number = 20,
    pageToken?: string,
  ): Promise<PaginatedReferralStatusResponse> {
    const { baseUrl, apiKey } = this.getRight1Config();
    const results: ReferralStatusItem[] = [];

    try {
      const params: Record<string, string | number | boolean> = {
        page_size: pageSize,
        include_status_history: false,
        include_archived: false,
      };
      if (pageToken) {
        params.page_token = pageToken;
      }

      const res = await axios.get<{
        items: {
          reference_id?: string;
          current_status?: string;
          referred_at?: string | null;
          last_acted_at?: string | null;
          candidate?: {
            name?: string | null;
            email?: string | null;
          } | null;
          job?: {
            total_rounds?: number;
          } | null;
          total_rounds?: number;
        }[];
        has_next?: boolean;
        next_page_token?: string | null;
      }>(`${baseUrl}/api/referrals/by-employee/${encodeURIComponent(user.sub)}`, {
        headers: { 'X-API-Key': apiKey },
        params,
        timeout: 10000,
      });

      const data = res.data;
      if (data && Array.isArray(data.items)) {
        for (const item of data.items) {
          if (!item.reference_id) continue;
          results.push({
            id: item.reference_id,
            candidateName: item.candidate?.name ?? null,
            candidateEmail: item.candidate?.email ?? null,
            status: item.current_status ?? 'Unknown',
            referredAt: item.referred_at ?? null,
            lastActedAt: item.last_acted_at ?? null,
            totalRounds: item.total_rounds ?? item.job?.total_rounds ?? 0,
          });
        }
      }

      return {
        data: results,
        hasNext: !!data.has_next,
        nextPageToken: data.next_page_token ?? null,
      };
    } catch (err) {
      this.logger.warn(
        `Failed to fetch Right1 referrals for user ${user.sub}: ${(err as Error).message}`,
      );
      return {
        data: [],
        hasNext: false,
        nextPageToken: null,
      };
    }
  }

  /**
   * Get full referral details from Right1. Verifies the referral belongs to the user.
   */
  async getReferralDetails(
    referenceId: string,
    user: IAuthenticatedRequest['user'],
  ): Promise<ReferralDetailsResponse> {
    const ids = await this.referralRepository.findIdsByUserId(user.sub);
    if (!ids.includes(referenceId)) {
      throw new ForbiddenException('You do not have access to this referral.');
    }

    const { baseUrl, apiKey } = this.getRight1Config();

    let raw: Record<string, unknown>;
    try {
      const res = await axios.get<Record<string, unknown>>(
        `${baseUrl}${RIGHT1_GET_REFERRAL}/${encodeURIComponent(referenceId)}`,
        {
          headers: { 'X-API-Key': apiKey },
          timeout: 10000,
        },
      );
      raw = res.data;
    } catch (err) {
      const e = err as Error & { response?: { status?: number } };
      if (e.response?.status === 404) {
        throw new NotFoundException('Referral not found.');
      }
      this.logger.warn(`Right1 getReferralDetails failed: ${e.message}`);

      const errWithResponse = err as {
        response?: { data?: { detail?: string } };
      };
      const right1Detail = errWithResponse?.response?.data?.detail;
      if (typeof right1Detail === 'string') {
        throw new InternalServerErrorException(right1Detail);
      }

      throw new InternalServerErrorException('Could not fetch referral details.');
    }

    const historyRaw =
      (raw.status_history as {
        status: string;
        timestamp: string | null;
        note: string | null;
        updated_by: string | null;
      }[]) ?? [];
    const resumeRaw = raw.resume_details as Record<string, unknown> | null;
    const jobRaw = raw.job_details as Record<string, unknown> | null;

    return {
      referenceId: (raw.reference_id as string) ?? referenceId,
      currentStatus: (raw.current_status as string) ?? 'Unknown',
      candidateName: (raw.candidate_name as string) ?? null,
      candidateEmail: (raw.candidate_email as string) ?? null,
      referredAt: (raw.referred_at as string) ?? null,
      lastActedAt: (raw.last_acted_at as string) ?? null,
      hrmsUserId: (raw.hrms_user_id as string) ?? null,
      totalRounds: (raw.total_rounds as number) ?? 0,
      statusHistory: historyRaw.map((h) => ({
        status: h.status,
        timestamp: h.timestamp ?? null,
        note: h.note ?? null,
        updatedBy: h.updated_by ?? null,
      })),
      resumeDetails: resumeRaw
        ? {
            id: resumeRaw.id as number,
            name: (resumeRaw.name as string) ?? null,
            email: (resumeRaw.email as string) ?? null,
            phone: (resumeRaw.phone as string) ?? null,
            college: (resumeRaw.college as string) ?? null,
            graduationYear: (resumeRaw.graduation_year as number) ?? null,
            skills: (resumeRaw.skills as string[]) ?? [],
            certification: (resumeRaw.certification as string[]) ?? [],
            experience: (resumeRaw.experience as number) ?? null,
            internExperience: resumeRaw.intern_experience ?? null,
            sourceFile: (resumeRaw.source_file as string) ?? null,
          }
        : null,
      jobDetails: jobRaw
        ? {
            id: jobRaw.id as number,
            title: jobRaw.title as string,
            description: (jobRaw.description as string) ?? null,
            location: (jobRaw.location as string) ?? null,
            companyName: (jobRaw.company_name as string) ?? null,
            experienceRequired: (jobRaw.experience_required as string) ?? null,
            rounds: (jobRaw.rounds as { id: number; title: string }[]) ?? [],
            totalRounds: (jobRaw.total_rounds as number) ?? 0,
          }
        : null,
    };
  }
}
