import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { EmailTemplateType } from '../enums/email-template-type.enum';

export class CreateEmailConfigDtoV2 {
  @ApiProperty({
    description: 'Email template type (enum slot)',
    enum: EmailTemplateType,
    example: EmailTemplateType.LEAVE_APPLY,
  })
  @IsEnum(EmailTemplateType)
  templateType!: EmailTemplateType;

  @ApiPropertyOptional({
    description: 'Builder template ObjectId (null = use static .hbs fallback)',
    example: '665d3c...abc',
  })
  @IsString()
  @IsOptional()
  templateId?: string | null;

  @ApiPropertyOptional({
    description: 'Whether this email type is enabled',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'Override the template subject for this type',
    example: 'Custom: Leave Request',
  })
  @IsString()
  @IsOptional()
  subjectOverride?: string;
}
