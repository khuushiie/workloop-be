import { BadRequestException, Injectable } from "@nestjs/common";
import { FiltersService } from "../../filters/filters.service";
import { LEAVE_TYPE_ALIAS_MAP } from "../constants/leave-types";

@Injectable()
export class LeaveValidationService {
  constructor(private readonly filtersService: FiltersService) {}

  private aliasMap: Record<string, string> = LEAVE_TYPE_ALIAS_MAP;

  normalize(code: string): string {
    const key = (code || "").toLowerCase();
    return this.aliasMap[key] ?? key;
  }

  async assertValidLeaveType(code: string): Promise<string> {
    const normalized = this.normalize(code);
    const active = await this.filtersService.getActiveCodes("leave_type");
    if (!active.includes(normalized)) {
      throw new BadRequestException(`Invalid leave type: ${code}`);
    }
    return normalized;
  }

  async isFeatureEnabled(featureCode: string): Promise<boolean> {
    const active = await this.filtersService.getActiveCodes("leave_type");
    return active.includes((featureCode || "").toLowerCase());
  }
}
