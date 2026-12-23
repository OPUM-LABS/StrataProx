import { subscriptionOpen } from '../../engine/openItems.ts';
import { ExternalLink } from 'lucide-react';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import {
  formatEuro,
  licensing,
  PBS_PRICING_URL,
  PBS_TERMS,
  pbsPerYear,
  PRICES_AS_OF,
  PVE_PRICING_URL,
  PVE_TERMS,
  pvePerYear,
  TIER_NAME,
  TIERS,
  type SubscriptionChoice,
} from '../../model/licensing.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { SubPanel } from '../ui/SubPanel.tsx';

const CHOICES: readonly SubscriptionChoice[] = ['none', ...TIERS];

/**
 * The Proxmox subscriptions, each option with what it costs for this plan: the servers and
 * CPUs above it multiply the Proxmox VE price. The choice also sets the package repository.
 */
export function LicensingSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateBackup);
  const confirm = useProject((s) => s.confirmDesign);
  const asked = useProject((s) => subscriptionOpen(s.config));
  const locale = useLocale();
  const dates = useDateLocale();
  const t = useT();
  const l = t.wizard.licensing;
  const lic = licensing(config);
  const euro = (n: number) => formatEuro(n, locale);

  const options = (terms: typeof PVE_TERMS, cost: (c: SubscriptionChoice) => number) =>
    CHOICES.map((c) => {
      const label = c === 'none' ? l.none : TIER_NAME[c];
      const price = c === 'none' ? l.free : l.perYear(euro(cost(c)));
      const { tickets, response } = c === 'none' ? { tickets: 0, response: null } : terms[c];
      const support =
        c === 'none'
          ? l.noneDetail
          : response === null
            ? l.noTickets
            : `${l.tickets(tickets)}, ${l.response[response]}`;
      return {
        value: c,
        label,
        ariaLabel: `${label}, ${price}. ${support}`,
        description: (
          <>
            <span className="block font-mono text-sm text-slate-900 dark:text-slate-100">
              {price}
            </span>
            <span className="mt-1 block">{support}</span>
          </>
        ),
      };
    });

  const rows = [
    lic.pve.choice !== 'none' && {
      name: `Proxmox VE ${TIER_NAME[lic.pve.choice]}`,
      how: l.pveLine(
        lic.servers,
        lic.socketsPerServer,
        lic.sockets,
        euro(PVE_TERMS[lic.pve.choice].price),
      ),
      cost: lic.pve.perYear,
    },
    lic.pbs &&
      lic.pbs.choice !== 'none' && {
        name: `Proxmox Backup Server ${TIER_NAME[lic.pbs.choice]}`,
        how: l.pbsLine(euro(PBS_TERMS[lic.pbs.choice].price)),
        cost: lic.pbs.perYear,
      },
  ].filter((r) => !!r);

  return (
    <FormSection
      id="licensing"
      title={t.wizard.guide.titles.licensing}
      question={t.wizard.guide.questions.licensing}
      description={l.description}
    >
      {asked && <p className="text-sm font-medium">{l.ask}</p>}
      <Segmented
        field="backup.repository"
        label={l.pve(lic.sockets)}
        variant="cards"
        columns={3}
        value={asked ? null : lic.pve.choice}
        onChange={(c) => {
          update(
            c === 'none'
              ? { repository: 'no-subscription' }
              : { repository: 'enterprise', subscription: c },
          );
          confirm('subscription');
        }}
        options={options(PVE_TERMS, (c) => pvePerYear(c, lic.sockets))}
      />
      {lic.pbs && (
        <Segmented
          field="backup.pbsSubscription"
          label={l.pbs}
          variant="cards"
          columns={3}
          value={lic.pbs.choice}
          onChange={(pbsSubscription) => update({ pbsSubscription })}
          options={options(PBS_TERMS, pbsPerYear)}
        />
      )}
      <SubPanel title={l.costTitle}>
        <dl className="flex flex-col gap-2 px-4 py-3 text-sm" aria-live="polite">
          {rows.map((r) => (
            <div key={r.name} className="flex flex-wrap items-baseline justify-between gap-x-4">
              <dt>
                {r.name}
                <span className="block text-xs text-slate-600 dark:text-slate-400">{r.how}</span>
              </dt>
              <dd className="font-mono">{euro(r.cost)}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 font-semibold">
            <dt>{l.total}</dt>
            <dd className="font-mono">{euro(lic.perYear)}</dd>
          </div>
        </dl>
        <div className="flex flex-col gap-1.5 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
          <p>
            {l.asOf(
              new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                new Date(PRICES_AS_OF),
              ),
            )}{' '}
            <PriceLink href={PVE_PRICING_URL}>Proxmox VE</PriceLink>{' '}
            <PriceLink href={PBS_PRICING_URL}>Proxmox Backup Server</PriceLink>
          </p>
          <p>{l.excluded}</p>
        </div>
      </SubPanel>
    </FormSection>
  );
}

function PriceLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mr-2 inline-flex items-center gap-1 font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
    >
      {children}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
