// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { HandDrift } from '../output/HandDrift.tsx';
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useT } from '../../i18n/index.ts';
import { useDeployMode } from '../../lib/deployMode.ts';
import { lookFirst, mismatches, setUpOtherwise, type RunOtherwise } from '../../lib/designDrift.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { canDeploy } from '../../lib/service.ts';
import { runStep, ServiceFailure } from '../../lib/serviceApi.ts';
import type { Deployment } from '../../lib/serviceTypes.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { serializeProject } from '../../model/projectFile.ts';
import { pickProjectData, projectStore, useProject } from '../../store/projectStore.ts';
import { serviceProjects } from '../../store/serviceProjects.ts';
import { useDeployment, type DeploymentLink } from '../service/useDeployment.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** Above the design: what a change means for the deployment that is open for it. */
export function DeploymentDrift() {
  const { activeId } = useLibraryIndex();
  const running = useProject((s) => s.config.meta.running);
  const mode = useDeployMode();
  if (running) return null;
  if (!canDeploy || mode !== 'app') return <HandDrift />;
  return <OfProject key={activeId} />;
}

function OfProject() {
  const { state, act } = useDeployment(true);
  return state ? <Drift deployment={state} act={act} /> : <HandDrift />;
}

const projectNow = () => serializeProject(pickProjectData(projectStore.getState()));
const toDeployment = (...selectors: string[]) =>
  goToElement(toHash({ view: 'output', tab: 'node' }), selectors);
const section = (id: string) => `[data-section="${id}"]`;

/** Shown in the design, and where the servers are set up. */
export function Drift({
  deployment,
  act,
}: {
  deployment: Deployment;
  /** Fetches the deployment again after something was done with it. */
  act: DeploymentLink['act'];
}) {
  const T = useT();
  const t = T.wizard.guide.drift;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const wrong = useMemo(() => mismatches(config, deployment), [config, deployment]);
  const [again, setAgain] = useState<RunOtherwise[]>([]);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    void setUpOtherwise(config, deployment).then(
      (hosts) => !gone && setAgain(hosts),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [config, deployment]);
  // Its scripts would refuse; it can be ended there.
  if (wrong.length > 0)
    return (
      <Banner tone="error" title={t.wrongTitle}>
        <ul className="list-disc pl-4">
          {wrong.map((m) => (
            <li key={`${m.kind} ${m.was}`}>
              {m.kind === 'address'
                ? t.address(m.host ?? '', m.was, m.now || t.none)
                : t[m.kind](m.was || t.none, m.now || t.none)}
            </li>
          ))}
        </ul>
        <p className="mt-1">{t.wrongText}</p>
        <Button className="mt-2" onClick={() => toDeployment(section('deploy-end'))}>
          {t.toEnd}
        </Button>
      </Banner>
    );
  const first = again[0];
  if (!first) return null;
  // It changes nothing, so StrataProx does it itself; what comes out stands at the server.
  const look = async () => {
    setError(null);
    setStarting(true);
    try {
      await serviceProjects()?.pass();
      const now = lookFirst(again);
      for (const s of now) await runStep(s.index, s.step, projectNow(), locale, false);
      await act(async () => undefined);
      toDeployment(`[data-guide="host ${now[0]!.hostname}"]`);
    } catch (e) {
      setError(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
    } finally {
      setStarting(false);
    }
  };
  return (
    <Banner
      tone="info"
      title={t.againTitle(again.map((s) => t.script[s.step](s.hostname)).join(', '))}
    >
      <p>{t.againText}</p>
      {again.some((s) => s.step === 'cluster') && <p>{t.leaves}</p>}
      {error && (
        <p role="alert" className="mt-1 font-medium">
          {error}
        </p>
      )}
      {deployment.open ? (
        <Button className="mt-2" busy={starting} disabled={starting} onClick={() => void look()}>
          {t.look}
        </Button>
      ) : (
        <Button className="mt-2" onClick={() => toDeployment(section('deploy-locked'))}>
          {T.service.deploy.locked.go}
        </Button>
      )}
    </Banner>
  );
}
