// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { underWay } from '../../lib/deployGuide.ts';
import { goToField } from '../../lib/focusField.ts';
import { dhcpState, releaseMachine, ServiceFailure, stopDhcp } from '../../lib/serviceApi.ts';
import type { Deployment, DhcpState } from '../../lib/serviceTypes.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import type { Install } from './useInstallState.ts';

/** Why there is no step for the installation, and where that was answered. */
export function AlreadyInstalled() {
  const t = useT();
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span>{t.service.deploy.already.text}</span>
      <button
        type="button"
        onClick={() => goToField('servers', 'meta.mode')}
        className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
      >
        {t.output.view.mode.change}
      </button>
    </p>
  );
}

/**
 * What an installation from the ISO left behind when the answer became “installed already”: a
 * machine still assigned would erase its disks when it boots the ISO, and a DHCP server would go
 * on unseen.
 */
export function InstallLeftovers({
  deployment,
  install,
}: {
  deployment: Deployment;
  install: Install;
}) {
  const t = useT().service.deploy;
  const failures = useT().service.failures;
  const [dhcp, setDhcp] = useState<DhcpState['running']>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const look = useCallback(() => dhcpState().then((s) => setDhcp(s.running)), []);
  useEffect(() => {
    // Without an answer there is nothing to say: the rest of the page tells what is wrong.
    void look().catch(() => undefined);
  }, [look]);
  const machines = underWay(install.state?.machines ?? []);
  const problem = error ?? install.error;
  if (machines.length === 0 && !dhcp?.mine && !problem) return null;
  const name = (index: number) =>
    deployment.servers.find((s) => s.index === index)?.hostname ?? String(index);
  const run = async (work: () => Promise<unknown>) => {
    setError(null);
    setWorking(true);
    try {
      await work();
    } catch (e) {
      setError(failures[e instanceof ServiceFailure ? e.code : 'offline']);
    }
    setWorking(false);
  };
  return (
    <>
      {problem && (
        <Banner
          tone="error"
          title={problem}
          onDismiss={() => {
            setError(null);
            install.dismiss();
          }}
        />
      )}
      {(machines.length > 0 || dhcp?.mine) && (
        <Banner tone="warning" title={t.already.leftTitle}>
          <ul className="flex flex-col gap-2">
            {machines.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3">
                <span>
                  {(m.answeredAt ? t.already.installing : t.already.assigned)(
                    name(m.assigned!.server),
                  )}
                </span>
                {!m.answeredAt && (
                  <Button
                    disabled={working}
                    onClick={() => void run(() => install.act(() => releaseMachine(m.id)))}
                  >
                    {t.auto.release}
                  </Button>
                )}
              </li>
            ))}
            {dhcp?.mine && (
              <li className="flex flex-wrap items-center gap-3">
                <span>{t.auto.dhcp.running(dhcp.card, dhcp.from, dhcp.to)}</span>
                <Button disabled={working} onClick={() => void run(() => stopDhcp().then(look))}>
                  {t.auto.dhcp.stop}
                </Button>
              </li>
            )}
          </ul>
        </Banner>
      )}
    </>
  );
}
