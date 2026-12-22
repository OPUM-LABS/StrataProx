import { PowerSection } from './PowerSection.tsx';
import { RacksSection } from './RacksSection.tsx';
import { RoomsSection } from './RoomsSection.tsx';

/** Where everything stands, in which rack, and its power: after all that stands there is known. */
export function RoomsStep() {
  return (
    <>
      <RoomsSection />
      <RacksSection />
      <PowerSection />
    </>
  );
}
