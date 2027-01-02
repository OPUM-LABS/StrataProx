// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { templatesOf } from '../../engine/deviceChoice.ts';
import { chosenImage, CLOUD_IMAGES, DEFAULT_IMAGE } from '../../engine/guestImages.ts';
import { freeGuestName } from '../../engine/guestList.ts';
import { useT } from '../../i18n/index.ts';
import type { Guest } from '../../model/guests.ts';
import { useProject } from '../../store/projectStore.ts';
import { Field, inputClass } from '../ui/Field.tsx';

/** The name a new VM has until someone names it. */
const UNNAMED = /^(?:debian|ubuntu)-vm(?:-\d+)?$/;

/** What a VM from a template is made of: a maker's cloud image, or a template on the servers. */
export function ImagePicker({
  guest,
  others,
  onChange,
}: {
  guest: Guest;
  others: readonly Guest[];
  onChange: (patch: Partial<Guest>) => void;
}) {
  const servers = useProject((s) => s.servers);
  const t = useT().guests.builder.image;
  const templates = templatesOf(servers);
  const ours = new Set(Object.values(CLOUD_IMAGES).map((i) => i.name));
  const own = (templates ?? []).filter((x) => !ours.has(x.name) && x.id >= 100);
  const { image, found, template } = chosenImage(guest, servers);
  const value = guest.image ?? DEFAULT_IMAGE;
  const hint = found
    ? `${t.there(found.id, found.node)}${image || found.cloudInit ? '' : ` ${t.noCloudInit}`}`
    : image
      ? `${t.first(template)}${templates ? '' : ` ${t.unknown}`}`
      : t.gone;
  const choose = (next: string) => {
    const maker = /^(debian|ubuntu)-/.exec(next)?.[1];
    onChange({
      image: next,
      ...(maker && UNNAMED.test(guest.name) ? { name: freeGuestName(`${maker}-vm`, others) } : {}),
    });
  };
  return (
    <Field label={t.title} hint={hint}>
      {(id, describedBy) => (
        <select
          id={id}
          aria-describedby={describedBy}
          value={value}
          onChange={(e) => choose(e.target.value)}
          className={inputClass}
        >
          {Object.entries(CLOUD_IMAGES).map(([key, i]) => (
            <option key={key} value={key}>
              {i.label}
            </option>
          ))}
          {own.map((x) => (
            <option key={x.id} value={`template:${x.id}`}>
              {t.template(x.id, x.name, x.node)}
            </option>
          ))}
          {!image && !own.some((x) => x.id === template) && (
            <option value={value}>{template}</option>
          )}
        </select>
      )}
    </Field>
  );
}
