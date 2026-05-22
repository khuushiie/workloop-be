import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { CompOff, CompOffDocument } from "./schemas/comp-off-request.schema";
import { CreateCompOffDto } from "./dto/create-comp-off.dto";
import { FilterCompOffDto } from "./dto/filter-comp-off.dto";
import { CompOffStatusCode } from "src/common/enum/comp-off-status.enums";
import {
  LeaveCredit,
  LeaveCreditDocument,
} from "src/leave/schemas/leave-credit.schema";
import { LeaveTypesEnum } from "src/common/enum/leaveTypes.enum";
import { User, UserDocument } from "src/users/schemas/user.schema";
import { DateTime } from "luxon";

@Injectable()
export class EmployeeSelfService {
  constructor(
    @InjectModel(CompOff.name) private compOffModel: Model<CompOffDocument>,
    @InjectModel(LeaveCredit.name)
    private leaveCreditModel: Model<LeaveCreditDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
  ) {}

  async createCompOff(
    createDto: CreateCompOffDto,
  ): Promise<{ results: CompOff[]; skipped: string[] }> {
    const { isAdmin, userIds, leaveDate, actorId, ...data } = createDto;

    const dt = DateTime.fromISO(new Date(leaveDate).toISOString());
    const isSunday = dt.weekday === 7;

    const isSaturday = dt.weekday === 6;
    const isSecondSaturday = isSaturday && dt.day >= 8 && dt.day <= 14;

    if (!isSunday && !isSecondSaturday) {
      throw new BadRequestException(
        "Comp-Off can only be requested for Sundays or the 2nd Saturday of the month.",
      );
    }

    const skipped: string[] = [];
    const results: CompOff[] = [];

    const promises = userIds.map(async (userObjectId) => {
      const user = await this.userModel
        .findById(userObjectId)
        .select("firstName lastName")
        .exec();
      if (!user) return;

      const formattedDate = dt.toFormat("dd/MM/yyyy");
      const username = `${user.firstName} ${user.lastName || ""}`.trim();

      const existingRequest = await this.compOffModel.findOne({
        userId: new Types.ObjectId(userObjectId),
        leaveDate: new Date(leaveDate),
        status: { $ne: CompOffStatusCode.CANCELLED },
      });

      if (existingRequest) {
        skipped.push(`${username} (Date: ${formattedDate})`);
        return;
      }

      const newRequest = new this.compOffModel({
        ...data,
        leaveDate: new Date(leaveDate),
        userId: new Types.ObjectId(userObjectId),
      });

      if (isAdmin) {
        newRequest.status = CompOffStatusCode.APPROVED;
        newRequest.actorId = new Types.ObjectId(actorId);
        newRequest.approvedDate = new Date().toISOString();

        const creditAmount =
          newRequest.isFirstHalf && newRequest.isSecondHalf ? 1.0 : 0.5;
        const savedRequest = await newRequest.save();

        await this.triggerLeaveCredit(savedRequest, creditAmount, username);
        return savedRequest;
      } else {
        newRequest.status = CompOffStatusCode.PENDING;
        return await newRequest.save();
      }
    });

    const settleResults = await Promise.allSettled(promises);

    settleResults.forEach((res) => {
      if (res.status === "fulfilled" && res.value) {
        results.push(res.value);
      }
    });

    return { results, skipped };
  }

  async findAllCompOff(filterDto: FilterCompOffDto) {
    const { status, userId, page, limit } = filterDto;
    const filter: any = {};

    if (status) {
      const statusArray = Array.isArray(status)
        ? status
        : status.split(",").map((s) => s.trim());

      filter.status = { $in: statusArray };
    }

    if (userId) {
      filter.userId = new Types.ObjectId(userId);
    }

    const hasValidPage = page !== undefined && !isNaN(page) && page > 0;
    const hasValidLimit = limit !== undefined && !isNaN(limit) && limit > 0;

    if (!hasValidPage && !hasValidLimit) {
      const results = await this.compOffModel
        .find(filter)
        .populate("userId", "firstName lastName")
        .populate("actorId", "firstName lastName")
        .sort({ createdAt: -1 })
        .exec();

      return results;
    }

    const pageNumber = hasValidPage ? page : 1;
    const limitNumber = hasValidLimit ? limit : 10;
    const total = await this.compOffModel.countDocuments(filter);

    const results = await this.compOffModel
      .find(filter)
      .populate("userId", "firstName lastName")
      .populate("actorId", "firstName lastName")
      .sort({ updatedAt: -1 })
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

  async findOneCompOff(id: string): Promise<CompOff> {
    const request = await this.compOffModel
      .findById(id)
      .populate("userId", "userId")
      .populate("actorId", "firstName lastName")
      .exec();

    if (!request) {
      throw new NotFoundException(`Comp-off request with ID ${id} not found`);
    }

    return request;
  }

  async approveCompOff(id: string, actorId: string): Promise<CompOff> {
    const request = await this.compOffModel
      .findById(id)
      .populate("userId", "firstName lastName")
      .exec();

    if (!request) {
      throw new NotFoundException(`Comp-off request with ID ${id} not found`);
    }

    if (request.status !== CompOffStatusCode.PENDING) {
      throw new BadRequestException("Only PENDING requests can be approved");
    }

    const creditAmount =
      request?.isFirstHalf && request?.isSecondHalf ? 1.0 : 0.5;

    const updatedRequest = await this.compOffModel
      .findByIdAndUpdate(
        id,
        {
          status: CompOffStatusCode.APPROVED,
          actorId: actorId,
          approvedDate: new Date().toISOString(),
        },
        { new: true },
      )
      .exec();

    if (updatedRequest) {
      const userData = request.userId as any;
      const username =
        `${userData?.firstName} ${userData.lastName || ""}` || "Unknown User";
      await this.triggerLeaveCredit(updatedRequest, creditAmount, username);
    }

    return updatedRequest;
  }

  private async triggerLeaveCredit(
    request: CompOff,
    amount: number,
    username: string,
  ) {
    const today = new Date();

    const leaveCredit = new this.leaveCreditModel({
      userId: new Types.ObjectId(request.userId),
      userName: username,
      leaveType: LeaveTypesEnum.COMPENSATORY_LEAVE,
      credited: amount,
      creditedOn: today.toISOString(),
      month: today.getMonth() + 1,
      year: today.getFullYear(),
    });

    return await leaveCredit.save();
  }

  async rejectCompOff(
    id: string,
    actorId: string,
    reason: string,
  ): Promise<CompOff> {
    const request = await this.findOneCompOff(id);

    if (request.status !== CompOffStatusCode.PENDING) {
      throw new BadRequestException("Only PENDING requests can be rejected");
    }

    return this.compOffModel
      .findByIdAndUpdate(
        id,
        {
          status: CompOffStatusCode.REJECTED,
          actorId: actorId,
          rejectionReason: reason,
        },
        { new: true },
      )
      .exec();
  }

  async pullBackCompOff(id: string, userId: string): Promise<CompOff> {
    const request = await this.findOneCompOff(id);

    if (request.userId._id.toString() !== userId) {
      throw new BadRequestException("You can only pull back your own requests");
    }

    if (request.status !== CompOffStatusCode.PENDING) {
      throw new BadRequestException(
        "Cannot pull back a request that is already processed",
      );
    }

    return this.compOffModel
      .findByIdAndUpdate(
        id,
        {
          status: CompOffStatusCode.CANCELLED,
          cancelledDate: new Date().toISOString(),
        },
        { new: true },
      )
      .exec();
  }
}
