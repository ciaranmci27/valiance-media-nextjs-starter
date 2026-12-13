// Blog Utilities for loading and parsing JSON blog posts

import fs from 'fs/promises';
import path from 'path';
import { cache } from 'react';
import type { BlogPost, BlogCategory, BlogSummary } from './blog-types';

// Load category metadata from .config.json file
async function loadCategoryMetadata(categoryPath: string, slug: string): Promise<BlogCategory> {
  const configPath = path.join(categoryPath, '.config.json');

  try {
    const configData = JSON.parse(await fs.readFile(configPath, 'utf-8'));
    return {
      slug,
      name: configData.name || slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, ' '),
      description: configData.description || `Articles and posts in the ${slug} category`
    };
  } catch {
    // Fallback to auto-generated metadata if no config file or read error
    return {
      slug,
      name: slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, ' '),
      description: `Articles and posts in the ${slug} category`
    };
  }
}

async function categoryFolders(root: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(path.join(root, 'categories'), { withFileTypes: true });
    return entries.filter(entry => entry.isDirectory()).map(entry => entry.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function readCategories(visible?: Set<string | undefined>): Promise<BlogCategory[]> {
  const root = path.join(process.cwd(), 'public', 'blog-content');
  const folders = await categoryFolders(root);
  const categories = await Promise.all(folders
    .filter(slug => !visible || visible.has(slug))
    .map(slug => loadCategoryMetadata(path.join(root, 'categories', slug), slug)));
  return categories.sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadCategoriesWithPosts(summaries?: BlogSummary[]) {
  const posts = summaries ?? await cachedLoadBlogSummaries();
  return readCategories(new Set(posts.filter(p => !p.draft).map(p => p.category)));
}

export function loadAllCategories() {
  return readCategories();
}

function isPostFile(file: string) {
  return file.endsWith('.json') && !file.startsWith('.');
}

async function readSummaries(onIncomplete?: () => void): Promise<BlogSummary[]> {
  const root = path.join(process.cwd(), 'public', 'blog-content');
  const folders = await categoryFolders(root);
  const groups = await Promise.all([...folders, undefined].map(async category => {
    const dir = category ? path.join(root, 'categories', category) : root;
    try {
      const files = await fs.readdir(dir);
      return files.filter(file => isPostFile(file) && (category || file !== 'categories.json'))
        .map(file => ({ dir, file, category }));
    } catch (error) {
      if (!category && (error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }));

  // Limit open files and discard each body as soon as its reading time is known.
  const files = groups.flat();
  const summaries: BlogSummary[] = [];
  let readError: unknown;
  const batchSize = 16;
  for (let i = 0; i < files.length; i += batchSize) {
    const batch = await Promise.all(files.slice(i, i + batchSize).map(async ({ dir, file, category }) => {
      let json: string;
      try {
        json = await fs.readFile(path.join(dir, file), 'utf-8');
      } catch (error) {
        readError = error;
        return null;
      }
      try {
        const { content, ...fields }: BlogPost = JSON.parse(json);
        return {
          ...fields,
          slug: file.slice(0, -5),
          category: category ?? fields.category,
          readingTime: calculateReadingTime(content),
        };
      } catch (error) {
        console.error(`Error loading post ${file}:`, error);
        return null;
      }
    }));
    for (const summary of batch) if (summary) summaries.push(summary);
  }
  // Keep readable posts available. Retry incomplete indexes on the next request.
  if (readError) {
    if (!summaries.length) throw readError;
    onIncomplete?.();
  }
  return summaries.sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
}

// Vercel serves immutable files until the next deployment. Local editors can
// change files in place, so they only use the request-scoped React cache.
let deployedSummaries: Promise<BlogSummary[]> | undefined;
export function loadBlogSummaries(): Promise<BlogSummary[]> {
  if (process.env.NODE_ENV !== 'production' || process.env.VERCEL !== '1') return readSummaries();
  const clear = () => { deployedSummaries = undefined; };
  return deployedSummaries ??= readSummaries(clear).catch(error => {
    clear();
    throw error;
  });
}

export async function loadPostsByCategory(categorySlug: string): Promise<BlogSummary[]> {
  const summaries = await cachedPublicPosts();
  return summaries.filter(post => post.category === categorySlug);
}

// Load a single post
export async function loadPost(slug: string, category?: string): Promise<BlogPost | null> {
  // New slugs can be served between builds. Only accept a single path segment.
  if ([slug, category].some(part => part !== undefined && (!part || part.startsWith('.') || /[/\\\0]/.test(part)))) return null;
  const blogContentDir = path.join(process.cwd(), 'public', 'blog-content');

  // If category is specified, look in that category folder
  if (category) {
    const categoryPath = path.join(blogContentDir, 'categories', category);
    const postPath = path.join(categoryPath, `${slug}.json`);

    try {
      const postData = JSON.parse(await fs.readFile(postPath, 'utf-8'));
      return {
        ...postData,
        slug,
        category,
        readingTime: calculateReadingTime(postData.content)
      };
    } catch (error: any) {
      if (error?.code !== 'ENOENT') {
        console.error(`Error loading post ${slug} in category ${category}:`, error);
      }
    }
  }

  // Look in root directory
  const rootPostPath = path.join(blogContentDir, `${slug}.json`);
  try {
    const postData = JSON.parse(await fs.readFile(rootPostPath, 'utf-8'));
    return {
      ...postData,
      slug,
      readingTime: calculateReadingTime(postData.content)
    };
  } catch (error: any) {
    if (error?.code !== 'ENOENT') {
      console.error(`Error loading root post ${slug}:`, error);
    }
  }

  // If no category specified, search all categories
  const categoriesDir = path.join(blogContentDir, 'categories');
  try {
    const categories = await fs.readdir(categoriesDir);

    for (const cat of categories) {
      const categoryPath = path.join(categoriesDir, cat);
      const stat = await fs.stat(categoryPath);

      if (stat.isDirectory()) {
        // Skip SEO config files
        if (slug === 'seo-config') continue;

        const postPath = path.join(categoryPath, `${slug}.json`);
        try {
          const postData = JSON.parse(await fs.readFile(postPath, 'utf-8'));
          return {
            ...postData,
            slug,
            category: cat,
            readingTime: calculateReadingTime(postData.content)
          };
        } catch (error: any) {
          if (error?.code !== 'ENOENT') {
            console.error(`Error loading post ${slug} in category ${cat}:`, error);
          }
        }
      }
    }
  } catch {
    // No categories directory
  }

  return null;
}

// Calculate reading time
function calculateReadingTime(content: string): number {
  const wordsPerMinute = 200;
  const words = content.trim().split(/\s+/).length;
  return Math.ceil(words / wordsPerMinute);
}

// Get related posts
export async function getRelatedPosts(currentPost: BlogSummary, limit: number = 3): Promise<BlogSummary[]> {
  const allPosts = await cachedPublicPosts();

  return allPosts
    .filter(post =>
      post.slug !== currentPost.slug &&
      (post.category === currentPost.category ||
       post.tags?.some(tag => currentPost.tags?.includes(tag)))
    )
    .slice(0, limit);
}

// React.cache() wrappers for request-level deduplication
// These ensure the same data is loaded only once per server render pass
export const cachedLoadBlogSummaries = cache(loadBlogSummaries);
// Drafts retain direct, noindex preview links but never appear in public lists.
export const cachedPublicPosts = cache(async () => (await cachedLoadBlogSummaries()).filter(post => !post.draft));
export const cachedLoadCategories = cache(loadCategoriesWithPosts);
export const cachedLoadPost = cache(loadPost);
export const cachedGetRelatedPosts = cache(getRelatedPosts);
