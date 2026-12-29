import {
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Param,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { PlacesService } from './places.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EnrichPlaceDto } from './dto/enrich-place.dto';
import { ManualPlaceDto } from './dto/manual-place.dto';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  PlacesAutocompleteQueryDto,
  PlacesAutocompleteResponseDto,
} from './dto/places-autocomplete.dto';
import {
  PlacesHotelsAutocompleteQueryDto,
  PlacesHotelsAutocompleteResponseDto,
} from './dto/places-hotels-autocomplete.dto';
import { PlacesHotelsSearchResponseDto } from './dto/places-hotels-search.dto';
import {
  PlaceDetailsDto,
  PlaceSearchResultDto,
} from './dto/place-details-response.dto';

@ApiTags('Places - App')
@Controller()
export class PlacesController {
  constructor(private readonly placesService: PlacesService) {}

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiTags('Places - App')
  @Get('places/search')
  @ApiOperation({ summary: 'Buscar lugares (Foursquare Places)' })
  @ApiQuery({ name: 'query', required: true, type: String })
  @ApiResponse({
    status: 200,
    description: 'Lista de lugares encontrados no provedor',
    type: [PlaceSearchResultDto],
  })
  searchPlaces(@Query('query') query: string) {
    if (!query) return [];
    return this.placesService.searchPlaces(query);
  }

  // Público (guest + auth). Deve ficar antes de places/:providerPlaceId.
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiTags('Places - App')
  @Get('places/autocomplete')
  @ApiOperation({
    summary: 'Autocomplete de localidades (passo Onde)',
    description:
      'Público (auth opcional). Retorna cidades/regiões/países com iconUrl sempre preenchido. Resposta envelopada ({ success, data, timestamp }). Rate limit: 60 req/min por IP.',
  })
  @ApiResponse({ status: 200, type: PlacesAutocompleteResponseDto })
  autocomplete(
    @Query() query: PlacesAutocompleteQueryDto,
    @Req() req: Request,
  ) {
    const origin =
      process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
    return this.placesService.autocomplete(
      query.q,
      `${origin.replace(/\/$/, '')}/static/place-icons`,
    );
  }

  // Público (guest + auth). Fluxo "Adicionar hospedagem" — typeahead.
  // Rota estática antes de places/:providerPlaceId.
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiTags('Places - App')
  @Get('places/hotels/autocomplete')
  @ApiOperation({
    summary: 'Autocomplete de hospedagens (Adicionar hotel)',
    description:
      'Público (auth opcional). Autocomplete de hospedagens. Sem fotos. Requer bias: lat+lng e/ou providerPlaceId do destino (resolvido no Core). Sem bias retorna items=[]. Envelope { success, data, timestamp }. Rate limit: 60 req/min por IP. Após selecionar, use GET /places/:providerPlaceId e POST /trips/:id/accommodation.',
  })
  @ApiResponse({ status: 200, type: PlacesHotelsAutocompleteResponseDto })
  autocompleteHotels(@Query() query: PlacesHotelsAutocompleteQueryDto) {
    return this.placesService.autocompleteHotels(query.q, {
      lat: query.lat,
      lng: query.lng,
      radiusMeters: query.radiusMeters,
      providerPlaceId: query.providerPlaceId,
    });
  }

  // Text Search lodging — lista com endereço/coords sem round-trip de Details.
  // Mais caro que autocomplete; preferir autocomplete no typeahead.
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiTags('Places - App')
  @Get('places/hotels/search')
  @ApiOperation({
    summary: 'Busca Text Search de hospedagens',
    description:
      'Público (auth opcional). Busca de hospedagens. Mesmo contrato de bias que autocomplete (lat+lng e/ou providerPlaceId); sem bias retorna items=[]. Preferir GET /places/hotels/autocomplete no typeahead. Rate limit: 30 req/min por IP.',
  })
  @ApiResponse({ status: 200, type: PlacesHotelsSearchResponseDto })
  searchHotels(@Query() query: PlacesHotelsAutocompleteQueryDto) {
    return this.placesService.searchHotels(query.q, {
      lat: query.lat,
      lng: query.lng,
      radiusMeters: query.radiusMeters,
      providerPlaceId: query.providerPlaceId,
    });
  }

  @ApiTags('Places - App')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('places/manual')
  @ApiOperation({
    summary: 'Salvar um lugar manual local',
    description:
      'Caminho temporário quando a consulta Premium da Foursquare falha. Grava nome, endereço e coordenadas se informadas. Não chama Google. A resposta segue o envelope { success, data, timestamp }.',
  })
  @ApiResponse({ status: 201, type: PlaceDetailsDto })
  async createManualPlace(@Body() dto: ManualPlaceDto) {
    return this.placesService.createManualPlace(dto);
  }

  @ApiTags('Places - App')
  @Get('places/:providerPlaceId')
  @ApiOperation({
    summary: 'Obter detalhes verificados de um lugar específico',
    description:
      'Retorna PlaceDetails com campos Pro do Foursquare (name, formattedAddress, latitude, longitude, websiteUri, internationalPhoneNumber). photos vem de Wikidata/Commons quando há foto própria com licença livre; senão photos=[]. A resposta segue o envelope { success, data, timestamp }.',
  })
  @ApiResponse({
    status: 200,
    description: 'Detalhes do lugar encontrados no provedor',
    type: PlaceDetailsDto,
  })
  @ApiResponse({ status: 404, description: 'Local não encontrado no provedor' })
  getPlaceDetails(@Param('providerPlaceId') providerPlaceId: string) {
    return this.placesService.getPlaceDetails(providerPlaceId);
  }

  @ApiTags('Itinerary - App')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Patch('itinerary-items/:id/place')
  @ApiOperation({
    summary: 'Enriquecer ItineraryItem com dados reais de Place',
  })
  enrichItineraryItem(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: EnrichPlaceDto,
  ) {
    return this.placesService.enrichItineraryItem(user.userId, id, dto);
  }

  @ApiTags('Admin - Places')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('admin/places/manual')
  @ApiOperation({
    summary: 'Salvar um lugar manual local (Admin)',
    description:
      'Mesmo contrato de POST /places/manual para o painel. Nome obrigatório; endereço e coordenadas são opcionais.',
  })
  @ApiResponse({ status: 201, type: PlaceDetailsDto })
  async createManualPlaceAdmin(@Body() dto: ManualPlaceDto) {
    return this.placesService.createManualPlace(dto);
  }

  @ApiTags('Admin - Places')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('admin/base-attractions/:id/place')
  @ApiOperation({
    summary: 'Enriquecer BaseAttraction com dados reais (Admin)',
  })
  enrichBaseAttraction(@Param('id') id: string, @Body() dto: EnrichPlaceDto) {
    return this.placesService.enrichBaseAttraction(id, dto);
  }

  @ApiTags('Admin - Places')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('admin/base-restaurants/:id/place')
  @ApiOperation({
    summary: 'Enriquecer BaseRestaurant com dados reais (Admin)',
  })
  enrichBaseRestaurant(@Param('id') id: string, @Body() dto: EnrichPlaceDto) {
    return this.placesService.enrichBaseRestaurant(id, dto);
  }

  @ApiTags('Admin - Places')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('admin/itinerary-items/:id/place')
  @ApiOperation({ summary: 'Enriquecer ItineraryItem com dados reais (Admin)' })
  enrichItineraryItemAdmin(
    @Param('id') id: string,
    @Body() dto: EnrichPlaceDto,
  ) {
    return this.placesService.enrichItineraryItemAdmin(id, dto);
  }
}
