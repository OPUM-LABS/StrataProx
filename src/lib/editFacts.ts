import { networkMoves } from '../engine/changedDevices.ts';
import { changePicture } from '../engine/changePicture.ts';
import { whatChanged } from '../engine/whatChanged.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';

export interface EditFact {
  group: string;
  label: string;
  from: string | null;
  to: string | null;
}

/** What differs between two designs, the most telling first: for the question and for a name. Pure. */
export function editFacts(
  before: ProjectConfig,
  after: ProjectConfig,
  t: Messages,
  locale: Locale,
  servers?: Record<string, ServerFacts>,
): EditFact[] {
  // Which network goes where says more than how many VLANs there are.
  const moves = networkMoves(before, after, t).map((c, i) => ({
    ...{ group: `net ${i}`, label: c.label, from: c.from || null, to: c.to || null },
  }));
  const known = [
    ...moves,
    ...changePicture(before, after, [], {}, locale, undefined, servers).facts,
  ];
  if (known.length > 0) return known;
  // What does not show in the numbers of the cluster: the settings themselves.
  const as = (config: ProjectConfig) => ({ config }) as ProjectData;
  return whatChanged(as(before), as(after), t).map((c, i) => ({
    ...{ group: String(i), label: c.label, from: c.from || null, to: c.to || null },
  }));
}

const MAX = 80;
/** A change nobody has named: the first thing it does, and how many more. */
export function nameOfEdits(facts: readonly EditFact[], t: Messages): string {
  const [first] = facts;
  if (!first) return t.projects.change.editsName;
  const more = facts.length > 1 ? `, ${t.projects.whatChanged.more(facts.length - 1)}` : '';
  const full = first.to ? `${first.label}: ${first.to}` : first.label;
  // Rather the setting alone than half of its value.
  const said = full.length > 60 ? first.label : full;
  return said.slice(0, MAX - more.length) + more;
}
