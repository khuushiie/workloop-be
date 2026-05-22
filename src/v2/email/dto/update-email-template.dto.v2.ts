import { PartialType } from '@nestjs/swagger';
import { CreateEmailTemplateDtoV2 } from './create-email-template.dto.v2';

export class UpdateEmailTemplateDtoV2 extends PartialType(CreateEmailTemplateDtoV2) {}
