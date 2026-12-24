import { NamesSection } from './NamesSection.tsx';
import { NetworksSection } from './NetworksSection.tsx';
import { OobSection } from './OobSection.tsx';
import { PortsSection } from './PortsSection.tsx';
import { SwitchPortsSection } from './SwitchPortsSection.tsx';
import { VmNetworksSection } from './VmNetworksSection.tsx';

/** From what is plugged in to the networks on it, those of the VMs, names, and maintenance. */
export function NetworkStep() {
  return (
    <>
      <PortsSection />
      <NetworksSection />
      <SwitchPortsSection />
      <VmNetworksSection />
      <NamesSection />
      <OobSection />
    </>
  );
}
