import { revalidateBlog } from '@/lib/admin/revalidate-blog';
import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import fs from 'fs/promises';
import path from 'path';
import { requireAuth } from '@/lib/admin/require-auth';
import { isValidCategorySlug } from '@/lib/blog/category-slug';

async function entry(location: string) {
  try {
    return await fs.lstat(location);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function publishedSlugs(directory: string, firstOnly = false) {
  const slugs: string[] = [];
  const files = await fs.readdir(directory, { withFileTypes: true });
  for (const file of files) {
    if (!file.isFile() || file.name.startsWith('.') || !file.name.endsWith('.json')) continue;
    // A damaged article still moves with the directory, but has no reliable redirect.
    let post;
    try {
      post = JSON.parse(await fs.readFile(path.join(directory, file.name), 'utf8'));
    } catch {
      continue;
    }
    if (post?.publishedAt && !post.draft) {
      slugs.push(file.name.slice(0, -5));
      if (firstOnly) break;
    }
  }
  return slugs;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const { slug } = await params;
    if (!isValidCategorySlug(slug)) {
      return NextResponse.json({ error: 'Invalid category slug' }, { status: 400 });
    }
    const categoriesDir = path.join(process.cwd(), 'public', 'blog-content', 'categories');
    const categoryPath = path.join(categoriesDir, slug);
    const configPath = path.join(categoryPath, '.config.json');

    const directory = await entry(categoryPath);
    if (!directory?.isDirectory()) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }
    const hasPublishedPosts = (await publishedSlugs(categoryPath, true)).length > 0;

    // Default category data
    let categoryData = {
      name: slug.charAt(0).toUpperCase() + slug.slice(1),
      slug,
      description: '',
      seo: {
        title: '',
        description: '',
        keywords: []
      },
      hasPublishedPosts
    };

    try {
      // Try to read existing config
      const configContent = await fs.readFile(configPath, 'utf-8');
      const config = JSON.parse(configContent);
      categoryData = {
        ...categoryData,
        ...config,
        slug, // Ensure slug is always present
        hasPublishedPosts
      };
    } catch {
      // Config doesn't exist, use defaults
    }

    return NextResponse.json(categoryData);
  } catch (error) {
    console.error('Error fetching category:', error);
    return NextResponse.json(
      { error: 'Failed to fetch category' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const { slug: currentSlug } = await params;
    const { originalSlug = currentSlug, slug = currentSlug, includePublishedSlugs, ...categoryData } = await request.json();
    if (!isValidCategorySlug(currentSlug) || originalSlug !== currentSlug || !isValidCategorySlug(slug)) {
      return NextResponse.json({ error: 'Invalid category slug' }, { status: 400 });
    }

    const categories = path.join(process.cwd(), 'public', 'blog-content', 'categories');
    const source = path.join(categories, currentSlug);
    const target = path.join(categories, slug);
    const moving = source !== target;
    if (!(await entry(source))?.isDirectory()) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }
    if (moving && await entry(target)) {
      return NextResponse.json({ error: 'A category with this slug already exists' }, { status: 400 });
    }

    const redirects = moving && includePublishedSlugs === true ? await publishedSlugs(source) : undefined;
    const config = {
      name: categoryData.name,
      description: categoryData.description || '',
      seo: categoryData.seo || {
        title: '',
        description: '',
        keywords: []
      },
      updatedAt: new Date().toISOString()
    };

    // Stage the config without touching the current one. One directory move
    // carries every post, including drafts, before the new config is installed.
    const temporary = '.' + randomUUID() + '.tmp';
    let moved = false;
    try {
      await fs.writeFile(path.join(source, temporary), JSON.stringify(config, null, 2), { flag: 'wx' });
      if (moving) {
        await fs.rename(source, target);
        moved = true;
      }
      await fs.rename(path.join(target, temporary), path.join(target, '.config.json'));
    } catch (error) {
      await fs.rm(path.join(moved ? target : source, temporary), { force: true });
      if (moved) await fs.rename(target, source);
      throw error;
    }
    revalidateBlog();

    return NextResponse.json({ success: true, newSlug: slug, publishedSlugs: redirects });
  } catch (error) {
    console.error('Error updating category:', error);
    return NextResponse.json(
      { error: 'Failed to update category' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const auth = await requireAuth();
  if (!auth.authenticated) return auth.response;

  try {
    const { slug } = await params;
    if (!isValidCategorySlug(slug)) {
      return NextResponse.json({ error: 'Invalid category slug' }, { status: 400 });
    }
    const categoriesDir = path.join(process.cwd(), 'public', 'blog-content', 'categories');
    const categoryPath = path.join(categoriesDir, slug);

    // Check if category exists
    try {
      await fs.access(categoryPath);
    } catch {
      return NextResponse.json(
        { error: 'Category not found' },
        { status: 404 }
      );
    }

    // Check if category has posts
    const files = await fs.readdir(categoryPath);
    const postFiles = files.filter(file => 
      file.endsWith('.json') && !file.startsWith('.')
    );

    if (postFiles.length > 0) {
      return NextResponse.json(
        { error: 'Cannot delete category with posts' },
        { status: 400 }
      );
    }

    // Delete category directory
    await fs.rmdir(categoryPath, { recursive: true });
    revalidateBlog();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting category:', error);
    return NextResponse.json(
      { error: 'Failed to delete category' },
      { status: 500 }
    );
  }
}