import { seoConfig } from './config';

// The settings editor omits the whole block when no IDs are set.
const ids = (seoConfig as { analytics?: Record<string, string> }).analytics;
export const hasAnalytics = Boolean(
  ids?.googleAnalyticsId || ids?.facebookPixelId || ids?.hotjarId || ids?.clarityId
);
