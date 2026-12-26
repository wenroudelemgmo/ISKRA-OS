import { useLayoutEffect, useRef, type ComponentProps } from 'react';

// Alternate animation names on each committed change, without measuring layout.
export function Reading({ value, reserve = 0, inverse, ...props }: ComponentProps<'span'> & {
  value: number; reserve?: number; inverse?: boolean;
}) {
  const node = useRef<HTMLSpanElement>(null);
  const previous = useRef({ value, reserve });
  useLayoutEffect(() => {
    const el = node.current;
    // Attendance takes priority. With capacity unchanged, track the available reserve.
    const delta = value - previous.current.value || reserve - previous.current.reserve;
    if (!el || !delta) return;
    el.dataset.trend = (delta > 0) !== !!inverse ? 'gain' : 'loss';
    el.dataset.pulse = el.dataset.pulse === 'a' ? 'b' : 'a';
    previous.current = { value, reserve };
  }, [value, reserve, inverse]);
  return <span className="v" {...props} ref={node} />;
}

// Delegate existing title attributes, including nested financial explanations.
// An empty title suppresses native inheritance while the custom hint is visible.
export function DesktopTooltip() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = ref.current!;
    const root = tip.parentElement!;
    let owner: HTMLElement | null = null;
    let x = 0, y = 0;
    function hide() {
      observer.disconnect();
      if (owner?.getAttribute('title') === '') owner.title = tip.textContent ?? '';
      owner = null;
      tip.hidden = true;
    }
    function position() {
      const { width, height } = tip.getBoundingClientRect();
      const fit = (p: number, size: number, limit: number) =>
        Math.max(8, Math.min(limit - size - 8, p + 14 + size <= limit - 8 ? p + 14 : p - size - 12));
      tip.style.left = fit(x, width, innerWidth) + 'px';
      tip.style.top = fit(y, height, innerHeight) + 'px';
    }
    function show() {
      if (!owner?.title) return hide();
      tip.textContent = owner.title;
      owner.title = '';
      tip.hidden = false;
      position();
      observer.observe(owner, { attributes: true, attributeFilter: ['title'] });
    }
    const observer = new MutationObserver(() => { observer.disconnect(); show(); });
    function enter(e: Event) {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const next = target.closest<HTMLElement>('[title]');
      if (next === owner) return;
      hide();
      if (!next?.title) return;
      owner = next;
      if (e instanceof MouseEvent) {
        x = e.clientX; y = e.clientY;
      } else {
        const rect = target.getBoundingClientRect();
        x = rect.left; y = rect.bottom;
      }
      show();
    }
    function dismiss() {
      // Keep the empty title until the pointer actually leaves the trigger.
      tip.hidden = true;
    }
    function leave(e: Event) {
      const next = (e as MouseEvent).relatedTarget;
      if (!(next instanceof Node) || !owner?.contains(next)) hide();
    }
    const events = { pointerover: enter, focusin: enter, pointerout: leave, focusout: hide,
      pointerdown: dismiss, keydown: dismiss, scroll: dismiss };
    for (const [name, fn] of Object.entries(events)) root.addEventListener(name, fn, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      for (const [name, fn] of Object.entries(events)) root.removeEventListener(name, fn, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);
  return <div ref={ref} className="os-tooltip" role="tooltip" hidden />;
}
