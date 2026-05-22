import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as msal from '@azure/msal-node';

@Injectable()
export class GraphApiServiceV2 implements OnModuleInit {
  private confidentialClient!: msal.ConfidentialClientApplication;

  constructor(private readonly configService: ConfigService) {}

  /** Azure AD authority base URL for MSAL. Default: https://login.microsoftonline.com */
  private static readonly DEFAULT_AUTHORITY_BASE = 'https://login.microsoftonline.com';
  /** Microsoft Graph API scope for client credentials. Default: https://graph.microsoft.com/.default */
  private static readonly DEFAULT_GRAPH_SCOPE = 'https://graph.microsoft.com/.default';

  onModuleInit() {
    const clientId = this.configService.get<string>('MS_GRAPH_CLIENT_ID');
    const tenantId = this.configService.get<string>('MS_GRAPH_TENANT_ID');
    const clientSecret = this.configService.get<string>('MS_GRAPH_CLIENT_SECRET');

    if (!clientId || !tenantId || !clientSecret) {
      throw new Error('Missing MS Graph credentials in the .env file for MSAL setup.');
    }

    const authorityBase =
      this.configService.get<string>('GRAPH_API_BASE_URL') ??
      GraphApiServiceV2.DEFAULT_AUTHORITY_BASE;
    const authority = `${authorityBase}/${tenantId}`;

    const msalConfig: msal.Configuration = {
      auth: {
        clientId,
        authority,
        clientSecret,
      },
    };
    this.confidentialClient = new msal.ConfidentialClientApplication(msalConfig);
  }

  async getAccessToken(): Promise<string> {
    const scope =
      this.configService.get<string>('GRAPH_API_SCOPE') ?? GraphApiServiceV2.DEFAULT_GRAPH_SCOPE;
    const tokenRequest: msal.ClientCredentialRequest = {
      scopes: [scope],
    };

    try {
      const response = await this.confidentialClient.acquireTokenByClientCredential(tokenRequest);

      if (!response || !response.accessToken) {
        throw new Error('Failed to acquire access token with MSAL.');
      }

      return response.accessToken;
    } catch (error) {
      console.error('Error acquiring token with MSAL:', error);
      throw new Error('Could not acquire access token.');
    }
  }
}
