import { useT } from '../../i18n/index.ts';
import { JumpRail } from '../ui/JumpRail.tsx';

/** The left column of “VMs & containers”: its sections in order. */
export function GuestsRail() {
  const t = useT().guests;
  return (
    <JumpRail
      label={t.chaptersNav}
      items={[
        { id: 'guests-decide', title: t.decide.title },
        { id: 'guests-builder', title: t.builder.title },
        { id: 'guests-list', title: t.list.title },
        { id: 'guests-check', title: t.check.title },
        { id: 'guests-vm', title: t.guide.vm.title },
        { id: 'guests-windows', title: t.guide.windows.title },
        { id: 'guests-container', title: t.guide.container.title },
        { id: 'guests-devices', title: t.devices.title },
        { id: 'guests-mistakes', title: t.guide.mistakes.title },
      ]}
    />
  );
}
