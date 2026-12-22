import { movedTo, rackPlan, type PlacedDevice } from '../../engine/rackPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { RackPlace } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

/** A device goes to another place; the others stay where they are from then on. */
export function useMoveDevice(onMoved: (text: string) => void) {
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateRacks);
  const locale = useLocale();
  const s = useT().wizard.racks;
  return (device: PlacedDevice, to: RackPlace) => {
    const plan = rackPlan(config, locale)!;
    const rack = plan.racks.find((r) => r.room === device.room && r.index === to.rack)!;
    update({ place: movedTo(config, plan, device.key, to).place });
    onMoved(s.moved(device.name, rack.name, to.at));
  };
}
