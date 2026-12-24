import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiResponse,
} from '@nestjs/swagger';
import { TripsService } from './trips.service';
import { CreateTripDto } from './dto/create-trip.dto';
import { UpdateTripDto } from './dto/update-trip.dto';
import { UpsertAccommodationDto } from './dto/upsert-accommodation.dto';
import {
  TripAccommodationDto,
  TripDayResponseDto,
  TripDetailResponseDto,
  TripSummaryResponseDto,
} from './dto/trip-responses.dto';
import { CreateTripDayDto } from '../trip-days/dto/create-trip-day.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@ApiTags('Trips - App')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('trips')
export class TripsController {
  constructor(private readonly tripsService: TripsService) {}

  @Post()
  @ApiOperation({ summary: 'Criar uma nova viagem' })
  @ApiCreatedResponse({
    description: 'Viagem criada com sucesso',
    type: TripSummaryResponseDto,
  })
  create(@CurrentUser() user: any, @Body() createTripDto: CreateTripDto) {
    return this.tripsService.create(user.userId, createTripDto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar as viagens do usuário logado' })
  @ApiOkResponse({
    description: 'Lista de viagens do usuário autenticado',
    type: [TripSummaryResponseDto],
  })
  findAll(@CurrentUser() user: any) {
    return this.tripsService.findAll(user.userId);
  }

  @Get(':id/weather')
  @ApiOperation({
    summary: 'Previsão diária do destino da viagem',
    description:
      'Dono ou convidado aceito. Usa coordenadas já gravadas no roteiro e Open-Meteo. Sem coordenada, devolve days vazio.',
  })
  getWeather(@CurrentUser() user: any, @Param('id') id: string) {
    return this.tripsService.getWeather(user.userId, id);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obter detalhes de uma viagem (dono ou convidado aceito / viewer)',
    description:
      'Inclui `isGuest` e `isOwner` além dos dias/itens (com gating a partir do Dia 2 se não desbloqueada) e hospedagem.',
  })
  @ApiOkResponse({
    description: 'Detalhes completos da viagem',
    type: TripDetailResponseDto,
  })
  @ApiResponse({ status: 403, description: 'Acesso negado' })
  @ApiResponse({ status: 404, description: 'Viagem não encontrada' })
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.tripsService.findOne(user.userId, id, true);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualizar uma viagem' })
  @ApiOkResponse({
    description: 'Viagem atualizada',
    type: TripSummaryResponseDto,
  })
  update(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() updateTripDto: UpdateTripDto,
  ) {
    return this.tripsService.update(user.userId, id, updateTripDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Deletar uma viagem' })
  @ApiOkResponse({
    description: 'Viagem removida',
    type: TripSummaryResponseDto,
  })
  remove(@CurrentUser() user: any, @Param('id') id: string) {
    return this.tripsService.remove(user.userId, id);
  }

  @Post(':id/days')
  @ApiOperation({ summary: 'Adicionar um dia no roteiro da viagem' })
  @ApiCreatedResponse({
    description: 'Dia criado na viagem',
    type: TripDayResponseDto,
  })
  createDay(
    @CurrentUser() user: any,
    @Param('id') tripId: string,
    @Body() dto: CreateTripDayDto,
  ) {
    return this.tripsService.createDay(user.userId, tripId, dto);
  }

  @Get(':id/accommodation')
  @ApiOperation({ summary: 'Obter hospedagem vinculada à viagem' })
  @ApiOkResponse({
    description: 'Hospedagem vinculada (ou null quando não cadastrada)',
    type: TripAccommodationDto,
  })
  getAccommodation(@CurrentUser() user: any, @Param('id') id: string) {
    return this.tripsService.getAccommodation(user, id);
  }

  @Post(':id/accommodation')
  @ApiOperation({
    summary: 'Cadastrar ou atualizar hospedagem vinculada à viagem',
  })
  @ApiCreatedResponse({
    description: 'Hospedagem salva e trânsitos recalculados',
    type: TripAccommodationDto,
  })
  upsertAccommodation(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpsertAccommodationDto,
  ) {
    return this.tripsService.upsertAccommodation(user, id, dto);
  }

  @Delete(':id/accommodation')
  @ApiOperation({ summary: 'Remover hospedagem da viagem' })
  @ApiOkResponse({ description: 'Hospedagem removida da viagem' })
  removeAccommodation(@CurrentUser() user: any, @Param('id') id: string) {
    return this.tripsService.removeAccommodation(user, id);
  }
}
