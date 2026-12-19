const n = (c: number) => `${c} guest${c === 1 ? '' : 's'}`;

/** The backup jobs of an imported cluster, in words (PLAN.md v1.35). */
export const backupJobs = {
  all: 'All guests',
  allBut: (list: string) => `All guests except ${list}`,
  some: (count: number, list: string) => `${n(count)}: ${list}`,
  pool: (pool: string) => `The guests in pool ${pool}`,
  onNode: (what: string, node: string) => `${what}, only on ${node}`,
  keepAll: 'All',
  keepElsewhere: 'As the storage or the backup server says',
  keep: {
    last: (c: number) => `${c} latest`,
    daily: (c: number) => `${c} daily`,
    weekly: (c: number) => `${c} weekly`,
    monthly: (c: number) => `${c} monthly`,
    yearly: (c: number) => `${c} yearly`,
  },
  defaultStorage: 'Default storage',
};
