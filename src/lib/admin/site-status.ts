import { seoConfig } from '@/lib/seo/config';
import type { SEOConfigData } from '@/lib/seo/seo-config-parser';

// The settings editor omits empty fields when it regenerates the file.
export const siteSettings = seoConfig as Partial<SEOConfigData>;

export interface SiteIdentity {
  siteName?: string;
  siteUrl?: string;
}

export function requiredSiteSettings(site?: SiteIdentity) {
  const siteName = site ? site.siteName : siteSettings.siteName || siteSettings.openGraph?.siteName;
  const siteUrl = ((site ?? siteSettings).siteUrl || process.env.NEXT_PUBLIC_SITE_URL)?.trim();
  const hasName = !!siteName?.trim();
  const hasUrl = !!siteUrl && !/^https?:\/\/(?:yourdomain|example)\.com\/?$/i.test(siteUrl);
  return { hasName, hasUrl, complete: hasName && hasUrl };
}
