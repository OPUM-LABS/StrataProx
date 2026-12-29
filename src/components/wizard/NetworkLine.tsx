import type { ReactNode } from 'react';

/** Name, VLAN, subnet, who routes, and a button: one line on a wide panel, two on a narrow one. */
export const NETWORK_COLS = '@lg:grid-cols-[8.5rem_6.75rem_minmax(0,1fr)_minmax(0,8rem)_2rem]';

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
  /** Of its VLAN, as the ports of the switches show it. */
  color?: string | undefined;
  subnet: ReactNode;
  routed: ReactNode;
  action?: ReactNode;
  /** Below the line, over its whole width. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div
        className={`grid grid-cols-[6.75rem_minmax(0,1fr)_2rem] items-start gap-x-3 gap-y-1.5 ${NETWORK_COLS}`}
      >
        <div className="col-span-2 min-w-0 self-center text-sm @lg:col-span-1">{name}</div>
        <div
          className={`order-3 min-w-0 self-center @lg:order-none ${color ? 'rounded-l-md border-l-4' : ''}`}
          style={color ? { borderColor: color } : undefined}
        >
          {vlan}
        </div>
        <div className="order-4 col-span-2 min-w-0 self-center @lg:order-none @lg:col-span-1">
          {subnet}
        </div>
        <div className="order-5 col-span-3 min-w-0 self-center text-sm @lg:order-none @lg:col-span-1">
          {routed}
        </div>
        <div className="order-2 justify-self-end @lg:order-none">{action}</div>
      </div>
      {children}
    </div>
  );
}
