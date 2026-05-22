import { PartialType } from '@nestjs/swagger';
import { CreateMasterConfigDtoV2 } from './create-master-config.dto.v2';

export class UpdateMasterConfigDtoV2 extends PartialType(CreateMasterConfigDtoV2) {}
