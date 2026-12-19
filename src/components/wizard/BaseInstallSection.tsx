import { useMemo } from 'react';
import { prepareIsoCommands, renderAnswerFile } from '../../engine/answerFile.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { INSTALL_KEYBOARDS, InstallSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const S = InstallSchema.shape;
const parseCountry = zodParser(S.country);
const parseTimezone = zodParser(S.timezone);
const parseMail = zodParser(S.mailto);

/** “Is Proxmox VE installed?” and, if not, the installation per server (PLAN.md v1.4 item 3). */
export function BaseInstallSection() {
  const t = useT();
  const s = t.wizard.install;
  const locale = useLocale();
  const config = useProject((st) => st.config);
  const update = useProject((st) => st.updateInstall);
  const plan = useNetworkPlan();
  const nodes = useMemo(() => allNodes(config), [config]);
  const files = useMemo(
    () => nodes.map((n) => renderAnswerFile(config, n.index, plan, locale)),
    [nodes, config, plan, locale],
  );
  const i = config.install;
  const a = config.network.addressing;
  const boot = t.engine.inventory.bootDisks[config.storage.bootDisk];

  return (
    <>
      <FormSection
        id="install-done"
        title={t.wizard.guide.titles.install}
        question={s.question}
        field="install.done"
      >
        <Segmented
          field="install.done"
          label={s.question}
          hideLabel
          value={i.done ? 'yes' : 'no'}
          onChange={(v) => update({ done: v === 'yes' })}
          options={[
            { value: 'yes', label: s.yes },
            { value: 'no', label: s.no },
          ]}
        />
      </FormSection>

      {!i.done && (
        <FormSection id="install-plan" title={s.title} description={s.description}>
          {/* Focusable so the table can be scrolled with the keyboard on narrow screens. */}
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={s.tableCaption}>
            <table className="w-full min-w-[560px] text-sm">
              <caption className="sr-only">{s.tableCaption}</caption>
              <thead>
                <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                  <th className="py-1 pr-3 font-medium">{s.colServer}</th>
                  <th className="py-1 pr-3 font-medium">{s.colAddress}</th>
                  <th className="py-1 pr-3 font-medium">{s.colGateway}</th>
                  <th className="py-1 pr-3 font-medium">{s.colDns}</th>
                  <th className="py-1 font-medium">{s.colBoot}</th>
                </tr>
              </thead>
              <tbody className="font-mono text-xs">
                {files.map((f) => (
                  <tr key={f.node}>
                    <td className="py-1 pr-3">{f.fqdn}</td>
                    <td className="py-1 pr-3">{f.cidr ?? '—'}</td>
                    <td className="py-1 pr-3">{a.gateway}</td>
                    <td className="py-1 pr-3">{a.dnsServer}</td>
                    <td className="py-1 font-sans">{boot}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{s.tableNote}</p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={s.keyboard} field="install.keyboard">
              {(id) => (
                <select
                  id={id}
                  value={i.keyboard}
                  onChange={(e) =>
                    update({ keyboard: e.target.value as (typeof INSTALL_KEYBOARDS)[number] })
                  }
                  className="max-w-40 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {INSTALL_KEYBOARDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={s.country} hint={s.countryHint} field="install.country">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={i.country}
                  parse={parseCountry}
                  onCommit={(country) => update({ country })}
                  className="max-w-24"
                  mono
                />
              )}
            </Field>
            <Field label={s.timezone} hint={s.timezoneHint} field="install.timezone">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={i.timezone}
                  parse={parseTimezone}
                  onCommit={(timezone) => update({ timezone })}
                  mono
                />
              )}
            </Field>
            <Field label={s.mailto} hint={s.mailtoHint(`root@${a.domain}`)} field="install.mailto">
              {(id, hint) => (
                <ValidatedInput
                  id={id}
                  describedBy={hint}
                  value={i.mailto}
                  parse={parseMail}
                  onCommit={(mailto) => update({ mailto })}
                  placeholder={`root@${a.domain}`}
                  mono
                />
              )}
            </Field>
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{s.autoTitle}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">{s.autoIntro}</p>
            {files.map((f) => (
              <CodeBlock
                key={f.node}
                foldable
                title={f.filename}
                code={f.text}
                filename={f.filename}
              />
            ))}
            <p className="text-sm text-slate-600 dark:text-slate-400">{s.isoIntro}</p>
            <Commands text={prepareIsoCommands(files, config.meta.pveVersion)} />
            <p className="text-xs text-slate-600 dark:text-slate-400">{s.manual}</p>
          </div>
        </FormSection>
      )}
    </>
  );
}
