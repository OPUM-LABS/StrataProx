// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { AssumedMark } from '../ui/AssumedMark.tsx';
import { Circle, CircleAlert, CircleCheck, CircleMinus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { isPrivateDomain } from '../../engine/hardening.ts';
import { useT } from '../../i18n/index.ts';
import { zodParser } from '../../lib/parsers.ts';
import { hasCeph } from '../../model/extraStorage.ts';
import { AcmeSchema, SecuritySchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { Unfold } from '../ui/Unfold.tsx';

const parseSyslog = zodParser(SecuritySchema.shape.syslogServer);
const parseEmail = zodParser(AcmeSchema.shape.email.unwrap(), (s: string) => s.trim());
const parseDns = zodParser(AcmeSchema.shape.dns.unwrap(), (s: string) => s.trim());

/** `off`: allowed and left as it is, no warning; `open`: it cannot work like this. */
type State = 'on' | 'off' | 'open' | 'none';
const ICON = {
  on: <CircleCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden />,
  off: <Circle className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden />,
  open: <CircleAlert className="h-4 w-4 text-amber-700 dark:text-amber-400" aria-hidden />,
  none: <CircleMinus className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden />,
};

/** What makes it harder to get in, or to learn something: one row for each. */
export function ProtectionSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateSecurity);
  const [open, setOpen] = useState<'certificate' | 'log' | null>(null);
  const t = useT();
  const a = t.admin.protect;
  const b = t.wizard.backup;
  const s = config.security;
  const domain = config.network.addressing.domain;
  const impossible = s.certificate === 'acme' && isPrivateDomain(domain);
  const { primary } = config.storage;
  const ceph = hasCeph(config);
  const button = (part: 'certificate' | 'log', label: string) => (
    <Button
      aria-expanded={open === part}
      aria-label={`${label}: ${a.names[part]}`}
      onClick={() => setOpen(open === part ? null : part)}
    >
      {open === part ? t.admin.done : label}
    </Button>
  );
  /** The button says what comes, not only that something is switched on. */
  const toggle = (
    name: string,
    on: boolean,
    [yes, no]: [string, string],
    set: (on: boolean) => void,
  ) =>
    // prettier-ignore
    <Button aria-label={`${on ? no : yes}: ${name}`} onClick={() => set(!on)}>
      {on ? no : yes}
    </Button>;
  return (
    <FormSection id="security" title={t.wizard.guide.titles.security}>
      <ul className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
        <Row
          field="security.sshKeysOnly"
          name={a.names.ssh}
          why={b.sshDescription}
          state={s.sshKeysOnly ? 'on' : 'off'}
          text={s.sshKeysOnly ? a.sshKeys : a.sshPassword}
          button={toggle(a.names.ssh, s.sshKeysOnly, [a.keysOnly, a.keysNot], (sshKeysOnly) =>
            update({ sshKeysOnly }),
          )}
        />
        <Row
          field="security.certificate"
          name={a.names.certificate}
          why={a.certificateWhy}
          state={impossible ? 'open' : s.certificate === 'self-signed' ? 'off' : 'on'}
          text={
            s.certificate === 'self-signed'
              ? a.selfSigned
              : impossible
                ? a.notWith(domain)
                : b.certificates[s.certificate].label
          }
          button={button('certificate', t.admin.change)}
        >
          <Unfold open={open === 'certificate'}>
            <PanelRow cols={1}>
              <Segmented
                label={b.certificate}
                variant="cards"
                columns={3}
                value={s.certificate}
                onChange={(certificate) => update({ certificate })}
                options={(['self-signed', 'acme', 'custom'] as const).map((value) => ({
                  value,
                  label: b.certificates[value].label,
                  description: b.certificates[value].description,
                }))}
              />
              {s.certificate === 'acme' && (
                <div className="grid gap-4 @lg:grid-cols-2">
                  <Field label={a.email} hint={a.emailHint}>
                    {(id, hint) => (
                      <ValidatedInput
                        id={id}
                        describedBy={hint}
                        value={s.acme?.email ?? ''}
                        parse={parseEmail}
                        onCommit={(email) => update({ acme: { ...s.acme, email } })}
                        placeholder={`admins@${domain}`}
                        mono
                      />
                    )}
                  </Field>
                  <Field label={a.dns} hint={a.dnsHint}>
                    {(id, hint) => (
                      <ValidatedInput
                        id={id}
                        describedBy={hint}
                        value={s.acme?.dns ?? ''}
                        parse={parseDns}
                        onCommit={(dns) => update({ acme: { ...s.acme, dns } })}
                        placeholder={a.dnsExample}
                        mono
                      />
                    )}
                  </Field>
                  {impossible && (
                    <p className="text-[13px] font-medium text-amber-800 @lg:col-span-2 dark:text-amber-300">
                      {a.privateDomain(domain)}
                    </p>
                  )}
                </div>
              )}
            </PanelRow>
          </Unfold>
        </Row>
        {ceph ? (
          <Row
            field="security.osdEncryption"
            name={a.names.disks}
            why={b.osdEncryptDescription}
            state={s.osdEncryption ? 'on' : 'off'}
            text={s.osdEncryption ? a.encrypted : a.notEncrypted}
            button={toggle(
              a.names.disks,
              s.osdEncryption,
              [a.encrypt, a.encryptNot],
              (osdEncryption) => update({ osdEncryption }),
            )}
          />
        ) : (
          <Row
            name={a.names.disksOther}
            why={
              primary === 'zfs-replication'
                ? b.diskEncryptionZfs
                : primary === 'local'
                  ? b.diskEncryptionLocal
                  : b.diskEncryptionShared
            }
            state="none"
            text={
              primary === 'zfs-replication' || primary === 'local' ? a.notOffered : a.atTheStorage
            }
          />
        )}
        <Row
          field="security.syslogServer"
          name={a.names.log}
          why={a.logWhy}
          state={s.syslogServer ? 'on' : 'off'}
          text={s.syslogServer ? a.logTo(s.syslogServer) : a.noLog}
          button={button('log', s.syslogServer ? t.admin.change : a.on)}
        >
          <Unfold open={open === 'log'}>
            <PanelRow cols={1}>
              <Field label={a.logAddress} hint={b.syslogHint}>
                {(id, hint) => (
                  <ValidatedInput
                    id={id}
                    describedBy={hint}
                    value={s.syslogServer}
                    parse={parseSyslog}
                    onCommit={(syslogServer) => update({ syslogServer })}
                    className="max-w-60"
                    mono
                  />
                )}
              </Field>
            </PanelRow>
          </Unfold>
        </Row>
      </ul>
    </FormSection>
  );
}

interface RowProps {
  field?: string;
  name: string;
  why: string;
  state: State;
  text: string;
  button?: ReactNode;
  children?: ReactNode;
}

function Row({ field, name, why, state, text, button, children }: RowProps) {
  return (
    <li data-field={field}>
      <div className="flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
        <span className="flex w-40 items-center gap-1 font-medium">
          {name}
          <Info of={name}>{why}</Info>
        </span>
        <span className="flex min-w-0 basis-full items-center gap-2 sm:flex-1 sm:basis-40 [&>svg]:shrink-0">
          {ICON[state]}
          <span className="min-w-0">{text}</span>
          {/* No server tells it: then it is what StrataProx assumes. */}
          {field && <AssumedMark field={field} />}
        </span>
        {button}
      </div>
      {children && (
        <div className="border-t border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40">
          {children}
        </div>
      )}
    </li>
  );
}
