import { useState } from 'react';
import { FIREWALL_SYSTEMS } from '../../engine/firewallRead.ts';
import { NAS_SYSTEMS } from '../../engine/nasRead.ts';
import { useT } from '../../i18n/index.ts';
import { enterNas, ServiceFailure } from '../../lib/serviceApi.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

const EXAMPLES: Record<string, string> = {
  DSM: '7.2.2-72806 Update 3',
  QTS: '5.2.8.3350 build 20251216',
  'QuTS hero': 'h5.2.8.3350 build 20251216',
  TrueNAS: '25.10.9',
  'TrueNAS CORE': '13.0-U6.8',
  OPNsense: '26.7.11',
  pfSense: '2.8.1',
};

/** The version of a NAS by hand, where StrataProx has no way in; `id` = a new one for the same NAS. */
export function EnterNas({ id = '', onDone }: { id?: string; onDone: (id: string) => void }) {
  const T = useT();
  const t = T.security.devices.nas;
  const [name, setName] = useState('');
  const [system, setSystem] = useState(NAS_SYSTEMS[0]!);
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
      <p className="text-sm">{t.hand}</p>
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
        <Field label={t.system} className="w-40">
          {(field) => (
            <select
              id={field}
              value={system}
              onChange={(e) => setSystem(e.target.value)}
              className={inputClass}
            >
              {[...NAS_SYSTEMS, ...FIREWALL_SYSTEMS].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </Field>
        <Field
          label={t.version}
          hint={t.example(EXAMPLES[system] ?? '')}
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
