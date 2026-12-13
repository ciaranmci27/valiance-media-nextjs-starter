import { NextRequest, NextResponse } from 'next/server';
import { seoConfig, pageMetadata } from '@/lib/seo/config';
import { publicPageRoutes } from '@/lib/seo/sitemap/sitemap-pages';
import { getSiteUrl } from '@/lib/seo/site-url';
import { sitemapOverview } from './overview';
import { loadPageSeoConfig } from '@/lib/seo/page-seo-utils';
import { getCurrentConfig, formatConfigForFile } from '@/lib/seo/seo-config-parser';
import fs from 'fs/promises';
import path from 'path';
import { requireAuth } from '@/lib/admin/require-auth';

export async function GET(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const type = searchParams.get('type');

    const siteUrl = getSiteUrl();

    // Get page SEO data (static pages only, no blog content, no admin pages)
    if (type === 'pages') {
      const pages = await Promise.all((await publicPageRoutes()).map(async ({ route, defaultPriority, defaultChangeFreq }) => {
        const pagePath = route || '/';
        const pageConfig = await loadPageSeoConfig(pagePath);
        const metaKey = pagePath === '/' ? 'home' : pagePath.replace('/', '').replace(/-/g, '');

        // Check if page has custom metadata
        const hasCustomMeta = !!(pageConfig?.seo?.title || pageConfig?.seo?.description);

        // Determine if page is in sitemap (not excluded)
        const isInSitemap = !seoConfig.sitemap.excludedPages.includes(pagePath)
          && !pageConfig?.sitemap?.exclude && pageConfig?.metadata?.contentType !== 'programmatic-seo';
        const indexable = !pageConfig?.seo?.noIndex && !pageConfig?.robots?.includes('noindex');

        // Get metadata from pageMetadata object if key exists
        const pageMeta = (pageMetadata as any)[metaKey];

        const configAny = seoConfig as any;
        const title = pageConfig?.seo?.title || pageMeta?.title || (route ? route.slice(1).replace(/[-/]/g, ' ') : 'Homepage');
        return {
          path: pagePath,
          title,
          description: pageConfig?.seo?.description || pageMeta?.description || configAny.defaultDescription,
          keywords: pageConfig?.seo?.keywords || pageMeta?.keywords || configAny.defaultKeywords,
          ogImage: pageConfig?.openGraph?.images?.[0]?.url || seoConfig.openGraph.defaultImage,
          ogTitle: pageConfig?.openGraph?.title || title,
          ogDescription: pageConfig?.openGraph?.description || pageConfig?.seo?.description || pageMeta?.description,
          lastModified: pageConfig?.metadata?.lastModified || new Date().toISOString().split('T')[0],
          priority: pageConfig?.sitemap?.priority ?? defaultPriority,
          changefreq: pageConfig?.sitemap?.changeFrequency ?? defaultChangeFreq,
          isIndexed: indexable && isInSitemap,
          isInSitemap,
          hasCustomMeta,
          canonicalUrl: siteUrl ? `${siteUrl}${pagePath}` : '',
          robots: pageConfig?.robots || (indexable ? 'index, follow' : 'noindex, nofollow'),
        };
      }));

      return NextResponse.json({ pages });
    }

    // Get robots.txt content from configuration
    if (type === 'robots' || type === 'stats') {
      // Build robots.txt content from configuration
      let robotsContent = '';

      // Check if indexing is disabled globally
      if (!seoConfig.robots.index) {
        robotsContent = `User-agent: *\nDisallow: /\n\nSitemap: ${siteUrl}/sitemap`;
      } else if (seoConfig.robots.txt?.rules) {
        // Build from configured rules
        seoConfig.robots.txt.rules.forEach((rule, index) => {
          if (index > 0) robotsContent += '\n';

          robotsContent += `User-agent: ${rule.userAgent}\n`;

          // Add allow rules
          if (rule.allow && rule.allow.length > 0) {
            rule.allow.forEach(path => {
              robotsContent += `Allow: ${path}\n`;
            });
          }

          // Add disallow rules
          if (rule.disallow && rule.disallow.length > 0) {
            rule.disallow.forEach(path => {
              robotsContent += `Disallow: ${path}\n`;
            });
          }

          // Add crawl delay if specified
          if (rule.crawlDelay && rule.crawlDelay > 0) {
            robotsContent += `Crawl-delay: ${rule.crawlDelay}\n`;
          }
        });

        // Add custom rules if any
        if (seoConfig.robots.txt.customRules) {
          robotsContent += '\n' + seoConfig.robots.txt.customRules;
        }

        // Add sitemap (using /sitemap for sitemap index)
        robotsContent += `\n\nSitemap: ${siteUrl}/sitemap`;
      } else {
        // Fallback to default
        robotsContent = `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin/\nDisallow: /_next/\nDisallow: /private/\nDisallow: *.json\nDisallow: /*?*\n\nUser-agent: Googlebot\nAllow: /\nDisallow: /api/\nDisallow: /admin/\nDisallow: /_next/\nDisallow: /private/\n\nSitemap: ${siteUrl}/sitemap`;
      }

      if (type === 'stats') {
        const { stats } = await sitemapOverview();
        return NextResponse.json({
          stats,
          content: robotsContent,
          config: { schema: { activeTypes: seoConfig.schema?.activeTypes } },
        });
      }
      return NextResponse.json({ content: robotsContent, config: { siteUrl } });
    }

    // Get schema markup
    if (type === 'schema') {
      // Import the schema generator dynamically
      const { schemaGenerator } = await import('@/lib/seo/schema-generator');

      // Generate all enabled schemas
      const schemas = schemaGenerator.generateSchemas();

      // Organize schemas by type
      const schemasByType: any = {
        organization: null,
        website: null,
        localBusiness: null,
        person: null,
        breadcrumbs: null,
        article: null,
      };

      // Sort schemas into their types
      schemas.forEach(schema => {
        const type = schema['@type'];
        if (type === 'Organization' || type === 'Corporation' || type === 'EducationalOrganization') {
          schemasByType.organization = schema;
        } else if (type === 'WebSite') {
          schemasByType.website = schema;
        } else if (type === 'LocalBusiness' || type === 'Restaurant' || type === 'Store') {
          schemasByType.localBusiness = schema;
        } else if (type === 'Person') {
          schemasByType.person = schema;
        } else if (type === 'BreadcrumbList') {
          schemasByType.breadcrumbs = schema;
        } else if (type === 'Article') {
          schemasByType.article = schema;
        }
      });

      return NextResponse.json({
        config: { schema: seoConfig.schema },
        schemas: schemasByType
      });
    }

    // Default: return general SEO configuration
    const configWithAll = seoConfig as any;
    return NextResponse.json({
      config: {
        siteName: (seoConfig as any).siteName || (seoConfig.openGraph as any)?.siteName || 'Website',
        siteUrl: siteUrl,
        defaultTitle: configWithAll.defaultTitle,
        defaultDescription: configWithAll.defaultDescription,
        defaultKeywords: configWithAll.defaultKeywords,
        social: configWithAll.social,
        verification: configWithAll.verification,
        analytics: configWithAll.analytics,
        schema: seoConfig.schema,
        robots: seoConfig.robots,
        company: configWithAll.company,
      }
    });

  } catch (error) {
    console.error('Error fetching SEO data:', error);
    return NextResponse.json(
      { error: 'Failed to fetch SEO data' },
      { status: 500 }
    );
  }
}

// Update SEO configuration
export async function PUT(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const body = await request.json();
    const { type, data } = body;

    if (type === 'robots') {
      // Parse the robots.txt content and update configuration
      const { config } = getCurrentConfig();

      // Parse the robots.txt content into rules
      const lines = data.content.split('\n');
      const rules: any[] = [];
      let currentRule: any = null;
      let customRules = '';
      let inCustom = false;

      for (const line of lines) {
        const trimmedLine = line.trim();

        // Skip empty lines and sitemap
        if (!trimmedLine || trimmedLine.startsWith('Sitemap:') || trimmedLine.startsWith('Host:')) {
          continue;
        }

        // Check for user agent
        if (trimmedLine.startsWith('User-agent:') || trimmedLine.startsWith('User-Agent:')) {
          if (currentRule) {
            rules.push(currentRule);
          }
          currentRule = {
            userAgent: trimmedLine.split(':')[1].trim(),
            allow: [],
            disallow: [],
            crawlDelay: 0
          };
          inCustom = false;
        } else if (currentRule) {
          if (trimmedLine.startsWith('Allow:')) {
            currentRule.allow.push(trimmedLine.split(':')[1].trim());
          } else if (trimmedLine.startsWith('Disallow:')) {
            currentRule.disallow.push(trimmedLine.split(':')[1].trim());
          } else if (trimmedLine.startsWith('Crawl-delay:')) {
            currentRule.crawlDelay = parseInt(trimmedLine.split(':')[1].trim()) || 0;
          } else {
            // Custom rule
            inCustom = true;
            customRules += trimmedLine + '\n';
          }
        } else {
          // Lines before first User-agent are custom
          customRules += trimmedLine + '\n';
        }
      }

      // Add the last rule
      if (currentRule) {
        rules.push(currentRule);
      }

      // Update configuration
      config.robots.txt = {
        rules: rules.length > 0 ? rules : config.robots.txt?.rules || [],
        customRules: customRules.trim()
      };

      // Save the updated configuration
      const SEO_CONFIG_PATH = path.join(process.cwd(), 'src', 'lib', 'seo', 'config.ts');
      const newFileContent = formatConfigForFile(config);
      await fs.writeFile(SEO_CONFIG_PATH, newFileContent, 'utf-8');

      return NextResponse.json({
        success: true,
        message: 'Robots.txt configuration updated successfully'
      });
    }

    // Handle other update types...
    return NextResponse.json({
      success: true,
      message: `SEO ${type} updated successfully`
    });

  } catch (error) {
    console.error('Error updating SEO data:', error);
    return NextResponse.json(
      { error: 'Failed to update SEO data' },
      { status: 500 }
    );
  }
}
