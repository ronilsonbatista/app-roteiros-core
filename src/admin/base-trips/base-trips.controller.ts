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
  ApiResponse,
} from '@nestjs/swagger';
import { BaseTripsService } from './base-trips.service';
import { CreateBaseTripDto } from './dto/create-base-trip.dto';
import { UpdateBaseTripDto } from './dto/update-base-trip.dto';
import { CreateBaseTripDayDto } from './dto/create-base-trip-day.dto';
import { UpdateBaseTripDayDto } from './dto/update-base-trip-day.dto';
import { CreateBaseAttractionDto } from './dto/create-base-attraction.dto';
import { UpdateBaseAttractionDto } from './dto/update-base-attraction.dto';
import { CreateBaseRestaurantDto } from './dto/create-base-restaurant.dto';
import { UpdateBaseRestaurantDto } from './dto/update-base-restaurant.dto';
import {
  BaseAttractionResponseDto,
  BaseRestaurantResponseDto,
  BaseTripDayResponseDto,
  BaseTripResponseDto,
} from './dto/base-trip-response.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';

@ApiTags('Admin - Base Trips')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class BaseTripsController {
  constructor(private readonly baseTripsService: BaseTripsService) {}

  @Post('base-trips')
  @ApiOperation({ summary: 'Criar nova Base Trip' })
  @ApiResponse({
    status: 201,
    description: 'Base Trip criada',
    type: BaseTripResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Slug já está em uso' })
  createBaseTrip(@CurrentUser() admin: any, @Body() dto: CreateBaseTripDto) {
    return this.baseTripsService.createBaseTrip(admin.userId, dto);
  }

  @Get('base-trips')
  @ApiOperation({ summary: 'Listar todas as Base Trips' })
  @ApiResponse({
    status: 200,
    description: 'Lista de Base Trips',
    type: [BaseTripResponseDto],
  })
  findAllBaseTrips() {
    return this.baseTripsService.findAllBaseTrips();
  }

  @Get('base-trips/:id')
  @ApiOperation({ summary: 'Detalhar uma Base Trip' })
  @ApiResponse({
    status: 200,
    description: 'Detalhes da Base Trip com dias, atrações e restaurantes',
    type: BaseTripResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Base Trip não encontrada' })
  findOneBaseTrip(@Param('id') id: string) {
    return this.baseTripsService.findOneBaseTrip(id);
  }

  @Patch('base-trips/:id')
  @ApiOperation({ summary: 'Atualizar uma Base Trip' })
  @ApiResponse({
    status: 200,
    description: 'Base Trip atualizada',
    type: BaseTripResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Base Trip não encontrada' })
  @ApiResponse({ status: 409, description: 'Slug já está em uso' })
  updateBaseTrip(@Param('id') id: string, @Body() dto: UpdateBaseTripDto) {
    return this.baseTripsService.updateBaseTrip(id, dto);
  }

  @Delete('base-trips/:id')
  @ApiOperation({ summary: 'Deletar uma Base Trip' })
  @ApiResponse({
    status: 200,
    description: 'Base Trip removida',
    type: BaseTripResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Base Trip não encontrada' })
  removeBaseTrip(@Param('id') id: string) {
    return this.baseTripsService.removeBaseTrip(id);
  }

  @Post('base-trips/:id/days')
  @ApiOperation({ summary: 'Criar dia para a Base Trip' })
  @ApiResponse({
    status: 201,
    description: 'Dia base criado',
    type: BaseTripDayResponseDto,
  })
  createBaseTripDay(
    @Param('id') id: string,
    @Body() dto: CreateBaseTripDayDto,
  ) {
    return this.baseTripsService.createBaseTripDay(id, dto);
  }

  @Post('base-trip-days/:id/attractions')
  @ApiOperation({ summary: 'Criar atração em um dia base' })
  @ApiResponse({
    status: 201,
    description: 'Atração base criada',
    type: BaseAttractionResponseDto,
  })
  createBaseAttraction(
    @Param('id') id: string,
    @Body() dto: CreateBaseAttractionDto,
  ) {
    return this.baseTripsService.createBaseAttraction(id, dto);
  }

  @Patch('base-attractions/:id')
  @ApiOperation({ summary: 'Atualizar atração base' })
  @ApiResponse({
    status: 200,
    description: 'Atração base atualizada',
    type: BaseAttractionResponseDto,
  })
  updateBaseAttraction(
    @Param('id') id: string,
    @Body() dto: UpdateBaseAttractionDto,
  ) {
    return this.baseTripsService.updateBaseAttraction(id, dto);
  }

  @Delete('base-attractions/:id')
  @ApiOperation({ summary: 'Remover atração base' })
  @ApiResponse({
    status: 200,
    description: 'Atração base removida',
    type: BaseAttractionResponseDto,
  })
  removeBaseAttraction(@Param('id') id: string) {
    return this.baseTripsService.removeBaseAttraction(id);
  }

  @Post('base-trip-days/:id/restaurants')
  @ApiOperation({ summary: 'Criar restaurante em um dia base' })
  @ApiResponse({
    status: 201,
    description: 'Restaurante base criado',
    type: BaseRestaurantResponseDto,
  })
  createBaseRestaurant(
    @Param('id') id: string,
    @Body() dto: CreateBaseRestaurantDto,
  ) {
    return this.baseTripsService.createBaseRestaurant(id, dto);
  }

  @Patch('base-restaurants/:id')
  @ApiOperation({ summary: 'Atualizar restaurante base' })
  @ApiResponse({
    status: 200,
    description: 'Restaurante base atualizado',
    type: BaseRestaurantResponseDto,
  })
  updateBaseRestaurant(
    @Param('id') id: string,
    @Body() dto: UpdateBaseRestaurantDto,
  ) {
    return this.baseTripsService.updateBaseRestaurant(id, dto);
  }

  @Delete('base-restaurants/:id')
  @ApiOperation({ summary: 'Remover restaurante base' })
  @ApiResponse({
    status: 200,
    description: 'Restaurante base removido',
    type: BaseRestaurantResponseDto,
  })
  removeBaseRestaurant(@Param('id') id: string) {
    return this.baseTripsService.removeBaseRestaurant(id);
  }

  @Patch('base-trip-days/:id')
  @ApiOperation({ summary: 'Atualizar dia base' })
  @ApiResponse({
    status: 200,
    description: 'Dia base atualizado',
    type: BaseTripDayResponseDto,
  })
  updateBaseTripDay(
    @Param('id') id: string,
    @Body() dto: UpdateBaseTripDayDto,
  ) {
    return this.baseTripsService.updateBaseTripDay(id, dto);
  }

  @Delete('base-trip-days/:id')
  @ApiOperation({ summary: 'Remover dia base' })
  @ApiResponse({
    status: 200,
    description: 'Dia base removido',
    type: BaseTripDayResponseDto,
  })
  removeBaseTripDay(@Param('id') id: string) {
    return this.baseTripsService.removeBaseTripDay(id);
  }
}
