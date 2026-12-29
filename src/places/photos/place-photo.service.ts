import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaStorageProvider } from '../../media/providers/media-storage.interface';
import { PlacePhoto } from '../providers/places-provider.interface';
import {
  acceptCommercialFreeLicense,
  stripHtml,
} from './wikimedia-license';
import {
  PLACE_PHOTO_MATCH_METERS,
  distanceMeters,
  placeNamesMatch,
} from './place-photo-match';

const HIT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOOKUP_BUDGET_MS = 12000;
const PHOTO_CACHE_VERSION = 'v2';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const WIKIMEDIA_HOSTS = new Set([
  'commons.wikimedia.org',
  'www.wikidata.org',
  'wikidata.org',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
]);

export type PlacePhotoQuery = {
  name: string;
  latitude: number;
  longitude: number;
  providerPlaceId?: string | null;
  address?: string | null;
};

type CacheRow = {
  status: string;
  photoUri: string | null;
  fileName: string | null;
  widthPx: number | null;
  heightPx: number | null;
  authorName: string | null;
  licenseName: string | null;
  licenseUrl: string | null;
  sourcePageUrl: string | null;
  expiresAt: Date;
};

class TransientPhotoError extends Error {}

@Injectable()
export class PlacePhotoService {
  private readonly logger = new Logger(PlacePhotoService.name);

  constructor(
    private readonly http: HttpService,
    private readonly prisma: PrismaService,
    private readonly media: MediaStorageProvider,
  ) {}

  async resolvePhoto(query: PlacePhotoQuery): Promise<PlacePhoto | null> {
    const name = String(query.name || '').trim();
    if (!name || !Number.isFinite(query.latitude) || !Number.isFinite(query.longitude)) {
      return null;
    }

    const cacheKey = this.cacheKey(query);
    try {
      const cached = await this.readCache(cacheKey);
      if (cached) return this.photoFromCache(cached);
    } catch (error) {
      this.logger.warn(`Cache de foto indisponível: ${this.safeMessage(error)}`);
    }

    try {
      const photo = await this.withBudget(() => this.lookupAndStore(query, cacheKey));
      return photo;
    } catch (error) {
      if (error instanceof TransientPhotoError) {
        this.logger.warn('Wikimedia indisponível; detalhe segue sem foto');
        return null;
      }
      this.logger.warn(`Busca de foto livre falhou: ${this.safeMessage(error)}`);
      return null;
    }
  }

  private async lookupAndStore(
    query: PlacePhotoQuery,
    cacheKey: string,
  ): Promise<PlacePhoto | null> {
    const match = await this.findWikidataImage(query);
    if (!match) {
      await this.writeMiss(cacheKey, query.providerPlaceId);
      return null;
    }

    const commons = await this.readCommonsFile(match.fileName);
    if (!commons) {
      await this.writeMiss(cacheKey, query.providerPlaceId, match.wikidataId);
      return null;
    }

    const stored = await this.storeThumbnail(commons.thumbUrl, commons.fileName);
    const photo: PlacePhoto = {
      name: commons.fileName,
      widthPx: commons.widthPx,
      heightPx: commons.heightPx,
      photoUri: stored.url,
      licenseName: commons.license.name,
      authorAttributions: [
        {
          displayName: commons.author || 'Wikimedia Commons',
          uri: commons.pageUrl,
          photoUri: commons.license.url,
        },
      ],
    };

    await this.writeHit(cacheKey, query.providerPlaceId, match.wikidataId, {
      photoUri: stored.url,
      storageKey: stored.key,
      fileName: commons.fileName,
      widthPx: commons.widthPx,
      heightPx: commons.heightPx,
      authorName: commons.author,
      licenseName: commons.license.name,
      licenseUrl: commons.license.url,
      sourcePageUrl: commons.pageUrl,
    });
    return photo;
  }

  private async findWikidataImage(query: PlacePhotoQuery): Promise<{
    wikidataId: string;
    fileName: string;
  } | null> {
    const ids = await this.searchEntityIds(query.name);
    let entities = ids.length > 0 ? await this.loadEntities(ids) : [];
    let best = this.rankPhotoEntities(query, entities);
    if (!best) {
      const extraIds = [
        ...(await this.searchWikipediaEntityIds(query.name)),
        ...(await this.searchNearbyEntityIds(query)),
      ].filter((id) => !ids.includes(id));
      const uniqueExtra = extraIds.filter((id, index) => extraIds.indexOf(id) === index);
      if (uniqueExtra.length > 0) {
        entities = entities.concat(await this.loadEntities(uniqueExtra));
        best = this.rankPhotoEntities(query, entities);
      }
    }
    if (!best) return null;
    return { wikidataId: best.id, fileName: best.images[0] };
  }

  private rankPhotoEntities(
    query: PlacePhotoQuery,
    entities: Array<{
      id: string;
      labels: string[];
      images: string[];
      coordinate?: { latitude: number; longitude: number };
    }>,
  ) {
    return entities
      .map((entity) => {
        if (!entity.coordinate || entity.images.length === 0) return null;
        if (!placeNamesMatch(query.name, entity.labels)) return null;
        const meters = distanceMeters(
          query.latitude,
          query.longitude,
          entity.coordinate.latitude,
          entity.coordinate.longitude,
        );
        if (meters > PLACE_PHOTO_MATCH_METERS) return null;
        return { ...entity, meters };
      })
      .filter((entity): entity is NonNullable<typeof entity> => entity != null)
      .sort((a, b) => a.meters - b.meters)[0];
  }

  /**
   * A busca textual em português pode devolver só um homônimo longe do pino.
   * Perto da coordenada salva, o nome ainda precisa casar com o rótulo ou o alias.
   */
  private async searchNearbyEntityIds(query: PlacePhotoQuery): Promise<string[]> {
    const lat = Number(query.latitude);
    const lng = Number(query.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const radiusKm = (PLACE_PHOTO_MATCH_METERS / 1000).toFixed(1);
    const sparql = `SELECT DISTINCT ?item ?dist WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?location .
    bd:serviceParam wikibase:center "Point(${lng} ${lat})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "${radiusKm}" .
    bd:serviceParam wikibase:distance ?dist .
  }
  ?item wdt:P18 ?image .
} ORDER BY ASC(?dist) LIMIT 20`;
    const data = await this.getJson('https://query.wikidata.org/sparql', {
      query: sparql,
      format: 'json',
    });
    const ids: string[] = [];
    for (const row of data?.results?.bindings || []) {
      const uri = String(row?.item?.value || '');
      const id = uri.split('/').pop() || '';
      if (/^Q\d+$/.test(id) && !ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  /** Wikipedia redireciona o nome salvo para o item Wikidata do monumento. */
  private async searchWikipediaEntityIds(name: string): Promise<string[]> {
    const ids: string[] = [];
    for (const language of ['pt', 'en', 'it']) {
      const data = await this.getJson(`https://${language}.wikipedia.org/w/api.php`, {
        action: 'query',
        titles: name,
        prop: 'pageprops',
        ppprop: 'wikibase_item',
        redirects: 1,
        format: 'json',
      });
      for (const page of Object.values(data?.query?.pages || {}) as any[]) {
        const id = String(page?.pageprops?.wikibase_item || '').trim();
        if (/^Q\d+$/.test(id) && !ids.includes(id)) ids.push(id);
      }
    }
    return ids;
  }

  private async searchEntityIds(name: string): Promise<string[]> {
    const ids: string[] = [];
    for (const language of ['pt', 'en', 'it']) {
      const data = await this.getJson('https://www.wikidata.org/w/api.php', {
        action: 'wbsearchentities',
        search: name,
        language,
        uselang: language,
        limit: 8,
        format: 'json',
      });
      for (const row of data?.search || []) {
        const id = String(row?.id || '').trim();
        if (id && !ids.includes(id)) ids.push(id);
      }
    }
    return ids.slice(0, 12);
  }

  private async loadEntities(ids: string[]): Promise<
    Array<{
      id: string;
      labels: string[];
      images: string[];
      coordinate?: { latitude: number; longitude: number };
    }>
  > {
    const data = await this.getJson('https://www.wikidata.org/w/api.php', {
      action: 'wbgetentities',
      ids: ids.join('|'),
      props: 'labels|aliases|claims',
      languages: 'pt|en|it',
      format: 'json',
    });
    const entities = data?.entities || {};
    return ids.map((id) => {
      const entity = entities[id] || {};
      const labels = [
        ...Object.values(entity.labels || {}).map((row: any) => row?.value),
        ...Object.values(entity.aliases || {}).flatMap((rows: any) =>
          (rows || []).map((row: any) => row?.value),
        ),
      ].filter(Boolean);
      const images = (entity.claims?.P18 || [])
        .map((claim: any) => claim?.mainsnak?.datavalue?.value)
        .filter((value: unknown) => typeof value === 'string' && value.trim());
      const coord = entity.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
      const latitude = Number(coord?.latitude);
      const longitude = Number(coord?.longitude);
      return {
        id,
        labels,
        images,
        coordinate:
          Number.isFinite(latitude) && Number.isFinite(longitude)
            ? { latitude, longitude }
            : undefined,
      };
    });
  }

  private async readCommonsFile(fileName: string): Promise<{
    fileName: string;
    thumbUrl: string;
    pageUrl: string;
    author: string;
    widthPx?: number;
    heightPx?: number;
    license: { name: string; url?: string };
  } | null> {
    const title = fileName.startsWith('File:') ? fileName : `File:${fileName}`;
    const data = await this.getJson('https://commons.wikimedia.org/w/api.php', {
      action: 'query',
      titles: title,
      prop: 'imageinfo',
      iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: 1200,
      format: 'json',
    });
    const page = Object.values(data?.query?.pages || {})[0] as any;
    const info = page?.imageinfo?.[0];
    if (!info) return null;
    const meta = info.extmetadata || {};
    const license = acceptCommercialFreeLicense({
      shortName: meta.LicenseShortName?.value,
      usageTerms: meta.UsageTerms?.value,
      licenseUrl: meta.LicenseUrl?.value,
    });
    if (!license) return null;
    const thumbUrl = String(info.thumburl || info.url || '').trim();
    if (!this.isAllowedMediaUrl(thumbUrl)) return null;
    const pageUrl = `https://commons.wikimedia.org/wiki/${encodeURIComponent(title).replace(/%3A/g, ':')}`;
    return {
      fileName: title.replace(/^File:/, ''),
      thumbUrl,
      pageUrl,
      author: stripHtml(meta.Artist?.value) || stripHtml(meta.Credit?.value),
      widthPx: this.readInt(info.thumbwidth) ?? this.readInt(info.width),
      heightPx: this.readInt(info.thumbheight) ?? this.readInt(info.height),
      license,
    };
  }

  private async storeThumbnail(
    thumbUrl: string,
    fileName: string,
  ): Promise<{ url: string; key: string }> {
    let response;
    try {
      response = await firstValueFrom(
        this.http.get(thumbUrl, {
          headers: this.headers(),
          responseType: 'arraybuffer',
          timeout: 8000,
          maxRedirects: 3,
          maxContentLength: MAX_IMAGE_BYTES,
        }),
      );
    } catch (error) {
      throw this.asTransient(error);
    }

    const finalUrl = String(
      response?.request?.res?.responseUrl || thumbUrl,
    );
    if (!this.isAllowedMediaUrl(finalUrl) && !this.isAllowedMediaUrl(thumbUrl)) {
      throw new TransientPhotoError('URL de miniatura fora da Wikimedia');
    }

    const buffer = Buffer.from(response.data);
    if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
      throw new TransientPhotoError('Miniatura vazia ou grande demais');
    }
    const mime = String(response.headers?.['content-type'] || 'image/jpeg')
      .split(';')[0]
      .trim();
    if (!mime.startsWith('image/')) {
      throw new TransientPhotoError('Miniatura não é imagem');
    }
    const ext = mime.includes('png')
      ? '.png'
      : mime.includes('webp')
        ? '.webp'
        : '.jpg';
    const uploaded = await this.media.uploadFile(
      {
        buffer,
        originalname: `${fileName}${ext}`,
        mimetype: mime,
        size: buffer.length,
      } as Express.Multer.File,
      'place-photos',
    );
    return { url: uploaded.url, key: uploaded.key };
  }

  private async getJson(
    url: string,
    params: Record<string, string | number>,
  ): Promise<any> {
    try {
      const response = await firstValueFrom(
        this.http.get(url, {
          headers: this.headers(),
          params,
          timeout: 8000,
        }),
      );
      return response.data;
    } catch (error) {
      throw this.asTransient(error);
    }
  }

  private headers(): Record<string, string> {
    const userAgent =
      (process.env.WIKIMEDIA_USER_AGENT || '').trim() ||
      '2GOPlacePhotos/1.0 (https://2go.app; place-photos)';
    return {
      Accept: 'application/json',
      'User-Agent': userAgent,
      'Api-User-Agent': userAgent,
    };
  }

  private async readCache(cacheKey: string): Promise<CacheRow | null> {
    const row = await this.prisma.placePhotoCache.findUnique({
      where: { cacheKey },
    });
    if (!row) return null;
    if (row.expiresAt.getTime() <= Date.now()) return null;
    return row;
  }

  private photoFromCache(row: CacheRow): PlacePhoto | null {
    if (row.status !== 'HIT' || !row.photoUri) return null;
    return {
      name: row.fileName || 'place-photo',
      widthPx: row.widthPx ?? undefined,
      heightPx: row.heightPx ?? undefined,
      photoUri: row.photoUri,
      licenseName: row.licenseName ?? undefined,
      authorAttributions: [
        {
          displayName: row.authorName || 'Wikimedia Commons',
          uri: row.sourcePageUrl || undefined,
          photoUri: row.licenseUrl || undefined,
        },
      ],
    };
  }

  private async writeHit(
    cacheKey: string,
    providerPlaceId: string | null | undefined,
    wikidataId: string,
    data: {
      photoUri: string;
      storageKey: string;
      fileName: string;
      widthPx?: number;
      heightPx?: number;
      authorName?: string;
      licenseName?: string;
      licenseUrl?: string;
      sourcePageUrl?: string;
    },
  ) {
    const expiresAt = new Date(Date.now() + HIT_TTL_MS);
    try {
      await this.prisma.placePhotoCache.upsert({
        where: { cacheKey },
        create: {
          cacheKey,
          providerPlaceId: providerPlaceId || null,
          status: 'HIT',
          wikidataId,
          expiresAt,
          ...data,
        },
        update: {
          providerPlaceId: providerPlaceId || null,
          status: 'HIT',
          wikidataId,
          expiresAt,
          ...data,
        },
      });
    } catch (error) {
      this.logger.warn(`Não gravou cache de foto: ${this.safeMessage(error)}`);
    }
  }

  private async writeMiss(
    cacheKey: string,
    providerPlaceId?: string | null,
    wikidataId?: string,
  ) {
    const expiresAt = new Date(Date.now() + MISS_TTL_MS);
    try {
      await this.prisma.placePhotoCache.upsert({
        where: { cacheKey },
        create: {
          cacheKey,
          providerPlaceId: providerPlaceId || null,
          status: 'MISS',
          wikidataId: wikidataId || null,
          expiresAt,
        },
        update: {
          providerPlaceId: providerPlaceId || null,
          status: 'MISS',
          photoUri: null,
          storageKey: null,
          fileName: null,
          widthPx: null,
          heightPx: null,
          authorName: null,
          licenseName: null,
          licenseUrl: null,
          sourcePageUrl: null,
          wikidataId: wikidataId || null,
          expiresAt,
        },
      });
    } catch (error) {
      this.logger.warn(`Não gravou ausência de foto: ${this.safeMessage(error)}`);
    }
  }

  private cacheKey(query: PlacePhotoQuery): string {
    const id = String(query.providerPlaceId || '').trim();
    if (id) return `${PHOTO_CACHE_VERSION}:place:${id}`;
    const lat = query.latitude.toFixed(4);
    const lng = query.longitude.toFixed(4);
    return `${PHOTO_CACHE_VERSION}:name:${query.name.trim().toLowerCase()}|${lat}|${lng}`;
  }

  private isAllowedMediaUrl(raw: string): boolean {
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' && WIKIMEDIA_HOSTS.has(url.hostname);
    } catch {
      return false;
    }
  }

  private asTransient(error: any): TransientPhotoError {
    const status = Number(error?.response?.status || error?.status);
    if (status === 429 || status === 503 || status >= 500 || !status) {
      return new TransientPhotoError('Wikimedia temporariamente indisponível');
    }
    if (status === 404) {
      return new TransientPhotoError('Arquivo Wikimedia não encontrado agora');
    }
    return new TransientPhotoError('Falha temporária ao ler a Wikimedia');
  }

  private async withBudget<T>(work: () => Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        work(),
        new Promise<T>((_, reject) => {
          timer = setTimeout(
            () => reject(new TransientPhotoError('Tempo esgotado na busca de foto')),
            LOOKUP_BUDGET_MS,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private readInt(value: unknown): number | undefined {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private safeMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return 'erro';
  }
}
