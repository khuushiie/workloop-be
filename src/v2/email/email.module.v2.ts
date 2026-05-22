import { forwardRef, Logger, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GraphApiServiceV2 } from './graph-api.service.v2';
import { MailerServiceV2 } from './mailer.service.v2';
import { TemplateMailerServiceV2 } from './template-mailer.service.v2';
import { EmailHandlebarsServiceV2 } from './email-handlebars.service.v2';
import { EmailTemplateControllerV2 } from './email-template.controller.v2';
import { EmailTemplateServiceV2 } from './email-template.service.v2';
import { EmailTemplateRepositoryV2 } from './repositories/email-template.repository.v2';
import { EmailTemplateSchemaV2, EmailTemplateV2 } from './schemas/email-template.schema.v2';
import { EmailConfigSchemaV2, EmailConfigV2 } from './schemas/email-config.schema.v2';
import { EmailConfigRepositoryV2 } from './repositories/email-config.repository.v2';
import { EmailConfigServiceV2 } from './email-config.service.v2';
import { EmailConfigControllerV2 } from './email-config.controller.v2';
import { UsersModuleV2 } from '../users';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { GraphApiClientServiceV2 } from '../common/api/api-mail.service.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EmailTemplateV2.name, schema: EmailTemplateSchemaV2 },
      { name: EmailConfigV2.name, schema: EmailConfigSchemaV2 },
    ]),
    forwardRef(() => UsersModuleV2),
    forwardRef(() => RbacModuleV2),
  ],

  controllers: [EmailTemplateControllerV2, EmailConfigControllerV2],
  providers: [
    GraphApiServiceV2,
    MailerServiceV2,
    TemplateMailerServiceV2,
    GraphApiClientServiceV2,
    EmailHandlebarsServiceV2,
    EmailTemplateServiceV2,
    EmailTemplateRepositoryV2,
    EmailConfigRepositoryV2,
    EmailConfigServiceV2,
    Logger,
  ],
  exports: [MailerServiceV2, TemplateMailerServiceV2, EmailTemplateServiceV2, EmailConfigServiceV2],
})
export class EmailModuleV2 {}
