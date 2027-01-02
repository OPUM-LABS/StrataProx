// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { localDay } from '../../lib/routines.ts';
import { useId, useState } from 'react';
import { deviceMaker, DEVICE_MAKERS } from '../../engine/deviceMakers.ts';
import { LOOK_EVERY, type Seen } from '../../engine/handDevices.ts';
import { useT } from '../../i18n/index.ts';
import type { HandDevice } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

const OTHER = 'other';

/** A device somebody looks after: new, as a server sees it (`seen`), or to change (`device`). */
export function HandForm({
  device,
  seen,
  name: proposed = '',
  taken,
  onSave,
}: {
  device?: HandDevice;
  seen?: Seen | undefined;
  name?: string;
  /** Names of the others: the mail tells them apart by it. */
  taken: readonly string[];
  onSave: (device: HandDevice) => void;
}) {
  const T = useT();
  const t = T.security.devices.noted;
  const [name, setName] = useState(device?.name ?? proposed);
  const known = device ? device.maker || (device.makerName ? OTHER : '') : (seen?.maker?.id ?? '');
  const [maker, setMaker] = useState(known);
  const [makerName, setMakerName] = useState(device?.makerName ?? '');
  const [model, setModel] = useState(device?.model ?? seen?.model ?? '');
  const [version, setVersion] = useState(device?.version ?? seen?.version ?? '');
  const [every, setEvery] = useState<HandDevice['every']>(device?.every ?? 90);
  const note = useId();
  const page = deviceMaker(maker);
  const twice = taken.includes(name.trim());
  const ready = name.trim() !== '' && !twice && maker !== '' && (maker !== OTHER || makerName.trim() !== ''); // prettier-ignore
  const text = (label: string, value: string, set: (v: string) => void, max: number, more: { hint?: string; mono?: boolean; fixed?: boolean } = {}) => (
    <Field label={label} {...(more.hint ? { hint: more.hint } : {})} className="w-56 max-w-full">
      {(id, described) => (
        <input
          id={id}
          aria-describedby={described}
          value={value}
          maxLength={max}
          readOnly={more.fixed}
          onChange={(e) => set(e.target.value)}
          spellCheck={false}
          className={`${inputClass} ${more.mono ? 'font-mono' : ''} ${more.fixed ? 'opacity-70' : ''}`}
        />
      )}
    </Field>
  ); // prettier-ignore
  const read = !!seen?.version;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onSave({
          ...{ name: name.trim(), model: model.trim(), every },
          version: (read ? seen.version : version).trim().slice(0, 120),
          maker: maker === OTHER ? '' : maker,
          makerName: maker === OTHER ? makerName.trim() : '',
          looked: device?.looked ?? localDay(),
          ...(seen ? { seen: seen.key } : device?.seen ? { seen: device.seen } : {}),
        });
      }}
    >
      {seen?.kind === 'switch' && seen.about && (
        <p className="font-mono text-xs break-words text-slate-600 dark:text-slate-400">
          {seen.about}
        </p>
      )}
      {seen?.kind === 'bios' && <p className="text-sm">{t.biosHint}</p>}
      <div className="flex flex-wrap items-start gap-3">
        {text(t.name, name, setName, 63, twice ? { hint: t.sameName } : {})}
        <Field label={t.maker} className="w-56 max-w-full">
          {(id) => (
            <select
              id={id}
              value={maker}
              onChange={(e) => setMaker(e.target.value)}
              className={inputClass}
            >
              <option value="">{t.choose}</option>
              {DEVICE_MAKERS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value={OTHER}>{t.otherMaker}</option>
            </select>
          )}
        </Field>
        {maker === OTHER && text(t.makerName, makerName, setMakerName, 60)}
        {text(t.model, model, setModel, 80)}
        {read
          ? text(t.version, seen.version, setVersion, 120, { hint: t.versionRead, mono: true, fixed: true }) // prettier-ignore
          : text(t.version, version, setVersion, 120, { mono: true })}
        <Field label={t.every} className="w-44">
          {(id) => (
            <select
              id={id}
              value={every}
              onChange={(e) => setEvery(Number(e.target.value) as HandDevice['every'])}
              className={inputClass}
            >
              {LOOK_EVERY.map((n) => (
                <option key={n} value={n}>
                  {t.each[n]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {!device && /^(?:opnsense|pfsense|ipfire|ubiquiti)$/.test(maker) && (
        <p className="text-sm">{maker === 'ubiquiti' ? t.betterUniFi : t.better}</p>
      )}
      {!device && (
        <p id={note} className="text-sm text-slate-600 dark:text-slate-400">
          {t.saved}
          {page?.url && (
            <>
              {' '}
              <a
                className="underline underline-offset-2"
                href={page.url}
                target="_blank"
                rel="noreferrer"
              >
                {t.page(page.name)}
              </a>
            </>
          )}
        </p>
      )}
      <div>
        <Button
          type="submit"
          variant="primary"
          disabled={!ready}
          aria-describedby={device ? undefined : note}
        >
          {t.save}
        </Button>
      </div>
    </form>
  );
}
