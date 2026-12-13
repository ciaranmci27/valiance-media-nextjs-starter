import { revalidatePath } from 'next/cache';

export function revalidateBlog() {
  // Articles live under /blog, but the index is in a separate (pages) layout.
  revalidatePath('/blog', 'layout');
  revalidatePath('/blog');
}
