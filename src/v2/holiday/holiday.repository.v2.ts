import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { BaseRepository } from '../common/repositories/base.repository';
import { HolidayDocumentV2, HolidayV2 } from './schemas';

/**
 * Holiday Repository V2
 * Extends BaseRepository for common CRUD operations
 * All queries are scoped by organizationId
 */
@Injectable()
export class HolidayRepositoryV2 extends BaseRepository<HolidayDocumentV2> {
  constructor(
    @InjectModel(HolidayV2.name)
    holidayModel: Model<HolidayDocumentV2>,
  ) {
    super(holidayModel);
  }

  /**
   * Find all holidays with optional filters, scoped by organization
   * Returns all matching holidays sorted by date ascending
   */
  async findAllHolidays(filters?: {
    year?: number;
    isMandatory?: boolean;
    organizationId?: string;
  }): Promise<HolidayDocumentV2[]> {
    const filter: FilterQuery<HolidayDocumentV2> = {};

    if (filters?.organizationId) {
      filter.organizationId = this.toObjectIdStrict(filters.organizationId);
    }

    if (filters?.year !== undefined) {
      filter.year = filters.year;
    }

    if (filters?.isMandatory !== undefined) {
      filter.isMandatory = filters.isMandatory;
    }

    return this.findMany(filter, {
      sort: { date: 1 }, // Sort by date ascending
    });
  }

  /**
   * Find holidays by year, scoped by organization
   */
  async findByYear(year: number, organizationId?: string): Promise<HolidayDocumentV2[]> {
    const filter: FilterQuery<HolidayDocumentV2> = { year };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    return this.findMany(filter, {
      sort: { date: 1 },
    });
  }

  /**
   * Find holidays for current year, scoped by organization
   */
  async findCurrentYearHolidays(organizationId?: string): Promise<HolidayDocumentV2[]> {
    const currentYear = new Date().getUTCFullYear();
    return this.findByYear(currentYear, organizationId);
  }

  /**
   * Find mandatory holidays, scoped by organization
   */
  async findMandatoryHolidays(
    year?: number,
    organizationId?: string,
  ): Promise<HolidayDocumentV2[]> {
    const filter: FilterQuery<HolidayDocumentV2> = {
      isMandatory: true,
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (year !== undefined) {
      filter.year = year;
    }

    return this.findMany(filter, {
      sort: { date: 1 },
    });
  }

  /**
   * Find optional holidays, scoped by organization
   */
  async findOptionalHolidays(year?: number, organizationId?: string): Promise<HolidayDocumentV2[]> {
    const filter: FilterQuery<HolidayDocumentV2> = {
      isMandatory: false,
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (year !== undefined) {
      filter.year = year;
    }

    return this.findMany(filter, {
      sort: { date: 1 },
    });
  }

  /**
   * Check if a duplicate holiday exists (same date, year, and organization)
   * Optionally exclude a specific holiday by ID (for updates)
   */
  async checkDuplicateHoliday(
    date: Date,
    year: number,
    organizationId?: string,
    excludeId?: string,
  ): Promise<boolean> {
    const filter: FilterQuery<HolidayDocumentV2> = {
      date,
      year,
    };

    if (organizationId) {
      filter.organizationId = this.toObjectIdStrict(organizationId);
    }

    if (excludeId) {
      filter._id = { $ne: this.toObjectIdStrict(excludeId) };
    }

    return this.exists(filter);
  }
}
