import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDate, IsOptional, IsString, MaxLength } from 'class-validator';
import { ToOptionalDate } from '../../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../../common/decorators/is-object-id.decorator';

export class CreateUserProfileDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiPropertyOptional({ example: 'EMP001' })
  @IsOptional()
  @IsString()
  employeeId?: string;

  @ApiPropertyOptional({ example: 'John' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: 'https://example.com/profile.jpg' })
  @IsOptional()
  @IsString()
  profilePic?: string;

  @ApiPropertyOptional({ example: '+91-9876543210' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: '123456789012' })
  @IsOptional()
  @IsString()
  Aadhaar?: string;

  @ApiPropertyOptional({ example: 'ABCDE1234F' })
  @IsOptional()
  @IsString()
  PAN?: string;

  @ApiPropertyOptional({ example: '100123456789' })
  @IsOptional()
  @IsString()
  UAN?: string;

  @ApiPropertyOptional({
    description: 'Gender: master config ObjectId (categoryCode: gender)',
    example: '507f1f77bcf86cd799439203',
  })
  @IsOptional()
  @IsObjectId()
  gender?: string;

  @ApiPropertyOptional({ example: '1990-01-15' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  dob?: string;

  @ApiPropertyOptional({ example: 'O+' })
  @IsOptional()
  @IsString()
  bloodGroup?: string;

  @ApiPropertyOptional({ example: 'Mary Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  motherName?: string;

  @ApiPropertyOptional({ example: 'James Doe' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  fatherName?: string;
}
