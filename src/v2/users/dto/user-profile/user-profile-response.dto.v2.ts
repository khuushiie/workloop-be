import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserProfileResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439020' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiPropertyOptional({ example: 'EMP001' })
  employeeId?: string;

  @ApiPropertyOptional({ example: 'John' })
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe' })
  lastName?: string;

  @ApiPropertyOptional({
    example: 'John Doe',
    description: 'Computed full name (firstName + lastName)',
  })
  fullName?: string;

  @ApiPropertyOptional({ example: 'https://example.com/profile.jpg' })
  profilePic?: string;

  @ApiPropertyOptional({ example: '+91-9876543210' })
  phone?: string;

  @ApiPropertyOptional({ example: '123456789012' })
  Aadhaar?: string;

  @ApiPropertyOptional({ example: 'ABCDE1234F' })
  PAN?: string;

  @ApiPropertyOptional({ example: '100123456789' })
  UAN?: string;

  @ApiPropertyOptional({
    description: 'Gender: master config ObjectId',
    example: '507f1f77bcf86cd799439203',
  })
  gender?: string;

  @ApiPropertyOptional({ example: '1990-01-15T00:00:00.000Z' })
  dob?: string;

  @ApiPropertyOptional({ example: 'O+' })
  bloodGroup?: string;

  @ApiPropertyOptional({ example: 'Mary Doe' })
  motherName?: string;

  @ApiPropertyOptional({ example: 'James Doe' })
  fatherName?: string;
}
