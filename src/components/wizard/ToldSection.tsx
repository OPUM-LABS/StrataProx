// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import {
  canAddTarget,
  channelsOf,
  mailMode,
  targetsOf,
  withNewTarget,
  withoutTarget,
  withTarget,
  type NotifyChannel,
  type Target,
} from '../../engine/notifications.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { zodParser } from '../../lib/parsers.ts';
import { hasService } from '../../lib/service.ts';
import { MAX_MAILTO, NotificationsSchema, type Told } from '../../model/schema.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { More } from '../ui/Info.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { ListRow } from './ListRow.tsx';
import { StepHint } from './StepHint.tsx';

const warn = 'text-[13px] font-medium text-amber-800 dark:text-amber-300';
const card = 'rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900';

const parseMailServer = zodParser(NotificationsSchema.shape.smtpServer.unwrap(), (s: string) =>
  s.trim(),
);
// Proxmox VE adds its own path.
const parseGotify = zodParser(NotificationsSchema.shape.gotifyUrl.unwrap(), (s: string) =>
  s.trim().replace(/\/+$/, ''),
);
const parseMailto = zodParser(
  NotificationsSchema.shape.mailtoMore.unwrap().max(MAX_MAILTO),
  (s: string) => [...new Set(s.split(/[\s,;]+/).filter(Boolean))],
);
const TOLD: readonly Told[] = ['both', 'failures', 'updates'];

/** Who hears about failures and updates, one row for each target. */
export function ToldSection() {
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.changeAdmin);
  /** undefined = nobody has opened or closed one yet: then the one that lacks its address is open. */
  const [chosen, setOpen] = useState<string | null | undefined>(undefined);
  const t = useT();
  const a = t.admin.told;
  const running = config.meta.running === true;
  // The mails stand together.
  const kinds = channelsOf(config);
  const targets = targetsOf(config).toSorted(
    (x, y) => kinds.indexOf(x.kind) - kinds.indexOf(y.kind),
  );
  const open = chosen === undefined ? (targets.find((x) => x.kind === 'smtp' && x.to.length === 0)?.name ?? null) : chosen; // prettier-ignore
  const edit = (f: (n: typeof config.notifications) => typeof config.notifications) =>
    change((c) => ({ ...c, notifications: f(c.notifications) }));
  // The place to fill in, for the one that lacks it.
  const mailAt = (targets.find((x) => x.kind === 'smtp' && x.to.length === 0) ?? targets.find((x) => x.kind === 'smtp'))?.name; // prettier-ignore
  return (
    <FormSection id="alerts" title={t.wizard.guide.titles.alerts}>
      <div className={card} data-field="notifications.channel">
        {targets.length === 0 ? (
          <p className="px-4 py-3 text-sm">
            <span className="font-medium">{a.none}</span> {a.noneText}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {targets.map((x) => (
              <ListRow
                key={x.name}
                of={`${a.kinds[x.kind]} ${x.to.join(', ')}`.trim()}
                open={open === x.name}
                onOpen={() => setOpen(open === x.name ? null : x.name)}
                onRemove={() => {
                  edit((n) => withoutTarget(n, x.name));
                  setOpen(null);
                }}
                editor={
                  <TargetEditor
                    target={x}
                    asked={x.name === mailAt}
                    onChange={(patch) => {
                      // It stays open once it has what it lacked.
                      setOpen(x.name);
                      edit((n) => withTarget(n, x.name, patch));
                    }}
                  />
                }
              >
                <span className="min-w-20 font-medium">{a.kinds[x.kind]}</span>
                <span className="min-w-52 flex-1 font-mono text-[13px] break-all">
                  {x.name === mailAt && open !== x.name ? (
                    <span data-field="notifications.mailto">
                      <Address target={x} />
                    </span>
                  ) : (
                    <Address target={x} />
                  )}
                </span>
                <span className="text-[13px]">{a.told[x.told]}</span>
              </ListRow>
            ))}
          </ul>
        )}
        {targets.some((x) => x.kind === 'smtp') && <MailServer />}
        <div className="flex flex-col gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <AddTarget
            onPick={(kind) => {
              const before = new Set(targets.map((x) => x.name));
              edit((n) => withNewTarget(n, kind));
              const now = targetsOf(projectStore.getState().config);
              setOpen(now.find((x) => !before.has(x.name))?.name ?? null);
            }}
          />
          {targets.length > 0 && !targets.some((x) => x.told !== 'updates') && (
            <p className={warn}>{a.noFailures}</p>
          )}
          {targets.length > 0 && !running && (
            <StepHint field="notifications.channel" step="alerts.target" text={a.secrets} />
          )}
          {hasService && (
            <p className="text-[13px] text-slate-600 dark:text-slate-400">
              {t.service.mail.here}{' '}
              <a
                href={toHash({ view: 'access' })}
                className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
              >
                {t.service.mail.hereGo}
              </a>
            </p>
          )}
        </div>
      </div>
    </FormSection>
  );
}

function Address({ target: x }: { target: Target }) {
  const url = useProject((s) => s.config.notifications.gotifyUrl);
  const a = useT().admin.told;
  const text = x.kind === 'smtp' ? x.to.join(', ') : x.kind === 'gotify' ? url : '';
  if (text) return text;
  return x.kind === 'webhook' ? (
    <span className="font-sans text-slate-600 dark:text-slate-400">{a.webhook}</span>
  ) : (
    <span className={`font-sans ${warn}`}>{a.missing}</span>
  );
}

function TargetEditor({
  target: x,
  asked,
  onChange,
}: {
  target: Target;
  /** A link to who gets the messages leads here. */
  asked: boolean;
  onChange: (patch: Partial<Pick<Target, 'to' | 'told'>>) => void;
}) {
  const url = useProject((s) => s.config.notifications.gotifyUrl);
  const running = useProject((s) => s.config.meta.running === true);
  const update = useProject((s) => s.updateNotifications);
  const domain = useProject((s) => s.config.network.addressing.domain);
  const t = useT();
  const a = t.admin.told;
  const b = t.wizard.backup;
  return (
    <PanelRow cols={1}>
      {x.kind === 'smtp' && (
        <Field
          label={b.alertMailto}
          hint={a.toHint}
          {...(asked && { field: 'notifications.mailto' })}
        >
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={x.to}
              parse={parseMailto}
              format={(v) => v.join(', ')}
              onCommit={(to) => onChange({ to })}
              placeholder={`admins@${domain}`}
              mono
            />
          )}
        </Field>
      )}
      {x.kind === 'gotify' && (
        <Field
          label={b.gotifyUrl}
          hint={running ? b.gotifyUrlRunning : b.gotifyUrlHint}
          field="notifications.gotifyUrl"
        >
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={url}
              parse={parseGotify}
              onCommit={(gotifyUrl) => update({ gotifyUrl })}
              placeholder={`https://gotify.${domain}`}
              mono
            />
          )}
        </Field>
      )}
      {x.kind === 'webhook' && <p className="text-[13px]">{b.webhookNote}</p>}
      <Segmented
        field="notifications.updates"
        label={a.hears}
        hint={a.hearsHint}
        value={x.told}
        onChange={(told) => onChange({ told })}
        options={TOLD.map((value) => ({ value, label: a.told[value] }))}
      />
    </PanelRow>
  );
}

/** The one server that all mails go over. */
function MailServer() {
  const n = useProject((s) => s.config.notifications);
  const update = useProject((s) => s.updateNotifications);
  const domain = useProject((s) => s.config.network.addressing.domain);
  const t = useT();
  const a = t.admin.told;
  return (
    <div className="border-t border-slate-200 dark:border-slate-800">
      <PanelRow>
        <Field
          label={t.wizard.backup.alertServer}
          hint={a.serverHint}
          field="notifications.smtpServer"
        >
          {(id, hint) => (
            <ValidatedInput
              id={id}
              describedBy={hint}
              value={n.smtpServer}
              parse={parseMailServer}
              onCommit={(smtpServer) => update({ smtpServer })}
              placeholder={`mail.${domain}`}
              mono
            />
          )}
        </Field>
        <Segmented
          label={a.mode}
          hint={a.modeHint}
          value={mailMode(n)}
          onChange={(smtpMode) => update({ smtpMode })}
          options={(['starttls', 'tls', 'insecure'] as const).map((value) => ({
            value,
            label: a.modes[value],
          }))}
        />
      </PanelRow>
    </div>
  );
}

function AddTarget({ onPick }: { onPick: (kind: NotifyChannel) => void }) {
  const n = useProject((s) => s.config.notifications);
  const running = useProject((s) => s.config.meta.running === true);
  const [asked, setAsked] = useState(false);
  const t = useT();
  const a = t.admin.told;
  if (!asked)
    return (
      <span className="flex items-center gap-2">
        <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setAsked(true)}>
          {a.add}
        </Button>
        <More>
          {a.why}
          {n.channel !== 'none' && running && ` ${t.wizard.backup.channelTest}`}
        </More>
      </span>
    );
  return (
    <div className="flex flex-col items-start gap-2">
      <Segmented<NotifyChannel>
        label={a.addQuestion}
        variant="cards"
        columns={3}
        value={null}
        onChange={(kind) => {
          onPick(kind);
          setAsked(false);
        }}
        options={(['smtp', 'gotify', 'webhook'] as const).map((value) => ({
          value,
          label: a.kinds[value],
          description: t.wizard.backup.channels[value].description,
          disabled: !canAddTarget(n, value),
        }))}
      />
      <Button
        variant="ghost"
        icon={<X className="h-4 w-4" aria-hidden />}
        onClick={() => setAsked(false)}
      >
        {t.admin.cancel}
      </Button>
    </div>
  );
}
