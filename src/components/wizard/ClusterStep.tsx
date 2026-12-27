import { QuietContext } from '../ui/short.ts';
import { HardwareSection } from './HardwareSection.tsx';
import { LicensingSection } from './LicensingSection.tsx';
import { LoadSection } from './LoadSection.tsx';

/** The hardware first, then what runs on it, and the licences for both. */
export function ClusterStep() {
  return (
    <QuietContext value={true}>
      <HardwareSection />
      <LoadSection />
      <LicensingSection />
    </QuietContext>
  );
}
