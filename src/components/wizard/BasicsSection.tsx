import { useT } from '../../i18n/index.ts';
import { isInUse } from '../../lib/inUse.ts';
import { keepPlace } from '../../lib/scroll.ts';
import { keptAs, SERVER_STATES, serverState } from '../../lib/serverState.ts';
import { isHomelab } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';

/** `Label: text`, one for each choice, for the pop-up beside a question. */
const Choices = ({ of }: { of: readonly { label: string; description: string }[] }) =>
  of.map((o) => (
    <span key={o.label} className="mt-1.5 block first:mt-0">
      <span className="font-medium">{o.label}:</span> {o.description}
    </span>
  ));

/**
 * What it is for, how far the servers are and which version they get. Nothing here leads to the
 * deployment plan: the installation needs what the design has not asked for yet.
 */
export function BasicsSection() {
  const t = useT();
  const { purpose: p, mode: m } = t.wizard;
  const b = t.serverList.basics;
  const config = useProject((s) => s.config);
  // Nobody asks how far the servers of a running cluster are.
  const there = useProject(isInUse);
  const updateMeta = useProject((s) => s.updateMeta);
  const updateInstall = useProject((s) => s.updateInstall);
  const state = serverState(config);
  return (
    <FormSection id="purpose" title={t.wizard.guide.titles.purpose}>
      <div className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
        <PanelRow>
          <Segmented
            field="meta.purpose"
            label={b.purpose}
            hint={
              <Choices
                of={[
                  { label: p.production, description: p.productionDescription },
                  { label: p.homelab, description: p.homelabDescription },
                ]}
              />
            }
            value={isHomelab(config) ? 'homelab' : 'production'}
            onChange={(purpose) => updateMeta({ purpose })}
            options={[
              { value: 'production', label: p.production },
              { value: 'homelab', label: p.homelab },
            ]}
          />
          <Segmented
            field="meta.pveVersion"
            label={t.app.topBar.pveVersion}
            value={String(config.meta.pveVersion) as '9' | '8'}
            options={[
              { value: '9', label: '9' },
              { value: '8', label: '8' },
            ]}
            onChange={(v) => updateMeta({ pveVersion: Number(v) as 8 | 9 })}
          />
        </PanelRow>
        {!there && (
          <PanelRow cols={1}>
            <Segmented
              field="meta.mode"
              label={b.state}
              hint={<Choices of={SERVER_STATES.map((id) => m.states[id])} />}
              value={state}
              onChange={(next) =>
                // What is still open stands above, and changes with the answer.
                keepPlace('[data-section="purpose"]', () => {
                  const { meta, install } = keptAs(next);
                  updateMeta(meta);
                  updateInstall(install);
                })
              }
              options={SERVER_STATES.map((id) => ({ value: id, label: m.states[id].label }))}
            />
            {state === 'bare' && (
              <p className="text-[13px] text-slate-600 dark:text-slate-400">{m.readInstead}</p>
            )}
          </PanelRow>
        )}
      </div>
    </FormSection>
  );
}
