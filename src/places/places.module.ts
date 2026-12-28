import { Module } from '@nestjs/common';
import { PlacesService } from './places.service';
import { PlacesController } from './places.controller';
import { HttpModule } from '@nestjs/axios';
import { FoursquarePlacesProvider } from './providers/foursquare-places.provider';
import { PlacePhotoService } from './photos/place-photo.service';
import { MediaModule } from '../media/media.module';

@Module({
  imports: [HttpModule, MediaModule],
  providers: [PlacesService, FoursquarePlacesProvider, PlacePhotoService],
  controllers: [PlacesController],
  exports: [PlacesService],
})
export class PlacesModule {}
