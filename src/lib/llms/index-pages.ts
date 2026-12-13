import { loadBlogSummaries } from '@/lib/blog/blog-utils';
import { getAllPages } from '@/lib/pages/page-utils-server';
import { loadPageSeoConfig } from '@/lib/seo/page-seo-utils';
import { isReservedPage } from './page-path';

// The public list and the admin counts must agree on which links are available.
export async function loadLlmsPages() {
  const pages = await getAllPages({ enrich: false });
  const entries = await Promise.all(pages.map(async page => {
    if (page.isDynamicRoute || page.isClientComponent || isReservedPage(page.slug.split('/'))) return null;
    const config = await loadPageSeoConfig(page.isHomePage ? '/' : `/${page.slug}`);
    if (config?.metadata?.draft ?? page.draft) return null;
    if (config?.seo?.noIndex || config?.sitemap?.exclude || config?.llms?.exclude) return null;
    return {
      slug: page.isHomePage ? 'index' : page.slug,
      title: config?.seo?.title || config?.metadata?.adminTitle || page.title,
      description: config?.seo?.description || '',
    };
  }));
  return entries.filter(entry => entry !== null);
}

export async function loadLlmsPosts() {
  return (await loadBlogSummaries())
    .filter(post => !post.draft && !post.excludeFromSearch && !!post.category)
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
}
