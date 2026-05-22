import request from "supertest";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AppModule } from "../../src/app.module";

describe("Leave Pullback (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("should create, then pullback a pending future leave", async () => {
    const today = new Date();
    const future = new Date(today.getTime() + 5 * 24 * 60 * 60 * 1000);
    const dateStr = future.toISOString().split("T")[0];

    const createRes = await request(app.getHttpServer())
      .post("/leave/requests")
      .send({
        userId: "test-user",
        userName: "Test User",
        leaveType: "earned",
        startDate: dateStr,
        endDate: dateStr,
        days: 1,
        reason: "test",
        isHalfDay: false,
      })
      .expect(201);

    const id = createRes.body._id;

    await request(app.getHttpServer())
      .patch(`/leave/requests/${id}/pullback`)
      .send({ cancelledBy: "test-user" })
      .expect(200)
      .expect((res) => {
        expect(res.body.status).toBe("cancelled");
        expect(res.body.cancelledBy).toBe("test-user");
      });
  });

  it("should not allow pullback once start date reached", async () => {
    const todayStr = new Date().toISOString().split("T")[0];

    const createRes = await request(app.getHttpServer())
      .post("/leave/requests")
      .send({
        userId: "test-user",
        userName: "Test User",
        leaveType: "earned",
        startDate: todayStr,
        endDate: todayStr,
        days: 1,
        reason: "test",
        isHalfDay: false,
      })
      .expect(201);

    const id = createRes.body._id;

    await request(app.getHttpServer())
      .patch(`/leave/requests/${id}/pullback`)
      .send({ cancelledBy: "test-user" })
      .expect(400);
  });
});
