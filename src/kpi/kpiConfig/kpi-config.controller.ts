import { Controller, Get, UseGuards } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  FeatureFlag,
  FeatureFlagDocument,
} from "../schemas/feature-flag.schema";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { PermissionGuard } from "../../rbac/guards/permission.guard";
import { RequirePermission } from "../../rbac/decorators/require-permission.decorator";

@Controller("config/kpi")
@UseGuards(JwtAuthGuard, PermissionGuard)
@RequirePermission("KPI_SETUP_VIEW")
export class KpiConfigController {
  constructor(
    @InjectModel(FeatureFlag.name)
    private readonly flags: Model<FeatureFlagDocument>,
  ) {}
  @Get()
  getConfig() {
    return this.flags
      .findOne({ key: "kpi" })
      .lean()
      .then((flag) => ({
        featureEnabled: !!flag?.enabled,
        maxPoints: Number(process.env.KPI_MAX_POINTS || 5),
        defaultPeriod: process.env.KPI_DEFAULT_PERIOD || "WEEKLY",
        missingScoreMode: process.env.KPI_MISSING_SCORE_MODE || "ZERO",
        weekStart: process.env.KPI_WEEK_START || "MON",
        xpMultiplier: Number(process.env.XP_MULTIPLIER || 10),
      }));
  }
}
