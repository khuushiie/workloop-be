import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserResponseDtoV2 } from './user';
import { UserProfileResponseDtoV2 } from './user-profile';
import { AddressResponseDtoV2 } from './address.dto.v2';
import { EmergencyContactResponseDtoV2 } from './emergency-contact.dto.v2';
import { BankDetailsResponseDtoV2 } from './bank-details.dto.v2';
import { EmploymentInfoResponseDtoV2 } from './employment-info.dto.v2';
import { SalaryStructureResponseDtoV2 } from './salary-structure.dto.v2';
import { EducationResponseDtoV2 } from './education.dto.v2';
import { PreviousEmploymentResponseDtoV2 } from './previous-employment.dto.v2';

export class CompleteUserProfileResponseDtoV2 {
  @ApiProperty({ type: UserResponseDtoV2 })
  user!: UserResponseDtoV2;

  @ApiPropertyOptional({ type: UserProfileResponseDtoV2 })
  profile?: UserProfileResponseDtoV2;

  @ApiProperty({ type: [AddressResponseDtoV2] })
  addresses!: AddressResponseDtoV2[];

  @ApiProperty({ type: [EmergencyContactResponseDtoV2] })
  emergencyContacts!: EmergencyContactResponseDtoV2[];

  @ApiProperty({ type: [BankDetailsResponseDtoV2] })
  bankDetails!: BankDetailsResponseDtoV2[];

  @ApiPropertyOptional({ type: EmploymentInfoResponseDtoV2 })
  employmentInfo?: EmploymentInfoResponseDtoV2;

  @ApiPropertyOptional({ type: SalaryStructureResponseDtoV2 })
  salaryStructure?: SalaryStructureResponseDtoV2;

  @ApiProperty({ type: [EducationResponseDtoV2] })
  education!: EducationResponseDtoV2[];

  @ApiProperty({ type: [PreviousEmploymentResponseDtoV2] })
  previousEmployments!: PreviousEmploymentResponseDtoV2[];
}
