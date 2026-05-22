import { PartialType } from '@nestjs/swagger';
import { CreateEmailConfigDtoV2 } from './create-email-config.dto.v2';

export class UpdateEmailConfigDtoV2 extends PartialType(CreateEmailConfigDtoV2) {}
