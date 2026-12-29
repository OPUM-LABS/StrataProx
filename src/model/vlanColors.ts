import type { ProjectConfig } from './schema.ts';

/** The colours the user gave to VLANs, by number; `native` = untagged without a number. Pure. */

export const vlanKey = (vlan: number | 'native' | null): string =>
  vlan === null ? 'native' : String(vlan);

/** null = the usual one again. */
export function withVlanColor(c: ProjectConfig, key: string, color: string | null): ProjectConfig {
  const vlanColors = { ...c.network.vlanColors };
  if (color === null) delete vlanColors[key];
  else vlanColors[key] = color.toLowerCase();
  const network = { ...c.network, vlanColors };
  if (Object.keys(vlanColors).length === 0) Reflect.deleteProperty(network, 'vlanColors');
  return { ...c, network };
}

/** A network that gets another number keeps its colour, unless that number has one. */
export function withColorKept(
  c: ProjectConfig,
  from: number | null | undefined,
  to: number | null | undefined,
): ProjectConfig {
  const colors = c.network.vlanColors;
  if (!colors || from === to || from === undefined || to === undefined) return c;
  const [was, is] = [vlanKey(from), vlanKey(to)];
  if (!colors[was] || colors[is]) return c;
  return withVlanColor(withVlanColor(c, is, colors[was]), was, null);
}
