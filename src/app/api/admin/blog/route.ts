import { isValidCategorySlug } from '@/lib/blog/category-slug';
import { revalidateBlog } from '@/lib/admin/revalidate-blog';
import { BlogConflict, saveLocalPost } from '@/lib/admin/blog-save';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { requireAuth } from '@/lib/admin/require-auth';

/**
 * Blog post API using local file system storage.
 * Changes are saved to public/blog-content/ and can be committed via your IDE/git client.
 */

// Validate slug to prevent path traversal attacks
const VALID_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isValidSlug(slug: string): boolean {
  if (!slug || typeof slug !== 'string') return false;
  if (slug.length > 200) return false; // Reasonable max length
  return VALID_SLUG_REGEX.test(slug);
}

// POST - Create new blog post
export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const data = await request.json();

    const { slug, category, ...postData } = data;

    // Validate slug and category to prevent path traversal
    if (!isValidSlug(slug)) {
      return NextResponse.json(
        { error: 'Invalid slug format. Use only lowercase letters, numbers, and hyphens.' },
        { status: 400 }
      );
    }
    if (category && !isValidCategorySlug(category)) {
      return NextResponse.json(
        { error: 'Invalid category format. Use only lowercase letters, numbers, and hyphens.' },
        { status: 400 }
      );
    }

    const fileContent = {
      title: postData.title,
      excerpt: postData.excerpt,
      content: postData.content,
      author: postData.author,
      publishedAt: postData.publishedAt,
      tags: postData.tags,
      image: postData.image,
      imageAlt: postData.imageAlt,
      readingTime: postData.readingTime || Math.ceil((postData.content || '').split(/\s+/).length / 200),
      featured: postData.featured,
      draft: postData.draft,
      excludeFromSearch: postData.excludeFromSearch,
      seo: postData.seo
    };

    await saveLocalPost({ slug, category }, fileContent);
    revalidateBlog();

    return NextResponse.json({
      success: true,
      slug,
      category,
      message: 'Blog post created. Commit via your IDE to save changes.'
    });

  } catch (error) {
    console.error('Error creating blog post:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create blog post' },
      { status: 500 }
    );
  }
}

// PUT - Update existing blog post
export async function PUT(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const data = await request.json();

    const { slug, category, originalSlug, originalCategory, ...postData } = data;

    // Validate all inputs BEFORE any filesystem operations
    if (!isValidSlug(slug)) {
      return NextResponse.json(
        { error: 'Invalid slug format. Use only lowercase letters, numbers, and hyphens.' },
        { status: 400 }
      );
    }
    if (category && !isValidCategorySlug(category)) {
      return NextResponse.json(
        { error: 'Invalid category format. Use only lowercase letters, numbers, and hyphens.' },
        { status: 400 }
      );
    }
    if (originalSlug && !isValidSlug(originalSlug)) {
      return NextResponse.json(
        { error: 'Invalid original slug format.' },
        { status: 400 }
      );
    }
    if (originalCategory && !isValidCategorySlug(originalCategory)) {
      return NextResponse.json(
        { error: 'Invalid original category format.' },
        { status: 400 }
      );
    }

    const fileContent = {
      title: postData.title,
      excerpt: postData.excerpt,
      content: postData.content,
      author: postData.author,
      publishedAt: postData.publishedAt,
      tags: postData.tags,
      image: postData.image,
      imageAlt: postData.imageAlt,
      readingTime: postData.readingTime || Math.ceil((postData.content || '').split(/\s+/).length / 200),
      featured: postData.featured,
      draft: postData.draft,
      excludeFromSearch: postData.excludeFromSearch,
      seo: postData.seo
    };

    await saveLocalPost({ slug, category, originalSlug, originalCategory }, fileContent);
    revalidateBlog();

    return NextResponse.json({
      success: true,
      slug,
      category,
      message: 'Blog post updated. Commit via your IDE to save changes.'
    });

  } catch (error) {
    if (error instanceof BlogConflict) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error('Error updating blog post:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update blog post' },
      { status: 500 }
    );
  }
}

// DELETE - Delete blog post
export async function DELETE(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const data = await request.json();
    const blogContentDir = path.join(process.cwd(), 'public', 'blog-content');

    const { slug, category } = data;

    // Validate slug and category to prevent path traversal
    if (!isValidSlug(slug)) {
      return NextResponse.json(
        { error: 'Invalid slug format.' },
        { status: 400 }
      );
    }
    if (category && !isValidCategorySlug(category)) {
      return NextResponse.json(
        { error: 'Invalid category format.' },
        { status: 400 }
      );
    }

    const filePath = category
      ? path.join(blogContentDir, 'categories', category, `${slug}.json`)
      : path.join(blogContentDir, `${slug}.json`);

    await fs.unlink(filePath);
    revalidateBlog();

    return NextResponse.json({
      success: true,
      message: 'Blog post deleted. Commit via your IDE to save changes.'
    });

  } catch (error) {
    console.error('Error deleting blog post:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete blog post' },
      { status: 500 }
    );
  }
}

// GET - Fetch blog post(s)
export async function GET(request: NextRequest) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get('slug');
    const category = searchParams.get('category');

    if (!slug) {
      return NextResponse.json(
        { error: 'Slug parameter is required' },
        { status: 400 }
      );
    }

    // Validate slug and category to prevent path traversal
    if (!isValidSlug(slug)) {
      return NextResponse.json(
        { error: 'Invalid slug format.' },
        { status: 400 }
      );
    }
    if (category && !isValidCategorySlug(category)) {
      return NextResponse.json(
        { error: 'Invalid category format.' },
        { status: 400 }
      );
    }

    const blogContentDir = path.join(process.cwd(), 'public', 'blog-content');
    const filePath = category
      ? path.join(blogContentDir, 'categories', category, `${slug}.json`)
      : path.join(blogContentDir, `${slug}.json`);

    try {
      const fileContent = await fs.readFile(/* turbopackIgnore: true */ filePath, 'utf-8');
      const postData = JSON.parse(fileContent);

      return NextResponse.json({
        ...postData,
        slug,
        category
      });
    } catch {
      // Try searching in categories
      const categoriesDir = path.join(blogContentDir, 'categories');
      try {
        const categories = await fs.readdir(categoriesDir, { withFileTypes: true });

        for (const entry of categories) {
          if (entry.isDirectory()) {
            const cat = entry.name;
            const categoryPath = path.join(categoriesDir, cat);
            const postPath = path.join(categoryPath, `${slug}.json`);

            try {
              const fileContent = await fs.readFile(/* turbopackIgnore: true */ postPath, 'utf-8');
              const postData = JSON.parse(fileContent);

              return NextResponse.json({
                ...postData,
                slug,
                category: cat
              });
            } catch {
              continue;
            }
          }
        }
      } catch {
        // Categories directory doesn't exist
      }

      return NextResponse.json(
        { error: 'Blog post not found' },
        { status: 404 }
      );
    }

  } catch (error) {
    console.error('Error fetching blog post:', error);
    return NextResponse.json(
      { error: 'Failed to fetch blog post' },
      { status: 500 }
    );
  }
}
