/** Hash routes, so GitHub Pages serves every screen from index.html. */

export type Route =
  | { name: 'menu' }
  | { name: 'play'; id: string }
  | { name: 'settings' }
  | { name: 'controls'; id: string | null }
  | { name: 'input' };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [head, arg] = parts;
  if (head === 'play' && arg) return { name: 'play', id: arg };
  if (head === 'settings') return { name: 'settings' };
  if (head === 'controls') return { name: 'controls', id: arg ?? null };
  if (head === 'input') return { name: 'input' };
  return { name: 'menu' };
}
