import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, FilterQuery, Types, isValidObjectId } from "mongoose";
import { KpiScore, KpiScoreDocument } from "../schemas/score.schema";

@Injectable()
export class KpiScoresService {
  constructor(
    @InjectModel(KpiScore.name) private readonly model: Model<KpiScoreDocument>,
  ) {}

  async create(dto: Partial<KpiScore>) {
    // Normalize identifiers
    const payload: any = { ...dto };
    if (payload.userId && typeof payload.userId === "string") {
      if (!isValidObjectId(payload.userId)) {
        throw new BadRequestException("Invalid userId");
      }
      payload.userId = new Types.ObjectId(payload.userId);
    }
    if (payload.kpiId && typeof payload.kpiId === "string") {
      if (!isValidObjectId(payload.kpiId)) {
        throw new BadRequestException("Invalid kpiId");
      }
      payload.kpiId = new Types.ObjectId(payload.kpiId);
    }
    if (payload.periodType && typeof payload.periodType === "string") {
      payload.periodType = payload.periodType.toUpperCase();
    }
    return this.model.create(payload);
  }

  async bulk(items: Partial<KpiScore>[]) {
    const normalized = items.map((item) => {
      const payload: any = { ...item };
      if (payload.userId && typeof payload.userId === "string") {
        if (isValidObjectId(payload.userId)) {
          payload.userId = new Types.ObjectId(payload.userId);
        }
      }
      if (payload.kpiId && typeof payload.kpiId === "string") {
        if (isValidObjectId(payload.kpiId)) {
          payload.kpiId = new Types.ObjectId(payload.kpiId);
        }
      }
      if (payload.periodType && typeof payload.periodType === "string") {
        payload.periodType = payload.periodType.toUpperCase();
      }
      return payload;
    });
    return this.model.insertMany(normalized, { ordered: false });
  }

  async list(q: any) {
    const filter: FilterQuery<KpiScoreDocument> = {};

    // Basic filters
    if (q.userId) {
      if (!isValidObjectId(q.userId)) {
        throw new BadRequestException("Invalid userId");
      }
      filter.userId = new Types.ObjectId(q.userId);
    }
    if (q.kpiId) {
      if (!isValidObjectId(q.kpiId)) {
        throw new BadRequestException("Invalid kpiId");
      }
      filter.kpiId = new Types.ObjectId(q.kpiId);
    }
    if (q.periodType) filter.periodType = q.periodType.toUpperCase();

    // Date range filtering
    if (q.periodStartDate) {
      filter.periodStartDate = new Date(q.periodStartDate);
    }

    if (q.periodEndDate) {
      filter.periodStartDate = {
        ...filter.periodStartDate,
        $lte: new Date(q.periodEndDate),
      };
    }

    // Date range for specific period
    if (q.startDate && q.endDate) {
      filter.periodStartDate = {
        $gte: new Date(q.startDate),
        $lte: new Date(q.endDate),
      };
    }

    // Sort by period start date descending (most recent first)
    const query = this.model.find(filter).sort({ periodStartDate: -1 });

    // Add pagination if needed
    if (q.limit) {
      query.limit(parseInt(q.limit));
    }

    if (q.skip) {
      query.skip(parseInt(q.skip));
    }

    return query.lean().exec();
  }

  // Get scores for a specific user and period range
  async getUserScoresForPeriod(
    userId: string,
    periodType: string,
    startDate: Date,
    endDate: Date,
  ) {
    if (!isValidObjectId(userId)) {
      throw new BadRequestException("Invalid userId");
    }
    return this.model
      .find({
        userId: new Types.ObjectId(userId),
        periodType: periodType.toUpperCase(),
        periodStartDate: {
          $gte: startDate,
          $lte: endDate,
        },
      })
      .sort({ periodStartDate: -1 })
      .lean()
      .exec();
  }

  // Get scores for multiple users in a period
  async getScoresForPeriod(
    periodType: string,
    startDate: Date,
    endDate: Date,
    userIds?: string[],
  ) {
    const filter: FilterQuery<KpiScoreDocument> = {
      periodType: periodType.toUpperCase(),
      periodStartDate: {
        $gte: startDate,
        $lte: endDate,
      },
    };

    if (userIds && userIds.length > 0) {
      const validIds = userIds
        .filter((id) => isValidObjectId(id))
        .map((id) => new Types.ObjectId(id));
      if (validIds.length > 0) {
        filter.userId = { $in: validIds };
      } else {
        // If none are valid, return empty result fast
        return [];
      }
    }

    return this.model.find(filter).sort({ periodStartDate: -1 }).lean().exec();
  }
}
