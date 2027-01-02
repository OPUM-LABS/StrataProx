// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState } from 'react';
import { FIREWALL_SYSTEMS } from '../../engine/firewallRead.ts';
import { UNIFI, uniFiOf } from '../../engine/unifi.ts';
import { NAS_SYSTEMS } from '../../engine/nasRead.ts';
import { useT } from '../../i18n/index.ts';
import { enterNas, ServiceFailure } from '../../lib/serviceApi.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

const EXAMPLES: Record<string, string> = {
  DSM: '7.2.2-72806 Update 3',
  QTS: '5.2.8.3350 build 20251216',
  'QuTS hero': 'h5.2.8.3350 build 20251216',
  TrueNAS: '25.10.9',
  'TrueNAS CORE': '13.0-U6.8',
  OPNsense: '26.7.11',
  pfSense: '2.8.1',
  IPFire: '2.29 Core Update 207',
};

/** The version of a NAS by hand, where StrataProx has no way in; `id` = a new one for the same NAS. */
export function EnterNas({
  id = '',
  unifi = false,
  system: chosen = '',
  onDone,
}: {
  id?: string;
  /** Something of UniFi, of which there are many. */
  unifi?: boolean;
  /** What it was so far. */
  system?: string;
  onDone: (id: string) => void;
}) {
  const T = useT();
  const t = T.security.devices.nas;
  const [name, setName] = useState('');
  const isUniFi = unifi || uniFiOf(chosen) !== undefined;
  const systems = isUniFi ? UNIFI.map((u) => u.name) : [...NAS_SYSTEMS, ...FIREWALL_SYSTEMS];
  const [system, setSystem] = useState(chosen || systems[0]!);
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await enterNas({ id, name, system, version }));
    } catch (e) {
      setError(T.service.failures[e instanceof ServiceFailure ? e.code : 'offline']);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-sm">
        <InlineCode text={isUniFi ? T.security.devices.firewall.unifi : t.hand} />
      </p>
      <div className="flex flex-wrap items-start gap-3">
        {!id && (
          <Field label={t.name} className="w-48">
            {(field) => (
              <input
                id={field}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            )}
          </Field>
        )}
        <Field label={t.system} className={isUniFi ? 'w-72 max-w-full' : 'w-40'}>
          {(field) => (
            <select
              id={field}
              value={system}
              onChange={(e) => setSystem(e.target.value)}
              className={inputClass}
            >
              {systems.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </Field>
        <Field
          label={t.version}
          hint={t.example(EXAMPLES[system] ?? (uniFiOf(system)?.os ? '5.1.31' : '10.6.111'))}
          className="w-72 max-w-full"
        >
          {(field, hint) => (
            <input
              id={field}
              aria-describedby={hint}
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              spellCheck={false}
              className={`${inputClass} font-mono`}
            />
          )}
        </Field>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div>
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={busy || !version.trim() || (!id && !name.trim())}
        >
          {t.save}
        </Button>
      </div>
    </form>
  );
}
