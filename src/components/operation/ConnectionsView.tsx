// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { handDevices } from '../../engine/handDevices.ts';
import { useT } from '../../i18n/index.ts';
import { hasService } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { Devices } from '../security/Devices.tsx';
import { useAttacks } from '../security/useAttacks.ts';
import { useDeviceGuests } from '../security/useDeviceGuests.ts';
import { useSecurity } from '../security/useSecurity.ts';
import { ReadServers } from '../service/ReadServers.tsx';
import { Undecided } from '../service/Undecided.tsx';
import { useInto } from '../service/useInto.ts';
import { Banner } from '../ui/Banner.tsx';
import { OperationPage } from './OperationPage.tsx';

/** Everything StrataProx reads or keeps an eye on, in one place; also before there is a cluster. */
export function ConnectionsView() {
  const w = useT().service.reads;
  const into = useInto();
  return (
    <OperationPage title={w.connections} intro={w.connectionsText} always>
      {hasService ? (
        <>
          <Undecided />
          <ReadServers into={into} />
          <Machines />
        </>
      ) : (
        <Banner tone="info" title={w.onlyHosted}>
          {w.onlyHostedText}
        </Banner>
      )}
    </OperationPage>
  );
}

function Machines() {
  const devices = useProject((s) => s.devices);
  const byHand = useMemo(() => handDevices(devices), [devices]);
  const { attacks } = useAttacks(byHand);
  const guests = useDeviceGuests(useSecurity());
  return <Devices guests={guests} attacks={attacks} />;
}
