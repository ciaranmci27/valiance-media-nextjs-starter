// Run with tsx scripts/test-blog-rename.ts from repo root. No network or real posts.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { NextRequest } from 'next/server';

function request(slug: string, category = '', originalCategory?: string) {
  return new NextRequest('https://site.invalid/api/admin/blog', {
    method: 'PUT',
    body: JSON.stringify({ originalSlug: 'first', originalCategory, slug, category, title: 'Edited', content: 'New copy' }),
  });
}

test('the local editor preserves the source on failed moves and avoids clobbering a destination', async t => {
  const cwd = process.cwd();
  const fixture = await fs.mkdtemp(path.join(tmpdir(), 'blog-rename-'));
  t.after(async () => {
    process.chdir(cwd);
    await fs.rm(fixture, { recursive: true, force: true });
  });
  Object.assign(process.env, { NODE_ENV: 'test', DISABLE_ADMIN_AUTH: 'true' });
  const invalidate = t.mock.method(require('next/cache'), 'revalidatePath', () => {});
  const route = await import('../src/app/api/admin/blog/route');
  process.chdir(fixture);
  const root = 'public/blog-content';
  await fs.mkdir(root, { recursive: true });
  assert.equal((await route.PUT(request('elsewhere'))).status, 409);
  await fs.writeFile(root + '/first.json', 'Original');
  await fs.writeFile(root + '/second.json', 'Another post');
  assert.equal((await route.PUT(request('second'))).status, 409);
  assert.equal(await fs.readFile(root + '/first.json', 'utf8'), 'Original');
  assert.equal(await fs.readFile(root + '/second.json', 'utf8'), 'Another post');

  await fs.writeFile(root + '/categories', 'Block mkdir');
  assert.equal((await route.PUT(request('second', 'news'))).status, 500);
  assert.equal(await fs.readFile(root + '/first.json', 'utf8'), 'Original');
  await fs.unlink(root + '/categories');
  assert.equal((await route.PUT(request('first', ''))).status, 200);
  assert.equal(JSON.parse(await fs.readFile(root + '/first.json', 'utf8')).title, 'Edited');
  assert.equal((await route.PUT(request('first', 'news'))).status, 200);
  await assert.rejects(fs.access(root + '/first.json'), { code: 'ENOENT' });
  assert.equal(JSON.parse(await fs.readFile(root + '/categories/news/first.json', 'utf8')).content, 'New copy');
  const source = root + '/categories/news/first.json';
  const rename = fs.rename;
  const move = t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (from === path.resolve(source)) {
      await fs.writeFile(source + '.update', 'Another editor');
      await rename(source + '.update', source);
    }
    return rename(from, to);
  });
  assert.equal((await route.PUT(request('moved', '', 'news'))).status, 409);
  move.mock.restore();
  assert.equal(await fs.readFile(source, 'utf8'), 'Another editor');
  assert.deepEqual(invalidate.mock.calls.map((call: { arguments: unknown[] }) => call.arguments), [
    ['/blog', 'layout'], ['/blog'], ['/blog', 'layout'], ['/blog'],
  ]);
});
