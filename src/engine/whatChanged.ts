import { MESSAGES, type Messages } from '../i18n/messages.ts';
import { stable } from '../lib/mergeProjects.ts';
import type { ProjectData } from '../model/schema.ts';
import { deviceAreaOf, deviceChanges } from './changedDevices.ts';
import { SEARCH_FIELDS } from './searchFields.ts';

/**
 * What differs between two versions of a project, setting by setting, in the words of the page:
 * complete, as every value is looked at, not only those somebody thought of. Pure.
 */
export interface Changed {
  /** The setting, or the part of the project. */
  label: string;
  /** Field in the design, to go there. */
  field?: string;
  /** Values that can be said in a word; '' = more than that. */
  from: string;
  to: string;
}

type Path = (string | number)[];
const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Every value that differs, as deep as it goes; lists of another length are one. */
function leaves(a: unknown, b: unknown, path: Path, out: { path: Path; a: unknown; b: unknown }[]) {
  if (stable(a) === stable(b)) return;
  if (isObj(a) && isObj(b))
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
      leaves(a[k], b[k], [...path, k], out);
  else if (Array.isArray(a) && Array.isArray(b) && a.length === b.length)
    a.forEach((v, i) => leaves(v, b[i], [...path, i], out));
  else out.push({ path, a, b });
}

const QUIET = new Set(['made', 'updatedAt', 'createdAt']);

/** The setting a path in the design belongs to: the longest one that begins like it. */
export function settingAt(path: Path): { field: string; label: (t: Messages) => string } | null {
  for (let n = path.length; n > 1; n--) {
    const field = path.slice(0, n).join('.');
    const found = SEARCH_FIELDS.find((f) => f.field === field);
    if (found) return found;
  }
  return null;
}

/** How a value is said; '' = it is more than a word. */
export function valueText(v: unknown, t: Messages): string {
  if (typeof v === 'boolean') return v ? t.engine.report.yes : t.engine.report.no;
  if (typeof v === 'number') return t.common.num(String(v));
  // A short list of names or addresses, such as the time servers.
  const text = Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join(', ') : v;
  return typeof text === 'string' && text.length <= 60 ? text : '';
}

/** Part of an area with a name of its own: `network.switch`. */
const partOf = (path: Path): string => path.slice(0, 2).join('.');

/** What a path is called; `config` first for the design. */
export function pathLabel(path: Path, t: Messages): { label: string; field?: string } {
  const w = t.projects.whatChanged;
  const [part, ...rest] = path;
  if (part !== 'config')
    return { label: (w.parts as Record<string, string>)[String(part)] ?? w.other };
  const s = settingAt(rest);
  const names = w.areas as Record<string, string>;
  // The label of the field itself may only make sense beside the field.
  if (s) return { label: names[s.field] ?? s.label(t), field: s.field };
  return { label: names[partOf(rest)] ?? names[String(rest[0])] ?? w.other };
}

/** Read from the servers, not changed by anybody. */
const READ = new Set(['servers', 'backupServer', 'asRuns']);

/** What somebody changed, as the names of settings (`config.storage.primary`) and parts. */
export function changedKeys(before: ProjectData, after: ProjectData): string[] {
  const areas = MESSAGES.en.projects.whatChanged.areas;
  const all: { path: Path; a: unknown; b: unknown }[] = [];
  leaves(before, after, [], all);
  const keys = all
    .filter(({ path }) => !READ.has(String(path[0])) && !QUIET.has(String(path.at(-1))))
    .map(({ path: [part, ...rest] }) =>
      part === 'config'
        ? `config.${settingAt(rest)?.field ?? (partOf(rest) in areas ? partOf(rest) : String(rest[0]))}`
        : String(part),
    );
  return [...new Set(keys)];
}
/** What such a name is called. */
export const keyLabel = (key: string, t: Messages): string => pathLabel(key.split('.'), t).label;

/** `pbs+veeam` or `none` is how the file says it, no word for a person. */
const isCode = (v: unknown): boolean => typeof v === 'string' && /^[a-z]+(?:[-+_][a-z]+)*$/.test(v);

export function whatChanged(before: ProjectData, after: ProjectData, t: Messages): Changed[] {
  const all: { path: Path; a: unknown; b: unknown }[] = [];
  leaves(before, after, [], all);
  const out = new Map<string, Changed>();
  /** Areas that say it device by device, once each; false = nothing could be said there. */
  const areas = new Map<number, boolean>();
  for (const { path, a, b } of all) {
    if (QUIET.has(String(path.at(-1)))) continue;
    const area = path[0] === 'config' ? deviceAreaOf(path.slice(1)) : -1;
    if (area >= 0) {
      if (!areas.has(area)) {
        const rows = deviceChanges(area, before.config, after.config, t);
        areas.set(area, rows.length > 0);
        // Two devices can have one name: then the second line says the same setting again.
        for (const r of rows)
          out.set(out.has(r.label) ? `${area} ${out.size} ${r.label}` : r.label, r);
      }
      if (areas.get(area)) continue;
    }
    // Kept by the page itself when a running cluster is opened for the first time.
    if (path[0] === 'asRuns' && path.length === 1 && a === undefined) continue;
    // That somebody pressed “They are right” changes nothing in the design.
    if (path.slice(0, 3).join('.') === 'config.meta.confirmed') continue;
    const { label: plain, field } = pathLabel(path, t);
    // Which of the further storages, and in what a disk is counted.
    const of = path.slice(0, 3).join('.') === 'config.storage.extra' && typeof path[3] !== 'undefined' ? [after, before].map((p) => p.config.storage.extra[Number(path[3])]?.id).find(Boolean) : undefined; // prettier-ignore
    const label = of ? `${plain}: ${of}` : plain;
    const unit = path.at(-1) === 'sizeTb' ? ' TB' : '';
    // One side that cannot be said makes the other look like all of it.
    const say = [a, b].every(
      (v) => v === undefined || v === '' || (valueText(v, t) !== '' && !isCode(v)),
    );
    // A number that is kept as a yes or no: two switches, or one.
    const count = field === 'network.switch.redundantSwitches' ? (v: unknown) => (v ? '2' : '1') : null; // prettier-ignore
    const [from, to] = count
      ? [count(a), count(b)]
      : say
        ? ([a, b].map((v) => (typeof v === 'number' ? `${valueText(v, t)}${unit}` : valueText(v, t))) as [string, string]) // prettier-ignore
        : ['', ''];
    const known = out.get(label);
    // Several values of one setting: that it changed is enough.
    if (known) Object.assign(known, { from: '', to: '' });
    else out.set(label, { label, ...(field && { field }), from, to });
  }
  return [...out.values()];
}
