import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { DestinationTipsService } from './destination-tips.service';
import {
  CreateDestinationTipDto,
  DestinationTipListResponseDto,
  DestinationTipResponseDto,
  QueryDestinationTipsDto,
  ReorderDestinationTipsDto,
  UpdateDestinationTipDto,
} from './dto/destination-tips.dto';

@ApiTags('Admin - Destination Tips')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/destination-tips')
export class DestinationTipsController {
  constructor(
    private readonly destinationTipsService: DestinationTipsService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Listar dicas de destino (Home paga) com filtros e ordenação por destinationKey/sortOrder',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista paginada de dicas de destino',
    type: DestinationTipListResponseDto,
  })
  findAll(@Query() query: QueryDestinationTipsDto) {
    return this.destinationTipsService.findAll(query);
  }

  @Post()
  @ApiOperation({ summary: 'Criar nova dica de destino (Admin)' })
  @ApiResponse({
    status: 201,
    description: 'Dica criada',
    type: DestinationTipResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflito de sortOrder para o destinationKey informado',
  })
  create(@Body() dto: CreateDestinationTipDto) {
    return this.destinationTipsService.create(dto);
  }

  @Patch('reorder')
  @ApiOperation({
    summary: 'Reordenar dicas de um destinationKey (sortOrder 0..N-1)',
  })
  @ApiResponse({
    status: 200,
    description: 'Dicas reordenadas com sucesso',
    type: [DestinationTipResponseDto],
  })
  reorder(@Body() dto: ReorderDestinationTipsDto) {
    return this.destinationTipsService.reorder(dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhar uma dica de destino por ID (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Detalhes da dica de destino',
    type: DestinationTipResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Dica de destino não encontrada' })
  findOne(@Param('id') id: string) {
    return this.destinationTipsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualizar dica de destino (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Dica atualizada',
    type: DestinationTipResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Dica de destino não encontrada' })
  @ApiResponse({
    status: 409,
    description: 'Conflito de sortOrder para o destinationKey informado',
  })
  update(@Param('id') id: string, @Body() dto: UpdateDestinationTipDto) {
    return this.destinationTipsService.update(id, dto);
  }

  @Patch(':id/activate')
  @ApiOperation({ summary: 'Ativar dica de destino (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Dica ativada',
    type: DestinationTipResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Dica de destino não encontrada' })
  activate(@Param('id') id: string) {
    return this.destinationTipsService.setActive(id, true);
  }

  @Patch(':id/deactivate')
  @ApiOperation({ summary: 'Desativar dica de destino (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Dica desativada',
    type: DestinationTipResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Dica de destino não encontrada' })
  deactivate(@Param('id') id: string) {
    return this.destinationTipsService.setActive(id, false);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remover dica de destino (Admin)' })
  @ApiResponse({
    status: 200,
    description: 'Dica removida',
    type: DestinationTipResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Dica de destino não encontrada' })
  remove(@Param('id') id: string) {
    return this.destinationTipsService.remove(id);
  }
}
