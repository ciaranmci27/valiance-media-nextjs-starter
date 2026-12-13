// Run with NODE_ENV=test DISABLE_ADMIN_AUTH=true npx tsx scripts/test-seo.ts.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { GET as readSeo } from '../src/app/api/admin/seo/route';
import { GET as readSitemap } from '../src/app/api/admin/seo/sitemap/route';

async function run() {
  const cwd = process.cwd();
  const fixture = await mkdtemp(path.join(tmpdir(), 'seo-sitemap-'));
  async function json(file: string, data: unknown) {
    const target = path.join(fixture, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(data));
  }

  try {
    process.chdir(fixture);
    const pages = 'src/app/(pages)';
    const blog = 'public/blog-content/categories/guides';
    const post = { title: 'Guide', content: 'Body', tags: ['tips', 'News', 'tips'], excerpt: 'Description', publishedAt: '2026-01-01' };
    await Promise.all([
      json('src/lib/seo/sitemap/generated-sitemap-routes.json', {
        staticRoutes: ['', '/contact', '/hidden', '/admin'].map(route => ({ route })),
      }),
      json(pages + '/(home)/seo-config.json', { seo: { title: 'Home', description: 'Welcome' } }),
      json(pages + '/contact/seo-config.json', { seo: { title: 'Contact' } }),
      json(pages + '/hidden/seo-config.json', { sitemap: { exclude: true } }),
      json(blog + '/first.json', { ...post, image: '/cover.png' }),
      json(blog + '/second.json', post),
      json(blog + '/third.json', { ...post, excludeFromSearch: true }),
      json(blog + '/draft.json', { ...post, draft: true }),
      json(blog + '/example.json', post),
    ]);
    const listing = await (await readSeo(new NextRequest("https://site.invalid/api/admin/seo?type=pages"))).json();
    assert.deepEqual(listing.pages.map((p: { path: string }) => p.path), ["/", "/contact", "/hidden"]);
    assert.equal(listing.pages[2].isInSitemap, false);
    const { stats } = await (await readSeo(new NextRequest('https://site.invalid/api/admin/seo?type=stats'))).json();
    const { sitemaps } = await (await readSitemap(new NextRequest('https://site.invalid/api/admin/seo/sitemap'))).json();
    assert.equal(stats.totalPages, 4, 'two static pages plus two eligible articles');
    assert.equal(stats.pagesWithMeta, 3, 'contact has no custom description');
    assert.equal(stats.pagesWithOG, 2, 'only home and the first article have description and image');
    assert.equal(stats.indexedPages, undefined, 'search indexing is unknown');
    assert.equal(sitemaps.pages.count, 2);
    assert.equal(sitemaps.blogPosts.count, 2);
    assert.equal(sitemaps.categories.count, 2, 'blog index and one category');
    assert.equal(stats.sitemapPages, 6);
    console.log('SEO health and sitemap totals agree');
  } finally {
    process.chdir(cwd);
    await rm(fixture, { recursive: true, force: true });
  }
}

void run();
