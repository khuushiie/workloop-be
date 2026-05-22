import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import {
  KpiSet,
  KpiSetDocument,
  TimeLineType,
} from "../schemas/kpi-set.schema";
import { Model, Types } from "mongoose";
import { Kpi, KpiDocument } from "../schemas/kpi.schema";

@Injectable()
export class KpiSetService {
  constructor(
    @InjectModel(KpiSet.name)
    private kpiSetModel: Model<KpiSetDocument>,
    @InjectModel(Kpi.name)
    private kpiModel: Model<KpiDocument>,
  ) {}

  async create(createSetDto: {
    code: string;
    name: string;
    description?: string;
    timeline: string;
    kpis: string[];
    minKpisToComplete?: number;
  }): Promise<KpiSet> {
    const { kpis } = createSetDto;

    // Validate KPI count: minimum 1, maximum 20
    if (kpis.length < 1) {
      throw new BadRequestException("Set must have at least 1 KPI");
    }
    if (kpis.length > 20) {
      throw new BadRequestException("Set cannot have more than 20 KPIs");
    }

    const kpiDocs = await this.kpiModel.find({
      _id: { $in: kpis.map((id) => new Types.ObjectId(id)) },
      isActive: true,
    });
    if (kpiDocs.length !== kpis.length) {
      throw new BadRequestException("One or more KPIs not found or inactive");
    }

    const existing = await this.kpiSetModel.findOne({
      code: createSetDto.code,
    });
    if (existing) {
      throw new BadRequestException(
        `Set code '${createSetDto.code}' already exists`,
      );
    }

    const set = new this.kpiSetModel({
      ...createSetDto,
      kpis: kpis.map((id) => new Types.ObjectId(id)),
      points: 1,
    });

    return set.save();
  }

  async findAll(filters?: {
    timelineType?: TimeLineType;
    isActive?: boolean;
  }): Promise<KpiSet[]> {
    const query: any = {};
    if (filters?.timelineType) {
      query.timeline = filters.timelineType;
    }
    if (filters?.isActive !== undefined) {
      query.isActive = filters.isActive;
    } else {
      query.isActive = true; // Default to active sets only
    }
    return this.kpiSetModel
      .find(query)
      .populate("kpis")
      .sort({ createdAt: -1 })
      .exec();
  }

  async findById(id: string): Promise<KpiSet | null> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException("Invalid Set ID");
    }
    const set = await this.kpiSetModel.findById(id).populate("kpis").exec();

    if (!set) {
      throw new BadRequestException("Set not found");
    }
    return set;
  }

  async update(id: string, updateDto: Partial<KpiSet>): Promise<KpiSet> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException("Invalid Set ID");
    }

    if (updateDto.kpis) {
      const existingSet = await this.kpiSetModel.findById(id);
      if (!existingSet) {
        throw new BadRequestException("Set not found");
      }

      const kpis = updateDto.kpis;

      // Validate KPI count: minimum 1, maximum 20
      if (kpis.length < 1) {
        throw new BadRequestException("Set must have at least 1 KPI");
      }
      if (kpis.length > 20) {
        throw new BadRequestException("Set cannot have more than 20 KPIs");
      }

      if (updateDto.kpis) {
        const kpiDocs = await this.kpiModel.find({
          _id: {
            $in: updateDto.kpis.map((id) => new Types.ObjectId(id as any)),
          },
          isActive: true,
        });

        if (kpiDocs.length !== updateDto.kpis.length) {
          throw new BadRequestException(
            "One or more KPIs not found or inactive",
          );
        }
      }
    }
    const updated = await this.kpiSetModel
      .findByIdAndUpdate(id, updateDto, { new: true })
      .populate("kpis")
      .exec();

    if (!updated) {
      throw new NotFoundException("Set not found");
    }

    return updated;
  }

  async delete(id: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException("Invalid Set ID");
    }
    const result = await this.kpiSetModel.findByIdAndUpdate(
      id,
      {
        isActive: false,
      },
      { new: true },
    );
    if (!result) {
      throw new NotFoundException("Set not found");
    }
  }

  async getSetsbyTimeline(): Promise<{
    weekly: KpiSet[];
    monthly: KpiSet[];
    yearly: KpiSet[];
  }> {
    const allSets = await this.findAll({ isActive: true });
    return {
      weekly: allSets.filter((set) => set.timeline === TimeLineType.WEEKLY),
      monthly: allSets.filter((set) => set.timeline === TimeLineType.MONTHLY),
      yearly: allSets.filter((set) => set.timeline === TimeLineType.YEARLY),
    };
  }

  async getUserActiveSetsGroupedByTimeline(userId: string): Promise<{
    weekly: KpiSet[];
    monthly: KpiSet[];
    yearly: KpiSet[];
  }> {
    // This would require joining with SetAssignment
    // For now, return all active sets grouped by timeline
    // This can be enhanced later if needed
    return this.getSetsbyTimeline();
  }
}
