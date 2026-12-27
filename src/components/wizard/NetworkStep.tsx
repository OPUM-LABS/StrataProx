import { QuietContext } from '../ui/short.ts';
import { NamesSection } from './NamesSection.tsx';
import { NetworksSection } from './NetworksSection.tsx';
import { OobSection } from './OobSection.tsx';
import { PortsSection } from './PortsSection.tsx';
import { SwitchPortsSection } from './SwitchPortsSection.tsx';
import { VmNetworksSection } from './VmNetworksSection.tsx';

/** From the cables up: ports, where they are plugged in, the networks on them, VMs, names, maintenance. */
export function NetworkStep() {
  return (
    <QuietContext value={true}>
      <PortsSection />
      <SwitchPortsSection />
      <NetworksSection />
      <VmNetworksSection />
      <NamesSection />
      <OobSection />
    </QuietContext>
  );
}
