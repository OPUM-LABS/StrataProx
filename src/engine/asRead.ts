import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/** Ticked or planned is not done: what the servers say weighs more, in every paper. Pure. */

/** The servers whose last read still let somebody in over SSH with a password. */
export const takesPasswords = (reads: Record<string, ServerFacts>): string[] =>
  Object.values(currentReads(reads))
    .filter((f) => f.setup?.sshPasswords === true)
    .map((f) => f.host);

/** The design, without what a read has shown not to be so: for sentences that say how it is. */
export function asRead(
  config: ProjectConfig,
  reads: Record<string, ServerFacts> | undefined,
): ProjectConfig {
  if (!config.security.sshKeysOnly || takesPasswords(reads ?? {}).length === 0) return config;
  return { ...config, security: { ...config.security, sshKeysOnly: false } };
}

export const POWER_TEST = 'validate.power';
export const RESTORE_TEST = 'validate.restore';

/** What is known of a clean stop when the power fails: only a test shows it. */
export function powerProof({
  testResults,
  checklistState,
}: Partial<Pick<ProjectData, 'testResults' | 'checklistState'>>): 'passed' | 'failed' | null {
  const said = testResults?.[POWER_TEST]?.result;
  if (checklistState?.[POWER_TEST] === true) return 'passed';
  return said && said !== 'skipped' ? said : null;
}
