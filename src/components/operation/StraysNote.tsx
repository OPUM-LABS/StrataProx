import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { openPage } from '../../lib/hashNav.ts';
import { straysOf } from '../../lib/strays.ts';
import { useProject } from '../../store/projectStore.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/** Guests a round has moved away and that are not back, with the way back; `node` = only of this server. */
export function StraysNote({ node }: { node?: number }) {
  const t = useT().home.open;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const leftRound = useProject((s) => s.leftRound);
  const busy = useProject((s) => s.updateRound !== undefined);
  const resume = useProject((s) => s.resumeLeft);
  const forget = useProject((s) => s.forgetLeft);
  const mayEdit = useMayEdit();
  const strays = useMemo(() => straysOf({ config, servers, ...(leftRound && { leftRound }) }), [config, servers, leftRound]); // prettier-ignore
  if (!strays || busy || (node !== undefined && node !== strays.node)) return null;
  const { host, guests } = strays;
  return (
    <Banner tone="warning" title={t.strays(guests.length, host)}>
      <p>
        {t.straysText(guests.map((g) => `${g.name || g.id} (${g.at || t.strayOff})`).join(', '))}
      </p>
      {mayEdit && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="primary"
            icon={<ArrowRight className="h-4 w-4" aria-hidden />}
            onClick={() => {
              resume();
              openPage({ view: 'maintenance', node: strays.node });
            }}
          >
            {t.straysBack}
          </Button>
          <Button onClick={forget}>{t.straysStay}</Button>
        </div>
      )}
    </Banner>
  );
}
