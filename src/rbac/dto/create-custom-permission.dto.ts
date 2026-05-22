import {
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

export class CreateCustomPermissionDto {
  @IsMongoId()
  @IsOptional()
  moduleId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  moduleName: string;

  @IsMongoId()
  @IsOptional()
  submoduleId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(80)
  submoduleName?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  actionName: string;
}
