import { NextResponse } from 'next/server';
import { loadBlogSummaries } from '@/lib/blog/blog-utils';
import { requireAuth } from '@/lib/admin/require-auth';

export async function GET() {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const posts = await loadBlogSummaries();
    
    return NextResponse.json({ 
      posts: posts.map(post => ({
        slug: post.slug,
        title: post.title,
        excerpt: post.excerpt,
        category: post.category,
        publishedAt: post.publishedAt,
        draft: post.draft,
        featured: post.featured,
        tags: post.tags || [],
        author: post.author,
        readingTime: post.readingTime
      }))
    });
    
  } catch (error) {
    console.error('Error fetching blog posts:', error);
    return NextResponse.json(
      { error: 'Failed to fetch blog posts' },
      { status: 500 }
    );
  }
}