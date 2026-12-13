// Run from the starter root with node --test scripts/blog-summaries.test.mjs (Node 22+).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { getRelatedPosts, loadPost, loadPostsByCategory, loadBlogSummaries, cachedLoadCategories } from '../src/lib/blog/blog-utils.ts';

test('list and related reads share a deployed index, with live reads for writable installs', async t => {
  const cwd = process.cwd();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-summaries-'));
  t.after(async () => {
    process.chdir(cwd);
    await fs.rm(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  process.env.NODE_ENV = 'production';
  delete process.env.VERCEL;
  assert.deepEqual(await loadBlogSummaries(), []);
  const blog = 'public/blog-content';
  const guides = blog + '/categories/guides';
  await fs.mkdir(guides, { recursive: true });
  const post = { content: 'word '.repeat(201), tags: ['tips'], publishedAt: '2025-01-01' };
  await Promise.all([
    fs.writeFile(guides + '/.config.json', '{"name":"Guides"}'),
    fs.writeFile(guides + '/first.json', JSON.stringify({ ...post, title: 'First' })),
    fs.writeFile(guides + '/second.json', JSON.stringify({ ...post, title: 'Second', draft: true, publishedAt: '2025-02-01' })),
    fs.writeFile(blog + '/news.json', JSON.stringify({ ...post, title: 'News', publishedAt: '2025-03-01' })),
  ]);
  await fs.writeFile(guides + '/middle.json', '{"content":"text","draft":true}');
  assert.deepEqual((await loadBlogSummaries()).map(p => p.slug), ['news', 'second', 'first', 'middle']);
  await fs.unlink(guides + '/middle.json');
  const current = await loadPost('first', 'guides');
  assert.equal(current.content, post.content);
  assert.deepEqual((await loadPostsByCategory('guides')).map(p => p.slug), ['first']);
  assert.equal((await loadPost('second', 'guides')).draft, true);
  assert.equal(await loadPost('unknown', 'guides'), null);
  process.env.VERCEL = '1';
  const failure = t.mock.method(fs, 'readFile', async () => { throw new Error('IO failed'); });
  await assert.rejects(loadBlogSummaries(), /IO failed/);
  failure.mock.restore();
  const originalRead = fs.readFile;
  const partial = t.mock.method(fs, 'readFile', async (file, ...args) => {
    if (file.endsWith('second.json')) throw new Error('Temporary failure');
    return originalRead(file, ...args);
  });
  assert.deepEqual((await loadBlogSummaries()).map(p => p.slug), ['news', 'first']);
  partial.mock.restore();
  const reads = t.mock.method(fs, 'readFile');
  const [category, related] = await Promise.all([
    loadPostsByCategory('guides'),
    getRelatedPosts(current, 1),
  ]);
  assert.deepEqual(category.map(p => p.slug), ['first']);
  assert.equal((await loadBlogSummaries())[1].draft, true);
  assert.deepEqual((await getRelatedPosts(current)).map(p => p.slug), ['news']);
  assert.equal(category[0].readingTime, 2);
  assert.deepEqual(related.map(p => p.slug), ['news']);
  assert.equal(reads.mock.callCount(), 3);
  assert.ok([...category, ...related].every(p => !('content' in p)));
  await getRelatedPosts(current);
  assert.equal(reads.mock.callCount(), 3);

  delete process.env.VERCEL;
  await fs.writeFile(guides + '/first.json', JSON.stringify({ ...post, title: 'Revised' }));
  assert.equal((await loadPostsByCategory('guides'))[0].title, 'Revised');
  await fs.unlink(guides + '/first.json');
  assert.deepEqual(await cachedLoadCategories(), []);
});
