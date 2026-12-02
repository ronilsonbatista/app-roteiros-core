import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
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
import { ItineraryService } from './itinerary.service';
import { UpdateItineraryItemDto } from './dto/update-itinerary-item.dto';
import { ReorderItineraryItemDto } from './dto/reorder-itinerary-item.dto';
import { SubstituteItemDto } from './dto/substitute-item.dto';
import { PinMealDto } from './dto/pin-meal.dto';
import { AlternativesQueryDto } from './dto/alternatives-query.dto';
import {
  AlternativesResponseDto,
  ItineraryItemDetailResponseDto,
  ItineraryItemDto,
  PinMealResponseDto,
  SubstituteItemResponseDto,
} from './dto/itinerary-responses.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@ApiTags('Itinerary - App')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('itinerary-items')
export class ItineraryController {
  constructor(private readonly itineraryService: ItineraryService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Obter detalhes verificados de um item do roteiro',
    description:
      'Retorna o item completo acrescido de `verifiedDetails` (dados do Google Places quando `providerPlaceId` está presente).',
  })
  @ApiOkResponse({
    description: 'Item do roteiro com detalhes verificados',
    type: ItineraryItemDetailResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Acesso negado ou dia bloqueado pelo paywall',
  })
  @ApiResponse({ status: 404, description: 'Item não encontrado' })
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.itineraryService.findOne(user, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Atualizar um item do roteiro (duração recalcula horários seguintes)',
  })
  @ApiOkResponse({
    description: 'Item atualizado',
    type: ItineraryItemDto,
  })
  update(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() updateItineraryItemDto: UpdateItineraryItemDto,
  ) {
    return this.itineraryService.update(user, id, updateItineraryItemDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Deletar um item do roteiro' })
  @ApiOkResponse({
    description: 'Item removido',
    type: ItineraryItemDto,
  })
  remove(@CurrentUser() user: any, @Param('id') id: string) {
    return this.itineraryService.remove(user, id);
  }

  @Patch(':id/reorder')
  @ApiOperation({ summary: 'Reordenar um item no roteiro' })
  @ApiOkResponse({
    description: 'Item reordenado e trânsitos recalculados',
    type: ItineraryItemDto,
  })
  reorder(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: ReorderItineraryItemDto,
  ) {
    return this.itineraryService.reorder(user, id, dto);
  }

  @Get(':id/alternatives')
  @ApiOperation({
    summary:
      'Listar alternativas para substituição com cota de trocas e filtros (Filtrar por)',
  })
  @ApiOkResponse({
    description:
      'Lista filtrada de alternativas, facets para filtros e cota de trocas',
    type: AlternativesResponseDto,
  })
  getAlternatives(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Query() query: AlternativesQueryDto,
  ) {
    return this.itineraryService.getAlternatives(user, id, query);
  }

  @Post(':id/substitute')
  @ApiOperation({
    summary: 'Substituir item do roteiro consumindo cota de trocas',
  })
  @ApiCreatedResponse({
    description: 'Item substituído e cota de trocas atualizada',
    type: SubstituteItemResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Cota de trocas esgotada' })
  substitute(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: SubstituteItemDto,
  ) {
    return this.itineraryService.substitute(user, id, dto);
  }

  @Patch(':id/pin-meal')
  @ApiOperation({
    summary: 'Fixar recomendação de restaurante em um item de refeição',
  })
  @ApiOkResponse({
    description: 'Restaurante fixado no slot de refeição',
    type: PinMealResponseDto,
  })
  pinMeal(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: PinMealDto,
  ) {
    return this.itineraryService.pinMeal(user, id, dto);
  }

  @Patch(':id/unpin-meal')
  @ApiOperation({
    summary:
      'Remover restaurante fixado e restaurar o slot de refeição (Café/Almoço/Jantar)',
  })
  @ApiOkResponse({
    description: 'Recomendação removida e slot restaurado',
    type: PinMealResponseDto,
  })
  unpinMeal(@CurrentUser() user: any, @Param('id') id: string) {
    return this.itineraryService.unpinMeal(user, id);
  }
}
