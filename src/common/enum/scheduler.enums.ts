export enum SchedulerCron {
  DAILY = '0 0 * * *',          // every day at midnight
  HOURLY = '0 * * * *',         // every hour
  EVERY_5_MINUTES = '*/5 * * * *', 
  WEEKLY = '0 0 * * 0',         // every Sunday at midnight
  EVERY_DAY_10_30_AM = '30 10 * * *', // every day at 10:30 (timezone set in decorator)
  MONTHLY_FIRST_DAY_00_00 = '0 0 1 * *', // every 1st of month at 00:00 (timezone set in decorator)
  EVERY_MONTH_25_10_30_AM = '30 10 25 * *', // every month on 25th at 10:30 (timezone set in decorator)
}
