import fs from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/admin/require-auth';
import { requiredSiteSettings, siteSettings } from '@/lib/admin/site-status';
import { loadBlogSummaries, loadAllCategories } from '@/lib/blog/blog-utils';
import { getAllPages } from '@/lib/pages/page-utils-server';
import { hasAnalytics } from '@/lib/seo/has-analytics';

async function countSitemapRoutes(): Promise<number | null> {
  try {
    const file = path.join(process.cwd(), 'src/lib/seo/sitemap/generated-sitemap-routes.json');
    const { staticRoutes } = JSON.parse(await fs.readFile(file, 'utf-8'));
    return Array.isArray(staticRoutes) ? staticRoutes.length : null;
  } catch {
    // A new development checkout may not have run the sitemap generator yet.
    return null;
  }
}

export async function GET() {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const [posts, categories, pages, sitemapRoutes] = await Promise.all([
      loadBlogSummaries(),
      loadAllCategories(),
      getAllPages({ enrich: false }),
      countSitemapRoutes(),
    ]);

    const names = new Map(categories.map(cat => [cat.slug, cat.name]));
    const counts = new Map(categories.map(cat => [cat.name, 0]));
    const tags = new Map<string, number>();
    let draftPosts = 0;
    let featuredPosts = 0;
    for (const post of posts) {
      if (post.draft) draftPosts++;
      if (post.featured) featuredPosts++;
      if (post.category) {
        const name = names.get(post.category) ?? post.category;
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
      if (Array.isArray(post.tags)) {
        for (const tag of post.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
      }
    }

    // Summaries are already newest first. Never sort a shared list in place.
    const recentPosts = posts.slice(0, 10).map(post => ({
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      category: post.category,
      publishedAt: post.publishedAt,
      draft: post.draft,
      featured: post.featured,
      author: post.author,
      readingTime: post.readingTime,
      tags: post.tags,
    }));
    const popularTags = Array.from(tags, ([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);

    return NextResponse.json({
      totalPosts: posts.length,
      publishedPosts: posts.length - draftPosts,
      draftPosts,
      featuredPosts,
      categories: Object.fromEntries(counts),
      recentPosts,
      popularTags,
      totalPages: pages.length,
      analyticsEnabled: hasAnalytics,
      seoConfigured: requiredSiteSettings().complete && !!siteSettings.titleTemplate?.trim() && !!siteSettings.defaultDescription?.trim(),
      sitemapRoutes,
    });
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}
