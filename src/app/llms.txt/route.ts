import { NextResponse } from 'next/server';
import { seoConfig } from '@/lib/seo/config';
import { getSiteUrl } from '@/lib/seo/site-url';
import { getLlmsSettings } from '@/lib/seo/llms-settings';
import { loadLlmsPages, loadLlmsPosts } from '@/lib/llms/index-pages';

// Served at /llms.txt. Dynamic so the admin master toggle and per-page
// exclusions apply instantly without a rebuild — the Cache-Control headers
// keep load off the origin between edits.
export const dynamic = 'force-dynamic';

function notFound() {
  return new NextResponse('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

function escapeInline(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export async function GET() {
  const settings = await getLlmsSettings();
  if (!settings.enabled) return notFound();

  const siteUrl = getSiteUrl();
  const siteName = seoConfig.siteName || 'Site';
  const siteDescription = escapeInline(seoConfig.defaultDescription || '');

  const lines: string[] = [];
  lines.push(`# ${siteName}`);
  lines.push('');
  if (siteDescription) {
    lines.push(`> ${siteDescription}`);
    lines.push('');
  }

  const [pageEntries, visiblePosts] = await Promise.all([loadLlmsPages(), loadLlmsPosts()]);

  if (pageEntries.length > 0) {
    lines.push('## Pages');
    lines.push('');
    for (const entry of pageEntries) {
      const tail = entry.description ? `: ${escapeInline(entry.description)}` : '';
      lines.push(`- [${escapeInline(entry.title || siteName)}](${siteUrl}/${entry.slug}.md)${tail}`);
    }
    lines.push('');
  }

  if (visiblePosts.length > 0) {
    lines.push('## Blog');
    lines.push('');
    for (const post of visiblePosts) {
      const title = escapeInline(post.title || post.slug);
      const excerpt = escapeInline(post.excerpt || '');
      const mdUrl = `${siteUrl}/blog/${post.category}/${post.slug}.md`;
      const published = post.publishedAt ? ` (Published: ${post.publishedAt.split('T')[0]})` : '';
      const tail = excerpt ? `: ${excerpt}${published}` : published;
      lines.push(`- [${title}](${mdUrl})${tail}`);
    }
    lines.push('');
  }

  const body = lines.join('\n');

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
