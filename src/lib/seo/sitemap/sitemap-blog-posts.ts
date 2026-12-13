import type { BlogSummary } from '@/lib/blog/blog-types';
import { MetadataRoute } from 'next';
import { seoConfig } from '../config';
import { getSiteUrl } from '../site-url';
import { loadBlogSummaries } from '@/lib/blog/blog-utils';
import { filterRealPosts } from './sitemap-utils';

/**
 * Blog Posts Sitemap - Contains all published blog posts
 * This includes individual blog post URLs with proper filtering
 */
export async function sitemapBlogPosts(customBaseUrl?: string, published?: BlogSummary[]): Promise<MetadataRoute.Sitemap> {
  const baseUrl = customBaseUrl || getSiteUrl();
  const sitemapConfig = seoConfig.sitemap;

  try {
    const publishedBlogPosts = published ?? filterRealPosts(await loadBlogSummaries());

    // Only return sitemap entries if there are actual user posts (not just examples)
    if (publishedBlogPosts.length === 0) {
      console.log('No published blog posts found, excluding from sitemap');
      return [];
    }

    return publishedBlogPosts.map((post) => {
      const postUrl = post.category
        ? `${baseUrl}/blog/${post.category}/${post.slug}`
        : `${baseUrl}/blog/${post.slug}`;

      return {
        url: postUrl,
        lastModified: new Date(post.publishedAt),
        changeFrequency: sitemapConfig.changeFrequency.blog as any,
        priority: sitemapConfig.priority.blog,
      };
    });
  } catch (error) {
    console.warn('Error loading blog posts for sitemap:', error);
    return [];
  }
}
