import { IsString, IsBoolean, IsOptional } from "class-validator";

export class CreateFilterDto {
  @IsString()
  categoryName: string;

  @IsString()
  displayName: string;

  @IsString()
  filterCode: string;

  @IsString()
  categoryCode: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
