import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

export type GeocodeHit = {
  name: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
};

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const MIN_INTERVAL_MS = 1100;

/**
 * Geocodifica um endereço salvo quando a busca Foursquare não está disponível.
 * Não pede campo Premium e não registra a consulta junto de chave.
 */
@Injectable()
export class GeocodeService {
  private readonly logger = new Logger(GeocodeService.name);
  private lastCallAt = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly http: HttpService) {}

  async geocode(query: string): Promise<GeocodeHit | null> {
    const q = String(query || '').trim();
    if (q.length < 3) return null;

    const run = this.queue.then(() => this.lookup(q));
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async lookup(query: string): Promise<GeocodeHit | null> {
    const wait = MIN_INTERVAL_MS - (Date.now() - this.lastCallAt);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    this.lastCallAt = Date.now();

    try {
      const response = await firstValueFrom(
        this.http.get(NOMINATIM_URL, {
          headers: {
            Accept: 'application/json',
            'User-Agent': this.userAgent(),
          },
          params: {
            q: query,
            format: 'json',
            limit: 1,
            addressdetails: 0,
          },
          timeout: 5000,
        }),
      );
      const row = Array.isArray(response.data) ? response.data[0] : null;
      const latitude = Number(row?.lat);
      const longitude = Number(row?.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return null;
      }
      const display = String(row?.display_name || query).trim();
      const name = String(row?.name || display.split(',')[0] || query).trim();
      return {
        name: name || query,
        formattedAddress: display || query,
        latitude,
        longitude,
      };
    } catch (error) {
      this.logger.warn(
        `Geocodificação indisponível: ${error instanceof Error ? error.message : 'erro'}`,
      );
      return null;
    }
  }

  private userAgent(): string {
    return (
      (process.env.WIKIMEDIA_USER_AGENT || '').trim() ||
      '2GOPlaceGeocode/1.0 (https://2go.app; place-geocode)'
    );
  }
}
