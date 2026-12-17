import type { WizardStep } from '../../lib/hashNav.ts';
import type { Derived } from '../../model/derive.ts';
import type { Messages } from '../../i18n/messages.ts';
import type { ProjectConfig } from '../../model/schema.ts';

export type Severity = 'critical' | 'warning' | 'info';

export type RuleCategory =
  | 'quorum'
  | 'network'
  | 'corosync'
  | 'storage'
  | 'ceph'
  | 'mesh'
  | 'spof'
  | 'backup'
  | 'operations';

/** Health-check texts of the active language (src/i18n/<lang>/rules). */
export type RuleTexts = Messages['rules'];

export interface RuleContext {
  config: ProjectConfig;
  d: Derived;
  /** Texts for the findings, in the language being evaluated. */
  t: RuleTexts;
}

/** What a rule reports when it fires. */
export interface RuleHit {
  severity: Severity;
  title: string;
  /** One or two sentences: what is wrong and why it matters, in Proxmox terms. */
  detail: string;
  /**
   * The input values that caused this hit. They form the fingerprint of a risk acceptance:
   * if any of them changes, the acceptance no longer applies and the finding reappears.
   */
  inputs: Record<string, string | number | boolean>;
  /** Optional override of the rule's default field to jump to. */
  field?: string;
}

export interface Rule {
  /** Stable id, `category.short-name`. Used as the key for risk acceptances — never rename. */
  id: string;
  category: RuleCategory;
  /** Wizard step and `data-field` that resolve the finding. */
  step: WizardStep;
  field?: string;
  docs?: string;
  /**
   * `false` for findings describing something that cannot work at all (as opposed to a
   * risky but possible design); those can only be fixed, never accepted. Default `true`.
   */
  overridable?: boolean;
  evaluate: (ctx: RuleContext) => RuleHit | null;
}

/** A rule that ran and reported nothing, with its label in the evaluated language. */
export interface PassedCheck {
  id: string;
  category: RuleCategory;
  label: string;
}

export interface Finding {
  ruleId: string;
  category: RuleCategory;
  severity: Severity;
  title: string;
  detail: string;
  step: WizardStep;
  field?: string;
  docs?: string;
  overridable: boolean;
  fingerprint: string;
  /** `accepted` = the user accepted this exact risk; `open` otherwise. */
  status: 'open' | 'accepted';
  acceptance?: { reason: string; acceptedAt: string };
  /** True when an earlier acceptance exists but no longer matches the current inputs. */
  acceptanceVoided: boolean;
}

/** Proxmox documentation links used by the rules. */
export const DOCS = {
  cluster: 'https://pve.proxmox.com/pve-docs/chapter-pvecm.html',
  ha: 'https://pve.proxmox.com/pve-docs/chapter-ha-manager.html',
  ceph: 'https://pve.proxmox.com/pve-docs/chapter-pveceph.html',
  replication: 'https://pve.proxmox.com/pve-docs/chapter-pvesr.html',
  storage: 'https://pve.proxmox.com/pve-docs/chapter-pvesm.html',
  network: 'https://pve.proxmox.com/pve-docs/chapter-sysadmin.html#sysadmin_network_configuration',
  repos: 'https://pve.proxmox.com/pve-docs/chapter-sysadmin.html#sysadmin_package_repositories',
  zfs: 'https://pve.proxmox.com/pve-docs/chapter-sysadmin.html#chapter_zfs',
  sdn: 'https://pve.proxmox.com/pve-docs/chapter-pvesdn.html',
  fullMesh: 'https://pve.proxmox.com/wiki/Full_Mesh_Network_for_Ceph_Server',
  multipath: 'https://pve.proxmox.com/wiki/ISCSI_Multipath',
  passthrough: 'https://pve.proxmox.com/pve-docs/chapter-qm.html#qm_pci_passthrough',
  nested: 'https://pve.proxmox.com/wiki/Nested_Virtualization',
  pbs: 'https://pbs.proxmox.com/docs/',
  backup: 'https://pve.proxmox.com/pve-docs/chapter-vzdump.html',
} as const;
