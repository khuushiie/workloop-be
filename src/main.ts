import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { UsersModuleV2 } from "./v2/users/users.module.v2";
import { AuthModuleV2 } from "./v2/auth/auth.module.v2";
import { MasterConfigModuleV2 } from "./v2/master-config/master-config.module.v2";
import { AttendanceModuleV2 } from "./v2/attendance/attendance.module.v2";
import { LeaveModuleV2 } from "./v2/leave/leave.module.v2";
import { HolidayModuleV2 } from "./v2/holiday/holiday.module.v2";
import { RbacModuleV2 } from "./v2/rbac/rbac.module.v2";
import { ResourceModuleV2 } from "./v2/resource-allocation/resource.module.v2";
import { TimesheetModuleV2 } from "./v2/timesheet/timesheet.module.v2";
import { KpiModuleV2 } from "./v2/kpi/kpi.module.v2";
import { EmployeeServiceModuleV2 } from "./v2/employee-service/employee-service.module.v2";
import { SurveyModuleV2 } from "./v2";
import { FilesModuleV2 } from "./v2/files/files.module.v2";
import { OrganizationModuleV2 } from "./v2/organization/organization.module.v2";
import { BillingModuleV2 } from "./v2/billing/billing.module.v2";

import { ReferralModuleV2 } from "./v2/referral/referral.module.v2";
import { JobDescriptionModuleV2 } from "./v2/job-description/job-description.module.v2";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);

  // Enable CORS
  app.enableCors({
    origin: [
      "http://localhost:5173",
      "http://localhost:3000",
      "http://127.0.0.1:5173",
      "http://34.122.32.136",
      "https://hrms.matorg.com",
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Accept"],
    exposedHeaders: [
      "Content-Disposition",
      "X-Bulk-Upload-Total",
      "X-Bulk-Upload-Created",
      "X-Bulk-Upload-Failed",
      "X-Bulk-Upload-Message",
    ],
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Global prefix
  app.setGlobalPrefix("api");

  // ============================================
  // SWAGGER CONFIGURATION - V2 API ONLY
  // ============================================
  const swaggerConfig = new DocumentBuilder()
    .setTitle("HRMS API V2")
    .setDescription(
      `
      ## HRMS Backend API Documentation - Version 2
      
      This documentation covers the V2 API endpoints only.
      V1 APIs remain available at /api/* but are not documented here.
      
      ### Authentication
      Most endpoints require JWT authentication. Use the login endpoint to obtain a token,
      then click "Authorize" and enter your JWT token (the "Bearer " prefix will be added automatically).
      
      ### API Versioning
      - **V1 (Legacy)**: /api/* - Original API endpoints (no swagger)
      - **V2 (Current)**: /api/v2/* - New API with improved structure
    `,
    )
    .setVersion("2.0")
    .addBearerAuth(
      {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        name: "Authorization",
        description: "Enter JWT token",
        in: "header",
      },
      "access-token",
    )
    .addTag("Auth V2", "Authentication endpoints")
    .addTag("Users V2", "User management endpoints")
    .addTag("Attendance V2", "Attendance management endpoints")
    .addTag("Timesheet V2", "Timesheet management and approval endpoints")
    .addTag("Master Config V2", "Master configuration data")
    .addTag("Leave V2", "Leave management endpoints")
    .addTag("Holiday V2", "Holiday management endpoints")
    .addTag("RBAC V2 - Roles", "Role management endpoints")
    .addTag("RBAC V2 - Permissions", "Permission management endpoints")
    .addTag("RBAC V2 - User Access", "User role and permission assignment")
    .addTag("Resource Allocation V2")
    .addTag("KPI V2", "Key Performance Indicators management endpoints")
    .addTag(
      "Employee Service V2 ",
      "Comp-off request management",
    )
    .addTag("Survey V2", "Survey management endpoints")
    .addTag("Files V2", "File upload and download endpoints")
    .addTag("Organization V2 (Multi-Tenant)", "Organization management endpoints")
    .addTag("Billing V2", "Billing and invoice management endpoints")
    .addTag("Licenses V2", "License usage and management endpoints")
    .addTag("Referral V2", "Referral submit and track status")
    .addTag("Job Description V2", "Job openings from Right1")
    .build();

  // Create Swagger document - Only include V2 modules
  const document = SwaggerModule.createDocument(app, swaggerConfig, {
    include: [
      UsersModuleV2,
      AuthModuleV2,
      MasterConfigModuleV2,
      AttendanceModuleV2,
      LeaveModuleV2,
      HolidayModuleV2,
      RbacModuleV2,
      ResourceModuleV2,
      TimesheetModuleV2,
      KpiModuleV2,
      EmployeeServiceModuleV2,
      SurveyModuleV2,
      FilesModuleV2,
      OrganizationModuleV2,
      BillingModuleV2,
      ReferralModuleV2,
      JobDescriptionModuleV2,
    ],
    deepScanRoutes: true,
  });

  // Setup Swagger UI at /api/v2/docs
  SwaggerModule.setup("api/v2/docs", app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: "list",
      filter: true,
      showRequestDuration: true,
      syntaxHighlight: {
        activate: true,
        theme: "monokai",
      },
    },
    customSiteTitle: "HRMS API V2 Documentation",
    customfavIcon: "/favicon.ico",
    customCss: `
      .swagger-ui .topbar { display: none }
      .swagger-ui .info .title { color: #3b82f6 }
    `,
  });

  const port = configService.get("PORT") || 8000;
  await app.listen(port);

  console.log(`🚀 HRMS Backend is running on: http://localhost:${port}`);
  console.log(`📚 V1 API: http://localhost:${port}/api`);
  console.log(`📚 V2 API: http://localhost:${port}/api/v2`);
  console.log(
    `📖 V2 API Documentation (Swagger): http://localhost:${port}/api/v2/docs`,
  );
}

bootstrap();
