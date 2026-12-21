import { BookOpen, LocateFixed } from 'lucide-react';
import { useMemo } from 'react';
import { renderAnswerFile } from '../../engine/answerFile.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { browserRegion } from '../../lib/browserRegion.ts';
import { chosenPath, installChoice, type InstallPath } from '../../lib/deployGuide.ts';
import { zodParser } from '../../lib/parsers.ts';
import { INSTALL_KEYBOARDS, InstallSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const S = InstallSchema.shape;
const parseCountry = zodParser(S.country);
const parseTimezone = zodParser(S.timezone);
const parseMail = zodParser(S.mailto);

const DOCS = {
  tool: 'https://pve.proxmox.com/wiki/Automated_Installation#Assistant_Tool',
  media: 'https://pve.proxmox.com/wiki/Prepare_Installation_Media#Instructions_for_Windows',
};

/** How Proxmox VE gets installed and the installer's values; the steps below follow from it. */
export function InstallCard({
  onBuild,
  level = 2,
}: {
  /** From the app: goes to where StrataProx builds the ISO. */
  onBuild?: () => void;
  level?: 2 | 3;
}) {
  const t = useT();
  const s = t.output.install;
  const locale = useLocale();
  const config = useProject((st) => st.config);
  const update = useProject((st) => st.updateInstall);
  const plan = useNetworkPlan();
  const files = useMemo(
    () => allNodes(config).map((n) => renderAnswerFile(config, n.index, plan, locale)),
    [config, plan, locale],
  );
  const region = useMemo(() => browserRegion(), []);
  const g = t.service.deploy.guide.path;
  const i = config.install;
  const path = chosenPath(i, config.meta.mode);
  const a = config.network.addressing;
  const boot = t.engine.inventory.bootDisks[config.storage.bootDisk];
  const differs =
    region &&
    (region.keyboard !== i.keyboard ||
      region.country !== i.country ||
      region.timezone !== i.timezone);

  return (
    <FormSection
      id="plan-install"
      title={s.title}
      level={level}
      aside={
        <>
          {(i.method === 'auto' && !onBuild
            ? (['tool', 'media'] as const)
            : (['media'] as const)
          ).map((d) => (
            <a
              key={d}
              href={DOCS[d]}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-accent-700 hover:underline dark:text-accent-400"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden />
              {d === 'tool' ? s.toolDocs : s.mediaDocs}
            </a>
          ))}
        </>
      }
    >
      <div>
        {onBuild ? (
          // The same question as in the deployment: answered in one place, it is in the other.
          <Segmented<InstallPath | ''>
            field="install.method"
            label={g.label}
            variant="cards"
            value={path ?? ''}
            onChange={(v) => v && update(installChoice(v))}
            options={[
              { value: 'iso', label: g.iso, description: g.isoText },
              { value: 'have', label: g.have, description: g.haveText },
            ]}
          />
        ) : (
          <>
            <Segmented
              field="install.method"
              label={s.question}
              value={i.method}
              onChange={(method) => update({ method, chosen: true })}
              options={[
                { value: 'manual', label: s.method.manual.label },
                { value: 'auto', label: s.method.auto.label },
              ]}
            />
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              {s.method[i.method].description}
            </p>
          </>
        )}
        {onBuild && path === 'iso' && (
          <Button className="mt-3" variant="primary" onClick={onBuild}>
            {s.service.open}
          </Button>
        )}
      </div>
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

      <div className="flex flex-col items-start gap-2">
        {differs && (
          <Button icon={<LocateFixed className="h-4 w-4" />} onClick={() => update(region)}>
            {s.fromBrowser(`${region.keyboard} · ${region.country} · ${region.timezone}`)}
          </Button>
        )}
        <p className="text-xs text-slate-600 dark:text-slate-400">{s.regionNote}</p>
      </div>
    </FormSection>
  );
}
