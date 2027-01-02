// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { deviceLabel } from '../../engine/deviceList.ts';
import { Link2, SquareMousePointer, Unlink2, WandSparkles } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { cableKinds } from '../../engine/cables.ts';
import { canLacpFor, deviceFaces, withDeviceBond, withDeviceLacp, withDevicePortCount, withoutDeviceBond, withUsualPorts, type DeviceFace } from '../../engine/devicePorts.ts'; // prettier-ignore
import { plugName, plugOf } from '../../engine/plugs.ts';
import { planVlans, portVlans } from '../../engine/portVlans.ts';
import { backupSwitch, storageSwitch, switchCount } from '../../engine/switchFailure.ts';
import { switchFaces, type SwitchFace } from '../../engine/switchFaces.ts';
import { switchWord } from '../../engine/switchNames.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { scrollToElement } from '../../lib/scroll.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../../model/derive.ts';
import { planStorages } from '../../model/extraStorage.ts';
import { MAX_DEVICE_PORTS, NIC_SPEEDS, type CableKind, type NicSpeed } from '../../model/schema.ts';
import { withUplink } from '../../model/storageEdit.ts';
import { pickedIndex, switchIndex, switchKey } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FloatingCard } from '../ui/FloatingCard.tsx';
import { Info } from '../ui/Info.tsx';
import { NumberStepper } from '../ui/NumberStepper.tsx';
import { SideScroll } from '../ui/SideScroll.tsx';
import { storageDetails } from '../../model/extraStorage.ts';
import { CableVlans } from './CableVlans.tsx';
import { lightCables, lights } from './lightCables.ts';
import { LinkCell } from './LinkCell.tsx';
import type { Runs } from './linkCell.ts';
import { UplinkSwitches } from './UplinkSwitches.tsx';

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const small = 'px-2! py-1! text-xs!';

/** The backup servers, NAS and SANs, with their ports drawn as those of the servers are. */
export function DevicePorts() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const s = useT().wizard.devicePorts;
  const faces = useMemo(() => switchFaces(config, plan, servers, locale, true), [config, plan, servers, locale]); // prettier-ignore
  const devices = useMemo(() => deviceFaces(config, plan, faces), [config, plan, faces]);
  if (devices.length === 0) return null;
  return (
    <div className="flex flex-col gap-4">
      <h4 className="flex items-center gap-1 text-sm font-semibold">
        {s.title} <Info of={s.title}>{s.text}</Info>
      </h4>
      {devices.map((d) => (
        <Device key={d.title} device={d} faces={faces} />
      ))}
    </div>
  );
}

type Link = DeviceFace['links'][number];

function Device({ device: d, faces }: { device: DeviceFace; faces: readonly SwitchFace[] }) {
  const T = useT();
  const s = T.wizard.devicePorts;
  const p = T.wizard.serverPorts;
  const l = T.wizard.portLayout;
  const locale = useLocale();
  const config = useProject((x) => x.config);
  const change = useProject((x) => x.changeSwitches);
  const plan = useNetworkPlan();
  const vlans = useMemo(() => portVlans(config, plan, faces), [config, plan, faces]);
  const known = useMemo(() => new Map(planVlans(config, plan, locale).map((v) => [v.key, v])), [config, plan, locale]); // prettier-ignore
  const [chosen, setChosen] = useState<number[]>([]);
  const [several, setSeveral] = useState(false);
  const close = useCallback(() => setChosen([]), []);
  const count = d.links.reduce((n, x) => n + x.ports.length, 0);
  const runsOn = (link: Link): Runs[] => {
    const [first] = link.ports;
    const v = vlans.get(first!.on)?.get(first!.cable.key);
    const all = v ? [...(v.untagged === null ? [] : [v.untagged]), ...v.tagged] : [];
    return all.map((x) => ({
      key: String(x),
      color: known.get(String(x))?.color ?? 'currentColor',
      tag: x === 'native' ? '–' : String(x),
      // Without a number as well, but on a switch of its own.
      name: known.get(String(x))?.names.filter((n) => config.network.oob.placement !== 'separate' || n !== T.wizard.network.oobNetwork)
        // Corosync is between the servers only, whichever VLAN it has no number in.
        .filter((n) => n !== T.common.labels.trafficRole.corosync0 && n !== T.common.labels.trafficRole.corosync1).join(', ') ?? '', // prettier-ignore
      untagged: x === v!.untagged,
    }));
  };
  const numbers = (link: Link) => link.ports.map((x) => x.n);
  const one = d.links.find((x) => x.ports.length === chosen.length && numbers(x).every((n) => chosen.includes(n))); // prettier-ignore
  const card = several ? undefined : one;
  const anchor = `[data-link="${d.title}-${Math.min(...chosen)}"]`;
  return (
    <section
      aria-label={s.portsOf(d.title)}
      className="flex flex-col gap-3 rounded-md border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h5 className="text-sm font-semibold wrap-anywhere">{d.title}</h5>
        {d.fixed ? (
          <span className={`flex items-center gap-1 ${muted}`}>
            {s.paths(count)} <Info of={d.title}>{s.san}</Info>
          </span>
        ) : (
          <span className="flex items-center gap-2 text-sm">
            {p.ports}
            <NumberStepper
              late
              value={count}
              min={1}
              max={MAX_DEVICE_PORTS}
              ariaLabel={p.countAria(d.title)}
              onChange={(n) => change((c) => withDevicePortCount(c, d.key, count, n))}
            />
          </span>
        )}
      </div>
      <div className="relative">
        <SideScroll data-front more={l.lanes.morePorts}>
          <div
            style={{ minWidth: `${count * 6.5 + 1.5}rem` }}
            className="flex w-full items-stretch gap-2 rounded-sm border-2 border-slate-400 bg-slate-50 p-3 dark:border-slate-600 dark:bg-slate-950"
          >
            {d.links.map((link) => {
              const runs = runsOn(link);
              const mine = numbers(link);
              const isChosen = mine.every((n) => chosen.includes(n));
              const gbps = NIC_SPEED_GBPS[d.speed] * (link.lacp ? mine.length : 1);
              return (
                <LinkCell
                  key={mine[0]}
                  data-link={`${d.title}-${mine[0]}`}
                  {...lights(link.ports.map((x) => x.cable.key))}
                  aria-pressed={isChosen}
                  aria-haspopup="dialog"
                  aria-label={p.portAria(`${d.title}, ${link.name}`, runs.map((r) => `${r.tag} ${r.name}`).join(', ') || p.noNetwork)} // prettier-ignore
                  ports={link.ports.map((x) => {
                    const at = switchWord(config, switchIndex(x.on));
                    const word = /^[A-Z]$/.test(at) ? deviceLabel(config, switchKey(switchIndex(x.on)), locale) : at; // prettier-ignore
                    return {
                      id: String(x.n),
                      name: x.cable.port || s.port(x.n),
                      speed: d.speed,
                      text: x.at ? `${word} · ${x.at}` : word,
                    };
                  })}
                  band={mine.length > 1 ? l.lanes.pair(link.name, link.lacp ? l.together : l.spare, gbps) : ''} // prettier-ignore
                  runs={runs}
                  nothing={runs.length === 0 ? p.noNetwork : ''}
                  look={isChosen ? 'chosen' : runs.length === 0 ? 'free' : 'used'}
                  onClick={(e) => {
                    if (several || e.metaKey || e.ctrlKey || e.shiftKey) {
                      setSeveral(true);
                      setChosen(isChosen ? chosen.filter((n) => !mine.includes(n)) : [...new Set([...chosen, ...mine])]); // prettier-ignore
                    } else setChosen(isChosen ? [] : mine);
                  }}
                />
              );
            })}
          </div>
        </SideScroll>
        {card && (
          <FloatingCard
            title={card.ports.length > 1 ? `${card.name} · ${card.ports.map((x) => x.cable.port).join(' + ')}` : `${d.title} ${card.ports[0]!.cable.port}`} // prettier-ignore
            anchor={anchor}
            spot={String(chosen[0])}
            within="[data-front]"
            width={400}
            onClose={close}
          >
            <LinkSettings device={d} link={card} count={count} faces={faces} onClose={close} />
          </FloatingCard>
        )}
        {several && chosen.length > 0 && (
          <FloatingCard
            title={p.selected(chosen.length)}
            anchor={anchor}
            spot={chosen.join()}
            within="[data-front]"
            width={340}
            quiet
            onClose={close}
          >
            <Button
              variant="primary"
              className="w-fit"
              icon={<Link2 className="h-4 w-4" aria-hidden />}
              disabled={chosen.length < 2 || (one !== undefined && chosen.length > 1)}
              onClick={() => {
                change((c) => withDeviceBond(c, d.key, count, chosen));
                setSeveral(false);
                close();
              }}
            >
              {p.createBond}
            </Button>
            <p className={muted}>
              {chosen.length < 2 ? p.noBond.one : one ? p.noBond.already : s.bondText}
            </p>
          </FloatingCard>
        )}
      </div>
      {!d.fixed && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            className={`${small} ${several ? 'border-accent-500! bg-accent-500/14!' : ''}`}
            icon={<SquareMousePointer className="h-3.5 w-3.5" aria-hidden />}
            aria-pressed={several}
            disabled={count < 2}
            onClick={() => {
              close();
              setSeveral(!several);
            }}
          >
            {p.several}
          </Button>
          {config.network.devicePorts?.[d.key] && (
            <Button
              className={`ml-auto ${small}`}
              icon={<WandSparkles className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => {
                close();
                change((c) => withUsualPorts(c, d.key));
              }}
            >
              {p.giveBack}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function LinkSettings({
  device: d,
  link,
  count,
  faces,
  onClose,
}: {
  device: DeviceFace;
  link: Link;
  count: number;
  faces: readonly SwitchFace[];
  onClose: () => void;
}) {
  const T = useT();
  const s = T.wizard.devicePorts;
  const p = T.wizard.serverPorts;
  const l = T.wizard.portLayout;
  const config = useProject((x) => x.config);
  const change = useProject((x) => x.changeSwitches);
  const setCable = useProject((x) => x.setDeviceCable);
  const [first] = link.ports;
  const face = faces.find((f) => f.id === first!.on)!;
  const port = face.ports.find((x) => x.cable?.key === first!.cable.key);
  const numbers = link.ports.map((x) => x.n);
  const able = !d.fixed && canLacpFor(config, d.key, numbers);
  return (
    <>
      {port ? (
        <CableVlans face={face} faces={faces} ports={[port]} />
      ) : (
        <p className={muted}>{s.noPort}</p>
      )}
      <div className="grid grid-cols-2 items-end gap-x-3">
        <Field label={p.speed}>
          {(id) => (
            <select
              id={id}
              value={d.speed}
              className={inputClass}
              onChange={(e) => setCable(d.key, { speed: e.target.value as NicSpeed })}
            >
              {NIC_SPEEDS.map((x) => (
                <option key={x} value={x}>
                  {T.common.num(NIC_SPEED_LABEL[x])}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={p.connector}>
          {(id) => (
            <select
              id={id}
              // As it is at the switch: there it became one that goes into the port.
              value={link.ports[0]?.cable.kind ?? d.run.cable.kind}
              className={inputClass}
              onChange={(e) => setCable(d.key, { kind: e.target.value as CableKind })}
            >
              {cableKinds(d.speed).map((k) => (
                <option key={k} value={k}>
                  {plugName(plugOf(k), d.speed)}, {T.wizard.cable.row[k]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {count > 1 && <p className={muted}>{s.allAlike}</p>}
      {link.ports.length > 1 && (
        <Field label={l.lanes.how}>
          {(id) => (
            <select
              id={id}
              value={link.lacp ? '802.3ad' : 'active-backup'}
              className={inputClass}
              onChange={(e) => {
                const lacp = e.target.value === '802.3ad';
                change((c) => withDeviceLacp(c, d.key, count, numbers[0]!, lacp));
              }}
            >
              <option value="802.3ad" disabled={!able}>
                {`${l.together} (LACP)${able ? '' : `, ${l.switchNoLacp}`}`}
              </option>
              <option value="active-backup">{`${l.spare} (active-backup)`}</option>
            </select>
          )}
        </Field>
      )}
      <Uplink device={d} count={count} />
      <div className="flex flex-wrap gap-2">
        {link.ports.length > 1 && (
          <Button
            className={small}
            title={p.splitText}
            icon={<Unlink2 className="h-3.5 w-3.5" aria-hidden />}
            onClick={() => {
              onClose();
              change((c) => withoutDeviceBond(c, d.key, count, numbers[0]!));
            }}
          >
            {p.splitBond}
          </Button>
        )}
        <Button
          className={small}
          onClick={() => {
            onClose();
            const el = document.querySelector<HTMLElement>(`[data-switch="${first!.on}"]`);
            if (el) scrollToElement(el);
            lightCables(link.ports.map((x) => x.cable.key));
          }}
        >
          {p.toSwitch}
        </Button>
      </div>
    </>
  );
}

/** The switches of the device, as under Storage and Backup. */
function Uplink({ device: d, count }: { device: DeviceFace; count: number }) {
  const s = useT().wizard.devicePorts;
  const config = useProject((x) => x.config);
  const updateBackup = useProject((x) => x.updateBackup);
  const changeStorages = useProject((x) => x.changeStorages);
  if (switchCount(config) < 2 || count < 2 || d.fixed) return null;
  if (d.run.storage === undefined)
    return (
      <UplinkSwitches
        label={s.goesTo}
        dual={config.backup.dualUplink}
        current={backupSwitch(config)}
        pairStart={pickedIndex(config, config.backup.uplink)}
        onChange={({ dual, pick }) => updateBackup({ dualUplink: dual, uplink: pick })}
      />
    );
  const store = planStorages(config).find((x) => x.id === d.run.storage)!;
  const { uplink } = storageDetails(config, store);
  return (
    <UplinkSwitches
      label={s.goesTo}
      dual={uplink.dual}
      current={storageSwitch(config, store)}
      pairStart={pickedIndex(config, uplink.pick)}
      onChange={(next) => changeStorages((c) => withUplink(c, store, next))}
    />
  );
}
