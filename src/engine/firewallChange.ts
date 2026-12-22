/** The sections of a cluster.fw with their lines, without comments of their own and blank lines. */
function sections(code: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let lines: string[] = [];
  for (const raw of code.split('\n')) {
    const line = raw.trim();
    const head = /^\[[^\]]+\]/.exec(line)?.[0];
    if (head) out.set(head, (lines = out.get(head) ?? []));
    else if (line && !line.startsWith('#')) lines.push(line);
  }
  return out;
}

/**
 * What differs between two firewall files, by section, as `+ line` and `- line`; '' = nothing.
 * For a cluster that runs: its own file may hold more than StrataProx knows, so the plan must
 * never replace it as a whole. Pure.
 */
export function firewallChanges(before: string, after: string): string {
  const was = sections(before);
  const is = sections(after);
  return [...new Set([...was.keys(), ...is.keys()])]
    .flatMap((head) => {
      const old = was.get(head) ?? [];
      const now = is.get(head) ?? [];
      const lines = [
        ...old.filter((l) => !now.includes(l)).map((l) => `- ${l}`),
        ...now.filter((l) => !old.includes(l)).map((l) => `+ ${l}`),
      ];
      return lines.length ? [[head, ...lines].join('\n')] : [];
    })
    .join('\n\n');
}
