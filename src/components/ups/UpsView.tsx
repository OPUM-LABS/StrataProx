// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { AlertTriangle, ArrowLeft, BookOpen, CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import { needsPlanScript } from '../../engine/power.ts';
import {
  checkCommands,
  repairCommands,
  suggestedChoice,
  TROUBLES_OF,
  UPS_DEVICES,
  upsBlocks,
  upsServers,
  validUpsName,
  watchCommand,
  type UpsBlock,
  type UpsChoice,
} from '../../engine/upsGuide.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { useProject } from '../../store/projectStore.ts';
import { goToField } from '../../lib/focusField.ts';
import { PlanSteps } from '../output/PlanSteps.tsx';
import { Button } from '../ui/Button.tsx';
import { Commands } from '../ui/Commands.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const MANUAL = 'https://networkupstools.org/docs/user-manual.chunked/index.html';
const ipv4 = z.ipv4();
const muted = 'text-sm text-slate-600 dark:text-slate-400';

function Warning({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** With HA or Ceph: the step of the plan for this cluster, with its script and files. */
function ByPlan() {
  const t = useT().ups;
  const plan = useDeploymentPlan();
  const step = [...plan.prepare, ...plan.perNode.flat(), ...plan.cluster].find(
    (s) => s.id === 'power.ups',
  );
  return (
    <FormSection id="ups-setup" title={t.setup.title} description={t.byPlan.text}>
      {step ? (
        <PlanSteps steps={[step]} level={3} />
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm">{t.byPlan.choose}</p>
          <Button variant="primary" onClick={() => goToField('rooms', 'power.ups')}>
            {t.byPlan.go}
          </Button>
        </div>
      )}
    </FormSection>
  );
}

/** Sets up and repairs a UPS on running servers (PLAN.md v1.47). The choices are not stored. */
export function UpsView({ onBack }: { onBack: () => void }) {
  const t = useT().ups;
  const { common } = useT();
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const facts = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const servers = useMemo(() => upsServers(config, plan, facts), [config, plan, facts]);
  const suggested = useMemo(
    () => suggestedChoice(config, servers, Object.values(facts)),
    [config, servers, facts],
  );
  const [own, setOwn] = useState<Partial<UpsChoice>>({});
  const choice: UpsChoice = { ...suggested, ...own };
  const set = (patch: Partial<UpsChoice>) => setOwn((o) => ({ ...o, ...patch }));
  const usb = choice.connection === 'usb';
  /** With HA or Ceph the cluster is told first: only the files of the plan do that. */
  const byPlan = needsPlanScript(config);
  const device = choice.connection === 'device';
  // A power station has no network card.
  const effective: UpsChoice = usb ? choice : { ...choice, kind: 'ups' };
  const blocks = upsBlocks(effective, servers, locale);
  const repairs = repairCommands(effective, servers, locale);
  const powered = servers.filter(
    (s) => choice.on.includes(s.host) || (usb && s.host === choice.at),
  );
  const noIp = usb && powered.length > 1 ? powered.filter((s) => !s.ip).map((s) => s.host) : [];
  const read = servers.some((s) => s.works !== null);

  const parseName = (text: string): ParseResult<string> =>
    validUpsName(text.trim())
      ? { ok: true, value: text.trim() }
      : { ok: false, error: t.choose.nameError };
  const parseAddress = (text: string): ParseResult<string> =>
    text.trim() === '' || ipv4.safeParse(text.trim()).success
      ? { ok: true, value: text.trim() }
      : { ok: false, error: t.choose.addressError };

  const others = powered.filter((s) => s.host !== choice.at).map((s) => s.host);
  const texts: Record<UpsBlock['id'], { title: string; before: string; after: string[] }> = {
    setup: { title: t.setup.setup(choice.at), before: t.setup.setupText, after: [] },
    others: {
      title: t.setup.others,
      before: t.setup.othersText(others.join(', ')),
      after: [t.setup.othersResult(others.length + 1), t.setup.othersFirewall, t.setup.powerBack],
    },
    network: {
      title: t.setup.network,
      before: t.setup.networkText,
      after: [t.setup.powerBack],
    },
    device: { title: t.setup.device, before: t.setup.deviceText, after: [t.setup.deviceBack] },
  };
  const where = usb ? t.trouble.onServer(choice.at) : t.trouble.onEach;

  return (
    <div className="flex w-full flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-60 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className={`mt-1 ${muted}`}>{t.intro}</p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={MANUAL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm text-accent-700 hover:underline dark:text-accent-400"
          >
            <BookOpen className="h-4 w-4" aria-hidden />
            {t.manual}
          </a>
          <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
            {common.backTo(common.steps.rooms.title)}
          </Button>
        </div>
      </header>

      {byPlan ? (
        <ByPlan />
      ) : (
        <>
          <FormSection
            id="ups-choose"
            title={t.choose.title}
            description={read ? t.choose.read : t.choose.planned}
          >
            <Segmented
              label={t.choose.connection}
              variant="cards"
              columns={3}
              value={choice.connection}
              onChange={(connection) =>
                // The name is the one of the device, or the suggestion again.
                set({
                  connection,
                  name: connection === 'device' ? UPS_DEVICES[choice.device]?.name : suggested.name,
                })
              }
              options={[
                { value: 'usb', label: t.choose.usb, description: t.choose.usbText },
                { value: 'network', label: t.choose.network, description: t.choose.networkText },
                { value: 'device', label: t.choose.device, description: t.choose.deviceText },
              ]}
            />
            <p className={muted}>{t.choose.alternatives}</p>
            {device && (
              <>
                <Segmented
                  label={t.choose.which}
                  value={choice.device}
                  onChange={(d) => set({ device: d, name: UPS_DEVICES[d]?.name ?? 'ups1' })}
                  options={(['synology', 'qnap', 'other'] as const).map((value) => ({
                    value,
                    label: t.choose.devices[value],
                  }))}
                />
                <p className={muted}>
                  <InlineCode text={t.choose.deviceHelp[choice.device]} />
                </p>
                {choice.device !== 'other' && <p className={muted}>{t.choose.deviceStorage}</p>}
              </>
            )}
            {usb && (
              <Segmented
                label={t.choose.kind}
                variant="cards"
                value={choice.kind}
                onChange={(kind) => set({ kind })}
                options={[
                  { value: 'ups', label: t.choose.ups, description: t.choose.upsText },
                  { value: 'station', label: t.choose.station, description: t.choose.stationText },
                ]}
              />
            )}
            {effective.kind === 'station' && <p className={muted}>{t.choose.stationNote}</p>}
            {usb && servers.length > 1 && (
              <Segmented
                label={t.choose.at}
                value={choice.at}
                onChange={(at) => set({ at })}
                options={servers.map((s) => ({ value: s.host, label: s.host }))}
                mono
              />
            )}
            {servers.length > 1 && (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
                  {t.choose.on}
                </legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {servers.map((s) => {
                    const must = usb && s.host === choice.at;
                    return (
                      <label key={s.host} className="flex items-center gap-2 font-mono text-sm">
                        <input
                          type="checkbox"
                          className="accent-accent-500"
                          checked={must || choice.on.includes(s.host)}
                          disabled={must}
                          onChange={(e) =>
                            set({
                              on: servers
                                .map((x) => x.host)
                                .filter((h) =>
                                  h === s.host ? e.target.checked : choice.on.includes(h),
                                ),
                            })
                          }
                        />
                        {s.host}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.choose.name} hint={t.choose.nameHint}>
                {(id, hint) => (
                  <ValidatedInput
                    id={id}
                    describedBy={hint}
                    value={choice.name}
                    parse={parseName}
                    onCommit={(name) => set({ name })}
                    mono
                  />
                )}
              </Field>
              {!usb && (
                <Field label={device ? t.choose.deviceAddress : t.choose.address}>
                  {(id, hint) => (
                    <ValidatedInput
                      id={id}
                      describedBy={hint}
                      value={choice.address}
                      parse={parseAddress}
                      onCommit={(address) => set({ address })}
                      mono
                    />
                  )}
                </Field>
              )}
            </div>
          </FormSection>

          <FormSection id="ups-setup" title={t.setup.title} description={t.setup.safe}>
            {!usb && !choice.address && (
              <Warning text={device ? t.choose.noDevice : t.choose.noAddress} />
            )}
            {noIp.length > 0 && <Warning text={t.choose.noIp(noIp.join(', '))} />}
            {(usb || choice.address ? blocks : []).map((b, i) => (
              <section key={b.id} className="flex flex-col gap-1.5">
                <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold">
                  {blocks.length > 1 && `${i + 1}. `}
                  {texts[b.id].title}
                  {b.done && (
                    <span className="inline-flex items-center gap-1 rounded-xs bg-emerald-500/12 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      {t.setup.done}
                    </span>
                  )}
                </h3>
                <p className={muted}>
                  <InlineCode text={texts[b.id].before} />
                </p>
                <details open={!b.done} className="group">
                  <summary className="cursor-pointer text-sm font-medium">
                    {b.on.length > 1 ? t.setup.runOnEach : t.setup.runOn}{' '}
                    <span className="font-mono" translate="no">
                      {b.on.join(', ')}
                    </span>
                  </summary>
                  <Commands text={b.code} />
                </details>
                {texts[b.id].after.map((text) => (
                  <p key={text} className={muted}>
                    <InlineCode text={text} />
                  </p>
                ))}
              </section>
            ))}
          </FormSection>
        </>
      )}

      <FormSection id="ups-trouble" title={t.trouble.title} description={t.trouble.check}>
        <div>
          <p className="text-sm font-medium">
            {t.trouble.run} {where}
          </p>
          <Commands text={checkCommands(choice)} />
        </div>
        <div className="divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {TROUBLES_OF[choice.connection].map((k) => {
            const item = t.trouble.items[k];
            return (
              <details key={k} data-trouble={k} className="py-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  {item.title}
                  <span className="mt-0.5 block pl-4 font-normal text-slate-600 dark:text-slate-400">
                    <InlineCode text={item.sign} />
                  </span>
                </summary>
                <div className="pt-2 pl-4">
                  <p className="text-sm">
                    <InlineCode text={item.text} />
                  </p>
                  {repairs[k] && (
                    <>
                      <p className="mt-2 text-sm font-medium">
                        {t.trouble.run} {k === 'apcupsd' ? t.trouble.onAffected : where}
                      </p>
                      <Commands text={repairs[k]} />
                    </>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      </FormSection>

      <FormSection id="ups-test" title={t.test.title}>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {t.test.steps.map((s) => (
            <li key={s}>
              <InlineCode text={s} />
            </li>
          ))}
        </ol>
        <Commands text={watchCommand(choice)} />
        <p className="text-sm">
          <InlineCode text={t.test.low} />
        </p>
        <p className={muted}>{t.test.limits}</p>
      </FormSection>
    </div>
  );
}
