import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { KpiConfigController } from "./kpiConfig/kpi-config.controller";
import { FeatureFlagsController } from "./kpiConfig/feature-flags.controller";
import { KpisController } from "./kpis/kpis.controller";
import { Kpi, KpiSchema } from "./schemas/kpi.schema";
import { KpiAssignmentsController } from "./assignments/assignments.controller";
import { KpiScoresController } from "./scores/scores.controller";
import { CapabilitiesGuard } from "./security/capabilities.guard";
import { FeatureFlag, FeatureFlagSchema } from "./schemas/feature-flag.schema";
import {
  KpiAssignment,
  KpiAssignmentSchema,
} from "./schemas/assignment.schema";
import { KpiScore, KpiScoreSchema } from "./schemas/score.schema";
import { User, UserSchema } from "../users/schemas/user.schema";
import { KpisService } from "./kpis/kpis.service";
import { KpiAssignmentsService } from "./assignments/assignments.service";
import { KpiScoresService } from "./scores/scores.service";
import { UserDetailsController } from "./userDetails/user-details.controller";
import { UserDetailsService } from "./userDetails/user-details.service";
import { KpiSetService } from "./kpi-set/kpi-set.service";
import { KpiSetController } from "./kpi-set/kpi-set.controller";
import { KpiSet, KpiSetSchema } from "./schemas/kpi-set.schema";
import { SetAssignmentService } from "./set-assignment/set-assignment.service";
import { SetAssignmentsController } from "./set-assignment/set-assignment.controller";
import {
  SetAssignment,
  SetAssignmentSchema,
} from "./schemas/set-assignment.schema";
import { SetScoresService } from "./set-scores/set-scores.service";
import { SetScoresController } from "./set-scores/set-scores.controller";
import { SetScore, SetScoreSchema } from "./schemas/set-score.schema";
import { RbacModule } from "../rbac/rbac.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Kpi.name, schema: KpiSchema },
      { name: KpiAssignment.name, schema: KpiAssignmentSchema },
      { name: KpiScore.name, schema: KpiScoreSchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
      { name: User.name, schema: UserSchema },
      { name: KpiSet.name, schema: KpiSetSchema },
      { name: SetAssignment.name, schema: SetAssignmentSchema },
      { name: SetScore.name, schema: SetScoreSchema },
    ]),
    RbacModule,
  ],
  controllers: [
    KpiConfigController,
    KpisController,
    KpiAssignmentsController,
    KpiScoresController,
    FeatureFlagsController,
    UserDetailsController,
    KpiSetController,
    SetAssignmentsController,
    SetScoresController,
  ],
  providers: [
    KpisService,
    KpiAssignmentsService,
    KpiScoresService,
    CapabilitiesGuard,
    UserDetailsService,
    KpiSetService,
    SetAssignmentService,
    SetScoresService,
  ],
})
export class KpiModule {}
