import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { GraphApiService } from "./graph-api.service";
import { GraphApiClientService } from "../common/api/api-mail.service";

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  sendEmail?: boolean;
}

@Injectable()
export class MailerService {
  constructor(
    private readonly configService: ConfigService,
    private readonly graphApiService: GraphApiService,
    private readonly graphApiClient: GraphApiClientService,
  ) {}

  async sendEmail(options: EmailOptions, sendCC: boolean): Promise<void> {
    const fromAddress = this.configService.get<string>("MS_GRAPH_FROM_ADDRESS");
    if (!fromAddress) {
      throw new Error("MS_GRAPH_FROM_ADDRESS is not configured in .env file.");
    }

    try {
      if (options?.sendEmail === false) {
        console.log("Email sending is disabled for this email.");
        return;
      }

      const accessToken = await this.graphApiService.getAccessToken();

      const toField = options?.to;
      const toRecipientsList = Array.isArray(toField)
        ? toField
        : typeof toField === "string"
          ? toField.split(",").map((email) => email.trim())
          : [];

      const normalizedRecipients = toRecipientsList
        .map((email) => email.trim())
        .filter((email) => !!email);

      if (!normalizedRecipients.length) {
        console.warn(
          "MailerService: no recipients provided, skipping email send for subject:",
          options.subject,
        );
        return;
      }

      const toRecipientsPayload = normalizedRecipients.map((email) => ({
        emailAddress: { address: email },
      }));

      const message: any = {
        subject: options.subject,
        body: {
          contentType: "HTML",
          content: options.html,
        },
        toRecipients: toRecipientsPayload,
      };

      if (sendCC) {
        const ccAddress = this.configService.get<string>("TSM_OPS_EMAIL")?.trim();
        if (ccAddress) {
          message.ccRecipients = [
            {
              emailAddress: {
                address: ccAddress,
              },
            },
          ];
        }
      }

      const emailPayload = {
        message,
        saveToSentItems: true,
      };

      const endpoint = `https://graph.microsoft.com/v1.0/users/${fromAddress}/sendMail`;

      await this.graphApiClient.post(endpoint, emailPayload, {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      });
    } catch (error) {
      console.error("Failed to send email via Graph API:", error);
      throw new Error("Could not send email.");
    }
  }
}
