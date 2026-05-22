import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types, isValidObjectId } from "mongoose";
import { User, UserDocument } from "./schemas/user.schema";
import { IUserResponse } from "../common/interfaces/user.interface";
import { PaginationDto, PaginatedResponse } from "../common/dto/pagination.dto";
import { createSafeRegexQuery } from "../common/utils/regex-sanitizer";
import { UserRole } from "src/common/enum/user-role.enum";

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async findAll(
    paginationDto?: PaginationDto,
    excludeAdmins: boolean = false,
    onlyActive: boolean = false,
  ): Promise<IUserResponse[] | PaginatedResponse<IUserResponse>> {
    // Base query - exclude admin users if requested
    const baseQuery = excludeAdmins ? { role: { $ne: UserRole.ADMIN } } : {};

    // If no pagination parameters provided, return all users
    if (
      !paginationDto ||
      (paginationDto.page === undefined &&
        paginationDto.limit === undefined &&
        !paginationDto.search &&
        !paginationDto.department)
    ) {
      const filter: any = { ...baseQuery };
      if (paginationDto?.department) {
        filter.department = paginationDto.department;
      }

      const users = await this.userModel
        .find({
          ...baseQuery,
          ...(onlyActive ? { status: "active" } : {}),
          ...(paginationDto?.department
            ? { department: paginationDto.department }
            : {}),
        })
        .sort({ firstName: 1, lastName: 1 })
        .lean()
        .exec();

      const allManagerIds = new Set<string>();

      users.forEach((user) => {
        const addIdToSet = (id: any) => {
          if (id && isValidObjectId(id)) {
            allManagerIds.add(id.toString());
          }
        };

        addIdToSet(user.reportingManager);
        addIdToSet(user.functionalManager);
      });

      const managers =
        allManagerIds.size > 0
          ? await this.userModel
              .find({ _id: { $in: Array.from(allManagerIds) } })
              .select("firstName lastName")
              .lean()
              .exec()
          : [];

      const managerNameMap = new Map<string, string>();

      managers.forEach((m: any) => {
        const fullName = `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim();
        if (fullName) {
          managerNameMap.set(m._id.toString(), fullName);
        }
      });

      return users.map((user) => {
        const resolveManagerName = (managerId: any) => {
          if (!managerId) return null;
          const idStr = managerId.toString();
          if (managerNameMap.has(idStr)) {
            return managerNameMap.get(idStr);
          }
          return null;
        };
        return {
          id: user._id.toString(),
          username: user.username,
          firstName: user.firstName,
          lastName: user.lastName || null,
          profilePic: user.profilePic,
          email: user.email,
          workEmail: user.workEmail,
          role: user.role,
          department: user.department,
          joinDate: user.joinDate,
          reportingManager: user.reportingManager,
          functionalManager: user.functionalManager,
          reportingManagerName: resolveManagerName(user.reportingManager),
          functionalManagerName: resolveManagerName(user.functionalManager),
          isSuperAdmin: !!user.isSuperAdmin,
          status: user.status,
        };
      });
    }

    // Return paginated results (with defaults if pagination is requested)
    const page = paginationDto.page ?? 1;
    const limit = paginationDto.limit ?? 10;
    const { search, department } = paginationDto;
    const skip = (page - 1) * limit;

    // Build search query using safe regex sanitization
    const searchQuery = search
      ? createSafeRegexQuery(search, [
          "firstName",
          "lastName",
          "email",
          "workEmail",
          "username",
          "employeeId",
        ])
      : {};

    // Combine base query with search query
    const query: any = { ...baseQuery, ...searchQuery };
    if (department) {
      query.department = department;
    }

    // Get total count
    const total = await this.userModel.countDocuments(query);

    // Get paginated results
    const users = await this.userModel
      .find(query)
      .skip(skip)
      .limit(limit)
      .sort({ firstName: 1, lastName: 1 })
      .lean()
      .exec();

    // Manually resolve manager names to avoid populate casting invalid ObjectIds
    const allManagerIds = new Set<string>();

    users.forEach((user) => {
      const addIdToSet = (id: any) => {
        if (id && isValidObjectId(id)) {
          allManagerIds.add(id.toString());
        }
      };

      addIdToSet(user.reportingManager);
      addIdToSet(user.functionalManager);
    });

    const managers =
      allManagerIds.size > 0
        ? await this.userModel
            .find({ _id: { $in: Array.from(allManagerIds) } })
            .select("firstName lastName")
            .lean()
            .exec()
        : [];

    const managerNameMap = new Map<string, string>();

    managers.forEach((m: any) => {
      const fullName = `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim();
      if (fullName) {
        managerNameMap.set(m._id.toString(), fullName);
      }
    });

    const data = users.map((user) => {
      const resolveManagerName = (managerId: any) => {
        if (!managerId) return null;
        const idStr = managerId.toString();
        if (managerNameMap.has(idStr)) {
          return managerNameMap.get(idStr);
        }
        return null;
      };
      return {
        id: user._id.toString(),
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName || null,
        profilePic: user.profilePic,
        email: user.email,
        workEmail: user.workEmail,
        role: user.role,
        department: user.department,
        joinDate: user.joinDate,
        reportingManager: user.reportingManager,
        functionalManager: user.functionalManager,
        reportingManagerName: resolveManagerName(user.reportingManager),
        functionalManagerName: resolveManagerName(user.functionalManager),
        isSuperAdmin: !!user.isSuperAdmin,
        status: user.status,
      };
    });

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findById(id: string): Promise<IUserResponse> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException("User not found");
    }

    return {
      id: user._id.toString(),
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName || null,
      email: user.email,
      workEmail: user.workEmail,
      role: user.role,
      department: user.department,
      joinDate: user.joinDate,
      isSuperAdmin: !!user.isSuperAdmin,
      status: user.status,
    };
  }

  async findByUsername(username: string): Promise<IUserResponse | null> {
    const user = await this.userModel.findOne({ username }).exec();
    if (!user) {
      return null;
    }

    return {
      id: user._id.toString(),
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName || null,
      email: user.email,
      workEmail: user.workEmail,
      role: user.role,
      department: user.department,
      joinDate: user.joinDate,
      isSuperAdmin: !!user.isSuperAdmin,
      status: user.status,
    };
  }

  async getStats() {
    const totalUsers = await this.userModel.countDocuments();
    const adminUsers = await this.userModel.countDocuments({
      role: UserRole.ADMIN,
    });
    const hrUsers = await this.userModel.countDocuments({ role: UserRole.HR });
    const managerUsers = await this.userModel.countDocuments({
      role: UserRole.MANAGER,
    });
    const employeeUsers = await this.userModel.countDocuments({
      role: UserRole.EMPLOYEE,
    });

    return {
      total: totalUsers,
      admins: adminUsers,
      users: hrUsers + managerUsers + employeeUsers,
    };
  }

  /**
   * Get reportees for a manager
   * @param managerId - The ID of the manager
   * @param includeFunctional - If true, includes functional manager reportees (default: true)
   * @param includeNested - If true, recursively gets nested reportees (default: false)
   * @returns Array of reportee user IDs
   */
  async getReportees(
    managerId: string,
    includeFunctional: boolean = true,
    includeNested: boolean = false,
  ): Promise<string[]> {
    const managerObjectId = new Types.ObjectId(managerId);
    const reporteeIds = new Set<string>();

    // Get direct reportees (reporting manager)
    const directReportees = await this.userModel
      .find({
        $or: [
          { reportingManager: managerId },
          { reportingManager: managerObjectId },
        ],
      })
      .select("_id")
      .exec();

    directReportees.forEach((user) => reporteeIds.add(user._id.toString()));

    if (includeFunctional) {
      // Also get functional manager reportees
      const functionalReportees = await this.userModel
        .find({
          $or: [
            { functionalManager: managerId },
            { functionalManager: managerObjectId },
          ],
        })
        .select("_id")
        .exec();

      functionalReportees.forEach((user) =>
        reporteeIds.add(user._id.toString())
      );
    }

    if (includeNested) {
      // Recursively get indirect reportees (reportees of reportees)
      const currentReportees = [...reporteeIds];
      for (const reporteeId of currentReportees) {
        const nestedReportees = await this.getReportees(
          reporteeId,
          includeFunctional,
          true
        );
        nestedReportees.forEach((id) => reporteeIds.add(id));
      }
    }

    return Array.from(reporteeIds);
  }

  async getReporteesAsUsers(
    managerId: string,
    onlyActive: boolean = true,
    includeFunctional: boolean = true
  ): Promise<Partial<IUserResponse>[]> {
    const reporteeIds = await this.getReportees(
      managerId,
      includeFunctional,
      false
    );

    if (reporteeIds.length === 0) {
      return [];
    }

    const query: any = {
      _id: { $in: reporteeIds.map((id) => new Types.ObjectId(id)) },
    };

    if (onlyActive) {
      query.status = "active";
    }

    const users = await this.userModel
      .find(query)
      .sort({ firstName: 1, lastName: 1 })
      .lean()
      .exec();

    // Get manager names for reportingManager and functionalManager
    const allManagerIds = new Set<string>();
    users.forEach((user) => {
      const addIdToSet = (id: any) => {
        if (id && isValidObjectId(id)) {
          allManagerIds.add(id.toString());
        }
      };
      addIdToSet(user.reportingManager);
      addIdToSet(user.functionalManager);
    });

    const managers =
      allManagerIds.size > 0
        ? await this.userModel
            .find({ _id: { $in: Array.from(allManagerIds) } })
            .select("firstName lastName")
            .lean()
            .exec()
        : [];

    const managerNameMap = new Map<string, string>();
    managers.forEach((m: any) => {
      const fullName = `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim();
      if (fullName) {
        managerNameMap.set(m._id.toString(), fullName);
      }
    });

    return users.map((user) => {
      const resolveManagerName = (managerId: any) => {
        if (!managerId) return null;
        const idStr = managerId.toString();
        if (managerNameMap.has(idStr)) {
          return managerNameMap.get(idStr);
        }
        return null;
      };
      return {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName || null,
        role: user.role,
        department: user.department,
        reportingManagerName: resolveManagerName(user.reportingManager),
        functionalManagerName: resolveManagerName(user.functionalManager),
      };
    });
  }


  async getManagerDropdown(type?: 'functional' | 'reporting'): Promise<any[]> {
    const fieldToQuery = type === 'functional' ?   '$functionalManager' : 
                         type === 'reporting' ? '$reportingManager' : 
                         ['$functionalManager', '$reportingManager']; 

    return this.userModel.aggregate([
      {
        $project: {
          managerIds: {
            $filter: {
              input: Array.isArray(fieldToQuery) ? fieldToQuery : [fieldToQuery],
              as: 'id',
              cond: { $ne: ['$$id', null] }
            }
          }
        }
      },
      { $unwind: '$managerIds' },
      { $group: { _id: '$managerIds' } },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'info'
        }
      },
      { $unwind: '$info' },
      {
        $project: {
          _id: 0,
          value: '$info._id',
          label: { 
            $concat: [
              '$info.firstName', 
              ' ', 
              { $ifNull: ['$info.lastName', ''] },
            ] 
          }
        }
      },
      { $sort: { label: 1 } }
    ]).exec();
  }

}
