import { Module, Logger } from "@nestjs/common";
import { GraphApiService } from "./graph-api.service";
import { MailerService } from "./mailer.service";
import { TemplateMailerService } from "./template-mailer.service";
import { GraphApiClientService } from "../common/api/api-mail.service";
import { EmailHandlebarsService } from "./email-handlebars.service";
import { UsersModule } from "../users/users.module";
import { FiltersModule } from "../filters/filters.module";

@Module({
  imports: [UsersModule, FiltersModule],

  controllers: [],
  providers: [
    GraphApiService,
    MailerService,
    TemplateMailerService,
    GraphApiClientService,
    EmailHandlebarsService,
    Logger,
  ],
  exports: [MailerService, TemplateMailerService],
})
export class EmailModule {}
