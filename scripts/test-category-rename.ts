// Run with tsx scripts/test-category-rename.ts. Only the temporary fixture is edited.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const request = (data: object, method = 'PUT') => new NextRequest('https://site.invalid/api/admin/blog/categories/news', {
  method, body: JSON.stringify({ name: 'Articles', ...data }),
});

test('a category rename moves the directory intact and only lists published redirects on request', async t => {
  const cwd = process.cwd();
  const fixture = await fs.mkdtemp(path.join(tmpdir(), 'category-rename-'));
  t.after(async () => {
    process.chdir(cwd);
    await fs.rm(fixture, { recursive: true, force: true });
  });
  Object.assign(process.env, { NODE_ENV: 'test', DISABLE_ADMIN_AUTH: 'true' });
  const invalidate = t.mock.method(require('next/cache'), 'revalidatePath', () => {});
  const route = await import('../src/app/api/admin/blog/categories/[slug]/route');
  const categories = await import('../src/app/api/admin/blog/categories/route');
  const posts = await import('../src/app/api/admin/blog/categories/[slug]/posts/route');
  process.chdir(fixture);
  const root = path.resolve('public/blog-content/categories');
  const source = path.join(root, 'news');
  const target = path.join(root, 'articles');
  await fs.mkdir(source, { recursive: true });
  const published = JSON.stringify({ publishedAt: '2026-04-01', content: 'Article' });
  await fs.writeFile(source + '/post.json', published);
  await fs.writeFile(source + '/draft.json', JSON.stringify({ draft: true, publishedAt: '2026-04-02' }));
  await fs.writeFile(source + '/undated.json', '{}');
  await fs.writeFile(source + '/.config.json', '{"name":"News"}');
  const inode = (await fs.stat(source)).ino;
  const rename = () => route.PUT(request({ originalSlug: 'news', slug: 'articles', includePublishedSlugs: true }), params('news'));

  const get = new NextRequest('https://site.invalid/api/admin/blog/categories/news');
  assert.equal((await (await route.GET(get, params('news'))).json()).hasPublishedPosts, true);
  for (const slug of ['..', 'two/parts', 'two\\parts', '', 'x'.repeat(101)]) {
    assert.equal((await route.GET(get, params(slug))).status, 400);
    assert.equal((await posts.GET(get, params(slug))).status, 400);
    assert.equal((await categories.POST(request({ slug }, 'POST'))).status, 400);
    assert.equal((await route.PUT(request({ slug }), params('news'))).status, 400);
    assert.equal((await route.PUT(request({ originalSlug: slug, slug: 'articles' }), params('news'))).status, 400);
    assert.equal((await route.DELETE(get, params(slug))).status, 400);
  }
  assert.equal((await route.PUT(request({ originalSlug: 'other', slug: 'articles' }), params('news'))).status, 400);
  assert.equal((await route.PUT(request({ slug: 'articles' }), params('missing'))).status, 404);
  await fs.mkdir(target);
  assert.equal((await rename()).status, 400);
  await fs.rmdir(target);

  const failure = t.mock.method(fs, 'rename', async () => { throw new Error('Move failed'); });
  assert.equal((await rename()).status, 500);
  failure.mock.restore();
  assert.equal(await fs.readFile(source + '/post.json', 'utf8'), published);
  assert.equal(await fs.readFile(source + '/.config.json', 'utf8'), '{"name":"News"}');
  await assert.rejects(fs.access(target), { code: 'ENOENT' });
  assert.equal(invalidate.mock.calls.length, 0);

  const move = fs.rename;
  const configFailure = t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (to === target + '/.config.json') throw new Error('Config save failed');
    return move(from, to);
  });
  assert.equal((await rename()).status, 500);
  configFailure.mock.restore();
  assert.deepEqual((await fs.readdir(source)).sort(), ['.config.json', 'draft.json', 'post.json', 'undated.json']);
  assert.equal(await fs.readFile(source + '/.config.json', 'utf8'), '{"name":"News"}');
  await assert.rejects(fs.access(target), { code: 'ENOENT' });
  assert.equal(invalidate.mock.calls.length, 0);

  await fs.writeFile(source + '/invalid.json', '{');
  const result = await rename();
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { success: true, newSlug: 'articles', publishedSlugs: ['post'] });
  assert.equal((await fs.stat(target)).ino, inode);
  assert.equal((await fs.readdir(target)).length, 5);
  assert.equal(await fs.readFile(target + '/post.json', 'utf8'), published);
  assert.equal(JSON.parse(await fs.readFile(target + '/.config.json', 'utf8')).name, 'Articles');
  await assert.rejects(fs.access(source), { code: 'ENOENT' });
  assert.deepEqual(invalidate.mock.calls[0].arguments, ['/blog', 'layout']);
  const back = await route.PUT(request({ slug: 'news' }), params('articles'));
  assert.deepEqual(await back.json(), { success: true, newSlug: 'news' });
});
