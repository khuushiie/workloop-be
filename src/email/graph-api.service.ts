import { Injectable, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as msal from "@azure/msal-node";
import { GRAPH_API_BASE_URL, GRAPH_API_SCOPE } from "../config/graphApiConfig";

@Injectable()
export class GraphApiService implements OnModuleInit {
  private confidentialClient: msal.ConfidentialClientApplication;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const clientId = this.configService.get<string>("MS_GRAPH_CLIENT_ID");
    const tenantId = this.configService.get<string>("MS_GRAPH_TENANT_ID");
    const clientSecret = this.configService.get<string>(
      "MS_GRAPH_CLIENT_SECRET",
    );

    if (!clientId || !tenantId || !clientSecret) {
      throw new Error(
        "Missing MS Graph credentials in the .env file for MSAL setup.",
      );
    }

    const msalConfig: msal.Configuration = {
      auth: {
        clientId,
        authority: `${GRAPH_API_BASE_URL}${tenantId}`,
        clientSecret,
      },
    };
    this.confidentialClient = new msal.ConfidentialClientApplication(
      msalConfig,
    );
  }

  async getAccessToken(): Promise<string> {
    const tokenRequest: msal.ClientCredentialRequest = {
      scopes: [`${GRAPH_API_SCOPE}`],
    };

    try {
      const response =
        await this.confidentialClient.acquireTokenByClientCredential(
          tokenRequest,
        );

      if (!response || !response.accessToken) {
        throw new Error("Failed to acquire access token with MSAL.");
      }

      return response.accessToken;
    } catch (error) {
      console.error("Error acquiring token with MSAL:", error);
      throw new Error("Could not acquire access token.");
    }
  }
}
