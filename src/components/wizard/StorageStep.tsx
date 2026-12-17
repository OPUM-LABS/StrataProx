import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { Callout } from './Callout.tsx';
import { CephCapacitySection } from './CephCapacitySection.tsx';

export function StorageStep() {
  const storage = useProject((s) => s.config.storage);
  const isCluster = useProject((s) => s.config.cluster.deployment === 'cluster');
  const nodeCount = useProject((s) => s.config.cluster.nodeCount);
  const pveVersion = useProject((s) => s.config.meta.pveVersion);
  const update = useProject((s) => s.updateStorage);
  const isMesh = isCluster && storage.storageTopology === 'full-mesh';

  return (
    <>
      <FormSection title="Primary VM storage">
        <Segmented
          field="storage.primary"
          label="Where do VM disks live?"
          variant="cards"
          value={storage.primary}
          onChange={(primary) => update({ primary })}
          options={[
            {
              value: 'zfs-replication',
              label: 'Local ZFS + Replication',
              description:
                'Each node has its own ZFS pool; pvesr replicates guests asynchronously (≥ 1 min interval). Failover may lose recent writes.',
            },
            {
              value: 'ceph',
              label: 'Ceph (hyper-converged)',
              description:
                'Distributed storage on the cluster nodes themselves. Needs ≥ 3 nodes, fast networking and HBA/IT-mode disks.',
            },
            {
              value: 'shared-block',
              label: 'Shared block storage (SAN)',
              description: 'iSCSI or Fibre Channel LUNs with multipath, shared LVM on top.',
            },
            {
              value: 'shared-file',
              label: 'Shared file storage (NAS)',
              description:
                'NFS or SMB/CIFS export used by all nodes. Simple, but the NAS must itself be highly available.',
            },
          ]}
        />

        {storage.primary === 'shared-block' && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Segmented
              label="SAN protocol"
              value={storage.sharedBlockProtocol}
              onChange={(sharedBlockProtocol) => update({ sharedBlockProtocol })}
              options={[
                { value: 'iscsi', label: 'iSCSI' },
                { value: 'fc', label: 'Fibre Channel' },
              ]}
            />
            <Field
              field="storage.multipathPaths"
              label="Paths to the SAN (multipath)"
              hint="Independent paths via separate NICs/HBAs and switches/fabrics."
            >
              {(id, hint) => (
                <NumberStepper
                  id={id}
                  describedBy={hint}
                  value={storage.multipathPaths}
                  min={1}
                  max={8}
                  onChange={(multipathPaths) => update({ multipathPaths })}
                />
              )}
            </Field>
          </div>
        )}

        {storage.primary === 'shared-file' && (
          <Segmented
            label="File protocol"
            value={storage.sharedFileProtocol}
            onChange={(sharedFileProtocol) => update({ sharedFileProtocol })}
            options={[
              { value: 'nfs', label: 'NFS' },
              { value: 'smb', label: 'SMB / CIFS' },
            ]}
          />
        )}
      </FormSection>

      {storage.primary === 'ceph' && <CephCapacitySection />}

      <FormSection title="Boot / OS disks">
        <Segmented
          field="storage.bootDisk"
          label="Proxmox VE system disk"
          variant="cards"
          value={storage.bootDisk}
          onChange={(bootDisk) => update({ bootDisk })}
          options={[
            {
              value: 'zfs-mirror',
              label: 'ZFS RAID1 mirror',
              description: 'Two disks, selectable in the installer. Survives a disk failure.',
              badge: 'Recommended',
            },
            {
              value: 'single',
              label: 'Single disk',
              description: 'ext4/xfs or ZFS on one disk. A disk failure takes the node down.',
            },
          ]}
        />
      </FormSection>

      <FormSection title="Storage network">
        <Toggle
          field="storage.dedicatedStorageNetwork"
          label="Dedicated storage network available"
          description="Separate NICs (and ideally switches) only for storage replication/Ceph/iSCSI/NFS traffic."
          checked={storage.dedicatedStorageNetwork}
          onChange={(dedicatedStorageNetwork) => update({ dedicatedStorageNetwork })}
        />

        {isCluster && (
          <Segmented
            field="storage.storageTopology"
            label="Storage network topology"
            variant="cards"
            value={storage.storageTopology}
            onChange={(storageTopology) => update({ storageTopology })}
            options={[
              {
                value: 'switched',
                label: 'Switched',
                description: 'Every node connects to storage switches. Scales to any node count.',
              },
              {
                value: 'full-mesh',
                label: 'Full mesh (direct-attached)',
                description: `Nodes cabled directly to each other, no storage switch. Each node needs ${nodeCount - 1} mesh port${nodeCount - 1 === 1 ? '' : 's'}. Typical for 3-node Ceph.`,
              },
            ]}
          />
        )}

        {isMesh && (
          <>
            <Segmented
              field="storage.meshMode"
              label="Mesh routing method"
              variant="cards"
              value={storage.meshMode}
              onChange={(meshMode) => update({ meshMode })}
              options={[
                {
                  value: 'frr-openfabric',
                  label: 'FRR OpenFabric',
                  badge: 'Recommended',
                  description:
                    'Routed mesh with fabricd. Traffic reroutes via the third node if a cable fails.',
                },
                {
                  value: 'frr-ospf',
                  label: 'FRR OSPF',
                  description:
                    'Same resilience using OSPF (ospfd) — familiar to network engineers.',
                },
                {
                  value: 'routed-simple',
                  label: 'Routed (simple)',
                  description: 'Static /32 routes per peer. No failover when a cable breaks.',
                },
                {
                  value: 'broadcast-bond',
                  label: 'Broadcast bond',
                  description:
                    'bond-mode broadcast across mesh ports. Simple, but duplicates every packet.',
                },
              ]}
              columns={2}
            />
            <Callout>
              {pveVersion === 9 ? (
                <>
                  Proxmox VE 9 can manage OpenFabric/OSPF meshes natively as an{' '}
                  <strong>SDN Fabric</strong> (Datacenter → SDN → Fabrics); the plan will include
                  both GUI steps and the equivalent FRR config.
                </>
              ) : (
                <>
                  On Proxmox VE 8 the mesh is configured manually: install <code>frr</code>, enable
                  the daemon in <code>/etc/frr/daemons</code> and deploy a per-node{' '}
                  <code>/etc/frr/frr.conf</code> (generated in the plan).
                </>
              )}{' '}
              Keep Corosync off the mesh-only links.
            </Callout>
          </>
        )}
      </FormSection>
    </>
  );
}
