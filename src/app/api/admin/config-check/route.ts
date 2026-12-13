import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { requireAuth } from '@/lib/admin/require-auth';
import { requiredSiteSettings, siteSettings } from '@/lib/admin/site-status';
import { hasAnalytics } from '@/lib/seo/has-analytics';

export const runtime = 'nodejs';

interface ConfigWarning {
  type: 'error' | 'warning';
  message: string;
  action?: {
    label: string;
    href: string;
  };
}

export async function GET() {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  const warnings: ConfigWarning[] = [];

  try {
    // Check critical SEO fields - Site URL
    const { hasName, hasUrl } = requiredSiteSettings();
    if (!hasUrl) {
      warnings.push({
        type: 'error',
        message: 'Site URL is not configured. This is required for proper SEO, sitemap generation, and social sharing.',
        action: {
          label: 'Configure Site URL',
          href: '/admin/seo?tab=config&section=basic'
        }
      });
    }

    // Check if siteName is empty
    if (!hasName) {
      warnings.push({
        type: 'error',
        message: 'Site Name is not configured. This appears in page titles and meta tags.',
        action: {
          label: 'Set Site Name',
          href: '/admin/seo?tab=config&section=basic'
        }
      });
    }

    // Check if company name is empty
    if (!siteSettings.company?.name?.trim()) {
      warnings.push({
        type: 'warning',
        message: 'Company information is not configured. This affects schema markup and search appearance.',
        action: {
          label: 'Add Company Info',
          href: '/admin/seo?tab=config&section=company'
        }
      });
    }

    // Pages without a custom title fall back to the site name.
    if (!hasName && !siteSettings.defaultTitle?.trim()) {
      warnings.push({
        type: 'warning',
        message: 'Default page title is not set. Pages without custom titles will have no title.',
        action: {
          label: 'Set Default Title',
          href: '/admin/seo?tab=config&section=templates'
        }
      });
    }

    // Check if default description is empty
    if (!siteSettings.defaultDescription?.trim()) {
      warnings.push({
        type: 'warning',
        message: 'Default meta description is not set. This affects search result snippets.',
        action: {
          label: 'Set Default Description',
          href: '/admin/seo?tab=config&section=templates'
        }
      });
    }

    // Check Open Graph image
    if (siteSettings.openGraph?.defaultImage) {
      // Check if the file exists
      const ogImagePath = path.join(process.cwd(), 'public', siteSettings.openGraph.defaultImage.replace(/^\//, ''));
      try {
        await fs.access(ogImagePath);
      } catch {
        warnings.push({
          type: 'warning',
          message: 'Default Open Graph image is missing. Social media shares will have no preview image.',
          action: {
            label: 'Configure OG Image',
            href: '/admin/seo?tab=config&section=opengraph'
          }
        });
      }
    }

    // Check admin authentication (only relevant for simple auth provider)
    const authProvider = process.env.ADMIN_AUTH_PROVIDER?.toLowerCase() || 'simple';
    if (authProvider === 'simple' && !process.env.SIMPLE_ADMIN_PASSWORD_HASH && process.env.DISABLE_ADMIN_AUTH !== 'true') {
      warnings.push({
        type: 'error',
        message: 'Admin authentication is not configured. Run "npm run setup-auth" to secure your admin panel.',
        action: {
          label: 'Setup Authentication',
          href: '/admin/settings'
        }
      });
    }

    // Check if running with example/demo content
    const pagesConfigPath = path.join(process.cwd(), 'public', 'pages-config.json');
    try {
      const pagesConfig = await fs.readFile(pagesConfigPath, 'utf-8');
      const { pages } = JSON.parse(pagesConfig);

      // Check if there are any pages with obvious placeholder content
      const hasPlaceholderContent = pages.some((page: { content?: string; title?: string }) =>
        page.content?.includes('Lorem ipsum') ||
        page.content?.includes('placeholder') ||
        page.title?.toLowerCase().includes('example') ||
        page.title?.toLowerCase().includes('test')
      );

      if (hasPlaceholderContent) {
        warnings.push({
          type: 'warning',
          message: 'Some pages contain placeholder or example content.',
          action: {
            label: 'Review Pages',
            href: '/admin/pages'
          }
        });
      }
    } catch {
      // Pages config doesn't exist yet, which is fine for a fresh install
    }

    // Check analytics configuration
    if (!hasAnalytics) {
      warnings.push({
        type: 'warning',
        message: 'No analytics tools configured. Consider adding Google Analytics or other tracking.',
        action: {
          label: 'Setup Analytics',
          href: '/admin/analytics'
        }
      });
    }

    return NextResponse.json({ warnings });
  } catch (error) {
    console.error('Error checking configuration:', error);
    return NextResponse.json({ error: 'Failed to check configuration' }, { status: 500 });
  }
}