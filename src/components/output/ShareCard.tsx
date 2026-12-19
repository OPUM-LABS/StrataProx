import { Check } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { copyText } from '../../lib/clipboard.ts';
import { encodeShare, shareUrl } from '../../lib/shareLink.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Toggle } from '../ui/Toggle.tsx';

/** Links longer than this are cut by some chat tools and mail programs. */
const SAFE_LENGTH = 2000;

/** The project as a link (PLAN.md v1.5 item 7); server facts and guests only when chosen. */
export function ShareCard() {
  const state = useProject((s) => s);
  const hasServers = Object.keys(state.servers).length > 0;
  const [servers, setServers] = useState(false);
  const hasGuests = state.guests.length > 0;
  const [guests, setGuests] = useState(false);
  const [url, setUrl] = useState('');
  // The link last copied: a changed project makes a new link, no longer copied.
  const [copiedUrl, setCopiedUrl] = useState('');
  const copied = url !== '' && copiedUrl === url;
  const t = useT();
  const s = t.projects.share;
  const linkId = useId();
  const lengthId = useId();

  useEffect(() => {
    let current = true;
    void encodeShare(pickProjectData(state), {
      servers: servers && hasServers,
      guests: guests && hasGuests,
    }).then((payload) => {
      if (current) setUrl(shareUrl(payload, window.location));
    });
    return () => {
      current = false;
    };
  }, [state, servers, hasServers, guests, hasGuests]);

  return (
    <FormSection id="plan-share" title={s.title} description={s.text}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={linkId} className="sr-only">
          {s.link}
        </label>
        <input
          id={linkId}
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
          aria-describedby={lengthId}
          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
        />
        <Button
          variant="primary"
          icon={copied ? <Check className="h-4 w-4" /> : undefined}
          disabled={!url}
          onClick={() => void copyText(url).then((ok) => setCopiedUrl(ok ? url : ''))}
        >
          {copied ? s.copied : s.copy}
        </Button>
      </div>
      <p id={lengthId} className="text-xs text-slate-600 dark:text-slate-400" aria-live="polite">
        {s.length(url.length)}
        {url.length > SAFE_LENGTH && (
          <span className="mt-1 block text-amber-800 dark:text-amber-300">{s.long}</span>
        )}
      </p>
      {hasServers && (
        <Toggle
          label={s.includeServers}
          description={s.includeServersDescription}
          checked={servers}
          onChange={setServers}
        />
      )}
      {hasGuests && (
        <Toggle
          label={s.includeGuests}
          description={s.includeGuestsDescription}
          checked={guests}
          onChange={setGuests}
        />
      )}
    </FormSection>
  );
}
