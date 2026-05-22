import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Kpi, KpiDocument } from "../schemas/kpi.schema";
import { KpiSet, KpiSetDocument } from "../schemas/kpi-set.schema";
import {
  KpiAssignment,
  KpiAssignmentDocument,
} from "../schemas/assignment.schema";
import { User, UserDocument } from "../../users/schemas/user.schema";

@Injectable()
export class KpisService {
  constructor(
    @InjectModel(Kpi.name) private readonly model: Model<KpiDocument>,
    @InjectModel(KpiAssignment.name)
    private readonly assignmentModel: Model<KpiAssignmentDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(KpiSet.name)
    private readonly kpiSetModel: Model<KpiSetDocument>,
  ) {}

  async create(dto: Partial<Kpi>) {
    // Auto-generate a code from name if not provided
    let payload: any = { ...dto };
    if (!payload.code && payload.name) {
      const base = String(payload.name)
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
      let candidate = base || `KPI_${Date.now()}`;
      // Ensure uniqueness by appending a counter if necessary
      let suffix = 1;
      while (await this.model.exists({ code: candidate })) {
        suffix += 1;
        candidate = `${base}_${suffix}`;
      }
      payload.code = candidate;
    }
    return this.model.create(payload);
  }

  findAll(filters?: { activeOnly?: string | boolean }) {
    // Return KPIs based on activeOnly flag (default true)
    const activeOnly = filters?.activeOnly;
    const isActiveFilter =
      activeOnly === undefined ||
      activeOnly === null ||
      activeOnly === true ||
      activeOnly === "true";
    const query = isActiveFilter ? { isActive: true } : {};
    return this.model.find(query).lean();
  }

  async update(id: string, dto: any) {
    // If attempting to deactivate a KPI, ensure no active assignments or set links exist
    if (dto && dto.isActive === false) {
      const kpiId = new Types.ObjectId(id);
      const statusFilter = { $in: ["ACTIVE", "active"] as const };

      // Count all active assignments for this KPI
      const totalActiveAssignments = await this.assignmentModel.countDocuments({
        kpiId,
        status: statusFilter,
      });

      // Count active KPI sets that include this KPI
      const totalActiveSets = await this.kpiSetModel.countDocuments({
        isActive: true,
        kpis: kpiId,
      });

      if (totalActiveAssignments > 0) {
        // Get first 3 user names assigned to this KPI
        const firstThreeAssignments = await this.assignmentModel
          .find({ kpiId, status: statusFilter })
          .limit(3)
          .select("userId")
          .lean();

        const userIds = firstThreeAssignments
          .map((a) => (a as any).userId)
          .filter(Boolean)
          .map((u: any) => new Types.ObjectId(u));

        const users = userIds.length
          ? await this.userModel
              .find({ _id: { $in: userIds } })
              .select("firstName lastName email workEmail")
              .lean()
          : [];

        const firstThreeNames = users.map((u) => {
          const full = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim();
          return full || u.workEmail || u.email || "Unnamed User";
        });

        throw new BadRequestException({
          message:
            `Cannot deactivate KPI while it is assigned to ${totalActiveAssignments} user(s). ` +
            `First three: ${firstThreeNames.join(", ")}. Remove it from these users before deactivation.`,
          code: "KPI_DEACTIVATION_BLOCKED",
          totalAssignedUsers: totalActiveAssignments,
          firstThreeUsers: firstThreeNames,
        });
      }

      if (totalActiveSets > 0) {
        throw new BadRequestException({
          message: `Cannot deactivate KPI because it is included in ${totalActiveSets} active set(s). Remove it from those set(s) first.`,
          code: "KPI_IN_ACTIVE_SETS",
          totalActiveSets,
        });
      }
    }
    return this.model.findByIdAndUpdate(id, dto, { new: true });
  }

  async delete(id: string) {
    let kpiId: Types.ObjectId;
    try {
      kpiId = new Types.ObjectId(id);
    } catch (error) {
      throw new BadRequestException("Invalid KPI ID format");
    }

    const kpi = await this.model.findById(kpiId);
    if (!kpi) {
      throw new NotFoundException("KPI not found");
    }

    const setsWithKpi = await this.kpiSetModel
      .find({ kpis: kpiId })
      .select("name code")
      .lean();

    if (setsWithKpi.length > 0) {
      const setNames = setsWithKpi.map((set) => set.name || set.code);
      throw new BadRequestException({
        message: `The KPI is already associated to sets ${setNames.join(", ")}`,
        code: "KPI_ASSOCIATED_WITH_SETS",
        associatedSets: setsWithKpi.map((set) => ({
          name: set.name,
          code: set.code,
        })),
      });
    }
    const totalAssignments = await this.assignmentModel.countDocuments({
      kpiId,
    });

    if (totalAssignments > 0) {
      throw new BadRequestException({
        message: `The KPI is already assigned to ${totalAssignments} user(s). Remove all assignments before deleting.`,
        code: "KPI_ASSOCIATED_WITH_USERS",
        totalAssignments,
      });
    }

    // If no associations, delete the KPI
    const deletedKpi = await this.model.findByIdAndDelete(kpiId);
    if (!deletedKpi) {
      throw new NotFoundException("KPI not found");
    }

    return {
      message: "KPI deleted successfully",
      deletedKpi: {
        id: deletedKpi._id,
        code: deletedKpi.code,
        name: deletedKpi.name,
      },
    };
  }
}
