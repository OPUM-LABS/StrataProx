// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
