import { MetadataRoute } from 'next';
import { seoConfig } from '../config';
import { getSiteUrl } from '../site-url';
import { loadPageSeoConfig } from '@/lib/seo/page-seo-utils';
import { hasRealBlogPosts } from './sitemap-utils';
import fs from 'fs/promises';
import path from 'path';

// TypeScript interface for static routes
interface StaticRoute {
  route: string;
  defaultPriority: number;
  defaultChangeFreq: string;
}

/**
 * Pages Sitemap - Contains all static pages
 * This dynamically includes all pages with SEO configurations
 */
export async function sitemapPages(customBaseUrl?: string): Promise<MetadataRoute.Sitemap> {
  const pages = await sitemapPageDetails(customBaseUrl);
  return pages.map(page => page.entry);
}

// Keep page settings alongside entries for health checks without a second file read.
export async function sitemapPageDetails(customBaseUrl?: string, hasPosts?: boolean) {
  const baseUrl = customBaseUrl || getSiteUrl();
  const sitemapConfig = seoConfig.sitemap;

  const staticRoutes = await publicPageRoutes();

  const includeBlog = staticRoutes.some(page => page.route === '/blog')
    && (hasPosts ?? await hasRealBlogPosts());

  const details = await Promise.all(staticRoutes.map(async ({ route, defaultPriority, defaultChangeFreq }) => {
    if ((route === '/blog' && !includeBlog) || sitemapConfig.excludedPages.includes(route)) return [];
    const config = await loadPageSeoConfig(route || '/');
    if (config?.metadata?.contentType === 'programmatic-seo' || config?.sitemap?.exclude) return [];

    const entry: MetadataRoute.Sitemap[number] = {
      url: `${baseUrl}${route}`,
      lastModified: config?.metadata?.lastModified ? new Date(config.metadata.lastModified) : new Date(),
      changeFrequency: (config?.sitemap?.changeFrequency ?? defaultChangeFreq) as MetadataRoute.Sitemap[number]['changeFrequency'],
      priority: config?.sitemap?.priority ?? defaultPriority,
    };
    return [{ entry, config }];
  }));
  return details.flat();
}

export async function publicPageRoutes(): Promise<StaticRoute[]> {
  let routes: StaticRoute[];
  try {
    const file = path.join(process.cwd(), 'src', 'lib', 'seo', 'sitemap', 'generated-sitemap-routes.json');
    const data = JSON.parse(await fs.readFile(file, 'utf-8'));
    routes = data.staticRoutes.map((item: {route: string; priority: number; changeFrequency: string}) => ({
      route: item.route,
      defaultPriority: item.priority,
      defaultChangeFreq: item.changeFrequency,
    }));
  } catch {
    console.warn('Using fallback sitemap routes');
    routes = getFallbackStaticRoutes(seoConfig.sitemap);
  }
  return routes.filter(({ route }) => route !== '/admin' && !route.startsWith('/admin/'));
}

// Fallback static routes if dynamic generation fails
function getFallbackStaticRoutes(sitemapConfig: any): StaticRoute[] {
  return [
    {
      route: '',
      defaultPriority: sitemapConfig.priority.homepage,
      defaultChangeFreq: sitemapConfig.changeFrequency.homepage
    },
    {
      route: '/privacy',
      defaultPriority: sitemapConfig.priority.mainPages,
      defaultChangeFreq: sitemapConfig.changeFrequency.pages
    },
    {
      route: '/terms-of-service',
      defaultPriority: sitemapConfig.priority.mainPages,
      defaultChangeFreq: sitemapConfig.changeFrequency.pages
    },
    // Blog main page
    {
      route: '/blog',
      defaultPriority: 0.9,
      defaultChangeFreq: 'daily' as any
    },
    {
      route: '/admin',
      defaultPriority: 0.1,
      defaultChangeFreq: sitemapConfig.changeFrequency.pages
    },
  ];
}
