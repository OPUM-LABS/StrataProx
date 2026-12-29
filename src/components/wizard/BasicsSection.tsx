import { useT } from '../../i18n/index.ts';
import { isInUse } from '../../lib/inUse.ts';
import { readsBare } from '../../lib/service.ts';
import { keepPlace } from '../../lib/scroll.ts';
import { allInstalled, keptAs, SERVER_STATES, serverState } from '../../lib/serverState.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { VmIdRangeSchema, type VmIdRange } from '../../model/schema.ts';
import { isHomelab } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

/** `2000-2999`; empty = as Proxmox VE does it. */
const parseVmIds = (text: string): ParseResult<VmIdRange | null> => {
  if (!text.trim()) return { ok: true, value: null };
  const m = /^\s*(\d{1,9})\s*[-–]\s*(\d{1,9})\s*$/.exec(text);
  const r = VmIdRangeSchema.safeParse(m && { from: Number(m[1]), to: Number(m[2]) });
  return r.success
    ? { ok: true, value: r.data }
    : { ok: false, error: 'Two numbers from 100 on, such as 2000-2999' };
};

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
  const installed = useProject((s) => allInstalled(s.config, s.servers));
  const state = installed ? 'installed' : serverState(config);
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
        <PanelRow cols={1}>
          <VmIds />
        </PanelRow>
        {!there && (
          <PanelRow cols={1}>
            <Segmented
              field="meta.mode"
              label={b.state}
              hint={
                <Choices
                  of={SERVER_STATES.map((id) =>
                    id === 'bare' && readsBare
                      ? { ...m.states[id], description: m.bareRead }
                      : m.states[id],
                  )}
                />
              }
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
          </PanelRow>
        )}
      </div>
    </FormSection>
  );
}

/** The numbers of the VMs of this cluster, `2000-2999`, so that no other one has them. */
function VmIds() {
  const vmIds = useProject((s) => s.config.cluster.vmIds);
  const change = useProject((s) => s.changeHardware);
  const b = useT().serverList.basics;
  return (
    <Field label={b.vmIds} hint={b.vmIdsHint} field="cluster.vmIds">
      {(id, hint) => (
        <ValidatedInput
          id={id}
          describedBy={hint}
          value={vmIds ?? null}
          format={(v) => (v ? `${v.from}-${v.to}` : '')}
          parse={parseVmIds}
          onCommit={(next) =>
            change((c) => {
              const cluster = { ...c.cluster };
              delete cluster.vmIds;
              return { ...c, cluster: next ? { ...cluster, vmIds: next } : cluster };
            })
          }
          placeholder={b.vmIdsExample}
          className="max-w-56"
          mono
        />
      )}
    </Field>
  );
}
