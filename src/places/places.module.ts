import { Module } from '@nestjs/common';
import { PlacesService } from './places.service';
import { PlacesController } from './places.controller';
import { HttpModule } from '@nestjs/axios';
import { FoursquarePlacesProvider } from './providers/foursquare-places.provider';

@Module({
  imports: [HttpModule],
  providers: [PlacesService, FoursquarePlacesProvider],
  controllers: [PlacesController],
  exports: [PlacesService],
})
export class PlacesModule {}
