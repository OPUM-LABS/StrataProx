// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import { framedFindings } from '../../lib/fieldMarks.ts';
import { pointAtFindings, showFindings } from '../../lib/findingLines.ts';
import { FindingLines } from '../health/FindingLines.tsx';
import { useRisks } from '../health/useRisks.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';
import { LineBox } from '../ui/Lines.tsx';

interface Spot {
  field: string;
  top: number;
  left: number;
}
/** From the edge of a setting to its frame (index.css), and half of the sign. */
const FRAME = 7;
const HALF = 11;

/**
 * A sign at the corner of every framed setting. It says what the frame is about, and a click lights
 * up the warning in the list beside the page; where there is no room for the list, it opens it here.
 * The signs lie over the page: the frames are around parts of many kinds.
 */
export function FrameBadges({ root }: { root: RefObject<HTMLElement | null> }) {
  const t = useT();
  const { findings } = useEvaluation();
  const of = useMemo(() => framedFindings(findings), [findings]);
  const [spots, setSpots] = useState<Spot[]>([]);
  /** Shown here, as the list is not beside the page. */
  const [shown, setShown] = useState<string | null>(null);
  const { card, dialog } = useRisks();

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const base = el.getBoundingClientRect();
      const next = [...el.querySelectorAll<HTMLElement>('[data-finding][data-field]')].flatMap(
        (x): Spot[] => {
          const r = x.getBoundingClientRect();
          if (r.height === 0 || x.offsetParent === null || x.closest('[hidden], [inert]'))
            return [];
          return [
            {
              field: x.dataset.field!,
              top: Math.round(r.top - base.top - FRAME - HALF),
              left: Math.round(Math.min(r.right + FRAME, base.right - 2) - base.left - HALF),
            },
          ];
        },
      );
      setSpots((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    const soon = () => (frame ||= requestAnimationFrame(measure));
    soon();
    const sizes = new ResizeObserver(soon);
    sizes.observe(el);
    const nodes = new MutationObserver((list) => {
      // Not when only the signs themselves have changed.
      if (list.every((m) => (m.target as Element).closest('[data-frame-badges]'))) return;
      soon();
    });
    nodes.observe(el, {
      ...{ childList: true, subtree: true },
      attributeFilter: ['data-finding', 'data-field', 'hidden', 'inert', 'open', 'class'],
    });
    el.addEventListener('transitionend', soon);
    // A table that is moved sideways takes its frames along.
    el.addEventListener('scroll', soon, true);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      nodes.disconnect();
      el.removeEventListener('transitionend', soon);
      el.removeEventListener('scroll', soon, true);
    };
  }, [root]);

  // While the pointer or the keyboard is in a framed setting, its warning is marked in the list.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const over = (e: Event) => {
      const at = (e.target as Element).closest<HTMLElement>('[data-finding], [data-frame-badge]');
      const field = at?.dataset.frameBadge ?? at?.dataset.field;
      pointAtFindings(field ? (of.get(field) ?? []).map((f) => f.ruleId) : []);
    };
    const out = () => pointAtFindings([]);
    el.addEventListener('pointerover', over);
    el.addEventListener('focusin', over);
    el.addEventListener('pointerleave', out);
    return () => {
      el.removeEventListener('pointerover', over);
      el.removeEventListener('focusin', over);
      el.removeEventListener('pointerleave', out);
      out();
    };
  }, [root, of]);

  const open = shown === null ? undefined : of.get(shown);
  const worst = (list: Finding[]) => list.some((f) => f.severity === 'critical');
  return (
    <div data-frame-badges className="contents print:hidden">
      {spots.map((s, i) => {
        const list = of.get(s.field);
        if (!list) return null;
        const titles = list.map((f) => f.title);
        return (
          <button
            key={`${s.field} ${i}`}
            type="button"
            data-frame-badge={s.field}
            style={{ top: s.top, left: s.left }}
            title={titles.join('\n')}
            aria-label={t.health.showWarning(titles.join('; '))}
            // Several at once do not fit into the list: the second would slip out of sight.
            onClick={() =>
              (list.length === 1 && showFindings(list.map((f) => f.ruleId))) || setShown(s.field)
            }
            className={`absolute z-[5] flex h-[22px] min-w-[22px] cursor-pointer items-center justify-center gap-0.5 rounded-md px-1 text-xs font-semibold hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 ${
              worst(list) ? 'bg-red-600 text-white' : 'bg-amber-400 text-slate-950'
            }`}
          >
            <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
            {list.length > 1 && <span aria-hidden>{list.length}</span>}
          </button>
        );
      })}
      {open && (
        <FormWindow title={t.health.aboutSetting} onClose={() => setShown(null)}>
          {/* Whoever goes to the setting does not want this window in front of it. */}
          <div onClick={(e) => (e.target as Element).closest('[data-go]') && setShown(null)}>
            <LineBox>
              <FindingLines findings={open} dated startOpen {...card} />
            </LineBox>
          </div>
        </FormWindow>
      )}
      {dialog}
    </div>
  );
}
