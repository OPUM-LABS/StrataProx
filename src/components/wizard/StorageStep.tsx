import { QuietContext } from '../ui/short.ts';
import { DisksSection } from './DisksSection.tsx';
import { SsdWearSection } from './SsdWearSection.tsx';
import { StoragesSection } from './StoragesSection.tsx';
import { ZfsCacheSection } from './ZfsCacheSection.tsx';

/** What storages there are, as Proxmox VE lists them, and the disks in the servers below them. */
export function StorageStep() {
  return (
    <QuietContext value={true}>
      <StoragesSection />
      <DisksSection />
      <ZfsCacheSection />
      <SsdWearSection />
    </QuietContext>
  );
}
