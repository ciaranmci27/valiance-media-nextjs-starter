import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export class BlogConflict extends Error {}

export function postName(slug: string): string {
  if (typeof slug !== 'string' || !slug || slug.startsWith('.') || /[/\\\0]/.test(slug)) {
    throw new BlogConflict('Choose a valid post slug and category.');
  }
  return slug;
}

function postPath(slug: string, category?: string) {
  const root = path.join(process.cwd(), 'public', 'blog-content');
  const dir = category ? path.join(root, 'categories', postName(category)) : root;
  return path.join(dir, postName(slug) + '.json');
}

type Location = { slug: string; category?: string; originalSlug?: string; originalCategory?: string };

export async function saveLocalPost(location: Location, content: object) {
  const { slug, category, originalSlug, originalCategory } = location;
  const target = postPath(slug, category);
  const source = originalSlug ? postPath(originalSlug, originalCategory) : target;
  const before = source !== target ? await fs.stat(source, { bigint: true }).catch(error => {
    if (error.code === 'ENOENT') throw new BlogConflict('The original post is no longer available.');
    throw error;
  }) : null;
  const dir = path.dirname(target);
  await fs.mkdir(dir, { recursive: true });
  const staged = path.join(dir, '.' + randomUUID() + '.tmp');

  try {
    await fs.writeFile(staged, JSON.stringify(content, null, 2), { flag: 'wx' });
    if (!before) {
      await fs.rename(staged, target);
      return;
    }

    // A link publishes the complete file only if no one else owns that name.
    try {
      await fs.link(staged, target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new BlogConflict('Another post already uses that slug in this category.');
      }
      throw error;
    }

    // Detach the exact source before checking it. A later writer can reclaim
    // the original name without risking its copy being removed by this save.
    const previous = source + '.' + randomUUID() + '.tmp';
    await fs.rename(source, previous);
    const current = await fs.stat(previous, { bigint: true });
    if (current.ino !== before.ino || current.mtimeNs !== before.mtimeNs || current.size !== before.size) {
      await fs.link(previous, source);
      await fs.unlink(previous);
      throw new BlogConflict('The original post changed during the move. Both copies were kept.');
    }
    await fs.unlink(previous);
  } finally {
    await fs.rm(staged, { force: true });
  }
}
