import { useEffect, useMemo, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { useDeployMode } from '../../lib/deployMode.ts';
import { mismatches, setUpOtherwise } from '../../lib/designDrift.ts';
import { toHash } from '../../lib/hashNav.ts';
import { canDeploy } from '../../lib/service.ts';
import type { Deployment } from '../../lib/serviceTypes.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { useDeployment } from '../service/useDeployment.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** Above the design: what a change means for the deployment that is open for it. */
export function DeploymentDrift() {
  const { activeId } = useLibraryIndex();
  const running = useProject((s) => s.config.meta.running);
  const mode = useDeployMode();
  if (!canDeploy || running || mode !== 'app') return null;
  return <OfProject key={activeId} />;
}

function OfProject() {
  const { state } = useDeployment(true);
  return state ? <Drift deployment={state} /> : null;
}

/** Shown in the design, and where the servers are set up. */
export function Drift({ deployment }: { deployment: Deployment }) {
  const t = useT().wizard.guide.drift;
  const config = useProject((s) => s.config);
  const wrong = useMemo(() => mismatches(config, deployment), [config, deployment]);
  const [again, setAgain] = useState<string[]>([]);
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
  const go = (
    <Button
      className="mt-2"
      onClick={() => {
        window.location.hash = toHash({ view: 'output', tab: 'node' });
        window.scrollTo({ top: 0 });
      }}
    >
      {t.go}
    </Button>
  );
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
        {go}
      </Banner>
    );
  if (again.length > 0)
    return (
      <Banner tone="warning" title={t.againTitle(again.join(', '))}>
        <p>{t.againText}</p>
        {go}
      </Banner>
    );
  return null;
}
