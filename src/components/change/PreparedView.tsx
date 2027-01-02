// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import { changePicture } from '../../engine/changePicture.ts';
import { buildChangePlan } from '../../engine/changePlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { ChangeSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { BeforeAfter } from './BeforeAfter.tsx';
import { Blocker } from './Blocker.tsx';
import { ChangeDetails } from './ChangeDetails.tsx';
import { BackToCluster } from './PreparedList.tsx';

/**
 * A change that is only prepared: what it would mean, what to order and which steps there will
 * be. No command of it stands here: they are for the cluster as it is when its turn comes.
 */
export function PreparedView({ onEditTarget }: { onEditTarget: () => void }) {
  const T = useT();
  const c = T.projects.change;
  const t = c.prepared;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const change = useProject((s) => s.change!);
  const id = useProject((s) => s.preparing!.id);
  const running = useProject((s) => s.preparing!.main.change?.name ?? null);
  const rename = useProject((s) => s.namePrepared);
  const [name, setName] = useState(change.name);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const plan = useMemo(
    () => buildChangePlan(config, change, locale, servers, undefined, guests),
    [config, change, locale, servers, guests],
  );
  const picture = useMemo(
    () => changePicture(change.before, config, plan.items, change, locale, plan.change, servers),
    [change, config, plan, locale, servers],
  );
  const riskier = plan.rules.added.filter((f) => f.severity !== 'info');
  const nothing = plan.items.length === 0 && plan.unplanned.length === 0;
  const valid = ChangeSchema.shape.name.safeParse(name);
  return (
    <div className="flex w-full flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-80">
          <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{t.one}</p>
          <input
            aria-label={c.nameLabel}
            aria-invalid={!valid.success}
            value={name}
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value);
              const r = ChangeSchema.shape.name.safeParse(e.target.value);
              if (r.success) rename(id, r.data);
            }}
            className={`${inputClass} mt-1 max-w-xl text-xl! font-semibold`}
          />
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {running ? t.basedOn(running) : t.basedOnNow}
          </p>
        </div>
        <span className="flex flex-wrap gap-2">
          <Button
            variant={nothing ? 'primary' : 'secondary'}
            icon={<Pencil className="h-4 w-4" aria-hidden />}
            onClick={onEditTarget}
          >
            {c.editTarget}
          </Button>
          <BackToCluster primary={!nothing} />
        </span>
      </header>
      {nothing && <Banner tone="info" title={t.begin} />}
      {plan.blockers.map((b) => (
        <Banner key={b.kind} tone="error" title={T.engine.change.blocked.title}>
          <Blocker blocker={b} />
        </Banner>
      ))}
      {riskier.length > 0 && (
        <Banner
          tone={riskier.some((f) => f.severity === 'critical') ? 'error' : 'warning'}
          title={c.riskier}
        >
          <ul className="list-disc pl-5">
            {riskier.map((f) => (
              <li key={f.ruleId}>
                <span className="font-medium">{f.title}</span> — {f.detail}
              </li>
            ))}
          </ul>
        </Banner>
      )}
      {!nothing && (
        <>
          <FormSection id="change-differs" title={c.differs}>
            <BeforeAfter picture={picture} {...(running ? { from: t.after(running) } : {})} />
            <ChangeDetails plan={plan} change={change} />
          </FormSection>
          {plan.change.length > 0 && (
            <FormSection
              id="prepared-steps"
              title={t.steps(plan.change.length)}
              question={t.stepsText}
            >
              <ol className="list-decimal pl-5 text-sm">
                {plan.change.map((s) => (
                  <li key={s.key}>{s.title}</li>
                ))}
              </ol>
            </FormSection>
          )}
        </>
      )}
    </div>
  );
}
