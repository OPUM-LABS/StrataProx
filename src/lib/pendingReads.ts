import type { ActivityItem } from './serviceTypes.ts';

interface Pending {
  project: string;
  /** What was known of it then: an earlier read of the same machine is not the one. */
  before: ReadonlySet<string>;
}
/** Reads that were started in this tab, by connection, with the project they are for. */
const pending = new Map<string, Pending>();
/** Pages that take in the reads they started; as long as one is open, nobody else does. */
let takers = 0;

export const startedRead = (
  server: string,
  project: string,
  known: readonly ActivityItem[] = [],
): void => void pending.set(server, { project, before: new Set(known.map((i) => i.id)) });

/** Whether it was started here for this project; true only once. */
export function takeRead(server: string, project: string): boolean {
  if (pending.get(server)?.project !== project) return false;
  return pending.delete(server);
}

/** Reads that have ended and that nobody has taken in, each once. */
export function endedReads(
  items: readonly ActivityItem[],
): { server: string; project: string; ok: boolean }[] {
  return [...pending].flatMap(([server, { project, before }]) => {
    const mine = items.filter((i) => i.kind === 'read' && i.server === server && !before.has(i.id));
    if (mine.length === 0 || mine.some((i) => i.end === undefined)) return [];
    pending.delete(server);
    return [{ server, project, ok: mine[0]!.state === 'done' }];
  });
}

export function takesReads(): () => void {
  takers++;
  return () => void takers--;
}
export const nobodyTakes = (): boolean => takers === 0;
