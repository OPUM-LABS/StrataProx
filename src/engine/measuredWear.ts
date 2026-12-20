import type { DiskWear, ServerDisk, ServerFacts } from '../model/serverFacts.ts';
import { arr, flag, num, obj, str, type Json } from './collector.ts';

/**
 * Wear of the SSDs in the servers as they report it themselves (PLAN.md v1.40), read by the
 * collector with smartctl. Not every SSD tells, and some tell only a part.
 */

/**
 * SMART attributes whose value counts down from 100 to 0, as Proxmox VE looks for them. WD and
 * SanDisk count attribute 230 differently, so `Media_Wearout_Indicator` is taken only as 233.
 */
const LIFE_LEFT =
  /^(SSD_Life_Left|Wear_Leveling_Count|Perc_Write\/Erase_Ct_BC|Perc_Rated_Life_Remain|Remaining_Lifetime_Perc|Percent_Lifetime_Remain|Lifetime_Left|PCT_Life_Remaining|Lifetime_Remaining|Percent_Life_Remaining)/;

/** NVMe warnings about the SSD itself: spare blocks, reliability, read-only, backup power. */
const NVME_FAILING = 0b11101;

const UNITS: [RegExp, number][] = [
  [/^Total_LBAs_Written$/, 512],
  [/^Host_Writes_32MiB$/, 32 * 2 ** 20],
  [/^(Host|Total|Lifetime)_Writes_GiB$/, 2 ** 30],
];

/** The kernel counts in sectors of 512 bytes, whatever the disk uses; `uptime` in seconds. */
export function sinceBoot(sectors: Json, uptime: number | null): DiskWear['recent'] {
  const n = num(sectors);
  return n === null || n < 0 || !uptime ? null : { written: n * 512, hours: uptime / 3600 };
}

/** One entry of the collector's `smart` list; null when the disk tells nothing. */
export function readWear(v: Json, recent: DiskWear['recent'] = null): DiskWear | null {
  const o = obj(v);
  const nvme = obj(o.nvme_smart_health_information_log);
  const attrs = arr(obj(o.ata_smart_attributes).table).map(obj);
  const statistic = (page: number, offset: number) => {
    const entry = arr(
      arr(obj(o.ata_device_statistics).pages)
        .map(obj)
        .find((p) => num(p.number) === page)?.table,
    )
      .map(obj)
      .find((e) => num(e.offset) === offset);
    return entry && flag(obj(entry.flags).valid) ? num(entry.value) : null;
  };

  const left = attrs.find(
    (a) =>
      LIFE_LEFT.test(str(a.name)) ||
      (num(a.id) === 233 && str(a.name) === 'Media_Wearout_Indicator'),
  );
  const leftValue = num(left?.value);
  const used =
    num(nvme.percentage_used) ??
    statistic(7, 8) ??
    (leftValue === null ? null : Math.max(0, 100 - leftValue));

  const units = num(nvme.data_units_written);
  const sectors = statistic(1, 24);
  const attr = UNITS.flatMap(([name, bytes]) => {
    const raw = num(obj(attrs.find((a) => name.test(str(a.name)))?.raw).value);
    return raw === null ? [] : [raw * bytes];
  })[0];
  const written =
    units !== null
      ? units * 512_000
      : sectors !== null
        ? sectors * (num(o.logical_block_size) ?? 512)
        : (attr ?? null);

  const uncorrected = attrs.find((a) =>
    /^(Reported_Uncorrect|Uncorrectable_Error_Cnt)$/.test(str(a.name)),
  );
  const warning = num(nvme.critical_warning);
  const passed = obj(o.smart_status).passed;
  const positive = (n: number | null) => (n !== null && n >= 0 ? n : null);
  const wear = {
    used: positive(used),
    hours: positive(num(obj(o.power_on_time).hours) ?? num(nvme.power_on_hours)),
    written: positive(written),
    healthy:
      warning !== null
        ? (warning & NVME_FAILING) === 0
        : typeof passed === 'boolean'
          ? passed
          : null,
    errors: positive(num(nvme.media_errors) ?? statistic(4, 8) ?? num(obj(uncorrected?.raw).value)),
  };
  return Object.values(wear).some((x) => x !== null) ? { ...wear, recent } : null;
}

/**
 * A disk in use that says nothing was ever written to it does not count, as some SSDs behind a
 * USB adapter: its zeros are no good news.
 */
export const plausible = (wear: DiskWear | null, inUse: boolean): DiskWear | null =>
  wear && inUse && wear.written === 0
    ? { ...wear, used: wear.used || null, hours: null, written: null }
    : wear;

/** From here on a replacement is due. */
export const WORN = 80;
/** Below this the rounding to whole percents is too coarse to look ahead. */
const MIN_USED = 5;
const HOURS_PER_YEAR = 8766;

/** A restart less than a week ago says too little about the usual load. */
const MIN_RECENT_HOURS = 7 * 24;

/** Bytes per day: `now` since the last restart, `average` over the SSD's whole life. */
export function writesPerDay({ written, hours, recent }: DiskWear) {
  return {
    now: recent && recent.hours >= MIN_RECENT_HOURS ? (recent.written / recent.hours) * 24 : null,
    average: written !== null && hours ? (written / hours) * 24 : null,
  };
}

/**
 * Years until 100 %: with the writes since the last restart where they are known, else if it
 * goes on as over its whole life; null = cannot be told (yet).
 */
export function yearsLeft(wear: DiskWear): number | null {
  const { used, hours, written } = wear;
  if (used === null || used < MIN_USED) return null;
  const left = Math.max(0, 100 - used) / used;
  const { now } = writesPerDay(wear);
  if (now !== null && written) return (left * written) / now / (HOURS_PER_YEAR / 24);
  return hours ? (left * hours) / HOURS_PER_YEAR : null;
}

/**
 * failing = the SSD itself reports a problem; worn = replace it now; soon = less than a year
 * left; errors = it could not read data back before; watch = less than three;
 * unknown = it does not tell its wear.
 */
export type WearState = 'failing' | 'worn' | 'soon' | 'errors' | 'watch' | 'ok' | 'unknown';
const ORDER: WearState[] = ['failing', 'worn', 'soon', 'errors', 'watch', 'ok', 'unknown'];

export function wearState(wear: DiskWear | null): WearState {
  if (!wear) return 'unknown';
  if (wear.healthy === false) return 'failing';
  if (wear.used !== null && wear.used >= WORN) return 'worn';
  const years = yearsLeft(wear) ?? Infinity;
  if (years < 1) return 'soon';
  if (wear.errors) return 'errors';
  return wear.used === null ? 'unknown' : years < 3 ? 'watch' : 'ok';
}

export interface MeasuredSsd {
  host: string;
  disk: ServerDisk;
  wear: DiskWear | null;
  state: WearState;
  years: number | null;
}

/** The SSDs of all servers read, the worst first; undefined = read before v1.40. */
export function measuredSsds(servers: ServerFacts[]): MeasuredSsd[] | undefined {
  const told = servers.flatMap((s) =>
    s.disks.flatMap((disk) =>
      disk.wear === undefined
        ? []
        : [
            {
              host: s.host,
              disk,
              wear: disk.wear,
              state: wearState(disk.wear),
              years: disk.wear && yearsLeft(disk.wear),
            },
          ],
    ),
  );
  if (told.length === 0) return undefined;
  return told.sort(
    (a, b) =>
      ORDER.indexOf(a.state) - ORDER.indexOf(b.state) ||
      (b.wear?.used ?? -1) - (a.wear?.used ?? -1) ||
      `${a.host} ${a.disk.name}`.localeCompare(`${b.host} ${b.disk.name}`, 'en', { numeric: true }),
  );
}

/** Any server read has SSDs; without wear its file is from before v1.40. */
export const hasSsds = (servers: ServerFacts[]): boolean =>
  servers.some((s) => s.disks.some((d) => !d.rotational));
