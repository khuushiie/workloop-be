#!/usr/bin/env ts-node

import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { FeatureFlagsCommand } from "./feature-flags.command";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const featureFlagsCommand = app.get(FeatureFlagsCommand);

  try {
    // Add showKpis feature flag
    await featureFlagsCommand.addFeatureFlag(
      "showKpis",
      "Show KPIs",
      true,
      "Controls visibility of KPI components in the dashboard and navigation",
    );

    // Add showTimesheet feature flag
    await featureFlagsCommand.addFeatureFlag(
      "showTimesheet",
      "Show Timesheet",
      false,
      "Controls visibility of Timesheet components in the dashboard and navigation",
    );

    await featureFlagsCommand.addFeatureFlag(
      "leave_workflow",
      "Leave Workflow",
      false,
      "Enables multi-level approval workflow for leave requests (L1 → L2 → Admin)",
    );

    await featureFlagsCommand.addFeatureFlag(
      "ar_workflow",
      "AR Workflow",
      false,
      "Enables multi-level approval workflow for attendance regularization (L1 → L2 → Admin)",
    );

    await featureFlagsCommand.addFeatureFlag(
      "timesheet_workflow",
      "Timesheet Workflow",
      false,
      "Enables multi-level approval workflow for timesheets (L1 → L2 → Admin)",
    );

    await featureFlagsCommand.addFeatureFlag(
      "showTeamTimesheetApproval",
      "Show Team Timesheet Approval",
      false,
      "Controls visibility of Team Timesheet Approvals menu item for managers and employees",
    );

    await featureFlagsCommand.addFeatureFlag(
      "showArApproval",
      "Show AR Approval",
      false,
      "Controls visibility of Attendance Regularization Approval menu item",
    );

    await featureFlagsCommand.addFeatureFlag(
      "showTeamLeaveApproval",
      "Show Team Leave Approval",
      false,
      "Controls visibility of Team Leave Approval menu item for managers",
    );

    await featureFlagsCommand.addFeatureFlag(
      "showTeamArApproval",
      "Show Team AR Approval",
      false,
      "Controls visibility of Team AR Approval menu item for managers",
    );

    await featureFlagsCommand.addFeatureFlag(
      "showkpiapproval",
      "Show KPI Approval",
      false,
      "Enables multi-level approval workflow for KPI scoring (Reporting Manager → Functional Manager → Admin)",
    );

    await featureFlagsCommand.addFeatureFlag(
      "autoCreditLeaves",
      "Auto Credit Leaves",
      false,
      "Enables auto credit leaves for employees"
    );

    await featureFlagsCommand.listFeatureFlags();
  } catch (error) {
    console.error("❌ Error setting up initial feature flags:", error.message);
    process.exit(1);
  } finally {
    await app.close();
  }
}

bootstrap();
