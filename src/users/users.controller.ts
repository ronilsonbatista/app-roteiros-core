import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UsersService } from './users.service';
import {
  UserAdminCheckResponseDto,
  UserProfileResponseDto,
} from './dto/user-profile-response.dto';
import { UpdateMeDto } from './dto/update-me.dto';

@ApiTags('Users - App')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Obter perfil do usuário autenticado' })
  @ApiResponse({
    status: 200,
    description:
      'Perfil retornado com sucesso. `user` inclui id, displayName (nome completo) e photoUrl (null quando sem foto), além dos campos anteriores (userId, email, role).',
    type: UserProfileResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Não autorizado.' })
  async getProfile(@CurrentUser() user: any) {
    const dbUser = await this.usersService.findById(user.userId);

    return {
      message: 'Acesso liberado!',
      user: {
        ...user,
        id: user.userId,
        displayName: dbUser?.fullName ?? null,
        photoUrl: dbUser?.photoUrl ?? null,
        phone: dbUser?.phone ?? null,
      },
    };
  }

  @Patch('me')
  @ApiOperation({ summary: 'Atualizar nome e telefone do usuário autenticado' })
  @ApiResponse({ status: 200, description: 'Perfil atualizado.', type: UserProfileResponseDto })
  async updateProfile(@CurrentUser() user: any, @Body() dto: UpdateMeDto) {
    const fullName = (dto.fullName ?? dto.displayName)?.trim();
    if (dto.fullName !== undefined || dto.displayName !== undefined) {
      if (!fullName) {
        throw new BadRequestException('Nome completo é obrigatório');
      }
    }

    const phone =
      dto.phone === undefined
        ? undefined
        : dto.phone === null
          ? null
          : dto.phone.trim() || null;

    if (phone) {
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 8 || digits.length > 15) {
        throw new BadRequestException('Telefone inválido');
      }
    }

    const dbUser = await this.usersService.updateMe(user.userId, {
      ...(fullName ? { fullName } : {}),
      ...(phone !== undefined ? { phone } : {}),
    });

    return {
      message: 'Perfil atualizado.',
      user: {
        ...user,
        id: user.userId,
        displayName: dbUser.fullName ?? null,
        photoUrl: dbUser.photoUrl ?? null,
        phone: dbUser.phone ?? null,
      },
    };
  }

  @Get('admin')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Rota exclusiva para administradores' })
  @ApiResponse({
    status: 200,
    description: 'Acesso de administrador liberado.',
    type: UserAdminCheckResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Acesso negado (requer role ADMIN).',
  })
  getAdminData(@CurrentUser() user: any) {
    return {
      message: 'Bem-vindo à área administrativa!',
      adminUser: user,
    };
  }
}
