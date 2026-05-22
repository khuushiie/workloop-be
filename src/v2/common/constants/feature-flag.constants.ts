/**
 * Feature Flag Constants for V2
 *
 * This file contains all feature flag related constants and type-safe keys.
 * Using constants prevents typos and enables IDE autocompletion.
 */

/**
 * Predefined feature flag keys - use these instead of raw strings
 * to get type safety and autocompletion
 */
export const FeatureFlagKeys = {
  // UI Visibility Flags
  SHOW_KPIS: 'showKpis',
  SHOW_TIMESHEET: 'showTimesheet',
  SHOW_TEAM_TIMESHEET_APPROVAL: 'showTeamTimesheetApproval',
  SHOW_AR_APPROVAL: 'showArApproval',

  // Workflow Flags
  LEAVE_WORKFLOW: 'leave_workflow',
  AR_WORKFLOW: 'ar_workflow',
  TIMESHEET_WORKFLOW: 'timesheet_workflow',

  // Game Booking Flags
  SHOW_GAME_BOOKING: 'showGameBooking',
  GAME_BOOKING_WORKFLOW: 'game_booking_workflow',

  // V2 Module Flags
  USE_V2_ATTENDANCE: 'use_v2_attendance',
  USE_V2_LEAVE: 'use_v2_leave',
  USE_V2_WORKFLOW: 'use_v2_workflow',
} as const;

export type FeatureFlagKey = (typeof FeatureFlagKeys)[keyof typeof FeatureFlagKeys];

/**
 * Feature flag category for grouping in UI
 */
export enum FeatureFlagCategory {
  UI_VISIBILITY = 'ui_visibility',
  WORKFLOW = 'workflow',
  MODULE_VERSION = 'module_version',
  EXPERIMENTAL = 'experimental',
}

/**
 * Cache TTL for feature flags (in milliseconds)
 * Default: 5 minutes
 */
export const FEATURE_FLAG_CACHE_TTL = 5 * 60 * 1000;

/**
 * Maximum number of feature flags allowed per category
 */
export const MAX_FLAGS_PER_CATEGORY = 50;
