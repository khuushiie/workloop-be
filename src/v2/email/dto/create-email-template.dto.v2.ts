import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

export class CreateEmailTemplateDtoV2 {
  @ApiProperty({ description: 'Template name', example: 'Welcome Email' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    description: 'Email subject line (empty string allowed for drafts)',
    example: 'Welcome to {{companyName}}!',
  })
  @IsString()
  subject!: string;

  @ApiProperty({ description: 'Compiled HTML content for email clients' })
  @IsString()
  @IsNotEmpty()
  htmlContent!: string;

  @ApiProperty({ description: 'Design document JSON for the visual editor' })
  @IsObject()
  @IsNotEmpty()
  designJson!: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Template category', example: 'Leave' })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ description: 'Thumbnail URL' })
  @IsString()
  @IsOptional()
  thumbnail?: string;

  @ApiPropertyOptional({
    description: 'Application identifier',
    default: 'hrms',
  })
  @IsString()
  @IsOptional()
  applicationId?: string;
}
