import { useT } from '../../i18n/index.ts';
import { QuietContext } from '../ui/short.ts';
import { AddressesSection } from './AddressesSection.tsx';
import { NetworksSection } from './NetworksSection.tsx';
import { PageBlock } from './PageBlock.tsx';
import { PortsSection } from './PortsSection.tsx';
import { SwitchPortsSection } from './SwitchPortsSection.tsx';

/**
 * In the order somebody stages it: first the plan on paper, then the switches, as a server is
 * plugged into networks that are there, then the servers.
 */
export function NetworkStep() {
  const b = useT().wizard.network.blocks;
  return (
    <QuietContext value={true}>
      <PageBlock n={1} {...b.plan}>
        <NetworksSection />
        <AddressesSection />
      </PageBlock>
      <PageBlock n={2} {...b.switches}>
        <SwitchPortsSection />
      </PageBlock>
      <PageBlock n={3} {...b.servers}>
        <PortsSection />
      </PageBlock>
    </QuietContext>
  );
}
