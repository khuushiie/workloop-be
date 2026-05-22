import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { SetScoresController } from "./set-scores.controller";
import { SetScoresService } from "./set-scores.service";
import { SetScore, SetScoreSchema } from "../schemas/set-score.schema";
import { KpiSet, KpiSetSchema } from "../schemas/kpi-set.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SetScore.name, schema: SetScoreSchema },
      { name: KpiSet.name, schema: KpiSetSchema },
    ]),
  ],
  controllers: [SetScoresController],
  providers: [SetScoresService],
  exports: [SetScoresService],
})
export class SetScoresModule {}
