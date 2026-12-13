// The blog has a dedicated Markdown endpoint for categorized articles only.
const reserved = new Set([
  'blog', 'api', 'admin', '_next', 'auth', 'login', 'signup', 'reset-password',
  'confirm-email', 'robots.txt', 'sitemap', 'sitemap.xml', 'llms.txt',
]);

export function isReservedPage(segments: string[]) {
  return reserved.has(segments[0]);
}
