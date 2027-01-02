// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ExternalLink, SlidersHorizontal } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { windowsGuests } from '../../engine/guestLoad.ts';
import { subscriptionOpen } from '../../engine/openItems.ts';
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
import { windowsLicensing } from '../../model/windowsLicensing.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info, More } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { WindowsDetails } from './WindowsDetails.tsx';
import { Unfold } from '../ui/Unfold.tsx';

const CHOICES: readonly SubscriptionChoice[] = ['none', ...TIERS];
const selectClass =
  'h-8 max-w-full rounded-sm border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950';

/**
 * All licences in one table: the Proxmox subscriptions with what each costs for this plan, as the
 * CPUs of the servers multiply the price, and Windows Server. The first choice also sets the
 * package repository.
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

  const support = (terms: typeof PVE_TERMS, c: SubscriptionChoice) => {
    if (c === 'none') return l.noneDetail;
    const { tickets, response } = terms[c];
    return response === null ? l.noTickets : `${l.tickets(tickets)}, ${l.response[response]}`;
  };
  /** Every level in one list, with its price for this plan. */
  const options = (cost: (c: SubscriptionChoice) => number) =>
    CHOICES.map((c) => (
      <option key={c} value={c}>
        {c === 'none' ? `${l.none} (${l.free})` : `${TIER_NAME[c]}: ${l.perYear(euro(cost(c)))}`}
      </option>
    ));
  const levels = (terms: typeof PVE_TERMS) => (
    <>
      {CHOICES.map((c) => (
        <span key={c} className="mt-1 block first:mt-0">
          <b>{c === 'none' ? l.none : TIER_NAME[c]}</b>: {support(terms, c)}
        </span>
      ))}
    </>
  );

  return (
    <FormSection id="licensing" title={t.wizard.guide.titles.licensing} description={l.description}>
      {asked && <p className="text-sm font-medium">{l.ask}</p>}
      <ul className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
        <Row
          name="Proxmox VE"
          of={
            lic.pve.choice === 'none'
              ? l.cpus(lic.sockets)
              : l.pveLine(
                  lic.servers,
                  lic.socketsPerServer,
                  lic.sockets,
                  euro(PVE_TERMS[lic.pve.choice].price),
                )
          }
          cost={asked ? '–' : euro(lic.pve.perYear)}
        >
          <span data-field="backup.repository" className="inline-flex items-center gap-1.5">
            <select
              aria-label={l.pve(lic.sockets)}
              value={asked ? '' : lic.pve.choice}
              onChange={(e) => {
                const c = e.target.value as SubscriptionChoice;
                update(
                  c === 'none'
                    ? { repository: 'no-subscription' }
                    : { repository: 'enterprise', subscription: c },
                );
                confirm('subscription');
              }}
              className={selectClass}
            >
              {asked && (
                <option value="" disabled>
                  {l.choose}
                </option>
              )}
              {options((c) => pvePerYear(c, lic.sockets))}
            </select>
            <Info of="Proxmox VE">{levels(PVE_TERMS)}</Info>
          </span>
        </Row>
        {lic.pbs && (
          <Row
            name="Proxmox Backup Server"
            of={
              lic.pbs.choice === 'none'
                ? l.oneServer
                : l.pbsLine(euro(PBS_TERMS[lic.pbs.choice].price))
            }
            cost={euro(lic.pbs.perYear)}
          >
            <span data-field="backup.pbsSubscription" className="inline-flex items-center gap-1.5">
              <select
                aria-label={l.pbs}
                value={lic.pbs.choice}
                onChange={(e) => update({ pbsSubscription: e.target.value as SubscriptionChoice })}
                className={selectClass}
              >
                {options(pbsPerYear)}
              </select>
              <Info of="Proxmox Backup Server">{levels(PBS_TERMS)}</Info>
            </span>
          </Row>
        )}
        <WindowsRow />
        <li className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3 text-sm font-semibold">
          <span>{l.total}</span>
          <span className="font-mono" aria-live="polite">
            {euro(lic.perYear)}
          </span>
        </li>
      </ul>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-600 dark:text-slate-400">
        <PriceLink href={PVE_PRICING_URL}>{l.pricesOf('Proxmox VE')}</PriceLink>
        <PriceLink href={PBS_PRICING_URL}>{l.pricesOf('Proxmox Backup Server')}</PriceLink>
        <More>
          <span className="block">
            {l.asOf(
              new Intl.DateTimeFormat(dates, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                new Date(PRICES_AS_OF),
              ),
            )}
          </span>
          <span className="mt-1.5 block">{l.excluded}</span>
        </More>
      </p>
    </FormSection>
  );
}

/** What it is and how many, the choice, and what it costs or how much of it is needed. */
function Row({
  name,
  of,
  cost,
  children,
}: {
  name: string;
  of: string;
  cost: string;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_8rem]">
      <span className="min-w-0">
        <span className="block font-medium">{name}</span>
        <span className="block text-[13px] text-slate-600 dark:text-slate-400">{of}</span>
      </span>
      <span className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:row-start-1 md:col-start-2">
        {children}
      </span>
      <span className="text-right font-mono md:col-start-3 md:row-start-1">{cost}</span>
    </li>
  );
}

function WindowsRow() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const moves = useProject((s) => s.moves);
  const update = useProject((s) => s.updateWindows);
  const t = useT();
  const w = t.wizard.windows;
  const [open, setOpen] = useState(false);
  const details = useId();
  const { windows } = config;
  const lic = windowsLicensing(config);
  const onList = windowsGuests(guests, config, servers, moves);
  return (
    <>
      <Row
        name="Windows Server"
        of={
          !lic
            ? w.none
            : `${w.channels[windows.channel].label}${lic.byVm ? '' : ` · ${windows.edition === 'standard' ? 'Standard' : 'Datacenter'}`}`
        }
        cost={
          !lic ? '–' : lic.total === null ? w.coresOpen : w.total(t.common.num(String(lic.total)))
        }
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <span data-field="windows.vms" className="inline-flex items-center gap-1.5">
            <NumberStepper
              value={windows.vms}
              min={0}
              max={5000}
              onChange={(vms) => update({ vms })}
              ariaLabel={w.vms}
            />
            <span className="text-slate-600 dark:text-slate-400">VMs</span>
            <Info of={w.vms}>{w.hints.vms}</Info>
          </span>
          {onList > 0 && onList !== windows.vms && (
            <Button className="px-2! py-1!" onClick={() => update({ vms: onList })}>
              {w.onList(onList)}
            </Button>
          )}
          {lic && (
            <Button
              variant="ghost"
              className="px-2! py-1!"
              icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />}
              id={details}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? t.storage.disks.close : w.details}
            </Button>
          )}
        </span>
      </Row>
      {/* It stays in the page, so that the search and the findings get to it. */}
      {lic && (
        <li>
          <Unfold open={open} keep data-opened-by={details}>
            <WindowsDetails lic={lic} />
          </Unfold>
        </li>
      )}
    </>
  );
}

function PriceLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
    >
      {children}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
