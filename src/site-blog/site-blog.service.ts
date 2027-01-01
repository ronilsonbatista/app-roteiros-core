import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { textMatchesDestination } from './site-blog-match.util';

type JsonObject = Record<string, unknown>;

@Injectable()
export class SiteBlogService {
  constructor(private readonly prisma: PrismaService) {}

  private asObject(value: unknown): JsonObject {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('O conteúdo precisa ser um objeto JSON.');
    }
    return value as JsonObject;
  }

  mapPublicBlogPost(post: {
    id: string;
    title: string;
    slug: string;
    summary: string | null;
    excerpt: string | null;
    content: string;
    coverImage: string | null;
    image: string | null;
    readTime: string | null;
    displayDate: string | null;
    category: string;
    tags: string[];
    relatedDestinations: string[];
    authorName: string;
    seoTitle: string | null;
    seoDescription: string | null;
    canonicalUrl: string | null;
    publishedAt: Date | null;
  }) {
    return {
      id: post.id,
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt || post.summary || '',
      summary: post.summary || post.excerpt || '',
      content: post.content,
      readTime: post.readTime || '',
      date: post.displayDate || '',
      category: post.category,
      image: post.image || post.coverImage || '',
      coverImage: post.coverImage || post.image || '',
      tags: post.tags,
      relatedDestinations: post.relatedDestinations,
      authorName: post.authorName,
      seoTitle: post.seoTitle,
      seoDescription: post.seoDescription,
      canonicalUrl: post.canonicalUrl,
      publishedAt: post.publishedAt,
    };
  }

  async listPublicBlogPosts() {
    const now = new Date();
    const posts = await this.prisma.blogPost.findMany({
      where: { status: ContentStatus.PUBLISHED, publishedAt: { lte: now } },
      orderBy: { publishedAt: 'desc' },
    });
    return posts.map((post) => this.mapPublicBlogPost(post));
  }

  async getPublicBlogPost(slug: string) {
    const now = new Date();
    const post = await this.prisma.blogPost.findFirst({
      where: {
        slug,
        status: ContentStatus.PUBLISHED,
        publishedAt: { lte: now },
      },
    });
    if (!post) throw new NotFoundException('Artigo não encontrado ou indisponível.');
    return this.mapPublicBlogPost(post);
  }

  private guideResponse(row: {
    slug: string;
    visible: boolean;
    payload: Prisma.JsonValue;
    thirtySeconds: Prisma.JsonValue | null;
    attractionPins: Prisma.JsonValue | null;
  }) {
    const payload = (row.payload || {}) as JsonObject;
    return {
      ...payload,
      slug: row.slug,
      visible: row.visible,
      thirtySeconds: row.thirtySeconds,
      attractionPins: row.attractionPins || [],
    };
  }

  async listPublicGuides(visibleOnly = false) {
    const rows = await this.prisma.siteBlogGuide.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        ...(visibleOnly ? { visible: true } : {}),
      },
      orderBy: { city: 'asc' },
    });
    return rows.map((row) => this.guideResponse(row));
  }

  async getPublicGuide(slug: string) {
    const row = await this.prisma.siteBlogGuide.findFirst({
      where: { slug, status: ContentStatus.PUBLISHED },
    });
    if (!row) throw new NotFoundException('Guia não encontrado.');
    return this.guideResponse(row);
  }

  async listPublicDestinations(visibleOnly = false) {
    const [meta, rows] = await Promise.all([
      this.prisma.siteBlogCatalogMeta.findUnique({ where: { id: 'catalog' } }),
      this.prisma.siteBlogDestination.findMany({
        where: visibleOnly ? { visible: true } : {},
        orderBy: { city: 'asc' },
      }),
    ]);
    const payload = (meta?.payload || {}) as JsonObject;
    return {
      visibleDestinationIds: payload.visibleDestinationIds || [],
      regionOptions: payload.regionOptions || [],
      tagOptions: payload.tagOptions || [],
      destinations: rows.map((row) => row.payload),
    };
  }

  async getPublicDestination(id: string) {
    const row = await this.prisma.siteBlogDestination.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Destino não encontrado.');
    return row.payload;
  }

  async listCmsDestinations() {
    const rows = await this.prisma.siteBlogCmsDestination.findMany({
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => row.payload);
  }

  async getCmsDestination(slug: string) {
    const row = await this.prisma.siteBlogCmsDestination.findUnique({
      where: { slug },
    });
    if (!row) throw new NotFoundException('Destino não encontrado.');
    return row.payload;
  }

  async listItineraries(destinationSlug?: string) {
    const rows = await this.prisma.siteBlogItinerary.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        ...(destinationSlug ? { destinationSlug } : {}),
      },
      orderBy: { title: 'asc' },
    });
    return rows.map((row) => row.payload);
  }

  async getItinerary(slug: string) {
    const row = await this.prisma.siteBlogItinerary.findFirst({
      where: { slug, status: ContentStatus.PUBLISHED },
    });
    if (!row) throw new NotFoundException('Roteiro não encontrado.');
    return row.payload;
  }

  async generationContext(destinationNames: string[]) {
    const names = destinationNames.map((name) => name.trim()).filter(Boolean);
    const [posts, guides, destinations, cmsDestinations, itineraries] =
      await Promise.all([
        this.prisma.blogPost.findMany({
          where: { status: ContentStatus.PUBLISHED },
        }),
        this.prisma.siteBlogGuide.findMany({
          where: { status: ContentStatus.PUBLISHED },
        }),
        this.prisma.siteBlogDestination.findMany(),
        this.prisma.siteBlogCmsDestination.findMany(),
        this.prisma.siteBlogItinerary.findMany({
          where: { status: ContentStatus.PUBLISHED },
        }),
      ]);

    return {
      destinations: names.map((name) => {
        const matchedGuides = guides.filter((guide) =>
          textMatchesDestination(
            [guide.city, guide.country, guide.slug, guide.title],
            name,
          ),
        );
        const matchedCatalog = destinations.filter((destination) =>
          textMatchesDestination(
            [destination.city, destination.country, destination.slug, destination.id],
            name,
          ),
        );
        const matchedCms = cmsDestinations.filter((destination) =>
          textMatchesDestination(
            [destination.name, destination.country, destination.slug],
            name,
          ),
        );
        const destinationSlugs = new Set(
          [
            ...matchedCatalog.map((item) => item.id),
            ...matchedCms.map((item) => item.slug),
          ].filter(Boolean),
        );
        const matchedItineraries = itineraries.filter(
          (itinerary) =>
            destinationSlugs.has(itinerary.destinationSlug) ||
            textMatchesDestination(
              [itinerary.title, itinerary.slug, itinerary.destinationSlug],
              name,
            ),
        );
        const matchedPosts = posts.filter((post) =>
          textMatchesDestination(
            [
              post.title,
              post.slug,
              post.excerpt,
              post.summary,
              post.category,
              ...(post.relatedDestinations || []),
              ...(post.tags || []),
            ],
            name,
          ),
        );

        return {
          destination: name,
          guides: matchedGuides.map((guide) => this.guideResponse(guide)),
          catalog: matchedCatalog.map((item) => item.payload),
          cmsDestinations: matchedCms.map((item) => item.payload),
          itineraries: matchedItineraries.map((item) => item.payload),
          blogPosts: matchedPosts.map((post) => this.mapPublicBlogPost(post)),
        };
      }),
    };
  }

  async adminListGuides() {
    return this.prisma.siteBlogGuide.findMany({ orderBy: { city: 'asc' } });
  }

  async adminUpsertGuide(body: JsonObject) {
    const payload = this.asObject(body.payload || body);
    const slug = String(body.slug || payload.slug || '').trim();
    if (!slug) throw new BadRequestException('slug é obrigatório.');
    const city = String(body.city || payload.city || '').trim();
    const country = String(body.country || payload.country || '').trim();
    const title = String(body.title || payload.title || '').trim();
    if (!city || !country || !title) {
      throw new BadRequestException('city, country e title são obrigatórios.');
    }
    const thirtySeconds =
      body.thirtySeconds !== undefined
        ? body.thirtySeconds
        : payload.thirtySeconds;
    const attractionPins =
      body.attractionPins !== undefined
        ? body.attractionPins
        : payload.attractionPins;
    const cleanPayload = { ...payload };
    delete cleanPayload.thirtySeconds;
    delete cleanPayload.attractionPins;
    delete cleanPayload.visible;
    return this.prisma.siteBlogGuide.upsert({
      where: { slug },
      create: {
        slug,
        city,
        country,
        title,
        visible: Boolean(body.visible),
        status: (body.status as ContentStatus) || ContentStatus.PUBLISHED,
        payload: cleanPayload as Prisma.InputJsonValue,
        thirtySeconds: (thirtySeconds ?? null) as Prisma.InputJsonValue,
        attractionPins: (attractionPins ?? []) as Prisma.InputJsonValue,
      },
      update: {
        city,
        country,
        title,
        visible: body.visible === undefined ? undefined : Boolean(body.visible),
        status: body.status as ContentStatus | undefined,
        payload: cleanPayload as Prisma.InputJsonValue,
        thirtySeconds:
          thirtySeconds === undefined
            ? undefined
            : (thirtySeconds as Prisma.InputJsonValue),
        attractionPins:
          attractionPins === undefined
            ? undefined
            : (attractionPins as Prisma.InputJsonValue),
      },
    });
  }

  async adminDeleteGuide(slug: string) {
    await this.prisma.siteBlogGuide.delete({ where: { slug } });
    return { deleted: true, slug };
  }

  async adminUpsertDestination(body: JsonObject) {
    const payload = this.asObject(body.payload || body);
    const id = String(body.id || payload.id || '').trim();
    if (!id) throw new BadRequestException('id é obrigatório.');
    return this.prisma.siteBlogDestination.upsert({
      where: { id },
      create: {
        id,
        city: String(payload.city || body.city || ''),
        country: String(payload.country || body.country || ''),
        region: String(payload.region || body.region || ''),
        slug: payload.slug ? String(payload.slug) : null,
        status: String(payload.status || 'published'),
        visible: Boolean(payload.visible ?? body.visible),
        payload: payload as Prisma.InputJsonValue,
      },
      update: {
        city: String(payload.city || body.city || ''),
        country: String(payload.country || body.country || ''),
        region: String(payload.region || body.region || ''),
        slug: payload.slug ? String(payload.slug) : null,
        status: String(payload.status || 'published'),
        visible: Boolean(payload.visible ?? body.visible),
        payload: payload as Prisma.InputJsonValue,
      },
    });
  }

  async adminUpsertCmsDestination(body: JsonObject) {
    const payload = this.asObject(body.payload || body);
    const slug = String(body.slug || payload.slug || '').trim();
    if (!slug) throw new BadRequestException('slug é obrigatório.');
    return this.prisma.siteBlogCmsDestination.upsert({
      where: { slug },
      create: {
        slug,
        name: String(payload.name || body.name || slug),
        country: payload.country ? String(payload.country) : null,
        payload: payload as Prisma.InputJsonValue,
      },
      update: {
        name: String(payload.name || body.name || slug),
        country: payload.country ? String(payload.country) : null,
        payload: payload as Prisma.InputJsonValue,
      },
    });
  }

  async adminUpsertItinerary(body: JsonObject) {
    const payload = this.asObject(body.payload || body);
    const slug = String(body.slug || payload.slug || '').trim();
    const destinationSlug = String(
      body.destinationSlug || payload.destinationSlug || '',
    ).trim();
    const title = String(body.title || payload.title || '').trim();
    if (!slug || !destinationSlug || !title) {
      throw new BadRequestException(
        'slug, destinationSlug e title são obrigatórios.',
      );
    }
    return this.prisma.siteBlogItinerary.upsert({
      where: { slug },
      create: {
        slug,
        destinationSlug,
        title,
        status: (body.status as ContentStatus) || ContentStatus.PUBLISHED,
        payload: payload as Prisma.InputJsonValue,
      },
      update: {
        destinationSlug,
        title,
        status: body.status as ContentStatus | undefined,
        payload: payload as Prisma.InputJsonValue,
      },
    });
  }

  async adminDeleteItinerary(slug: string) {
    await this.prisma.siteBlogItinerary.delete({ where: { slug } });
    return { deleted: true, slug };
  }

  async adminListItineraries() {
    return this.prisma.siteBlogItinerary.findMany({ orderBy: { title: 'asc' } });
  }

  async adminListCmsDestinations() {
    return this.prisma.siteBlogCmsDestination.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async adminListDestinations() {
    return this.listPublicDestinations(false);
  }
}
