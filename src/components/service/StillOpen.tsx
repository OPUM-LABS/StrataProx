// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { canDeploy } from '../../lib/service.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { useDeployment } from './useDeployment.ts';
import { useSettingUp } from './useSettingUp.ts';

const ToServers = () => (
  <Button
    className="mt-2"
    icon={<ArrowRight className="h-4 w-4" aria-hidden />}
    onClick={() => openPage({ view: 'output', tab: 'node' })}
  >
    {useT().service.deploy.stillOpen.go}
  </Button>
);

/** On the pages of a running cluster, while StrataProx is setting it up. */
export function BeingSetUp() {
  const t = useT().service.deploy.stillOpen;
  if (useSettingUp() !== true) return null;
  return (
    <Banner tone="info" title={t.title}>
      <p>{t.text}</p>
      <ToServers />
    </Banner>
  );
}

/** Beside the steps that replace a server: the deployment that is still open does most of them. */
export function DeploymentReplaces({ host }: { host: string }) {
  const t = useT().service.deploy.stillOpen;
  const { state } = useDeployment(canDeploy);
  if (!state?.servers.some((s) => s.hostname === host)) return null;
  return (
    <Banner tone="info" title={t.replace(host)}>
      <p>{t.replaceText(host)}</p>
      <ToServers />
    </Banner>
  );
}
