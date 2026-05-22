import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  SetAssignment,
  SetAssignmentDocument,
  AssignmentStatus,
} from "../schemas/set-assignment.schema";
import { KpiSet, KpiSetDocument } from "../schemas/kpi-set.schema";

@Injectable()
export class SetAssignmentService {
  constructor(
    @InjectModel(SetAssignment.name)
    private setAssignmentModel: Model<SetAssignmentDocument>,
    @InjectModel(KpiSet.name) private kpiSetModel: Model<KpiSetDocument>,
  ) {}

  async assignSetToUser(dto: {
    userId: string;
    setId: string;
  }): Promise<SetAssignment> {
    if (
      !Types.ObjectId.isValid(dto.userId) ||
      !Types.ObjectId.isValid(dto.setId)
    ) {
      throw new BadRequestException("Invalid user ID or set ID");
    }

    const set = await this.kpiSetModel.findById(dto.setId);
    if (!set || !set.isActive) {
      throw new BadRequestException("Set not found or inactive");
    }

    const existing = await this.setAssignmentModel.findOne({
      userId: new Types.ObjectId(dto.userId),
      setId: new Types.ObjectId(dto.setId),
      status: AssignmentStatus.ACTIVE,
    });

    if (existing) {
      throw new BadRequestException("User already has this set assigned");
    }

    const assignment = new this.setAssignmentModel({
      userId: new Types.ObjectId(dto.userId),
      setId: new Types.ObjectId(dto.setId),
      assignedDate: new Date(),
      status: AssignmentStatus.ACTIVE,
    });

    return assignment.save();
  }

  async bulkAssignSets(dto: {
    userIds: string[];
    setIds: string[];
    assignmentMode: "add" | "replace";
  }): Promise<{
    created: number;
    skipped: number;
  }> {
    const { userIds, setIds, assignmentMode } = dto;

    const validUserIds = userIds.filter(
      (id) => id && Types.ObjectId.isValid(id),
    );
    const validSetIds = setIds.filter((id) => id && Types.ObjectId.isValid(id));

    if (validUserIds.length === 0) {
      throw new BadRequestException("No valid user IDs provided");
    }
    if (validSetIds.length === 0) {
      throw new BadRequestException("No valid set IDs provided");
    }

    const sets = await this.kpiSetModel.find({
      _id: { $in: validSetIds.map((id) => new Types.ObjectId(id)) },
      isActive: true,
    });

    if (sets.length !== validSetIds.length) {
      throw new BadRequestException("One or more sets not found or inactive");
    }

    if (assignmentMode === "replace") {
      await this.setAssignmentModel.updateMany(
        {
          userId: { $in: validUserIds.map((id) => new Types.ObjectId(id)) },
          status: AssignmentStatus.ACTIVE,
        },
        {
          $set: { status: AssignmentStatus.INACTIVE },
        },
      );
    }

    const assignments = [];
    let skipped = 0;

    for (const userId of validUserIds) {
      for (const setId of validSetIds) {
        if (assignmentMode === "add") {
          const existing = await this.setAssignmentModel.findOne({
            userId: new Types.ObjectId(userId),
            setId: new Types.ObjectId(setId),
            status: AssignmentStatus.ACTIVE,
          });

          if (existing) {
            skipped++;
            continue;
          }
        }

        assignments.push({
          userId: new Types.ObjectId(userId),
          setId: new Types.ObjectId(setId),
          assignedDate: new Date(),
          status: AssignmentStatus.ACTIVE,
        });
      }
    }

    if (assignments.length > 0) {
      await this.setAssignmentModel.insertMany(assignments);
    }

    return { created: assignments.length, skipped };
  }

  async getUserAssignments(
    userId: string,
    status?: AssignmentStatus,
  ): Promise<SetAssignment[]> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException("Invalid user ID");
    }

    const query: any = { userId: new Types.ObjectId(userId) };
    query.status = status || AssignmentStatus.ACTIVE;

    return this.setAssignmentModel
      .find(query)
      .populate({
        path: "setId",
        populate: { path: "kpis" },
      })
      .sort({ assignedDate: -1 })
      .exec();
  }

  async removeAssignment(assignmentId: string): Promise<SetAssignment> {
    if (!Types.ObjectId.isValid(assignmentId)) {
      throw new BadRequestException("Invalid assignment ID");
    }

    const assignment = await this.setAssignmentModel.findById(assignmentId);
    if (!assignment) {
      throw new NotFoundException("Assignment not found");
    }

    if (assignment.status === AssignmentStatus.INACTIVE) {
      throw new BadRequestException("Assignment is already inactive");
    }

    assignment.status = AssignmentStatus.INACTIVE;
    return assignment.save();
  }

  async removeBulkAssignments(
    assignmentIds: string[],
  ): Promise<{ removedCount: number }> {
    const validIds = assignmentIds.filter((id) => Types.ObjectId.isValid(id));

    if (validIds.length === 0) {
      throw new BadRequestException("No valid assignment IDs provided");
    }

    const result = await this.setAssignmentModel.updateMany(
      {
        _id: { $in: validIds },
        status: AssignmentStatus.ACTIVE,
      },
      {
        $set: { status: AssignmentStatus.INACTIVE },
      },
    );

    return { removedCount: result.modifiedCount };
  }
}
