import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class UserMeDto {
  @ApiProperty({ example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })
  userId: string;

  @ApiProperty({ example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })
  id: string;

  @ApiProperty({ example: 'viajante@2go.travel' })
  email: string;

  @ApiProperty({ enum: Role, example: Role.USER })
  role: Role;

  @ApiPropertyOptional({
    example: 'Maria Silva',
    nullable: true,
    type: String,
  })
  displayName: string | null;

  @ApiPropertyOptional({
    example: 'https://cdn.2go.travel/avatars/maria.jpg',
    nullable: true,
    type: String,
  })
  photoUrl: string | null;

  @ApiPropertyOptional({
    example: '+55 11 91234-5678',
    nullable: true,
    type: String,
  })
  phone: string | null;
}

export class UserProfileResponseDto {
  @ApiProperty({ example: 'Acesso liberado!' })
  message: string;

  @ApiProperty({ type: UserMeDto })
  user: UserMeDto;
}

export class UserAdminCheckResponseDto {
  @ApiProperty({ example: 'Bem-vindo à área administrativa!' })
  message: string;

  @ApiProperty({ type: UserMeDto })
  adminUser: UserMeDto;
}
