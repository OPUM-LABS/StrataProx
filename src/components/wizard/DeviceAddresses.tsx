import { useMemo } from 'react';
import { planDevices } from '../../engine/addressPlan.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { networkCidr } from '../../lib/ipv4.ts';
import { zodParser } from '../../lib/parsers.ts';
import { DeviceAddressSchema } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

// 127.x is this very server: no other could ever reach the device there.
const parseDevice = zodParser(
  DeviceAddressSchema.refine((a) => !/^(127|0)\./.test(a), {
    error: 'Enter an address the servers reach, not 127.x',
  }),
);

/** Every device outside the servers that needs an address; nothing without any. */
export function DeviceAddresses() {
  const t = useT();
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const devices = useMemo(() => planDevices(config, plan, locale), [config, plan, locale]);
  const p = t.wizard.ipPlan;
  const setAddresses = useProject((s) => s.setDeviceAddresses);
  const open = devices.flatMap((d) =>
    d.suggestion ? [{ ref: d.ref, address: d.suggestion }] : [],
  );
  if (devices.length === 0) return null;
  return (
    <SubPanel title={p.devices} field="network.addressing.devices">
      <PanelRow
        cols={1}
        note={open.length > 0 ? `${p.suggestionNote} ${p.devicesNote}` : p.devicesNote}
      >
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                <th className="pb-2 font-medium">{p.colDevice}</th>
                <th className="hidden w-36 pb-2 font-medium sm:table-cell">{p.colNetwork}</th>
                <th className="w-44 pb-2 font-medium sm:w-52">{p.colAddress}</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.key} className="align-top">
                  <td className="py-2.5 pr-3">{d.label}</td>
                  <td className="hidden py-2.5 pr-3 text-xs text-slate-600 sm:table-cell dark:text-slate-400">
                    {d.network ? (
                      <>
                        {t.common.labels.trafficRole[d.network.role]}
                        <span translate="no" className="block font-mono">
                          {networkCidr(d.network.subnet)}
                        </span>
                      </>
                    ) : (
                      t.engine.network.ipPlan.elsewhere
                    )}
                  </td>
                  <td className="py-1">
                    <ValidatedInput
                      value={d.address}
                      parse={parseDevice}
                      onCommit={(address) => setAddresses([{ ref: d.ref, address }])}
                      placeholder={d.suggestion ? p.suggestion(d.suggestion) : undefined}
                      ariaLabel={p.addressAria(d.label)}
                      mono
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {open.length > 0 && (
          <Button className="w-fit" onClick={() => setAddresses(open)}>
            {p.useSuggestions(open.length)}
          </Button>
        )}
      </PanelRow>
    </SubPanel>
  );
}
