import type { BlogSummary } from '@/lib/blog/blog-types';
import { MetadataRoute } from 'next';
import { seoConfig } from '../config';
import { getSiteUrl } from '../site-url';
import { loadCategoriesWithPosts, loadBlogSummaries } from '@/lib/blog/blog-utils';
import { filterRealPosts } from './sitemap-utils';

/**
 * Categories Sitemap - Contains blog categories and blog index
 * This includes the main blog page and all category listing pages
 */

export async function sitemapCategories(customBaseUrl?: string, published?: BlogSummary[]): Promise<MetadataRoute.Sitemap> {
  const baseUrl = customBaseUrl || getSiteUrl();
  const sitemapConfig = seoConfig.sitemap;

  const realPosts = published ?? filterRealPosts(await loadBlogSummaries());

  // Only generate categories sitemap if there's real blog content
  if (realPosts.length === 0) {
    console.log('No real blog content found, excluding categories from sitemap');
    return [];
  }

  const sitemapEntries: MetadataRoute.Sitemap = [];

  // Add main blog index page (only if there's real content)
  sitemapEntries.push({
    url: `${baseUrl}/blog`,
    lastModified: new Date(),
    changeFrequency: sitemapConfig.changeFrequency.categories as any,
    priority: sitemapConfig.priority.categories,
  });

  // Add category pages (only those with real content)
  try {
    const categoriesWithContent = await loadCategoriesWithPosts(realPosts);

    const categoryPages = categoriesWithContent.map((category) => ({
      url: `${baseUrl}/blog/${category.slug}`,
      lastModified: new Date(),
      changeFrequency: sitemapConfig.changeFrequency.categories as any,
      priority: sitemapConfig.priority.categories,
    }));

    sitemapEntries.push(...categoryPages);

    if (categoriesWithContent.length === 0) {
      console.log('No categories with real content found');
    }
  } catch (error) {
    console.warn('Error loading categories for sitemap:', error);
  }

  return sitemapEntries;
}
