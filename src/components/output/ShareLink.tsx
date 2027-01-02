// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEvaluation } from '../../engine/useEvaluation.ts';
import { Check } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { APP_SITE } from '../../lib/appInfo.ts';
import { copyText } from '../../lib/clipboard.ts';
import { encodeShare, shareContents, sharedProject, shareUrl } from '../../lib/shareLink.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ShareContents } from './ShareContents.tsx';

/** Links longer than this are cut by some chat tools and mail programs. */
const SAFE_LENGTH = 2083;

type Place = 'here' | 'public';

/** The project as a link (PLAN.md v1.5 item 7): what is in it, where it opens, and the link. */
export function ShareLink() {
  const state = useProject((s) => s);
  const { origin, pathname, hostname, host } = window.location;
  const isPublic = origin === APP_SITE.origin && pathname.startsWith(APP_SITE.pathname);
  // Nobody else gets to an address that means “this computer”.
  const onlyHere = /^(localhost|127\.|\[::1\])/.test(hostname);
  const [place, setPlace] = useState<Place>(onlyHere ? 'public' : 'here');
  const [names, setNames] = useState(true);
  const [servers, setServers] = useState(false);
  const [guests, setGuests] = useState(false);
  const [url, setUrl] = useState('');
  // The link last copied: a changed project makes a new link, no longer copied.
  const [copiedUrl, setCopiedUrl] = useState('');
  const copied = url !== '' && copiedUrl === url;
  const t = useT();
  const s = t.projects.share;
  const linkId = useId();
  const lengthId = useId();

  const { findings } = useEvaluation();
  // What was accepted for something that is no longer there says nothing to anybody.
  const project = useMemo(() => {
    const data = pickProjectData(state);
    const counts = new Set(findings.filter((f) => f.status === 'accepted').map((f) => f.ruleId));
    const riskAcceptances = Object.fromEntries(Object.entries(data.riskAcceptances).filter(([id]) => counts.has(id))); // prettier-ignore
    return { ...data, riskAcceptances };
  }, [state, findings]);
  const options = useMemo(() => ({ servers, guests, names }), [servers, guests, names]);
  const contents = useMemo(
    () => shareContents(sharedProject(project, options)),
    [project, options],
  );
  useEffect(() => {
    let current = true;
    void encodeShare(project, options).then((payload) => {
      if (current) setUrl(shareUrl(payload, place === 'public' ? APP_SITE : { origin, pathname }));
    });
    return () => {
      current = false;
    };
  }, [project, options, place, origin, pathname]);

  return (
    <div className="flex flex-col gap-4">
      <Toggle
        label={s.withoutNames}
        description={s.withoutNamesText}
        checked={!names}
        onChange={(out) => setNames(!out)}
      />
      {names && Object.keys(state.servers).length > 0 && (
        <Toggle
          label={s.includeServers}
          description={s.includeServersDescription}
          checked={servers}
          onChange={setServers}
        />
      )}
      {names && state.guests.length > 0 && (
        <Toggle
          label={s.includeGuests}
          description={s.includeGuestsDescription}
          checked={guests}
          onChange={setGuests}
        />
      )}
      <div role="group" aria-label={s.holds} className="flex flex-col gap-1">
        <p className="text-sm font-medium">{s.holds}</p>
        <ShareContents contents={contents} />
        <p className="text-xs text-slate-600 dark:text-slate-400">{s.never}</p>
      </div>
      {!isPublic && (
        <Segmented<Place>
          label={s.place}
          variant="cards"
          value={place}
          options={[
            { value: 'public', label: s.public, description: s.publicText },
            {
              value: 'here',
              label: s.here(host),
              description: onlyHere ? s.onlyHereText : s.hereText,
            },
          ]}
          onChange={setPlace}
        />
      )}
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
    </div>
  );
}
