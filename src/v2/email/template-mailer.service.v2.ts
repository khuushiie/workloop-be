import { Injectable, Logger } from '@nestjs/common';
import * as Handlebars from 'handlebars';
import { MailerServiceV2 } from './mailer.service.v2';
import { EmailHandlebarsServiceV2 } from './email-handlebars.service.v2';
import { Role } from '../common/enum/emailRole.enums';
import { UsersRepositoryV2 } from '../users/users.repository.v2';
import { EmailConfigRepositoryV2 } from './repositories/email-config.repository.v2';
import { EmailTemplateRepositoryV2 } from './repositories/email-template.repository.v2';
import { EmailTemplateType } from './enums/email-template-type.enum';

export interface UserDetails {
  userId: string;
  firstName: string;
  lastName: string;
  workEmail: string;
  email?: string;
}

export interface ARReminderDetail {
  fullName: string;
  date: string;
  regularizationType: string;
  requestedCheckInTime: string;
  requestedCheckOutTime: string;
}

export interface TimesheetReminderDetail {
  fullName: string;
  date: string;
  taskName: string;
  taskDescription: string;
  totalHours: string | number;
}

@Injectable()
export class TemplateMailerServiceV2 {
  private readonly logger = new Logger(TemplateMailerServiceV2.name);

  constructor(
    private readonly mailerService: MailerServiceV2,
    private readonly emailHandlebarsService: EmailHandlebarsServiceV2,
    private readonly usersRepository: UsersRepositoryV2,
    private readonly emailConfigRepo: EmailConfigRepositoryV2,
    private readonly emailTemplateRepo: EmailTemplateRepositoryV2,
  ) {}

  /**
   * Try to resolve a builder template from email_configs for the given type.
   * Returns compiled { html, subject } when a custom template is assigned,
   * or null so the caller falls back to the static .hbs logic.
   */
  private async resolveFromConfig(
    type: EmailTemplateType,
    variables: Record<string, unknown>,
    organizationId?: string,
    applicationId = 'hrms',
  ): Promise<{ html: string; subject: string } | null> {
    try {
      if (!organizationId) {
        this.logger.warn(`No organizationId for ${type}, falling back to default.`);
        return null;
      }
      const config = await this.emailConfigRepo.findByType(type, organizationId, applicationId);
      if (!config || !config.isActive || !config.templateId) return null;

      const tplDoc =
        typeof config.templateId === 'object' && 'htmlContent' in config.templateId
          ? (config.templateId as unknown as {
              htmlContent: string;
              subject: string;
            })
          : null;

      let htmlContent: string;
      let subject: string;

      if (tplDoc?.htmlContent) {
        htmlContent = tplDoc.htmlContent;
        subject = config.subjectOverride || tplDoc.subject || '';
      } else {
        const tplId =
          typeof config.templateId === 'object' && '_id' in config.templateId
            ? String((config.templateId as { _id: unknown })._id)
            : String(config.templateId);
        const tpl = await this.emailTemplateRepo.findById(tplId);
        if (!tpl) return null;
        htmlContent = tpl.htmlContent;
        subject = config.subjectOverride || tpl.subject || '';
      }

      const compiled = Handlebars.compile(htmlContent);
      return { html: compiled(variables), subject };
    } catch (err) {
      this.logger.warn(`Failed to resolve config for ${type}, falling back to .hbs: ${err}`);
      return null;
    }
  }

  private buildLeaveApprovalsPortalUrl(orgCode?: string): string {
    const code = orgCode?.trim().toLowerCase();
    if (code) {
      return `https://${code}-hrms.stackmentalist.com/admin/leave-approvals`;
    }
    return `https://tsm-hrms.stackmentalist.com/admin/leave-approvals`;
  }

  // ─── LEAVE APPLY ───────────────────────────────────────────────────

  async sendLeaveApplyEmail(
    userId: string,
    leaveDates: string,
    leaveType: string,
    hrEmail?: string,
    managerIds?: string[],
    approverIds?: string[],
    orgCode?: string,
  ): Promise<void> {
    const defaultSubject = `Leave Request Submitted!!`;
    const allApproverIds = approverIds && approverIds.length > 0 ? approverIds : managerIds;

    if (!allApproverIds || allApproverIds.length === 0) {
      this.logger.warn('No approver IDs provided — approver notifications may be skipped.');
    }

    const [approverArr, userArr] = await Promise.all([
      allApproverIds && allApproverIds.length > 0
        ? this.usersRepository.findUserDisplayInfo(allApproverIds)
        : Promise.resolve([]),
      this.usersRepository.findUserDisplayInfo([userId]),
    ]);

    const user = userArr?.[0];
    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }

    const userEmail = user.workEmail?.trim();
    const userFullname = user.fullName;
    const leaveApprovalsUrl = this.buildLeaveApprovalsPortalUrl(orgCode);

    if (!userEmail) {
      this.logger.error('Applicant has no work email; leave notification skipped.');
      return;
    }

    const vars = {
      userName: userFullname,
      leaveDates,
      leaveType,
      leaveApprovalsUrl,
      isApplicant: true,
      isHR: false,
      isAutoApproved: false,
    };

    const appId = orgCode || 'hrms';
    const userDoc = await this.usersRepository.findUserById(userId);
    const orgId = userDoc?.organizationId?.toString();
    const custom = await this.resolveFromConfig(EmailTemplateType.LEAVE_APPLY, vars, orgId, appId);

    const tasks: Promise<void>[] = [];

    tasks.push(
      this.mailerService.sendEmail(
        {
          to: userEmail,
          subject: custom?.subject || defaultSubject,
          html:
            custom?.html ??
            this.emailHandlebarsService.buildLeaveEmail(
              Role.APPLICANT,
              userFullname,
              leaveDates,
              leaveType,
              undefined,
              false,
              leaveApprovalsUrl,
            ),
        },
        false,
      ),
    );

    const approverEmailKeys = new Set(
      approverArr.map((a) => a.workEmail?.trim().toLowerCase()).filter(Boolean) as string[],
    );

    for (const approver of approverArr) {
      const em = approver.workEmail?.trim();
      if (!em) continue;

      if (custom) {
        const approverVars = {
          ...vars,
          isApplicant: false,
          isHR: true,
          recipientName: approver.fullName?.trim() || 'Team',
        };
        const approverCustom = await this.resolveFromConfig(
          EmailTemplateType.LEAVE_APPLY,
          approverVars,
          orgId,
        );
        tasks.push(
          this.mailerService.sendEmail(
            {
              to: em,
              subject: approverCustom?.subject || defaultSubject,
              html: approverCustom?.html || custom.html,
            },
            true,
          ),
        );
      } else {
        tasks.push(
          this.mailerService.sendEmail(
            {
              to: em,
              subject: defaultSubject,
              html: this.emailHandlebarsService.buildLeaveEmail(
                Role.HR,
                userFullname,
                leaveDates,
                leaveType,
                approver.fullName?.trim() || 'Team',
                false,
                leaveApprovalsUrl,
              ),
            },
            true,
          ),
        );
      }
    }

    const hrTrim = hrEmail?.trim();
    const hrRecipientName = process.env.HR_EMAIL_RECIPIENT_NAME?.trim() || 'HR';
    if (hrTrim && !approverEmailKeys.has(hrTrim.toLowerCase())) {
      if (custom) {
        const hrVars = {
          ...vars,
          isApplicant: false,
          isHR: true,
          recipientName: hrRecipientName,
        };
        const hrCustom = await this.resolveFromConfig(EmailTemplateType.LEAVE_APPLY, hrVars, orgId);
        tasks.push(
          this.mailerService.sendEmail(
            {
              to: hrTrim,
              subject: hrCustom?.subject || defaultSubject,
              html: hrCustom?.html || custom.html,
            },
            true,
          ),
        );
      } else {
        tasks.push(
          this.mailerService.sendEmail(
            {
              to: hrTrim,
              subject: defaultSubject,
              html: this.emailHandlebarsService.buildLeaveEmail(
                Role.HR,
                userFullname,
                leaveDates,
                leaveType,
                hrRecipientName,
                false,
                leaveApprovalsUrl,
              ),
            },
            true,
          ),
        );
      }
    }

    await Promise.all(tasks);
  }

  async sendLeaveAutoApprovedEmail(
    userId: string,
    leaveDates: string,
    leaveType: string,
  ): Promise<void> {
    const defaultSubject = `Leave Request Auto-Approved!!`;
    const userArr = await this.usersRepository.findUserDisplayInfo([userId]);
    const user = userArr?.[0];

    if (!user) {
      this.logger.error(`User info not found for auto-approved leave email.`);
      return;
    }

    const vars = {
      userName: user.fullName,
      leaveDates,
      leaveType,
      isApplicant: true,
      isHR: false,
      isAutoApproved: true,
    };

    const userDoc = await this.usersRepository.findUserById(userId);
    const orgId = userDoc?.organizationId?.toString();
    const custom = await this.resolveFromConfig(EmailTemplateType.LEAVE_APPLY, vars, orgId);

    await this.mailerService.sendEmail(
      {
        to: user.workEmail,
        subject: custom?.subject || defaultSubject,
        html:
          custom?.html ??
          this.emailHandlebarsService.buildLeaveEmail(
            Role.APPLICANT,
            user.fullName,
            leaveDates,
            leaveType,
            undefined,
            true,
          ),
      },
      false,
    );
  }

  async sendL1LeaveApplyEmail(
    userId: string,
    managerIds: string[],
    leaveDates: string,
    leaveType: string,
    orgCode?: string,
  ): Promise<void> {
    const defaultSubject = `Leave Request Submitted!!`;

    const [managerArr, userArr] = await Promise.all([
      managerIds && managerIds.length > 0
        ? this.usersRepository.findUserDisplayInfo(managerIds)
        : Promise.resolve([]),
      this.usersRepository.findUserDisplayInfo([userId]),
    ]);

    const user = userArr?.[0];
    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }
    if (!managerArr || managerArr.length === 0) {
      this.logger.error(`Manager info not found.`);
      return;
    }

    const userFullname = user?.fullName;
    const leaveApprovalsUrl = this.buildLeaveApprovalsPortalUrl(orgCode);

    try {
      await Promise.all(
        managerArr.map(async (manager) => {
          const em = manager.workEmail?.trim();
          if (!em) return;

          const vars = {
            userName: userFullname,
            leaveDates,
            leaveType,
            recipientName: manager.fullName?.trim() || 'Team',
            leaveApprovalsUrl,
            isApplicant: false,
            isHR: true,
            isAutoApproved: false,
          };
          const userDoc = await this.usersRepository.findUserById(userId);
          const orgId = userDoc?.organizationId?.toString();
          const custom = await this.resolveFromConfig(EmailTemplateType.LEAVE_APPLY, vars, orgId);

          await this.mailerService.sendEmail(
            {
              to: em,
              subject: custom?.subject || defaultSubject,
              html:
                custom?.html ??
                this.emailHandlebarsService.buildLeaveEmail(
                  Role.HR,
                  userFullname,
                  leaveDates,
                  leaveType,
                  manager.fullName?.trim() || 'Team',
                  false,
                  leaveApprovalsUrl,
                ),
            },
            true,
          );
        }),
      );
      this.logger.log(`L1 Leave email sent to manager(s).`);
    } catch (err) {
      this.logger.error(`Failed to send L1 email.`);
    }
  }

  // ─── LEAVE APPROVE ─────────────────────────────────────────────────

  async sendLeaveApproveEmail(userId: string, hrEmail?: string): Promise<void> {
    const defaultSubject = `Leave Request Approved!!`;
    const userArr = await this.usersRepository.findUserDisplayInfo([userId]);
    const user = userArr?.[0];

    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }

    const userEmail = user?.workEmail;
    const userFullName = user?.fullName;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> = [
      { email: userEmail, role: Role.APPLICANT },
      { email: hrEmail || '', role: Role.HR },
    ];

    await Promise.all(
      recipients.map(async ({ email, role }) => {
        const vars = {
          userName: userFullName,
          isApplicant: role === Role.APPLICANT,
          isHR: role === Role.HR,
        };
        const userDoc = await this.usersRepository.findUserById(userId);
        const orgId = userDoc?.organizationId?.toString();
        const custom = await this.resolveFromConfig(EmailTemplateType.LEAVE_APPROVE, vars, orgId);

        return this.mailerService.sendEmail(
          {
            to: email,
            subject: custom?.subject || defaultSubject,
            html:
              custom?.html ??
              this.emailHandlebarsService.buildLeaveApproveEmail(role, userFullName),
          },
          role === Role.HR,
        );
      }),
    );
  }

  // ─── LEAVE REJECT ──────────────────────────────────────────────────

  async sendLeaveRejectedEmail(
    userId: string,
    rejectionReason: string,
    hrEmail?: string,
  ): Promise<void> {
    const defaultSubject = `Leave Request Rejected!!`;
    const userArr = await this.usersRepository.findUserDisplayInfo([userId]);
    const user = userArr?.[0];

    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }

    const userEmail = user?.workEmail;
    const userFullName = user?.fullName;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> = [
      { email: userEmail, role: Role.APPLICANT },
      { email: hrEmail || '', role: Role.HR },
    ];

    await Promise.all(
      recipients.map(async ({ email, role }) => {
        const vars = {
          userName: userFullName,
          rejectionReason,
          isApplicant: role === Role.APPLICANT,
          isHR: role === Role.HR,
        };
        const userDoc = await this.usersRepository.findUserById(userId);
        const orgId = userDoc?.organizationId?.toString();
        const custom = await this.resolveFromConfig(EmailTemplateType.LEAVE_REJECT, vars, orgId);

        return this.mailerService.sendEmail(
          {
            to: email,
            subject: custom?.subject || defaultSubject,
            html:
              custom?.html ??
              this.emailHandlebarsService.buildLeaveRejectedEmail(
                role,
                userFullName,
                rejectionReason,
              ),
          },
          role === Role.HR,
        );
      }),
    );
  }

  // ─── AR APPLY ──────────────────────────────────────────────────────

  async sendAttendanceRegularizationEmail(
    userId: string,
    date: string,
    checkInTime: string,
    checkOutTime: string,
    regularizationType: string,
    regularizationReason: string,
    hrEmail?: string,
    managerIds?: string[],
  ): Promise<void> {
    const defaultSubject = `Attendance Regularization Submitted!!`;

    if (!managerIds || managerIds.length === 0) {
      this.logger.warn('Manager Ids are undefined so email to manager not sent.');
    }

    const [managerArr, userArr] = await Promise.all([
      managerIds && managerIds.length > 0
        ? this.usersRepository.findUserDisplayInfo(managerIds)
        : Promise.resolve([]),
      this.usersRepository.findUserDisplayInfo([userId]),
    ]);

    const user = userArr?.[0];
    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }

    const managerEmails = managerArr.map((m) => m.workEmail).filter(Boolean);
    const userEmail = user?.workEmail;
    const userFullname = user?.fullName;
    const hrAndManagerEmails = [hrEmail, ...managerEmails].filter(Boolean).join(',');

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> = [
      { email: userEmail, role: Role.APPLICANT },
      { email: hrAndManagerEmails, role: Role.HR },
    ].filter((r) => r.email);

    await Promise.all(
      recipients.map(async ({ email, role }) => {
        const vars = {
          userName: userFullname,
          date,
          checkInTime,
          checkOutTime,
          regularizationType,
          regularizationReason,
          isApplicant: role === Role.APPLICANT,
          isHR: role === Role.HR,
        };
        const userDoc = await this.usersRepository.findUserById(userId);
        const orgId = userDoc?.organizationId?.toString();
        const custom = await this.resolveFromConfig(EmailTemplateType.AR_APPLY, vars, orgId);

        return this.mailerService.sendEmail(
          {
            to: email,
            subject: custom?.subject || defaultSubject,
            html:
              custom?.html ??
              this.emailHandlebarsService.buildAttendanceRegularizationEmail(
                role,
                userFullname,
                date,
                checkInTime,
                checkOutTime,
                regularizationType,
                regularizationReason,
              ),
          },
          role === Role.HR,
        );
      }),
    );
  }

  async sendL1AttendanceRegularizationEmail(
    userId: string,
    managerIds: string[],
    date: string,
    checkInTime: string,
    checkOutTime: string,
    regularizationType: string,
    regularizationReason: string,
  ): Promise<void> {
    const defaultSubject = `Attendance Regularization Submitted!!`;

    const [managerArr, userArr] = await Promise.all([
      managerIds && managerIds.length > 0
        ? this.usersRepository.findUserDisplayInfo(managerIds)
        : Promise.resolve([]),
      this.usersRepository.findUserDisplayInfo([userId]),
    ]);

    const user = userArr?.[0];
    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }
    if (!managerArr || managerArr.length === 0) {
      this.logger.error(`Manager info not found.`);
      return;
    }

    const userFullname = user?.fullName;
    const managerName =
      managerArr
        .map((m) => m.fullName)
        .filter(Boolean)
        .join(', ') || 'Manager';
    const managerEmails = managerArr
      .map((m) => m.workEmail)
      .filter(Boolean)
      .join(',');

    const vars = {
      userName: userFullname,
      date,
      checkInTime,
      checkOutTime,
      regularizationType,
      regularizationReason,
      managerName,
      isApplicant: false,
      isHR: true,
    };
    const userDoc = await this.usersRepository.findUserById(userId);
    const orgId = userDoc?.organizationId?.toString();
    const custom = await this.resolveFromConfig(EmailTemplateType.AR_APPLY, vars, orgId);

    try {
      await this.mailerService.sendEmail(
        {
          to: managerEmails,
          subject: custom?.subject || defaultSubject,
          html:
            custom?.html ??
            this.emailHandlebarsService.buildAttendanceRegularizationEmail(
              Role.HR,
              userFullname,
              date,
              checkInTime,
              checkOutTime,
              regularizationType,
              regularizationReason,
              managerName,
            ),
        },
        true,
      );
      this.logger.log(`L1 AR email sent to user.`);
    } catch (err) {
      this.logger.error(`Failed to send L1 email.`);
    }
  }

  // ─── AR APPROVE ────────────────────────────────────────────────────

  async sendAttendanceRegularizationApproveEmail(userId: string, hrEmail?: string): Promise<void> {
    const defaultSubject = `Attendance Regularization Approved!!`;
    const userArr = await this.usersRepository.findUserDisplayInfo([userId]);
    const user = userArr?.[0];

    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }

    const userEmail = user?.workEmail;
    const userFullName = user?.fullName;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> = [
      { email: userEmail, role: Role.APPLICANT },
      { email: hrEmail || '', role: Role.HR },
    ];

    await Promise.all(
      recipients.map(async ({ email, role }) => {
        const vars = {
          userName: userFullName,
          isApplicant: role === Role.APPLICANT,
          isHR: role === Role.HR,
        };
        const userDoc = await this.usersRepository.findUserById(userId);
        const orgId = userDoc?.organizationId?.toString();
        const custom = await this.resolveFromConfig(EmailTemplateType.AR_APPROVE, vars, orgId);

        return this.mailerService.sendEmail(
          {
            to: email,
            subject: custom?.subject || defaultSubject,
            html:
              custom?.html ??
              this.emailHandlebarsService.buildAttendanceRegularizationApproveEmail(
                role,
                userFullName,
              ),
          },
          role === Role.HR,
        );
      }),
    );
  }

  // ─── AR REJECT ─────────────────────────────────────────────────────

  async sendAttendanceRegularizationRejectedEmail(
    userId: string,
    rejectionReason: string,
    hrEmail?: string,
  ): Promise<void> {
    const defaultSubject = `Attendance Regularization Rejected!!`;
    const userArr = await this.usersRepository.findUserDisplayInfo([userId]);
    const user = userArr?.[0];

    if (!user) {
      this.logger.error(`User info not found.`);
      return;
    }

    const userEmail = user?.workEmail;
    const userFullName = user?.fullName;

    const recipients: Array<{ email: string; role: Role.APPLICANT | Role.HR }> = [
      { email: userEmail, role: Role.APPLICANT },
      { email: hrEmail || '', role: Role.HR },
    ];

    await Promise.all(
      recipients.map(async ({ email, role }) => {
        const vars = {
          userName: userFullName,
          rejectionReason,
          isApplicant: role === Role.APPLICANT,
          isHR: role === Role.HR,
        };
        const userDoc = await this.usersRepository.findUserById(userId);
        const orgId = userDoc?.organizationId?.toString();
        const custom = await this.resolveFromConfig(EmailTemplateType.AR_REJECT, vars, orgId);

        return this.mailerService.sendEmail(
          {
            to: email,
            subject: custom?.subject || defaultSubject,
            html:
              custom?.html ??
              this.emailHandlebarsService.buildAttendanceRegularizationRejectedEmail(
                role,
                userFullName,
                rejectionReason,
              ),
          },
          role === Role.HR,
        );
      }),
    );
  }

  // ─── RESET PASSWORD OTP ────────────────────────────────────────────

  async sendResetPasswordOTPEmail(workEmail: string, otp: string): Promise<void> {
    try {
      if (!workEmail) {
        this.logger.warn(`Cannot send password reset OTP for due to missing work email`);
        return;
      }

      const defaultSubject = `Security Code: ${otp} - Password Reset Request`;
      const vars = { otp };
      const userDoc = await this.usersRepository.findOne({ workEmail });
      const orgId = userDoc?.organizationId?.toString();
      const custom = await this.resolveFromConfig(
        EmailTemplateType.RESET_PASSWORD_OTP,
        vars,
        orgId,
      );

      await this.mailerService.sendEmail(
        {
          to: workEmail,
          subject: custom?.subject || defaultSubject,
          html: custom?.html ?? this.emailHandlebarsService.buildResetPasswordEmail(otp),
        },
        false,
      );

      this.logger.log(`Password reset OTP successfully sent.`);
    } catch (error) {
      this.logger.error(`Failed to send password reset email.`);
      throw error;
    }
  }

  // ─── BIRTHDAY ──────────────────────────────────────────────────────

  async sendBirthdayEmail(): Promise<void> {
    const users = await this.usersRepository.findUsersWithBirthdayToday();

    if (users.length === 0) {
      this.logger.log('No birthdays today.');
      return;
    }

    for (const user of users) {
      const email = user?.workEmail;
      if (!email) {
        this.logger.warn(
          `Skipping birthday email for ${user?.firstName} due to missing work email`,
        );
        continue;
      }

      const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
      const defaultSubject = `Happy Birthday!! ${fullName}`;
      const vars = {
        userName: fullName,
        firstName: user?.firstName,
        lastName: user?.lastName,
      };
      const userDoc = await this.usersRepository.findUserById(user.userId);
      const orgId = userDoc?.organizationId?.toString();
      const custom = await this.resolveFromConfig(EmailTemplateType.BIRTHDAY, vars, orgId);

      await this.mailerService.sendEmail(
        {
          to: email,
          subject: custom?.subject || defaultSubject,
          html: custom?.html ?? this.emailHandlebarsService.buildBirthdayEmail(user),
        },
        false,
      );
    }
  }

  // ─── WORK ANNIVERSARY ──────────────────────────────────────────────

  async sendWorkAnniversaryEmail(): Promise<void> {
    try {
      const users = await this.usersRepository.findUsersInfo();
      const today = new Date();
      const todayMonth = today.getMonth();
      const todayDay = today.getDate();

      for (const user of users) {
        try {
          if (!user?.joinDate) continue;
          const joinDate = new Date(user.joinDate);
          const email = user?.workEmail;
          if (!email) {
            this.logger.warn(
              `Skipping work anniversary email for ${user?.firstName ?? 'Unknown'} due to missing work email`,
            );
            continue;
          }

          if (joinDate.getMonth() === todayMonth && joinDate.getDate() === todayDay) {
            const years =
              today.getFullYear() -
              joinDate.getFullYear() -
              (todayMonth < joinDate.getMonth() ||
              (todayMonth === joinDate.getMonth() && todayDay < joinDate.getDate())
                ? 1
                : 0);

            if (years > 0) {
              const plural = years > 1;
              const name = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
              const defaultSubject = `Happy Work Anniversary, ${name}!`;
              const vars = {
                name,
                years,
                plural,
                firstName: user?.firstName,
                lastName: user?.lastName,
              };
              const userDoc = await this.usersRepository.findUserById(
                String(
                  (user as unknown as Record<string, unknown>).userId ||
                    (user as unknown as Record<string, unknown>)._id,
                ),
              );
              const orgId = userDoc?.organizationId?.toString();
              const custom = await this.resolveFromConfig(
                EmailTemplateType.WORK_ANNIVERSARY,
                vars,
                orgId,
              );

              await this.mailerService.sendEmail(
                {
                  to: email,
                  subject: custom?.subject || defaultSubject,
                  html:
                    custom?.html ??
                    this.emailHandlebarsService.buildWorkAnniversaryEmail({
                      name,
                      years,
                      plural,
                    }),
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
      console.error('Failed to fetch users for Work Anniversary Email:', err);
    }
  }

  // ─── MONTHLY AR REMINDER ──────────────────────────────────────────

  async sendMonthlyARReminderEmail(
    user: UserDetails,
    arRequestDetails: ARReminderDetail[],
  ): Promise<void> {
    const email = user?.workEmail || user?.email;
    if (!email) {
      this.logger.warn(
        `Skipping monthly AR reminder email for ${user?.firstName ?? 'Unknown'} due to missing email`,
      );
      return;
    }

    const defaultSubject = `Monthly Attendance Regularization Reminder`;
    const vars = {
      firstName: user.firstName,
      lastName: user.lastName,
      arRequestDetails,
    };
    const userDoc = await this.usersRepository.findUserById(user.userId);
    const orgId = userDoc?.organizationId?.toString();
    const custom = await this.resolveFromConfig(EmailTemplateType.MONTHLY_AR_REMINDER, vars, orgId);

    await this.mailerService.sendEmail(
      {
        to: email,
        subject: custom?.subject || defaultSubject,
        html:
          custom?.html ??
          this.emailHandlebarsService.buildMonthlyARReminderEmail(
            user.firstName,
            user.lastName,
            arRequestDetails,
          ),
      },
      false,
    );
  }

  // ─── MONTHLY TIMESHEET REMINDER ───────────────────────────────────

  async sendMonthlyTimesheetReminderEmail(
    user: UserDetails,
    timesheetDetails: TimesheetReminderDetail[],
  ): Promise<void> {
    const email = user?.workEmail || user?.email;
    if (!email) {
      this.logger.warn(
        `Skipping monthly timesheet reminder email for ${user?.firstName ?? 'Unknown'} due to missing email`,
      );
      return;
    }

    const defaultSubject = `Monthly Timesheet Reminder`;
    const vars = {
      firstName: user.firstName,
      lastName: user.lastName,
      timesheetDetails,
    };
    const userDoc = await this.usersRepository.findUserById(user.userId);
    const orgId = userDoc?.organizationId?.toString();
    const custom = await this.resolveFromConfig(
      EmailTemplateType.MONTHLY_TIMESHEET_REMINDER,
      vars,
      orgId,
    );

    await this.mailerService.sendEmail(
      {
        to: email,
        subject: custom?.subject || defaultSubject,
        html:
          custom?.html ??
          this.emailHandlebarsService.buildMonthlyTimesheetReminderEmail(
            user.firstName,
            user.lastName,
            timesheetDetails,
          ),
      },
      false,
    );
  }

  // ─── DAILY AR REMINDER ────────────────────────────────────────────

  async sendDailyARReminderEmail(
    filteredUsers: UserDetails[],
    formattedYesterday: string,
  ): Promise<void> {
    for (const user of filteredUsers) {
      const email = user?.workEmail;
      if (!email) {
        this.logger.warn(
          `Skipping daily AR reminder email for ${user?.firstName ?? 'Unknown'} due to missing email`,
        );
        continue;
      }

      const defaultSubject = `Attendance Regularization Reminder for ${formattedYesterday}`;
      const vars = {
        firstName: user.firstName,
        lastName: user.lastName,
        date: formattedYesterday,
      };
      const userDoc = await this.usersRepository.findUserById(user.userId);
      const orgId = userDoc?.organizationId?.toString();
      const custom = await this.resolveFromConfig(EmailTemplateType.DAILY_AR_REMINDER, vars, orgId);

      try {
        await this.mailerService.sendEmail(
          {
            to: email,
            subject: custom?.subject || defaultSubject,
            html:
              custom?.html ??
              this.emailHandlebarsService.buildDailyARReminderEmail(
                user.firstName,
                user.lastName,
                formattedYesterday,
              ),
          },
          false,
        );
      } catch (error) {
        this.logger.error(`Failed to send email to ${email}:`, error);
      }
    }
  }

  // ─── USER REQUEST ─────────────────────────────────────────────────

  async sendWelcomeNewJoinerEmail(userId: string): Promise<void> {
    try {
      const [info, deptDesigMap] = await Promise.all([
        this.usersRepository.findNewUserOnboardingInfo(userId),
        this.usersRepository.findDepartmentAndDesignationByUserIds([userId]),
      ]);
      if (!info) {
        this.logger.warn(`Skipping welcome email: user info not found for ${userId}`);
        return;
      }
      if (!info.workEmail) {
        this.logger.warn(`Skipping welcome email for ${info.firstName}: missing work email`);
        return;
      }

      const joinDateStr = info.joinDate
        ? new Date(info.joinDate).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : 'N/A';

      const deptDesig = deptDesigMap.get(userId);
      const orgEmail = process.env.MS_GRAPH_FROM_ADDRESS || 'noreply@stackmentalist.com';

      const html = this.emailHandlebarsService.buildWelcomeNewJoinerEmail({
        firstName: info.firstName,
        designation: deptDesig?.position || '',
        department: deptDesig?.department || '',
        joinDate: joinDateStr,
        orgEmail,
      });

      await this.mailerService.sendEmail(
        {
          to: info.workEmail,
          subject: `Welcome to the Team, ${info.firstName}!`,
          html,
        },
        false,
      );
      this.logger.log(`Welcome email sent to ${info.workEmail}`);
    } catch (err) {
      this.logger.error(`Failed to send welcome email for user ${userId}`, err);
    }
  }

  async sendNewJoinerAnnouncementEmail(newUserId: string, organizationId: string): Promise<void> {
    try {
      const [displayInfoArr, deptDesigMap] = await Promise.all([
        this.usersRepository.findUserDisplayInfo([newUserId]),
        this.usersRepository.findDepartmentAndDesignationByUserIds([newUserId]),
      ]);

      const userInfo = displayInfoArr?.[0];
      if (!userInfo) {
        this.logger.warn(`Skipping announcement: new user info not found for ${newUserId}`);
        return;
      }

      const onboardingInfo = await this.usersRepository.findNewUserOnboardingInfo(newUserId);
      const deptDesig = deptDesigMap.get(newUserId);

      const joinDateStr = onboardingInfo?.joinDate
        ? new Date(onboardingInfo.joinDate).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : 'N/A';

      const orgEmail = process.env.MS_GRAPH_FROM_ADDRESS || 'noreply@stackmentalist.com';

      const html = this.emailHandlebarsService.buildNewJoinerAnnouncementEmail({
        newJoinerName: userInfo.fullName,
        designation: deptDesig?.position || '',
        department: deptDesig?.department || '',
        joinDate: joinDateStr,
        orgEmail,
      });

      const allEmails = await this.usersRepository.findAllActiveWorkEmails(
        organizationId,
        newUserId,
      );

      if (allEmails.length === 0) {
        this.logger.log('No active employees to notify about new joiner.');
        return;
      }

      const batchSize = 50;
      for (let i = 0; i < allEmails.length; i += batchSize) {
        const batch = allEmails.slice(i, i + batchSize);
        await this.mailerService.sendEmail(
          {
            to: batch.join(','),
            subject: `Welcome Our New Team Member - ${userInfo.fullName}!`,
            html,
          },
          false,
        );
      }

      this.logger.log(`New joiner announcement sent to ${allEmails.length} employee(s).`);
    } catch (err) {
      this.logger.error(`Failed to send new joiner announcement for ${newUserId}`, err);
    }
  }

  async sendBirthdayWishEmail(
    targetUserId: string,
    senderUserId: string,
    customMessage: string,
  ): Promise<void> {
    const [[target], [sender], designationMap] = await Promise.all([
      this.usersRepository.findUserDisplayInfo([targetUserId]),
      this.usersRepository.findUserDisplayInfo([senderUserId]),
      this.usersRepository.findDepartmentAndDesignationByUserIds([senderUserId]),
    ]);

    if (!target?.workEmail) {
      this.logger.warn(`Cannot send birthday wish: target user email not found.`);
      return;
    }

    const senderDesignation = designationMap.get(senderUserId)?.position || 'Team Member';
    const orgEmail = process.env.MS_GRAPH_FROM_ADDRESS || 'noreply@stackmentalist.com';

    const html = this.emailHandlebarsService.buildBirthdayWishEmail(
      target.fullName,
      sender?.fullName || 'A Colleague',
      customMessage,
      senderDesignation,
      orgEmail,
    );

    await this.mailerService.sendEmail(
      {
        to: target.workEmail,
        subject: `Birthday Wishes from ${sender?.fullName || 'A Colleague'}!`,
        html,
      },
      false,
    );
  }

  async sendAnniversaryWishEmail(
    targetUserId: string,
    senderUserId: string,
    customMessage: string,
  ): Promise<void> {
    const [[target], [sender], designationMap] = await Promise.all([
      this.usersRepository.findUserDisplayInfo([targetUserId]),
      this.usersRepository.findUserDisplayInfo([senderUserId]),
      this.usersRepository.findDepartmentAndDesignationByUserIds([senderUserId]),
    ]);

    if (!target?.workEmail) {
      this.logger.warn(`Cannot send anniversary wish: target user email not found.`);
      return;
    }

    const onboardingInfo = await this.usersRepository.findNewUserOnboardingInfo(targetUserId);
    let years = 0;
    if (onboardingInfo?.joinDate) {
      const joinDate = new Date(onboardingInfo.joinDate);
      const today = new Date();
      years = today.getFullYear() - joinDate.getFullYear();
      if (
        today.getMonth() < joinDate.getMonth() ||
        (today.getMonth() === joinDate.getMonth() && today.getDate() < joinDate.getDate())
      ) {
        years--;
      }
    }

    const senderDesignation = designationMap.get(senderUserId)?.position || 'Team Member';
    const orgEmail = process.env.MS_GRAPH_FROM_ADDRESS || 'noreply@stackmentalist.com';

    const html = this.emailHandlebarsService.buildAnniversaryWishEmail(
      target.fullName,
      sender?.fullName || 'A Colleague',
      customMessage,
      years,
      years > 1,
      senderDesignation,
      orgEmail,
    );

    await this.mailerService.sendEmail(
      {
        to: target.workEmail,
        subject: `Work Anniversary Wishes from ${sender?.fullName || 'A Colleague'}!`,
        html,
      },
      false,
    );
  }

  /**
   * Send organization user request email to hr@ and operations@.
   */
  async sendUserRequestEmail(params: {
    orgName: string;
    orgEmail: string;
    requestedCount: number;
    requestedByUserId: string;
  }): Promise<void> {
    const [requester] = await this.usersRepository.findUserDisplayInfo([params.requestedByUserId]);
    const requesterName = requester?.fullName ?? 'Unknown';
    const requesterEmail = requester?.workEmail ?? 'Unknown';

    const vars = {
      orgName: params.orgName,
      orgEmail: params.orgEmail,
      requestedCount: params.requestedCount,
      requesterName,
      requesterEmail,
      requestedAt: new Date().toISOString(),
    };

    const defaultSubject = `[HRMS] User Limit Request: ${params.orgName} - ${params.requestedCount} additional users`;
    const userDoc = await this.usersRepository.findUserById(params.requestedByUserId);
    const orgId = userDoc?.organizationId?.toString();
    const custom = await this.resolveFromConfig(EmailTemplateType.USER_REQUEST, vars, orgId);

    const opsEmail = process.env.OPS_EMAIL || 'ayush.namdev@stackmentalist.com';
    await this.mailerService.sendEmail(
      {
        to: [opsEmail],
        subject: custom?.subject || defaultSubject,
        html: custom?.html ?? this.emailHandlebarsService.buildUserRequestEmail(vars),
      },
      false,
    );
  }
}
