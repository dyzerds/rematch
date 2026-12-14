/** Minimal element builder for the app's DOM screens. */

type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

/**
 * h('button', { class: 'btn', onclick: fn, 'aria-label': 'Pause' }, 'Pause')
 * Keys starting with "on" become event listeners; `class` sets className;
 * true booleans set empty attributes, false/null/undefined are skipped.
 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value as EventListener);
    else if (key === 'value' && 'value' in el) (el as HTMLInputElement).value = String(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'number' ? String(c) : c);
  return el;
}

/** Focusable elements inside `scope`, in DOM order, visible and enabled. */
export function focusables(scope: ParentNode): HTMLElement[] {
  const sel = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  return [...scope.querySelectorAll<HTMLElement>(sel)].filter(
    (el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0 && !el.closest('[inert]'),
  );
}
