import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { Readable } from 'stream';
import csv from 'csv-parser';
import { HolidayRepositoryV2 } from './holiday.repository.v2';
import {
  BulkHolidayUploadErrorDtoV2,
  BulkHolidayUploadResultDtoV2,
  CreateHolidayDtoV2,
  HolidayQueryDtoV2,
  HolidayResponseDtoV2,
  UpdateHolidayDtoV2,
} from './dto';
import { HolidayDocumentV2 } from './schemas';

/**
 * Raw CSV record shape after csv-parser runs over the template file.
 * All values come in as strings; validation converts them later.
 */
interface HolidayCsvRecord {
  'Holiday Name'?: string;
  'Date (YYYY-MM-DD)'?: string;
  Date?: string;
  Year?: string;
  'Type (mandatory/optional)'?: string;
  Description?: string;
}

/**
 * Holiday Service V2
 * Manages holiday CRUD operations with business logic and validation.
 * All operations are scoped by organizationId.
 */
@Injectable()
export class HolidayServiceV2 {
  constructor(private readonly holidayRepository: HolidayRepositoryV2) {}

  /**
   * Create a new holiday scoped to an organization
   */
  async createHoliday(
    dto: CreateHolidayDtoV2,
    organizationId: string,
  ): Promise<HolidayResponseDtoV2> {
    // Validate date and year consistency
    this.validateDateYearConsistency(dto.date, dto.year);

    // Check for duplicate holiday within the organization
    const isDuplicate = await this.holidayRepository.checkDuplicateHoliday(
      dto.date,
      dto.year,
      organizationId ?? undefined,
    );

    if (isDuplicate) {
      throw new ConflictException(
        `A holiday already exists on ${dto.date.toISOString().split('T')[0]} for year ${dto.year}`,
      );
    }

    // Validate organizationId
    this.validateObjectId(organizationId, 'organization ID');

    const holidayData: Partial<HolidayDocumentV2> = {
      name: dto.name,
      date: dto.date,
      year: dto.year,
      isMandatory: dto.isMandatory ?? true,
      description: dto.description,
      organizationId: new Types.ObjectId(organizationId),
    };

    const holiday = await this.holidayRepository.create(holidayData);
    return this.mapToResponse(holiday);
  }

  /**
   * Get all holidays with optional filters, scoped by organization
   * Returns all holidays (no pagination)
   */
  async getHolidays(
    query: HolidayQueryDtoV2,
    organizationId?: string | null,
  ): Promise<HolidayResponseDtoV2[]> {
    const filters: {
      year?: number;
      isMandatory?: boolean;
      organizationId?: string;
    } = {};

    if (organizationId) {
      filters.organizationId = organizationId;
    }

    if (query.year !== undefined) {
      filters.year = query.year;
    }

    if (query.isMandatory !== undefined) {
      filters.isMandatory = query.isMandatory;
    }

    const holidays = await this.holidayRepository.findAllHolidays(filters);
    return holidays.map((holiday) => this.mapToResponse(holiday));
  }

  /**
   * Get holidays for current year, scoped by organization
   */
  async getCurrentYearHolidays(organizationId?: string | null): Promise<HolidayResponseDtoV2[]> {
    const holidays = await this.holidayRepository.findCurrentYearHolidays(
      organizationId ?? undefined,
    );
    return holidays.map((holiday) => this.mapToResponse(holiday));
  }

  /**
   * Get holiday by ID
   */
  async getHolidayById(id: string, organizationId?: string | null): Promise<HolidayResponseDtoV2> {
    this.validateObjectId(id, 'holiday ID');
    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      this.validateObjectId(organizationId, 'organization ID');
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const holiday = await this.holidayRepository.findOne(filter);

    if (!holiday) {
      throw new NotFoundException(`Holiday with ID ${id} not found`);
    }

    return this.mapToResponse(holiday);
  }

  /**
   * Update a holiday
   */
  async updateHoliday(
    id: string,
    dto: UpdateHolidayDtoV2,
    organizationId?: string | null,
  ): Promise<HolidayResponseDtoV2> {
    this.validateObjectId(id, 'holiday ID');
    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      this.validateObjectId(organizationId, 'organization ID');
      filter.organizationId = new Types.ObjectId(organizationId);
    }
    const existingHoliday = await this.holidayRepository.findOne(filter);

    if (!existingHoliday) {
      throw new NotFoundException(`Holiday with ID ${id} not found`);
    }

    // Validate date and year consistency if both are provided
    const newDate = dto.date ?? existingHoliday.date;
    const newYear = dto.year ?? existingHoliday.year;

    this.validateDateYearConsistency(newDate, newYear);

    // Check for duplicate if date or year is being changed
    const isDateOrYearChanged =
      (dto.date && dto.date.getTime() !== existingHoliday.date.getTime()) ||
      (dto.year && dto.year !== existingHoliday.year);

    if (isDateOrYearChanged) {
      const isDuplicate = await this.holidayRepository.checkDuplicateHoliday(
        newDate,
        newYear,
        organizationId ?? undefined,
        id,
      );

      if (isDuplicate) {
        throw new ConflictException(
          `A holiday already exists on ${newDate.toISOString().split('T')[0]} for year ${newYear}`,
        );
      }
    }

    // Use scoped filter for atomic update (avoids TOCTOU gap)
    const updatedHoliday = await this.holidayRepository.updateOne(filter, {
      $set: dto,
    });

    if (!updatedHoliday) {
      throw new NotFoundException(`Holiday with ID ${id} not found`);
    }

    return this.mapToResponse(updatedHoliday);
  }

  /**
   * Delete a holiday
   */
  async deleteHoliday(id: string, organizationId?: string | null): Promise<{ message: string }> {
    this.validateObjectId(id, 'holiday ID');
    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (organizationId) {
      this.validateObjectId(organizationId, 'organization ID');
      filter.organizationId = new Types.ObjectId(organizationId);
    }

    // Use scoped filter for atomic delete (avoids TOCTOU gap)
    const deleted = await this.holidayRepository.deleteOne(filter);

    if (!deleted) {
      throw new NotFoundException(`Holiday with ID ${id} not found`);
    }

    return {
      message: 'Holiday deleted successfully',
    };
  }

  /**
   * Bulk-create holidays for a single organization from an uploaded CSV file.
   *
   * Behaviour:
   * - Parses the CSV (header row + data rows) using `csv-parser`.
   * - Validates each row; rows with validation errors are reported, not imported.
   * - Skips rows that would collide (same date + year) with a holiday already
   *   present in the caller's organization and reports them in `duplicates`.
   * - De-duplicates within the same file (later rows sharing date/year with an
   *   earlier successful row are reported as duplicates).
   *
   * The method is strictly scoped by `organizationId`; super-admin /
   * cross-organization uploads must be blocked at the controller boundary
   * because there is no meaningful "global" holiday concept in this schema.
   */
  async bulkUpload(
    file: Express.Multer.File,
    organizationId: string,
  ): Promise<BulkHolidayUploadResultDtoV2> {
    this.validateObjectId(organizationId, 'organization ID');

    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty');
    }

    const records = await this.parseCsv(file.buffer);

    const result: BulkHolidayUploadResultDtoV2 = {
      totalRecords: records.length,
      successfulImports: 0,
      failedImports: 0,
      duplicates: [],
      errors: [],
      summary: '',
    };

    if (records.length === 0) {
      result.summary = 'No records found in CSV file';
      return result;
    }

    const orgObjectId = new Types.ObjectId(organizationId);

    // Preload existing (date+year) keys for this organization so we can
    // detect duplicates with a single round-trip instead of N checks.
    const existingHolidays = await this.holidayRepository.findAllHolidays({
      organizationId,
    });

    const existingKeys = new Map<string, string>();
    for (const h of existingHolidays) {
      existingKeys.set(this.makeDateYearKey(h.date, h.year), h.name);
    }

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const rowNumber = i + 2; // +1 for header, +1 for 1-indexed human rows

      if (record === undefined) {
        result.errors.push({
          row: rowNumber,
          field: 'General',
          message: 'Empty row',
        });
        result.failedImports++;
        continue;
      }

      const validationErrors = this.validateHolidayCsvRecord(record, rowNumber);
      if (validationErrors.length > 0) {
        result.errors.push(...validationErrors);
        result.failedImports++;
        continue;
      }

      const name = (record['Holiday Name'] ?? '').trim();
      const dateStr = (record['Date (YYYY-MM-DD)'] ?? record.Date ?? '').trim();
      const year = parseInt((record.Year ?? '').trim(), 10);
      const date = new Date(`${dateStr}T00:00:00.000Z`);
      const isMandatory =
        (record['Type (mandatory/optional)'] ?? '').trim().toLowerCase() !== 'optional';
      const description = record.Description?.trim() || undefined;

      const key = this.makeDateYearKey(date, year);
      if (existingKeys.has(key)) {
        const existingName = existingKeys.get(key);
        result.duplicates.push(
          `${name} - A holiday "${existingName}" already exists for date ${dateStr} (${year})`,
        );
        result.failedImports++;
        continue;
      }

      try {
        await this.holidayRepository.create({
          organizationId: orgObjectId,
          name,
          date,
          year,
          isMandatory,
          description,
        });

        existingKeys.set(key, name);
        result.successfulImports++;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unknown error while saving holiday';
        result.errors.push({
          row: rowNumber,
          field: 'General',
          message,
        });
        result.failedImports++;
      }
    }

    result.summary =
      result.successfulImports > 0
        ? `Successfully imported ${result.successfulImports} out of ${result.totalRecords} records.`
        : 'No records were imported successfully.';

    return result;
  }

  // ============================================
  // PRIVATE HELPER METHODS
  // ============================================

  /**
   * Stream-parse a CSV buffer into typed records.
   */
  private parseCsv(buffer: Buffer): Promise<HolidayCsvRecord[]> {
    return new Promise((resolve, reject) => {
      const records: HolidayCsvRecord[] = [];
      Readable.from(buffer)
        .pipe(csv())
        .on('data', (row: HolidayCsvRecord) => records.push(row))
        .on('end', () => resolve(records))
        .on('error', (err: Error) => reject(err));
    });
  }

  /**
   * Validate a single CSV row and return structured errors (empty if valid).
   */
  private validateHolidayCsvRecord(
    record: HolidayCsvRecord,
    rowNumber: number,
  ): BulkHolidayUploadErrorDtoV2[] {
    const errors: BulkHolidayUploadErrorDtoV2[] = [];

    if (!record['Holiday Name']?.trim()) {
      errors.push({
        row: rowNumber,
        field: 'Holiday Name',
        message: 'Holiday name is required',
      });
    }

    const dateValue = (record['Date (YYYY-MM-DD)'] ?? record.Date ?? '').trim();
    if (!dateValue) {
      errors.push({
        row: rowNumber,
        field: 'Date',
        message: 'Date is required',
      });
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
      errors.push({
        row: rowNumber,
        field: 'Date',
        message: 'Date must be in YYYY-MM-DD format',
      });
    } else if (Number.isNaN(new Date(`${dateValue}T00:00:00.000Z`).getTime())) {
      errors.push({
        row: rowNumber,
        field: 'Date',
        message: 'Invalid date value',
      });
    }

    const yearRaw = (record.Year ?? '').trim();
    if (!yearRaw) {
      errors.push({
        row: rowNumber,
        field: 'Year',
        message: 'Year is required',
      });
    } else {
      const yearNum = parseInt(yearRaw, 10);
      if (Number.isNaN(yearNum) || yearNum < 1900 || yearNum > 2100) {
        errors.push({
          row: rowNumber,
          field: 'Year',
          message: 'Year must be a valid number between 1900 and 2100',
        });
      } else if (dateValue && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
        const dateYear = parseInt(dateValue.slice(0, 4), 10);
        if (dateYear !== yearNum) {
          errors.push({
            row: rowNumber,
            field: 'Year',
            message: `Year (${yearNum}) does not match the year in the Date column (${dateYear})`,
          });
        }
      }
    }

    const typeValue = record['Type (mandatory/optional)']?.trim().toLowerCase();
    if (typeValue && !['mandatory', 'optional'].includes(typeValue)) {
      errors.push({
        row: rowNumber,
        field: 'Type',
        message: 'Type must be either "mandatory" or "optional"',
      });
    }

    return errors;
  }

  /**
   * Build a stable key for duplicate detection within a single org.
   */
  private makeDateYearKey(date: Date, year: number): string {
    const iso = date.toISOString().split('T')[0];
    return `${iso}|${year}`;
  }

  /**
   * Validate that date and year are consistent
   */
  private validateDateYearConsistency(date: Date, year: number): void {
    const dateYear = date.getUTCFullYear();

    if (dateYear !== year) {
      throw new BadRequestException(
        `Date year (${dateYear}) does not match provided year (${year})`,
      );
    }
  }

  /**
   * Validate that a string is a valid ObjectId format.
   * Throws BadRequestException with a clean 400 response instead of a 500 BsonError.
   */
  private validateObjectId(id: string, label = 'ID'): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(`Invalid ${label} format`);
    }
  }

  /**
   * Map holiday document to response DTO
   */
  private mapToResponse(doc: HolidayDocumentV2): HolidayResponseDtoV2 {
    return {
      id: (doc._id as Types.ObjectId).toString(),
      organizationId: doc.organizationId?.toString(),
      name: doc.name,
      date: doc.date,
      year: doc.year,
      isMandatory: doc.isMandatory,
      description: doc.description,
      createdAt: (doc as unknown as { createdAt: Date }).createdAt,
      updatedAt: (doc as unknown as { updatedAt: Date }).updatedAt,
    };
  }
}
