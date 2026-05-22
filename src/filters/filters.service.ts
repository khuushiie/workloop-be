import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CreateFilterDto } from "./dto/create-filter.dto";
import { UpdateFilterDto } from "./dto/update-filter.dto";
import { Filters } from "./schemas/filter.schema";
import { User } from "../users/schemas/user.schema";
import { LeaveRequest } from "../leave/schemas/leave-request.schema";
import { AttendanceRegularization } from "../attendance/schemas/attendance-regularization.schema";
import { Timesheet } from "../timesheet/schemas/timesheet.schema";

@Injectable()
export class FiltersService {
  constructor(
    @InjectModel(Filters.name) private filtersModel: Model<Filters>,
    @InjectModel(User.name) private userModel: Model<User>,
    @InjectModel(LeaveRequest.name)
    private leaveRequestModel: Model<LeaveRequest>,
    @InjectModel(AttendanceRegularization.name)
    private arModel: Model<AttendanceRegularization>,
    @InjectModel(Timesheet.name) private timesheetModel: Model<Timesheet>,
  ) {}

  async getActiveCodes(categoryCode: string): Promise<string[]> {
    const key = (categoryCode || "").toLowerCase();
    const filters = await this.filtersModel
      .find({ categoryCode: key, isActive: true })
      .select("filterCode")
      .exec();
    return filters.map((f) => (f.filterCode || "").toLowerCase());
  }

  async getActiveOptions(
    categoryCode: string,
  ): Promise<Array<{ code: string; label: string }>> {
    const key = (categoryCode || "").toLowerCase();
    const filters = await this.filtersModel
      .find({ categoryCode: key, isActive: true })
      .select("filterCode displayName")
      .sort({ displayName: 1 })
      .exec();
    return filters.map((f) => ({
      code: (f.filterCode || "").toLowerCase(),
      label: f.displayName,
    }));
  }

  async findByCategoryCode(
    categoryCode: string,
    skip?: number,
    limit?: number,
  ) {
    const query = this.filtersModel.find({ categoryCode });

    if (skip !== undefined && limit !== undefined) {
      // Paginated response
      const total = await this.filtersModel
        .countDocuments({ categoryCode })
        .exec();
      const filters = await query
        .skip(skip)
        .limit(limit)
        .select("categoryName displayName filterCode categoryCode isActive")
        .exec();

      return {
        data: filters,
        pagination: {
          total,
          skip,
          limit,
          page: Math.floor(skip / limit) + 1,
          totalPages: Math.ceil(total / limit),
        },
      };
    } else {
      // Non-paginated response
      const filters = await query
        .select("categoryName displayName filterCode categoryCode isActive")
        .exec();
      return filters;
    }
  }

  async getAllCategoryCodes() {
    const categories = await this.filtersModel
      .aggregate([
        {
          $group: {
            _id: "$categoryCode",
            categoryName: { $first: "$categoryName" },
            categoryCode: { $first: "$categoryCode" },
          },
        },
        {
          $project: {
            _id: 0,
            categoryName: 1,
            categoryCode: 1,
          },
        },
        {
          $sort: { categoryName: 1 },
        },
      ])
      .exec();

    return categories;
  }

  async create(createFilterDto: CreateFilterDto) {
    try {
      const filter = await this.filtersModel.create(createFilterDto);
      return filter;
    } catch (error) {
      if (error.code === 11000) {
        const duplicateField = error.keyPattern;
        if (duplicateField.displayName && duplicateField.categoryCode) {
          throw new BadRequestException(
            `A config with the name "${createFilterDto.displayName}" already exists in the "${createFilterDto.categoryName}" category.`,
          );
        }
        throw new BadRequestException("This config already exists.");
      }
      throw error;
    }
  }

  async findAll() {
    return await this.filtersModel.find().exec();
  }

  async getAllFiltersWithPagination(skip?: number, limit?: number) {
    const query = this.filtersModel.find({});

    if (skip !== undefined && limit !== undefined) {
      const total = await this.filtersModel.countDocuments({}).exec();
      const filters = await query
        .skip(skip)
        .limit(limit)
        .select("categoryName displayName filterCode categoryCode isActive")
        .sort({ categoryName: 1, displayName: 1 })
        .exec();

      return {
        data: filters,
        pagination: {
          total,
          skip,
          limit,
          page: Math.floor(skip / limit) + 1,
          totalPages: Math.ceil(total / limit),
        },
      };
    } else {
      const filters = await query
        .select("categoryName displayName filterCode categoryCode isActive")
        .sort({ categoryName: 1, displayName: 1 })
        .exec();
      return filters;
    }
  }

  /**
   * Get all filters grouped by category
   * Returns filters organized by category code
   */
  async getAllFiltersGroupedByCategory() {
    const filters = await this.filtersModel
      .find()
      .select("categoryName displayName filterCode categoryCode isActive")
      .sort({ categoryCode: 1, displayName: 1 })
      .exec();

    // Group filters by category
    const groupedFilters: { [key: string]: any } = {};
    const categories: {
      categoryCode: string;
      categoryName: string;
      filters: any[];
    }[] = [];

    filters.forEach((filter) => {
      if (!groupedFilters[filter.categoryCode]) {
        groupedFilters[filter.categoryCode] = {
          categoryCode: filter.categoryCode,
          categoryName: filter.categoryName,
          filters: [],
        };
      }
      groupedFilters[filter.categoryCode].filters.push({
        _id: filter._id,
        displayName: filter.displayName,
        filterCode: filter.filterCode,
        categoryName: filter.categoryName,
        categoryCode: filter.categoryCode,
        isActive: filter.isActive,
      });
    });

    // Convert to array and sort by category name
    Object.values(groupedFilters).forEach((group: any) => {
      categories.push(group);
    });

    categories.sort((a, b) => a.categoryName.localeCompare(b.categoryName));

    return categories;
  }

  async findOne(id: string) {
    return await this.filtersModel.findById(id).exec();
  }

  async update(id: string, updateFilterDto: UpdateFilterDto) {
    try {
      const updated = await this.filtersModel
        .findByIdAndUpdate(id, updateFilterDto, { new: true })
        .exec();
      return updated;
    } catch (error) {
      // Check for MongoDB duplicate key error
      if (error.code === 11000) {
        const duplicateField = error.keyPattern;
        if (duplicateField.displayName && duplicateField.categoryCode) {
          throw new BadRequestException(
            `A config with the name "${updateFilterDto.displayName}" already exists in this category.`,
          );
        }
        throw new BadRequestException("This config already exists.");
      }
      throw error;
    }
  }

  async remove(id: string) {
    const filter = await this.filtersModel.findById(id).exec();
    if (!filter) {
      return null;
    }

    // Only protect active configs that are mapped
    if (filter.isActive) {
      const code = (filter.categoryCode || "").toLowerCase();
      let mappedCount = 0;

      if (code === "department") {
        mappedCount = await this.userModel
          .countDocuments({ department: filter.displayName })
          .exec();
      } else if (code === "leave_status" || code === "leave_statuses") {
        mappedCount = await this.leaveRequestModel
          .countDocuments({ status: filter.filterCode })
          .exec();
      } else if (code === "leave_type" || code === "leave_types") {
        mappedCount = await this.leaveRequestModel
          .countDocuments({ leaveType: filter.filterCode })
          .exec();
      } else if (code === "regularization_status") {
        mappedCount = await this.arModel
          .countDocuments({ status: filter.filterCode })
          .exec();
      } else if (code === "regularization_type") {
        mappedCount = await this.arModel
          .countDocuments({ regularizationType: filter.filterCode })
          .exec();
      } else if (code === "timesheet_status") {
        mappedCount = await this.timesheetModel
          .countDocuments({ status: filter.filterCode })
          .exec();
      }

      if (mappedCount > 0) {
        throw new BadRequestException(
          `This config is already mapped to ${mappedCount} employees. Please update it and mark the config as Inactive before deleting it.`,
        );
      }
    }

    const deleted = await this.filtersModel.findByIdAndDelete(id).exec();
    return deleted;
  }
}
