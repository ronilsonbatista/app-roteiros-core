/**
 * Lê o conteúdo atual do site (somente leitura) e grava o retrato em
 * prisma/site-blog-content/. Não altera o repositório do site.
 *
 * Uso:
 *   SITE_ROOT=/agent/repos/2go-travel-web-app node --experimental-default-type=module scripts/export-site-blog-content.mjs
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const siteRoot = process.env.SITE_ROOT || '/agent/repos/2go-travel-web-app';
const outDir = path.join(process.cwd(), 'prisma', 'site-blog-content');

async function load(rel) {
  const file = path.join(siteRoot, rel);
  return import(pathToFileURL(file).href);
}

function writeJson(name, value) {
  fs.writeFileSync(path.join(outDir, name), `${JSON.stringify(value, null, 2)}\n`);
}

const cms = await load('src/lib/cms.js');
const guides = await load('src/data/guidesData.js');
const catalog = await load('src/data/destinationsCatalog.js');
const thirty = await load('src/data/guideThirtySeconds.js');
const pins = await load('src/data/guideAttractionPins.js');

fs.mkdirSync(outDir, { recursive: true });

const blogPosts = cms.listBlogPosts().map((post) => ({
  title: post.title,
  slug: post.slug,
  excerpt: post.excerpt,
  content: post.content,
  readTime: post.readTime,
  date: post.date,
  category: post.category,
  image: post.image,
}));

const guideList = Object.values(guides.destinationGuides).map((guide) => ({
  ...guide,
  thirtySeconds: thirty.GUIDE_THIRTY_SECONDS[guide.slug] || null,
  attractionPins: pins.GUIDE_ATTRACTION_PINS[guide.slug] || [],
}));

const destinations = catalog.DESTINATIONS_CATALOG.map((entry) => ({ ...entry }));

writeJson('blog-posts.json', blogPosts);
writeJson('guides.json', guideList);
writeJson('destinations.json', {
  visibleDestinationIds: catalog.VISIBLE_DESTINATION_IDS,
  regionOptions: catalog.REGION_OPTIONS,
  tagOptions: catalog.TAG_OPTIONS,
  destinations,
});
writeJson('cms-destinations.json', cms.listDestinations());
writeJson('itineraries.json', cms.listItineraries());

const manifest = {
  exportedAt: new Date().toISOString(),
  source: '2go-travel-web-app',
  counts: {
    blogPosts: blogPosts.length,
    guides: guideList.length,
    destinations: destinations.length,
    cmsDestinations: cms.listDestinations().length,
    itineraries: cms.listItineraries().length,
  },
};
writeJson('manifest.json', manifest);
console.log(JSON.stringify(manifest.counts));
