export enum SchedulerCron {
  DAILY = '0 0 * * *',
  HOURLY = '0 * * * *',
  EVERY_5_MINUTES = '*/5 * * * *',
  WEEKLY = '0 0 * * 0',
  EVERY_DAY_10_30_AM = '30 10 * * *',
  MONTHLY_FIRST_DAY_00_00 = '0 0 1 * *',
  MONTHLY_FIRST_DAY_00_05 = '5 0 1 * *', // 5 min after midnight, 1st of month
  EVERY_MONTH_25_10_30_AM = '30 10 25 * *',
  EVERY_MINUTE = '* * * * *',
}
