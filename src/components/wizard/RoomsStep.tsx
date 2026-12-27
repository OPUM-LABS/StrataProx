import { QuietContext } from '../ui/short.ts';
import { PowerSection } from './PowerSection.tsx';
import { RoomsSection } from './RoomsSection.tsx';

/** Where everything stands, in which rack, and its power: after all that stands there is known. */
export function RoomsStep() {
  return (
    <QuietContext value={true}>
      <RoomsSection />
      <PowerSection />
    </QuietContext>
  );
}
