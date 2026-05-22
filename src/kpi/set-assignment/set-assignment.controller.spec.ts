import { Test, TestingModule } from "@nestjs/testing";
import { SetAssignmentsController } from "./set-assignment.controller";

describe("SetAssignmentsController", () => {
  let controller: SetAssignmentsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SetAssignmentsController],
    }).compile();

    controller = module.get<SetAssignmentsController>(SetAssignmentsController);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });
});
