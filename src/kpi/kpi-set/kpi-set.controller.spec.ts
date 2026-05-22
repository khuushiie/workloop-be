import { Test, TestingModule } from "@nestjs/testing";
import { KpiSetController } from "./kpi-set.controller";

describe("KpiSetController", () => {
  let controller: KpiSetController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [KpiSetController],
    }).compile();

    controller = module.get<KpiSetController>(KpiSetController);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });
});
