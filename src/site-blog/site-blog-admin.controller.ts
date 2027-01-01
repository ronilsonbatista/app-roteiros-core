import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { SiteBlogService } from './site-blog.service';

@ApiTags('Admin - Blog do site')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/blog')
export class SiteBlogAdminController {
  constructor(private readonly siteBlog: SiteBlogService) {}

  @Get('guides')
  @ApiOperation({ summary: 'Listar guias do blog para edição' })
  listGuides() {
    return this.siteBlog.adminListGuides();
  }

  @Put('guides/:slug')
  @ApiOperation({ summary: 'Criar ou atualizar um guia do blog' })
  upsertGuide(@Param('slug') slug: string, @Body() body: Record<string, unknown>) {
    return this.siteBlog.adminUpsertGuide({ ...body, slug });
  }

  @Delete('guides/:slug')
  @ApiOperation({ summary: 'Remover um guia do blog' })
  deleteGuide(@Param('slug') slug: string) {
    return this.siteBlog.adminDeleteGuide(slug);
  }

  @Get('destinations')
  @ApiOperation({ summary: 'Listar o catálogo de destinos do site' })
  listDestinations() {
    return this.siteBlog.adminListDestinations();
  }

  @Put('destinations/:id')
  @ApiOperation({ summary: 'Criar ou atualizar um destino do catálogo' })
  upsertDestination(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.siteBlog.adminUpsertDestination({ ...body, id });
  }

  @Get('cms-destinations')
  @ApiOperation({ summary: 'Listar fichas CMS dos destinos' })
  listCms() {
    return this.siteBlog.adminListCmsDestinations();
  }

  @Put('cms-destinations/:slug')
  @ApiOperation({ summary: 'Criar ou atualizar uma ficha CMS de destino' })
  upsertCms(
    @Param('slug') slug: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.siteBlog.adminUpsertCmsDestination({ ...body, slug });
  }

  @Get('itineraries')
  @ApiOperation({ summary: 'Listar roteiros editoriais do blog' })
  listItineraries() {
    return this.siteBlog.adminListItineraries();
  }

  @Put('itineraries/:slug')
  @ApiOperation({ summary: 'Criar ou atualizar um roteiro editorial do blog' })
  upsertItinerary(
    @Param('slug') slug: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.siteBlog.adminUpsertItinerary({ ...body, slug });
  }

  @Delete('itineraries/:slug')
  @ApiOperation({ summary: 'Remover um roteiro editorial do blog' })
  deleteItinerary(@Param('slug') slug: string) {
    return this.siteBlog.adminDeleteItinerary(slug);
  }
}
