import { Injectable, Logger } from "@nestjs/common";
import { MailerService } from "./mailer.service";
import { EmailHandlebarsService } from "./email-handlebars.service";
import { ARReminderUser, UsersRepository } from "../users/users.repository";
import { RegularizationType } from "../attendance/schemas/attendance-regularization.schema";
import { Role } from "../common/enum/emailRole.enums";
import { FiltersService } from "../filters/filters.service";
import { LeaveTypesEnum } from "src/common/enum/leaveTypes.enum";
import { RegularizationRequestDetails } from "../reminder/reminder.service";

@Injectable()
export class TemplateMailerService {
  private readonly logger = new Logger(TemplateMailerService.name);

  constructor(
    private readonly mailerService: MailerService,
    private readonly emailHandlebarsService: EmailHandlebarsService,
    private readonly usersRepository: UsersRepository,
    private readonly filtersService: FiltersService,
  ) {}

  async sendLeaveApplyEmail(
    userName: string,
    toUser: string,
    leaveDates: string,
    leaveType: string,
    hrEmail?: string,
    managerEmail?: string,
  ): Promise<void> {
    const subject = `Leave Request Submitted!!`;

    if (!managerEmail || managerEmail === "undefined") {
      this.logger.warn(
        "Manager email is undefined so email to manager not sent.",
      );
    }

    const hrAndManagerEmails = [hrEmail, managerEmail]
      .filter(Boolean)
      .join(",");

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> =
      [
        { email: toUser, role: Role.APPLICANT },
        { email: hrAndManagerEmails, role: Role.HR },
      ].filter((r) => r.email);

    let leaveTypeLabel = leaveType;
    try {
      const options = await this.filtersService.getActiveOptions("leave_type");
      leaveTypeLabel =
        options.find((o) => o.code === leaveType)?.label || leaveType;
    } catch {}

    await Promise.all(
      recipients.map(({ email, role }) => {
        const html = this.emailHandlebarsService.buildLeaveEmail(
          role,
          userName,
          leaveDates,
          leaveTypeLabel,
        );

        return this.mailerService.sendEmail(
          {
            to: email,
            subject,
            html,
          },
          role === Role.HR,
        );
      }),
    );
  }

  async sendLeaveApproveEmail(
    userName: string,
    toUser: string,
    hrEmail?: string,
  ): Promise<void> {
    const subject = `Leave Request Approved!!`;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> =
      [
        { email: toUser, role: Role.APPLICANT },
        { email: hrEmail, role: Role.HR },
      ];

    await Promise.all(
      recipients.map(({ email, role }) => {
        const html = this.emailHandlebarsService.buildLeaveApproveEmail(
          role,
          userName,
        );

        return this.mailerService.sendEmail(
          {
            to: email,
            subject,
            html,
          },
          role === Role.HR,
        );
      }),
    );
  }

  async sendLeaveRejectedEmail(
    userName: string,
    toUser: string,
    rejectionReason: string,
    hrEmail?: string,
  ): Promise<void> {
    const subject = `Leave Request Rejected!!`;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> =
      [
        { email: toUser, role: Role.APPLICANT },
        { email: hrEmail, role: Role.HR },
      ];

    await Promise.all(
      recipients.map(({ email, role }) => {
        const html = this.emailHandlebarsService.buildLeaveRejectedEmail(
          role,
          userName,
          rejectionReason,
        );

        return this.mailerService.sendEmail(
          {
            to: email,
            subject,
            html,
          },
          role === Role.HR,
        );
      }),
    );
  }

  async sendAttendanceRegularizationEmail(
    userName: string,
    toUser: string,
    date: string,
    checkInTime: string,
    checkOutTime: string,
    regularizationType: RegularizationType,
    regularizationReason: string,
    hrEmail?: string,
    managerEmail?: string,
  ): Promise<void> {
    const subject = `Attendance Regularization Submitted!!`;

    if (!managerEmail || managerEmail === "undefined") {
      this.logger.warn(
        "Manager email is undefined so email to manager not sent.",
      );
    }

    const hrAndManagerEmails = [hrEmail, managerEmail]
      .filter(Boolean)
      .join(",");

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> =
      [
        { email: toUser, role: Role.APPLICANT },
        { email: hrAndManagerEmails, role: Role.HR },
      ].filter((r) => r.email);

    await Promise.all(
      recipients.map(({ email, role }) => {
        const html =
          this.emailHandlebarsService.buildAttendanceRegularizationEmail(
            role,
            userName,
            date,
            checkInTime,
            checkOutTime,
            regularizationType,
            regularizationReason,
          );

        return this.mailerService.sendEmail(
          {
            to: email,
            subject,
            html,
          },
          role === Role.HR,
        );
      }),
    );
  }

  async sendAttendanceRegularizationApproveEmail(
    userName: string,
    toUser: string,
    hrEmail?: string,
  ): Promise<void> {
    const subject = `Attendance Regularization Approved!!`;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> =
      [
        { email: toUser, role: Role.APPLICANT },
        { email: hrEmail, role: Role.HR },
      ];

    await Promise.all(
      recipients.map(({ email, role }) => {
        const html =
          this.emailHandlebarsService.buildAttendanceRegularizationApproveEmail(
            role,
            userName,
          );

        return this.mailerService.sendEmail(
          {
            to: email,
            subject,
            html,
          },
          role === Role.HR,
        );
      }),
    );
  }

  async sendAttendanceRegularizationRejectedEmail(
    userName: string,
    toUser: string,
    rejectionReason: string,
    hrEmail?: string,
  ): Promise<void> {
    const subject = `Attendance Regularization Rejected!!`;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> =
      [
        { email: toUser, role: Role.APPLICANT },
        { email: hrEmail, role: Role.HR },
      ];

    await Promise.all(
      recipients.map(({ email, role }) => {
        const html =
          this.emailHandlebarsService.buildAttendanceRegularizationRejectedEmail(
            role,
            userName,
            rejectionReason,
          );

        return this.mailerService.sendEmail(
          {
            to: email,
            subject,
            html,
          },
          role === Role.HR,
        );
      }),
    );
  }

  async sendBirthdayEmail() {
    const users = await this.usersRepository.findUsersWithBirthdayToday();

    if (users.length === 0) {
      this.logger.log("No birthdays today.");
      return;
    }

    for (const user of users) {
      const html = await this.emailHandlebarsService.buildBirthdayEmail(user);
      const email = user?.workEmail;
      if (!email) {
        this.logger.warn(
          `Skipping birthday email for ${user?.firstName ?? "Unknown"} due to missing work email`,
        );
        continue;
      }

      await this.mailerService.sendEmail(
        {
          to: email,
          subject:
            `Happy Birthday!! ${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
          html,
        },
        false,
      );
    }
  }

  private isPaginatedResponse = (
    response: any,
  ): response is {
    data: any[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  } => {
    return (
      response &&
      Array.isArray(response.data) &&
      typeof response.total === "number"
    );
  };

  private formatDate = (date: Date): string => {
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const yyyy = date.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  private formatTime = (date: Date | string): string => {
    return new Date(date).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  async sendMonthlyARReminderEmail(
    user: any,
    arRequestDetails: RegularizationRequestDetails[],
  ) {
    const html = await this.emailHandlebarsService.buildMonthlyARReminderEmail(
      user.firstName,
      user.lastName,
      arRequestDetails,
    );

    const email = user?.workEmail || user?.email;
    if (!email) {
      this.logger.warn(
        `Skipping monthly AR reminder email for ${user?.firstName ?? "Unknown"} due to missing email`,
      );
    }

    await this.mailerService.sendEmail(
      {
        to: email,
        subject: `Monthly Attendance Regularization Reminder`,
        html,
      },
      false,
    );
  }

  async sendMonthlyTimesheetReminderEmail(user: any, timesheetDetails: any) {
    const html =
      await this.emailHandlebarsService.buildMonthlyTimesheetReminderEmail(
        user.firstName,
        user.lastName,
        timesheetDetails,
      );

    const email = user?.workEmail || user?.email;
    if (!email) {
      this.logger.warn(
        `Skipping monthly AR reminder email for ${user?.firstName ?? "Unknown"} due to missing email`,
      );
    }

    await this.mailerService.sendEmail(
      {
        to: email,
        subject: `Monthly Attendance Regularization Reminder`,
        html,
      },
      false,
    );
  }

  async sendDailyARReminderEmail(
    filteredUsers: any[],
    formattedYesterday: string,
  ) {
    for (const user of filteredUsers) {
      const html = await this.emailHandlebarsService.buildDailyARReminderEmail(
        user.firstName,
        user.lastName,
        formattedYesterday,
      );

      const email = user?.workEmail || user?.email;

      if (!email) {
        this.logger.warn(
          `Skipping daily AR reminder email for ${user?.firstName ?? "Unknown"} due to missing email`,
        );
        return;
      }

      return this.mailerService.sendEmail(
        {
          to: email,
          subject: `Attendance Regularization Reminder for ${formattedYesterday}`,
          html,
        },
        false,
      );
    }
  }

  async sendWorkAnniversaryEmail() {
    try {
      const users = await this.usersRepository.findUsersInfo();

      const today = new Date();
      const todayMonth = today.getMonth();
      const todayDay = today.getDate();

      for (const user of users) {
        try {
          const joinDate = new Date(user?.joinDate);
          const email = user?.workEmail;
          if (!email) {
            this.logger.warn(
              `Skipping work anniversary email for ${user?.firstName ?? "Unknown"} due to missing work email`,
            );
            continue;
          }

          if (
            joinDate.getMonth() === todayMonth &&
            joinDate.getDate() === todayDay
          ) {
            const years =
              today.getFullYear() -
              joinDate.getFullYear() -
              (todayMonth < joinDate.getMonth() ||
              (todayMonth === joinDate.getMonth() &&
                todayDay < joinDate.getDate())
                ? 1
                : 0);

            if (years > 0) {
              const plural = years > 1;

              const html =
                await this.emailHandlebarsService.buildWorkAnniversaryEmail({
                  name: `${user?.firstName || ""} ${user?.lastName || ""}`.trim(),
                  years,
                  plural,
                });

              await this.mailerService.sendEmail(
                {
                  to: email,
                  subject:
                    `Happy Work Anniversary, ${user?.firstName || ""} ${user?.lastName || ""}`.trim() +
                    "!",
                  html,
                },
                false,
              );
            }
          }
        } catch (err) {
          console.error(`Failed to send work anniversary email to users:`, err);
        }
      }
    } catch (err) {
      console.error("Failed to fetch users for Work Anniversary Email:", err);
    }
  }
}
