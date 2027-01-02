// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Plus, Trash2 } from 'lucide-react';
import { qdeviceSwitch } from '../../engine/switchFailure.ts';
import { useT } from '../../i18n/index.ts';
import { derive, isTwoSites } from '../../model/derive.ts';
import { pickedIndex } from '../../model/switches.ts';
import { useProject } from '../../store/projectStore.ts';
import { QDeviceGuideView } from '../output/QDeviceGuideView.tsx';
import { Button } from '../ui/Button.tsx';
import { Fold } from '../ui/Fold.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { PanelRow } from '../ui/SubPanel.tsx';
import { DeviceAddress } from './DeviceAddress.tsx';
import { UplinkSwitches } from './UplinkSwitches.tsx';

const dot = 'h-4 w-4 rounded-full border-2';
/** Up to this many votes are drawn one by one. */
const DRAWN = 16;

/** Who decides when servers no longer see each other, and the QDevice as one more vote. */
export function VotesSection() {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateCluster);
  const t = useT();
  const v = t.serverList.votes;
  const c = t.wizard.cluster;
  const { cluster } = config;
  const { nodeCount, hasQDevice, qdeviceVotes, expectedVotes, quorum } = derive(config);
  const even = nodeCount % 2 === 0;
  // There the vote from a third place is what carries either room, as the design check has it.
  const rooms = isTwoSites(config);
  const why = even ? c.qdeviceHintEven : c.qdeviceHintOdd(nodeCount - 1);
  return (
    <FormSection id="quorum" title={t.wizard.guide.titles.quorum} terms={['quorum', 'qdevice']}>
      <div className="divide-y divide-slate-200 rounded-sm border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          {expectedVotes <= DRAWN && (
            <span aria-hidden className="flex flex-wrap items-center gap-1.5">
              {Array.from({ length: nodeCount }, (_, i) => (
                <span key={i} className={`${dot} border-sky-500 bg-sky-500/40`} />
              ))}
              {hasQDevice && (
                <span className="ml-1.5 flex gap-1.5 border-l border-slate-300 pl-3 dark:border-slate-700">
                  {Array.from({ length: qdeviceVotes }, (_, i) => (
                    <span key={i} className={`${dot} border-violet-500 bg-violet-500/40`} />
                  ))}
                </span>
              )}
            </span>
          )}
          <span className="text-sm">
            {v.count(expectedVotes, quorum)}
            {hasQDevice && ` ${v.withQdevice(qdeviceVotes)}`}
          </span>
        </div>
        <div
          data-field="cluster.qdevice"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
        >
          {hasQDevice ? (
            <>
              <span className="text-sm font-semibold">QDevice</span>
              <Info of="QDevice">{why}</Info>
              <Button
                variant="danger"
                className="ml-auto px-1.5! py-1.5!"
                icon={<Trash2 className="h-4 w-4" aria-hidden />}
                aria-label={v.remove}
                title={v.remove}
                onClick={() => update({ qdevice: 'none' })}
              />
            </>
          ) : (
            <>
              <Button
                variant={even ? 'primary' : 'secondary'}
                icon={<Plus className="h-4 w-4" aria-hidden />}
                onClick={() => update({ qdevice: 'available' })}
              >
                {v.add}
              </Button>
              <span
                className={`min-w-0 flex-1 basis-60 text-[13px] ${even ? 'font-medium text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {even ? v.needed(nodeCount) : rooms ? v.rooms : v.notNeeded}{' '}
                <Info of="QDevice">{why}</Info>
              </span>
            </>
          )}
        </div>
        {hasQDevice && !even && (
          <p
            className={`px-4 py-3 text-[13px] ${rooms ? '' : 'font-medium text-amber-800 dark:text-amber-300'}`}
          >
            {/* Without its votes, every server is needed: it holds one less than there are. */}
            {rooms ? v.oddRooms(nodeCount) : v.odd(nodeCount, Math.floor((nodeCount - 1) / 2))}
          </p>
        )}
        {hasQDevice && (
          <PanelRow>
            <DeviceAddress kind="qdevice" field="cluster.qdeviceAddress" />
            {config.network.switch.redundantSwitches && (
              <UplinkSwitches
                field="cluster.qdeviceDualUplink"
                label={c.qdeviceDualLabel}
                hint={c.qdeviceDualDescription}
                dual={cluster.qdeviceDualUplink}
                current={qdeviceSwitch(config)}
                pairStart={pickedIndex(config, cluster.qdeviceUplink)}
                onChange={({ dual, pick }) =>
                  update({ qdeviceDualUplink: dual, qdeviceUplink: pick })
                }
              />
            )}
          </PanelRow>
        )}
        {(even || hasQDevice) && (
          <PanelRow cols={1}>
            <Fold title={c.qdeviceGuide} text={c.qdeviceGuideText}>
              <QDeviceGuideView explain />
            </Fold>
          </PanelRow>
        )}
      </div>
    </FormSection>
  );
}
