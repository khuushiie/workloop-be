import { ApiProperty } from '@nestjs/swagger';

/**
 * DTO for user filter items - contains only id and full name
 * Used for dropdowns, selects, and other UI components that only need basic user info
 */
export class UserFilterItemDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  id!: string;

  @ApiProperty({
    example: 'John Doe',
    description: 'Full name (firstName + lastName)',
  })
  fullName!: string;

  @ApiProperty({
    example: 'EMP001',
    description: 'Employee code',
  })
  empCode!: string;
}
