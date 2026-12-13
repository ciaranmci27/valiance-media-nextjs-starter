import { loadBlogSummaries } from '@/lib/blog/blog-utils';
import { seoConfig } from '@/lib/seo/config';
import { sitemapCategories } from '@/lib/seo/sitemap/sitemap-blog-categories';
import { sitemapBlogPosts } from '@/lib/seo/sitemap/sitemap-blog-posts';
import { sitemapPageDetails } from '@/lib/seo/sitemap/sitemap-pages';
import { filterRealPosts } from '@/lib/seo/sitemap/sitemap-utils';

// Health and Sitemap use the same eligibility rules and one post list per request.
export async function sitemapOverview() {
  const posts = filterRealPosts(await loadBlogSummaries());
  const [pages, blogPosts, categories] = await Promise.all([
    sitemapPageDetails(undefined, posts.length > 0),
    sitemapBlogPosts(undefined, posts),
    // The public index only references this sitemap for categorized posts.
    posts.some(post => post.category) ? sitemapCategories(undefined, posts) : [],
  ]);
  const entries = pages.map(page => page.entry);
  const urls = new Set([...entries, ...blogPosts, ...categories].map(entry => entry.url));
  let pagesWithMeta = 0;
  let pagesWithOG = 0;
  function check(title?: string, description?: string, image?: string) {
    if (!title?.trim() || !description?.trim()) return;
    pagesWithMeta++;
    if (image?.trim()) pagesWithOG++;
  }
  for (const { config } of pages) {
    const seo = config?.seo;
    check(seo?.title, seo?.description, seo?.image || seoConfig.openGraph.defaultImage);
  }
  for (const post of posts) {
    check(post.seo?.title || post.title, post.seo?.description || post.excerpt, post.seo?.image || post.image);
  }

  return {
    pages: entries, blogPosts, categories,
    stats: { totalPages: pages.length + posts.length, pagesWithMeta, pagesWithOG, sitemapPages: urls.size },
  };
}
