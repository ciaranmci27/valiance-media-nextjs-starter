import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/admin/require-auth';
import {
  getLlmsSettings,
  setLlmsSettings,
  KNOWN_AI_CRAWLERS,
  type LlmsSettings,
} from '@/lib/seo/llms-settings';
import { loadLlmsPages, loadLlmsPosts } from '@/lib/llms/index-pages';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    // Use the same exclusions as the public llms.txt index.
    const [settings, pages, posts] = await Promise.all([getLlmsSettings(), loadLlmsPages(), loadLlmsPosts()]);
    const stats = { indexedPages: pages.length, indexedPosts: posts.length };
    return NextResponse.json({ settings, stats, knownCrawlers: KNOWN_AI_CRAWLERS });
  } catch (error) {
    console.error('Error reading llms settings:', error);
    return NextResponse.json(
      { error: 'Failed to read AI Search settings' },
      { status: 500 },
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const body = await request.json();
    if (!isRecord(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const partial: Partial<LlmsSettings> = {};
    if (typeof body.enabled === 'boolean') partial.enabled = body.enabled;
    if (isRecord(body.aiCrawlers)) {
      const map: Record<string, boolean> = {};
      for (const name of KNOWN_AI_CRAWLERS) {
        const value = (body.aiCrawlers as Record<string, unknown>)[name];
        if (typeof value === 'boolean') map[name] = value;
      }
      partial.aiCrawlers = map as LlmsSettings['aiCrawlers'];
    }

    const settings = await setLlmsSettings(partial);
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    console.error('Error updating llms settings:', error);
    return NextResponse.json(
      {
        error: 'Failed to update AI Search settings',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}
