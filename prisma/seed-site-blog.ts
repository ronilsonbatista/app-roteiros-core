import fs from 'fs';
import path from 'path';
import { ContentStatus, Prisma, PrismaClient } from '@prisma/client';

function readJson<T>(file: string): T {
  const full = path.join(__dirname, 'site-blog-content', file);
  return JSON.parse(fs.readFileSync(full, 'utf8')) as T;
}

export async function seedSiteBlogContent(prisma: PrismaClient) {
  const posts = readJson<any[]>('blog-posts.json');
  const guides = readJson<any[]>('guides.json');
  const catalog = readJson<{
    visibleDestinationIds: string[];
    regionOptions: unknown;
    tagOptions: unknown;
    destinations: any[];
  }>('destinations.json');
  const cmsDestinations = readJson<any[]>('cms-destinations.json');
  const itineraries = readJson<any[]>('itineraries.json');
  const visible = new Set(catalog.visibleDestinationIds || []);

  for (const post of posts) {
    await prisma.blogPost.upsert({
      where: { slug: post.slug },
      create: {
        title: post.title,
        slug: post.slug,
        summary: post.excerpt,
        excerpt: post.excerpt,
        content: post.content,
        coverImage: post.image,
        image: post.image,
        readTime: post.readTime,
        displayDate: post.date,
        category: post.category || 'Destinos',
        tags: [],
        relatedDestinations: [],
        status: ContentStatus.PUBLISHED,
        publishedAt: new Date(),
      },
      update: {
        title: post.title,
        summary: post.excerpt,
        excerpt: post.excerpt,
        content: post.content,
        coverImage: post.image,
        image: post.image,
        readTime: post.readTime,
        displayDate: post.date,
        category: post.category || 'Destinos',
        status: ContentStatus.PUBLISHED,
        publishedAt: new Date(),
      },
    });
  }

  for (const guide of guides) {
    const { thirtySeconds, attractionPins, ...payload } = guide;
    const catalogEntry = catalog.destinations.find(
      (entry) => entry.slug === guide.slug,
    );
    await prisma.siteBlogGuide.upsert({
      where: { slug: guide.slug },
      create: {
        slug: guide.slug,
        city: guide.city,
        country: guide.country,
        title: guide.title,
        visible: Boolean(catalogEntry?.visible || visible.has(catalogEntry?.id)),
        status: ContentStatus.PUBLISHED,
        payload,
        thirtySeconds: thirtySeconds ?? undefined,
        attractionPins: attractionPins ?? [],
      },
      update: {
        city: guide.city,
        country: guide.country,
        title: guide.title,
        visible: Boolean(catalogEntry?.visible || visible.has(catalogEntry?.id)),
        status: ContentStatus.PUBLISHED,
        payload,
        thirtySeconds: thirtySeconds ?? undefined,
        attractionPins: attractionPins ?? [],
      },
    });
  }

  for (const destination of catalog.destinations) {
    await prisma.siteBlogDestination.upsert({
      where: { id: destination.id },
      create: {
        id: destination.id,
        city: destination.city,
        country: destination.country,
        region: destination.region,
        slug: destination.slug || null,
        status: destination.status,
        visible: Boolean(destination.visible),
        payload: destination,
      },
      update: {
        city: destination.city,
        country: destination.country,
        region: destination.region,
        slug: destination.slug || null,
        status: destination.status,
        visible: Boolean(destination.visible),
        payload: destination,
      },
    });
  }

  await prisma.siteBlogCatalogMeta.upsert({
    where: { id: 'catalog' },
    create: {
      id: 'catalog',
      payload: {
        visibleDestinationIds: catalog.visibleDestinationIds,
        regionOptions: catalog.regionOptions,
        tagOptions: catalog.tagOptions,
      } as Prisma.InputJsonValue,
    },
    update: {
      payload: {
        visibleDestinationIds: catalog.visibleDestinationIds,
        regionOptions: catalog.regionOptions,
        tagOptions: catalog.tagOptions,
      } as Prisma.InputJsonValue,
    },
  });

  for (const destination of cmsDestinations) {
    await prisma.siteBlogCmsDestination.upsert({
      where: { slug: destination.slug },
      create: {
        slug: destination.slug,
        name: destination.name,
        country: destination.country || null,
        payload: destination,
      },
      update: {
        name: destination.name,
        country: destination.country || null,
        payload: destination,
      },
    });
  }

  for (const itinerary of itineraries) {
    await prisma.siteBlogItinerary.upsert({
      where: { slug: itinerary.slug },
      create: {
        slug: itinerary.slug,
        destinationSlug: itinerary.destinationSlug,
        title: itinerary.title,
        status: ContentStatus.PUBLISHED,
        payload: itinerary,
      },
      update: {
        destinationSlug: itinerary.destinationSlug,
        title: itinerary.title,
        status: ContentStatus.PUBLISHED,
        payload: itinerary,
      },
    });
  }

  console.log(
    `Blog do site: ${posts.length} posts, ${guides.length} guias, ${catalog.destinations.length} destinos, ${itineraries.length} roteiros.`,
  );
}
