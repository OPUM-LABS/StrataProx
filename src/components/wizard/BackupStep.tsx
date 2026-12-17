import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';

export function BackupStep() {
  const backup = useProject((s) => s.config.backup);
  const update = useProject((s) => s.updateBackup);
  const updateFeatures = useProject((s) => s.updateFeatures);
  const usesPbs = backup.solution === 'pbs' || backup.solution === 'pbs+veeam';

  return (
    <>
      <FormSection title="Backup">
        <Segmented
          field="backup.solution"
          label="Backup solution"
          variant="cards"
          columns={2}
          value={backup.solution}
          onChange={(solution) => update({ solution })}
          options={[
            {
              value: 'pbs',
              label: 'Proxmox Backup Server',
              description:
                'Native, incremental, deduplicated backups with live-restore and file-level restore.',
            },
            {
              value: 'veeam',
              label: 'Veeam Backup & Replication',
              description:
                'Veeam B&R 12.2+ with the Proxmox VE plug-in; worker VMs run on the cluster.',
            },
            {
              value: 'pbs+veeam',
              label: 'PBS + Veeam',
              description:
                'PBS for fast operational restores, Veeam for existing enterprise backup policies.',
            },
            {
              value: 'none',
              label: 'No backup planned',
              description: 'Not recommended for anything but throw-away labs.',
            },
          ]}
        />

        {usesPbs && (
          <Segmented
            field="backup.pbsPlacement"
            label="PBS placement"
            variant="cards"
            columns={3}
            value={backup.pbsPlacement}
            onChange={(pbsPlacement) => update({ pbsPlacement })}
            options={[
              {
                value: 'dedicated',
                label: 'Dedicated server',
                description: 'Separate physical host — survives a cluster outage.',
              },
              {
                value: 'vm',
                label: 'VM in this cluster',
                description: 'Cheap, but lost together with the cluster.',
              },
              {
                value: 'remote',
                label: 'Remote / offsite',
                description: 'Different site or hosted PBS.',
              },
            ]}
          />
        )}

        {backup.solution !== 'none' && (
          <Toggle
            field="backup.offsiteCopy"
            label="Offsite copy (3-2-1 rule)"
            description={
              usesPbs
                ? 'A second PBS (or tape/S3 target) at another location, fed by PBS sync jobs.'
                : 'Backup copy job to a second location or cloud repository.'
            }
            checked={backup.offsiteCopy}
            onChange={(offsiteCopy) => update({ offsiteCopy })}
          />
        )}
      </FormSection>

      <FormSection title="Package repository">
        <Segmented
          field="backup.repository"
          label="Proxmox VE repository"
          variant="cards"
          value={backup.repository}
          onChange={(repository) => update({ repository })}
          options={[
            {
              value: 'enterprise',
              label: 'Enterprise (subscription)',
              description:
                'Most thoroughly tested updates and access to support. Recommended for production.',
            },
            {
              value: 'no-subscription',
              label: 'No-subscription',
              description:
                'Free, publicly available updates; tested less extensively. Fine for labs and homelabs.',
            },
          ]}
        />
      </FormSection>

      <FormSection title="Optional workloads & features">
        <Toggle
          field="backup.features.gpuPassthrough"
          label="GPU / PCIe passthrough"
          description="Needs VT-d/AMD-Vi, clean IOMMU groups and vfio. Guests with passthrough cannot live-migrate."
          checked={backup.features.gpuPassthrough}
          onChange={(gpuPassthrough) => updateFeatures({ gpuPassthrough })}
        />
        <Toggle
          field="backup.features.nestedVirt"
          label="Nested virtualization"
          description="Run hypervisors inside VMs (labs, CI). Requires CPU type host, which limits live migration to identical CPUs."
          checked={backup.features.nestedVirt}
          onChange={(nestedVirt) => updateFeatures({ nestedVirt })}
        />
        <Toggle
          field="backup.features.vlanAwareBridges"
          label="VLAN-aware VM bridges"
          description="One bridge carries many VLANs; set the VLAN tag per VM NIC instead of one bridge per VLAN."
          checked={backup.features.vlanAwareBridges}
          onChange={(vlanAwareBridges) => updateFeatures({ vlanAwareBridges })}
        />
      </FormSection>
    </>
  );
}
