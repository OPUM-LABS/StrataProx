import type { ReactNode } from 'react';
import { VlanColor } from './VlanColor.tsx';

/**
 * Name, VLAN, subnet, who routes, and a button: one line on a wide panel, two on a narrow one. The
 * subnet always has room for `192.168.100.0/24`.
 */
export const NETWORK_COLS =
  '@min-[33rem]:grid-cols-[7.25rem_6.25rem_minmax(9rem,1fr)_minmax(6.25rem,8rem)_1.75rem] @min-[42rem]:grid-cols-[11rem_7rem_minmax(9.5rem,1fr)_9rem_2rem]';

/** Numbers and addresses are seen as a whole. */
const TIGHT = '[&_input]:px-2 [&_input]:text-[13px]';

/** One network of the table, whatever kind it is: every one looks the same. */
export function NetworkLine({
  name,
  vlan,
  color,
  subnet,
  routed,
  action,
  children,
}: {
  name: ReactNode;
  vlan: ReactNode;
  /** Its VLAN has a colour, as the ports of the switches show it; left out = it has no VLAN. */
  color?: { vlan: number | null; name: string } | undefined;
  subnet: ReactNode;
  routed: ReactNode;
  action?: ReactNode;
  /** Below the line, over its whole width. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div
        className={`grid grid-cols-[7rem_minmax(0,1fr)_2rem] items-start gap-x-2.5 gap-y-1.5 ${NETWORK_COLS}`}
      >
        <div className="col-span-2 min-w-0 self-center text-sm @min-[33rem]:col-span-1">{name}</div>
        <div className={`order-3 min-w-0 self-center @min-[33rem]:order-none ${TIGHT}`}>
          {color ? <VlanColor {...color}>{vlan}</VlanColor> : vlan}
        </div>
        <div
          className={`order-4 col-span-2 min-w-0 self-center @min-[33rem]:order-none @min-[33rem]:col-span-1 ${TIGHT}`}
        >
          {subnet}
        </div>
        <div className="order-5 col-span-3 min-w-0 self-center text-sm @min-[33rem]:order-none @min-[33rem]:col-span-1">
          {routed}
        </div>
        <div className="order-2 justify-self-end @min-[33rem]:order-none">{action}</div>
      </div>
      {children}
    </div>
  );
}
