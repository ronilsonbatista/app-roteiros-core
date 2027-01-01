import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SiteBlogService } from './site-blog.service';

@ApiTags('Public - Blog do site')
@Controller('blog')
export class SiteBlogPublicController {
  constructor(private readonly siteBlog: SiteBlogService) {}

  @Get('guides')
  @ApiOperation({ summary: 'Listar guias de destino do blog do site' })
  @ApiQuery({ name: 'visible', required: false, type: Boolean })
  listGuides(@Query('visible') visible?: string) {
    return this.siteBlog.listPublicGuides(visible === 'true' || visible === '1');
  }

  @Get('guides/:slug')
  @ApiOperation({ summary: 'Ler um guia de destino com todos os campos do site' })
  getGuide(@Param('slug') slug: string) {
    return this.siteBlog.getPublicGuide(slug);
  }

  @Get('destinations')
  @ApiOperation({ summary: 'Catálogo de destinos do site' })
  @ApiQuery({ name: 'visible', required: false, type: Boolean })
  listDestinations(@Query('visible') visible?: string) {
    return this.siteBlog.listPublicDestinations(
      visible === 'true' || visible === '1',
    );
  }

  @Get('destinations/:id')
  @ApiOperation({ summary: 'Ler um destino do catálogo do site' })
  getDestination(@Param('id') id: string) {
    return this.siteBlog.getPublicDestination(id);
  }

  @Get('cms-destinations')
  @ApiOperation({ summary: 'Fichas CMS dos destinos do site' })
  listCmsDestinations() {
    return this.siteBlog.listCmsDestinations();
  }

  @Get('cms-destinations/:slug')
  @ApiOperation({ summary: 'Ler a ficha CMS de um destino' })
  getCmsDestination(@Param('slug') slug: string) {
    return this.siteBlog.getCmsDestination(slug);
  }

  @Get('itineraries')
  @ApiOperation({ summary: 'Listar roteiros editoriais do blog do site' })
  @ApiQuery({ name: 'destinationSlug', required: false, type: String })
  listItineraries(@Query('destinationSlug') destinationSlug?: string) {
    return this.siteBlog.listItineraries(destinationSlug);
  }

  @Get('itineraries/:slug')
  @ApiOperation({ summary: 'Ler um roteiro editorial do blog do site' })
  getItinerary(@Param('slug') slug: string) {
    return this.siteBlog.getItinerary(slug);
  }

  @Get('generation-context')
  @ApiOperation({
    summary: 'Conteúdo do blog usado como base da geração de roteiro',
  })
  @ApiQuery({
    name: 'destinations',
    required: true,
    description: 'Destinos separados por vírgula, na ordem da viagem',
  })
  generationContext(@Query('destinations') destinations?: string) {
    const names = String(destinations || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    return this.siteBlog.generationContext(names);
  }
}
