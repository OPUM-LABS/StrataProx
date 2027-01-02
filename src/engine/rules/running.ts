// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Advice for building something new, with nothing to do on a cluster that runs already. These
 * are all recommendations. Texts that differ there are in `rules.running` of the languages.
 */
export const ONLY_WHEN_BUILDING: ReadonlySet<string> = new Set([
  'ceph.hardware',
  'network.sdn',
  'mesh.corosync',
  'storage.shared-lvm',
  'backup.veeam',
  'operations.gpu-iommu',
]);
