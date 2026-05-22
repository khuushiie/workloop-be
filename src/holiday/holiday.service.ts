import { Injectable, ConflictException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Holiday, HolidayDocument } from "./schemas/holiday.schema";
import {
  CreateHolidayDto,
  UpdateHolidayDto,
  BulkUploadResultDto,
} from "./dto/holiday.dto";
import { Readable } from "stream";
import csv from "csv-parser";
import { BadRequestException } from "@nestjs/common";

@Injectable()
export class HolidayService {
  constructor(
    @InjectModel(Holiday.name) private holidayModel: Model<HolidayDocument>,
  ) {}

  async create(createHolidayDto: CreateHolidayDto): Promise<Holiday> {
    // Check if a holiday already exists for the same date
    // Use UTC time boundaries to match how MongoDB stores dates
    const startOfDay = new Date(createHolidayDto.date);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(createHolidayDto.date);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const existingHoliday = await this.holidayModel
      .findOne({
        date: { $gte: startOfDay, $lte: endOfDay },
      })
      .exec();

    if (existingHoliday) {
      // Format date as DD-MM-YYYY for error message
      const [year, month, day] = createHolidayDto.date.split("-");
      const formattedDate = `${day}-${month}-${year}`;
      throw new ConflictException(
        `A holiday "${existingHoliday.name}" is already created for this date (${formattedDate})`,
      );
    }

    const createdHoliday = new this.holidayModel(createHolidayDto);
    return createdHoliday.save();
  }

  async findAll({
    year,
    page,
    limit,
  }: {
    year?: number;
    page?: number;
    limit?: number;
  }) {
    const filter = year ? { year } : {};

    // If no pagination parameters provided or invalid, return all data
    const hasValidPage = page !== undefined && !isNaN(page) && page > 0;
    const hasValidLimit = limit !== undefined && !isNaN(limit) && limit > 0;

    if (!hasValidPage && !hasValidLimit) {
      const results = await this.holidayModel
        .find(filter)
        .sort({ date: 1 })
        .exec();

      return results;
    }

    // Use pagination if parameters are provided
    const pageNumber = hasValidPage ? page : 1;
    const limitNumber = hasValidLimit ? limit : 10;
    const total = await this.holidayModel.countDocuments(filter);

    const results = await this.holidayModel
      .find(filter)
      .sort({ date: 1 })
      .skip((pageNumber - 1) * limitNumber)
      .limit(limitNumber)
      .exec();

    return {
      data: results,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  async findOne(id: string): Promise<Holiday> {
    return this.holidayModel.findById(id).exec();
  }

  async update(
    id: string,
    updateHolidayDto: UpdateHolidayDto,
  ): Promise<Holiday> {
    // If date is being updated, check for duplicate
    if (updateHolidayDto.date) {
      // Use UTC time boundaries to match how MongoDB stores dates
      const startOfDay = new Date(updateHolidayDto.date);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date(updateHolidayDto.date);
      endOfDay.setUTCHours(23, 59, 59, 999);

      const existingHoliday = await this.holidayModel
        .findOne({
          date: { $gte: startOfDay, $lte: endOfDay },
          _id: { $ne: id }, // Exclude the current holiday being updated
        })
        .exec();

      if (existingHoliday) {
        // Format date as DD-MM-YYYY for error message
        const [year, month, day] = updateHolidayDto.date.split("-");
        const formattedDate = `${day}-${month}-${year}`;
        throw new ConflictException(
          `A holiday "${existingHoliday.name}" is already created for this date (${formattedDate})`,
        );
      }
    }

    return this.holidayModel
      .findByIdAndUpdate(id, updateHolidayDto, { new: true })
      .exec();
  }

  async remove(id: string): Promise<Holiday> {
    return this.holidayModel.findByIdAndDelete(id).exec();
  }

  async getCurrentYearHolidays(): Promise<Holiday[]> {
    const currentYear = new Date().getFullYear();
    return this.holidayModel
      .find({ year: currentYear })
      .sort({ date: 1 })
      .exec();
  }

  async bulkUpload(file: Express.Multer.File): Promise<BulkUploadResultDto> {
    const results: BulkUploadResultDto = {
      success: false,
      message: "",
      data: {
        totalRecords: 0,
        successfulImports: 0,
        failedImports: 0,
        duplicates: [],
        errors: [],
      },
    };

    try {
      const records: any[] = [];
      const stream = Readable.from(file.buffer);

      await new Promise((resolve, reject) => {
        stream
          .pipe(csv())
          .on("data", (data) => records.push(data))
          .on("end", resolve)
          .on("error", reject);
      });

      if (records.length === 0) {
        throw new BadRequestException("No records found in CSV file");
      }

      results.data!.totalRecords = records.length;
      const existingDates = new Map<string, string>(); // Map of date string (YYYY-MM-DD) -> holiday name

      // Get existing holidays for duplicate checking (by date)
      const existingHolidayRecords = await this.holidayModel
        .find()
        .select("name date");
      existingHolidayRecords.forEach((holiday) => {
        // Convert Date object to YYYY-MM-DD string for comparison
        const dateStr =
          holiday.date instanceof Date
            ? holiday.date.toISOString().split("T")[0]
            : String(holiday.date).split("T")[0];
        existingDates.set(dateStr, holiday.name);
      });

      for (let i = 0; i < records.length; i++) {
        const record = records[i];
        const rowNumber = i + 2; // +2 because CSV has header and we're 0-indexed

        try {
          // Validate required fields
          const validationErrors = this.validateHolidayRecord(
            record,
            rowNumber,
          );
          if (validationErrors.length > 0) {
            results.data!.errors.push(...validationErrors);
            results.data!.failedImports++;
            continue;
          }

          // Check for duplicates by date
          const holidayDate =
            record["Date (YYYY-MM-DD)"]?.trim() || record["Date"]?.trim();
          if (existingDates.has(holidayDate)) {
            const existingName = existingDates.get(holidayDate);
            results.data!.duplicates.push(
              `${record["Holiday Name"]} - A holiday "${existingName}" already exists for date ${holidayDate}`,
            );
            results.data!.failedImports++;
            continue;
          }

          // Create holiday data
          const holidayData = this.mapCSVRecordToHoliday(record);

          // Create the holiday (bypass the duplicate check since we already validated)
          const createdHoliday = new this.holidayModel(holidayData);
          await createdHoliday.save();

          // Add to existing map to prevent duplicates within the same file
          existingDates.set(holidayDate, holidayData.name);

          results.data!.successfulImports++;
        } catch (error) {
          console.error(`Error processing row ${rowNumber}:`, error);
          results.data!.errors.push({
            row: rowNumber,
            field: "General",
            message: error.message || "Unknown error occurred",
          });
          results.data!.failedImports++;
        }
      }

      results.success = results.data!.successfulImports > 0;
      results.message =
        results.data!.successfulImports > 0
          ? `Successfully imported ${results.data!.successfulImports} out of ${results.data!.totalRecords} records.`
          : "No records were imported successfully.";

      return results;
    } catch (error) {
      console.error("Bulk upload error:", error);
      results.message = error.message || "Bulk upload failed";
      return results;
    }
  }

  private validateHolidayRecord(
    record: any,
    rowNumber: number,
  ): Array<{ row: number; field: string; message: string }> {
    const errors: Array<{ row: number; field: string; message: string }> = [];

    // Check required fields
    if (!record["Holiday Name"]?.trim()) {
      errors.push({
        row: rowNumber,
        field: "Holiday Name",
        message: "Holiday name is required",
      });
    }

    if (!record["Date (YYYY-MM-DD)"]?.trim()) {
      errors.push({
        row: rowNumber,
        field: "Date",
        message: "Date is required",
      });
    } else {
      // Validate date format (YYYY-MM-DD)
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(record["Date (YYYY-MM-DD)"])) {
        errors.push({
          row: rowNumber,
          field: "Date",
          message: "Date must be in YYYY-MM-DD format",
        });
      } else {
        const date = new Date(record["Date (YYYY-MM-DD)"]);
        if (isNaN(date.getTime())) {
          errors.push({
            row: rowNumber,
            field: "Date",
            message: "Invalid date",
          });
        }
      }
    }

    if (!record["Year"]?.trim()) {
      errors.push({
        row: rowNumber,
        field: "Year",
        message: "Year is required",
      });
    } else {
      const year = parseInt(record["Year"], 10);
      if (isNaN(year) || year < 1900 || year > 2100) {
        errors.push({
          row: rowNumber,
          field: "Year",
          message: "Year must be a valid number between 1900 and 2100",
        });
      }
    }

    // Validate isMandatory field
    if (
      record["Type (mandatory/optional)"] &&
      !["mandatory", "optional"].includes(
        record["Type (mandatory/optional)"].toLowerCase(),
      )
    ) {
      errors.push({
        row: rowNumber,
        field: "Type",
        message: 'Type must be either "mandatory" or "optional"',
      });
    }

    return errors;
  }

  private mapCSVRecordToHoliday(record: any): CreateHolidayDto {
    return {
      name: record["Holiday Name"].trim(),
      date: record["Date (YYYY-MM-DD)"].trim(),
      year: parseInt(record["Year"], 10),
      isMandatory:
        record["Type (mandatory/optional)"]?.toLowerCase() === "mandatory" ||
        record["Type (mandatory/optional)"]?.toLowerCase() === "true" ||
        record["Type (mandatory/optional)"] === "1",
      description: record["Description"]?.trim() || "",
    };
  }
}
