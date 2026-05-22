import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString } from 'class-validator';

export class PointOfContactDtoV2 {
  @ApiProperty({ description: 'POC name', example: 'John Doe' })
  @IsString()
  name!: string;

  @ApiProperty({ description: 'POC email', example: 'john@acme.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ description: 'POC phone', example: '+1 9876543210' })
  @IsString()
  phone!: string;
}

export class PointOfContactOptionalDtoV2 {
  @ApiPropertyOptional({ description: 'POC name' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'POC email' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: 'POC phone' })
  @IsOptional()
  @IsString()
  phone?: string;
}
