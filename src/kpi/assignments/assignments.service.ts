/**
 * @deprecated This service is deprecated. Use SetScoresService for set-based KPI scoring.
 * This is kept for backward compatibility and data migration purposes only.
 */

import { Injectable, BadRequestException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, FilterQuery, Types } from "mongoose";
import {
  KpiAssignment,
  KpiAssignmentDocument,
} from "../schemas/assignment.schema";
import { Kpi, KpiDocument } from "../schemas/kpi.schema";

@Injectable()
export class KpiAssignmentsService {
  constructor(
    @InjectModel(KpiAssignment.name)
    private readonly model: Model<KpiAssignmentDocument>,
    @InjectModel(Kpi.name) private readonly kpiModel: Model<KpiDocument>,
  ) {}

  async create(dto: Partial<KpiAssignment>) {
    return this.model.create(dto);
  }

  async createBulk(dtos: Partial<KpiAssignment>[]) {
    const normalizedDtos = dtos.map((dto) => ({
      ...dto,
      userId: new Types.ObjectId(dto.userId),
      kpiId: new Types.ObjectId(dto.kpiId),
    }));
    return this.model.insertMany(normalizedDtos);
  }

  async createBulkMultiUser(dto: {
    userIds: string[];
    kpiIds: string[];
    assignmentMode: "add" | "replace";
    assignedBy: string;
  }) {
    const { userIds, kpiIds, assignmentMode, assignedBy } = dto;

    if (assignmentMode === "replace") {
      await this.model.updateMany(
        {
          userId: { $in: userIds.map((id) => new Types.ObjectId(id)) },
          status: "ACTIVE",
        },
        {
          $set: {
            status: "INACTIVE",
            effectiveTo: new Date(),
          },
        },
      );
    }

    const assignments = [];
    for (const userId of userIds) {
      for (const kpiId of kpiIds) {
        const existing = await this.model
          .findOne({
            userId: new Types.ObjectId(userId),
            kpiId: new Types.ObjectId(kpiId),
            status: "ACTIVE",
          })
          .lean();

        if (existing && assignmentMode === "add") {
          continue;
        }

        assignments.push({
          userId: new Types.ObjectId(userId),
          kpiId: new Types.ObjectId(kpiId),
          status: "ACTIVE",
          effectiveFrom: new Date(),
          assignedBy,
        });
      }
    }

    if (assignments.length > 0) {
      return this.model.insertMany(assignments);
    }
    return [];
  }

  async removeAssignment(assignmentId: string, removedBy: string) {
    const assignment = await this.model.findById(assignmentId);
    if (!assignment) {
      throw new BadRequestException("Assignment not found");
    }

    assignment.status = "INACTIVE";
    assignment.effectiveTo = new Date();
    assignment.removedBy = removedBy;
    assignment.removedAt = new Date();

    return assignment.save();
  }

  async removeBulkAssignments(assignmentIds: string[], removedBy: string) {
    const result = await this.model.updateMany(
      { _id: { $in: assignmentIds }, status: "ACTIVE" },
      {
        $set: {
          status: "INACTIVE",
          effectiveTo: new Date(),
          removedBy,
          removedAt: new Date(),
        },
      },
    );

    return {
      message: `Successfully removed ${result.modifiedCount} assignments`,
      removedCount: result.modifiedCount,
    };
  }

  list(q: any) {
    const filter: FilterQuery<KpiAssignmentDocument> = {};
    if (q.userId) filter.userId = new Types.ObjectId(q.userId);
    if (q.kpiId) filter.kpiId = new Types.ObjectId(q.kpiId);
    if (q.status) {
      filter.status = q.status;
    } else {
      filter.status = { $in: ["ACTIVE", "active"] };
    }

    return this.model.find(filter).lean();
  }

  listAll(q: any) {
    const filter: FilterQuery<KpiAssignmentDocument> = {};
    if (q.userId) filter.userId = new Types.ObjectId(q.userId);
    if (q.kpiId) filter.kpiId = new Types.ObjectId(q.kpiId);
    if (q.status) filter.status = q.status;
    return this.model.find(filter).lean();
  }

  update(dto: any) {
    const { id, ...rest } = dto;
    return this.model.findByIdAndUpdate(id, rest, { new: true });
  }

  async updateUserAssignments(userId: string, kpiIds: string[]) {
    await this.model.updateMany(
      {
        status: "ACTIVE",
        userId: new Types.ObjectId(userId),
      },
      {
        $set: {
          status: "INACTIVE",
          effectiveTo: new Date(),
          removedAt: new Date(),
        },
      },
    );

    const assignments = kpiIds.map((kpiId) => ({
      userId: new Types.ObjectId(userId),
      kpiId: new Types.ObjectId(kpiId),
      status: "ACTIVE",
      effectiveFrom: new Date(),
    }));

    if (assignments.length > 0) {
      await this.model.insertMany(assignments);
    }

    return {
      message: `Successfully updated assignments for user`,
      updatedCount: assignments.length,
    };
  }

  async deactivateUserAssignments(userId: string, kpiIds: string[]) {
    const kpiObjectIds = kpiIds.map((id) => new Types.ObjectId(id));
    const result = await this.model.updateMany(
      {
        status: "ACTIVE",
        userId: new Types.ObjectId(userId),
        kpiId: { $in: kpiObjectIds },
      },
      {
        $set: {
          status: "INACTIVE",
          effectiveTo: new Date(),
          removedAt: new Date(),
        },
      },
    );

    return {
      message: `Successfully deactivated ${result.modifiedCount} KPI assignments`,
      deactivatedCount: result.modifiedCount,
    };
  }
}
