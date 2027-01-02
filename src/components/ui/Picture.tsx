// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';

/**
 * Small drawings above the text of a choice, one family for all of them. They speak the language of
 * the main drawing: dashed is not there yet, solid is there; a storage, Ceph and a backup have
 * their colours of there, and nothing is red, which means failed. A drawing never says something the text below does not say too, so it is
 * hidden from screen readers.
 */

const LINE = 'stroke-slate-600 dark:stroke-slate-400';
const BODY = `fill-slate-100 dark:fill-slate-800 ${LINE}`;
const DETAIL = 'fill-slate-500';
/** Of what is only planned. */
const PLANNED = '4 3';
const TONES = {
  storage: 'fill-traffic-storage/40 stroke-traffic-storage',
  ceph: 'fill-traffic-ceph/45 stroke-traffic-ceph',
  backup: 'fill-traffic-backup/45 stroke-traffic-backup',
} as const;
type Tone = keyof typeof TONES;
const CABLE = {
  storage: 'fill-none stroke-traffic-storage',
  backup: 'fill-none stroke-traffic-backup',
  vm: 'fill-none stroke-traffic-vm',
  plain: `fill-none ${LINE}`,
} as const;

interface At {
  x: number;
  y: number;
}

/** A server from the front: its disks at the left, its light at the right. */
function Server({
  x,
  y,
  w = 84,
  planned,
  on,
}: At & { w?: number; planned?: boolean; on?: boolean }) {
  const disks = w > 60 ? [0, 1, 2] : [0, 1];
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        width={w}
        height={18}
        rx={2}
        className={planned ? `fill-none ${LINE}` : BODY}
        strokeDasharray={planned ? PLANNED : undefined}
      />
      {planned ? (
        <path
          d={`M7 9h${disks.length * 9}`}
          className={`fill-none ${LINE}`}
          strokeDasharray="2 2"
        />
      ) : (
        disks.map((i) => (
          <rect key={i} x={6 + i * 9} y={5} width={6} height={8} className={DETAIL} />
        ))
      )}
      {!planned && (
        <circle
          cx={w - 8}
          cy={9}
          r={2.5}
          className={on ? 'fill-emerald-500' : 'fill-slate-400 dark:fill-slate-600'}
        />
      )}
    </g>
  );
}

/** What runs on it. Letters and not the logo of Proxmox, which is a trademark. */
function Pve({ x, y }: At) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={30} height={12} rx={2} className="fill-accent-500" />
      <text
        x={15}
        y={9.4}
        textAnchor="middle"
        className="fill-slate-950 text-[9.5px] font-semibold"
      >
        PVE
      </text>
    </g>
  );
}

function Disk({ x, y, tone }: At & { tone: Tone }) {
  return (
    <g transform={`translate(${x} ${y})`} className={TONES[tone]}>
      <path d="M0 4v11c0 4.5 24 4.5 24 0V4" />
      <ellipse cx={12} cy={4} rx={12} ry={3.5} />
    </g>
  );
}

function Folder({ x, y, tone }: At & { tone: Tone }) {
  return <path d={`M${x} ${y}h9l3 3.5h14v13h-26z`} className={TONES[tone]} />;
}

/** A device that holds many disks. */
function Shelf({ x, y, w, children }: At & { w: number; children: ReactNode }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={24} rx={2} className={BODY} />
      {children}
    </g>
  );
}

/** What the servers are plugged into, with its ports. */
const Switch = () => (
  <g transform="translate(26 52)">
    <rect width={108} height={14} rx={2} className={BODY} />
    {[8, 18, 28, 38, 48, 58, 68, 78, 88].map((x) => (
      <rect key={x} x={x} y={4} width={6} height={6} className={DETAIL} />
    ))}
  </g>
);

const ROWS = [5, 27, 49];
const THREE = [8, 59, 110];
/** Three servers above, for what they have together. */
const Servers = () => THREE.map((x) => <Server key={x} x={x} y={4} w={42} on />);
/** Two servers with something of their own each. */
const Two = ({ children }: { children: (x: number) => ReactNode }) =>
  [16, 94].map((x) => (
    <g key={x}>
      <Server x={x} y={6} w={50} on />
      {children(x + 13)}
    </g>
  ));
const Rooms = ({ children }: { children: ReactNode }) => (
  <>
    {[5, 101].map((x) => (
      <rect key={x} x={x} y={5} width={54} height={62} className={`fill-none ${LINE}`} />
    ))}
    {children}
  </>
);
const Rack = ({ planned }: { planned?: boolean }) => (
  <>
    <rect
      x={58}
      y={2}
      width={44}
      height={68}
      rx={2}
      className={`fill-none ${LINE}`}
      strokeDasharray={planned ? PLANNED : undefined}
    />
    {(planned ? [] : [10, 20, 44, 54]).map((y) => (
      <rect key={y} x={63} y={y} width={34} height={7} className={DETAIL} />
    ))}
    {planned && (
      <path
        d="M80 28v16M72 36h16"
        className="fill-none stroke-accent-600 dark:stroke-accent-500"
        strokeWidth={2}
      />
    )}
  </>
);

const DRAWN = {
  'servers-planned': ROWS.map((y) => <Server key={y} x={38} y={y} planned />),
  'servers-bare': ROWS.map((y) => <Server key={y} x={38} y={y} />),
  'servers-installed': ROWS.map((y) => (
    <g key={y}>
      <Server x={38} y={y} on />
      <Pve x={76} y={y + 3} />
    </g>
  )),
  'storage-zfs': (
    <>
      <Two>{(x) => <Disk x={x} y={38} tone="storage" />}</Two>
      <path d="M58 48h42M93 42l8 6-8 6" className={CABLE.storage} />
    </>
  ),
  'storage-lvm': <Two>{(x) => <Disk x={x} y={38} tone="storage" />}</Two>,
  'storage-dir': <Two>{(x) => <Folder x={x} y={38} tone="storage" />}</Two>,
  'storage-ceph': (
    <>
      <Servers />
      <rect
        x={4}
        y={30}
        width={152}
        height={36}
        rx={3}
        className="fill-traffic-ceph/15 stroke-traffic-ceph"
      />
      {THREE.map((x) => (
        <Disk key={x} x={x + 9} y={38} tone="ceph" />
      ))}
    </>
  ),
  'storage-san': (
    <>
      <Servers />
      <path
        d="M22 22L62 44M34 22L98 44M73 22L62 44M85 22L98 44M124 22L62 44M136 22L98 44"
        className={CABLE.storage}
      />
      <Shelf x={38} y={44} w={84}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect key={i} x={7 + i * 9} y={5} width={5} height={14} className={TONES.storage} />
        ))}
      </Shelf>
    </>
  ),
  'storage-nas': (
    <>
      <Servers />
      <path d="M29 22v10h102V22M80 22v22" className={CABLE.storage} />
      <Shelf x={54} y={44} w={52}>
        <Folder x={13} y={4} tone="storage" />
      </Shelf>
    </>
  ),
  'cabling-direct': (
    <>
      <path d="M50 13h9M101 13h9M20 22v10h120V22" className={CABLE.storage} strokeWidth={2} />
      <path d="M36 22v30M80 22v30M124 22v30" className={CABLE.vm} />
      <Servers />
      <Switch />
    </>
  ),
  'cabling-switched': (
    <>
      <path d="M22 22L40 52M74 22v30M118 22v30" className={CABLE.storage} strokeWidth={2} />
      <path d="M38 22L52 52M86 22v30M136 22L128 52" className={CABLE.vm} />
      <Servers />
      <Switch />
    </>
  ),
  'cabling-few': (
    <>
      <path d="M30 22L44 52M80 22v30M130 22L116 52" className={CABLE.vm} />
      <Servers />
      <Switch />
    </>
  ),
  'cabling-direct-2': (
    <>
      <path d="M66 15h28" className={CABLE.storage} strokeWidth={2} />
      <path d="M41 24v28M119 24v28" className={CABLE.vm} />
      <Two>{() => null}</Two>
      <Switch />
    </>
  ),
  'cabling-switched-2': (
    <>
      <path d="M33 24v28M111 24v28" className={CABLE.storage} strokeWidth={2} />
      <path d="M49 24v28M127 24v28" className={CABLE.vm} />
      <Two>{() => null}</Two>
      <Switch />
    </>
  ),
  'cabling-few-2': (
    <>
      <path d="M41 24v28M119 24v28" className={CABLE.vm} />
      <Two>{() => null}</Two>
      <Switch />
    </>
  ),
  'racks-none': (
    <>
      <Server x={38} y={14} />
      <Server x={38} y={34} />
      <path d="M26 54h108M34 54v14M126 54v14" className={CABLE.plain} strokeWidth={2} />
    </>
  ),
  'racks-existing': <Rack />,
  'racks-new': <Rack planned />,
  'rooms-direct': (
    <Rooms>
      <Server x={10} y={27} w={44} />
      <Server x={106} y={27} w={44} />
      <path d="M54 32h52M54 40h52" className={CABLE.vm} strokeWidth={2} />
    </Rooms>
  ),
  'rooms-fibre': (
    <Rooms>
      <Server x={10} y={12} w={44} />
      <Server x={106} y={12} w={44} />
      <path d="M32 30v17h21M128 30v17h-21" className={CABLE.vm} strokeWidth={2} />
      {/* Sockets in the walls, and the line that is there already between them. */}
      <path d="M65 43h30M65 51h30" className="fill-none stroke-emerald-500" strokeWidth={2} />
      {[53, 95].map((x) => (
        <g key={x}>
          <rect x={x} y={36} width={12} height={22} rx={2} className={BODY} />
          <circle cx={x + 6} cy={43} r={2.5} className="fill-emerald-500" />
          <circle cx={x + 6} cy={51} r={2.5} className="fill-emerald-500" />
        </g>
      ))}
    </Rooms>
  ),
  'rooms-none': (
    <Rooms>
      <Server x={10} y={27} w={44} />
      <Server x={106} y={27} w={44} />
      <path d="M62 36h36" className={CABLE.plain} strokeDasharray={PLANNED} />
    </Rooms>
  ),
  'backup-dedicated': (
    <>
      <Server x={6} y={16} w={50} on />
      <Server x={6} y={38} w={50} on />
      <path d="M56 36h36M85 30l8 6-8 6" className={CABLE.backup} />
      <rect x={98} y={14} width={54} height={44} rx={2} className={BODY} />
      <Disk x={113} y={26} tone="backup" />
    </>
  ),
  'backup-vm': (
    <>
      <Server x={10} y={26} w={50} on />
      <rect x={72} y={6} width={78} height={60} rx={2} className={BODY} />
      {/* One of the VMs in it: solid, as it is no plan. */}
      <rect x={80} y={13} width={62} height={36} rx={2} className={`fill-none ${LINE}`} />
      <text
        x={96}
        y={35}
        textAnchor="middle"
        className="fill-slate-700 text-[11px] font-semibold dark:fill-slate-300"
      >
        VM
      </text>
      <Disk x={111} y={21} tone="backup" />
      <path d="M80 57h18" className={CABLE.plain} strokeWidth={4} />
      <circle cx={142} cy={57} r={2.5} className="fill-emerald-500" />
    </>
  ),
  'backup-remote': (
    <>
      <Server x={6} y={16} w={50} on />
      <Server x={6} y={38} w={50} on />
      <path d="M56 36h36M85 30l8 6-8 6" className={CABLE.backup} />
      <path d="M96 30L126 8l30 22M101 27v38h50V27" className={CABLE.plain} />
      <Disk x={114} y={36} tone="backup" />
    </>
  ),
  'start-new': (
    <>
      {[16, 38].map((y) => (
        <Server key={y} x={20} y={y} planned />
      ))}
      <path
        d="M112 52l3-10 22-22 7 7-22 22zM131 26l7 7"
        className="fill-accent-500/30 stroke-accent-600 dark:stroke-accent-500"
      />
    </>
  ),
  'start-running': (
    <>
      {[16, 38].map((y) => (
        <Server key={y} x={20} y={y} on />
      ))}
      <circle
        cx={112}
        cy={32}
        r={16}
        className="fill-accent-500/20 stroke-accent-600 dark:stroke-accent-500"
        strokeWidth={2}
      />
      <path
        d="M124 44l14 14"
        className="fill-none stroke-accent-600 dark:stroke-accent-500"
        strokeWidth={4}
      />
    </>
  ),
  'start-sample': (
    <>
      {/* A picture of a cluster, and an eye: nothing of one's own is in it. */}
      <rect x={8} y={5} width={82} height={52} rx={3} className={`fill-none ${LINE}`} />
      <path d="M49 57v8M33 66h32" className={CABLE.plain} strokeWidth={2} />
      {[12, 34].map((y) => (
        <Server key={y} x={20} y={y} w={58} on />
      ))}
      <path
        d="M100 36c12-17 38-17 50 0c-12 17-38 17-50 0z"
        className="fill-accent-500/20 stroke-accent-600 dark:stroke-accent-500"
        strokeWidth={2}
      />
      <circle cx={125} cy={36} r={6.5} className="fill-accent-600 dark:fill-accent-500" />
    </>
  ),
  'start-file': (
    <>
      <path d="M52 4h34l14 14v50H52z" className={BODY} />
      <path d="M86 4v14h14M61 30h28M61 40h28M61 50h18" className={CABLE.plain} />
      <path
        d="M116 58V26M108 34l8-9 8 9"
        className="fill-none stroke-accent-600 dark:stroke-accent-500"
        strokeWidth={2.5}
      />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type PictureOf = keyof typeof DRAWN;

export function Picture({ of }: { of: PictureOf }) {
  return (
    <svg
      viewBox="0 0 160 72"
      strokeWidth={1.5}
      strokeLinejoin="round"
      // On a phone it stands beside the text: several cards then fit on the screen.
      className="h-13 w-28 shrink-0 sm:mx-auto sm:h-21 sm:w-full sm:max-w-48"
      aria-hidden
      focusable="false"
    >
      {DRAWN[of]}
    </svg>
  );
}
