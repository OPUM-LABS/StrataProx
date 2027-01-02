// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { filesOf, uploadFile } from '../../lib/fileApi.ts';
import { guessKind, type FileList, type NewFile } from '../../lib/fileTypes.ts';
import { hasService } from '../../lib/service.ts';
import { ServiceFailure } from '../../lib/serviceApi.ts';
import { lookUpEnds } from '../../store/fileEnds.ts';

export interface Files {
  /** null = not known yet. */
  list: FileList | null;
  error: string | null;
  dismiss: () => void;
  /** Does something with them and looks again; whether it worked. */
  act: (work: () => Promise<unknown>) => Promise<boolean>;
  /** The one that is on its way. */
  sending: string | null;
  /** How many arrived; what did not, `error` says. */
  send: (files: readonly File[], about: Omit<NewFile, 'name' | 'kind'> & Partial<NewFile>) => Promise<number>; // prettier-ignore
}

const AGAIN_MS = 15_000;

/** What is kept for a customer, as far as whoever is signed in may see it; '' = none yet. */
export function useFiles(customer: string): Files {
  const t = useT();
  const errors = t.service.failures;
  const { notAdded } = t.files;
  const [known, setKnown] = useState<{ of: string; list: FileList } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const now = useRef(customer);
  useEffect(() => {
    now.current = customer;
  }, [customer]);
  const why = useCallback(
    (e: unknown) => errors[e instanceof ServiceFailure ? e.code : 'offline'],
    [errors],
  );
  const look = useCallback(async () => {
    if (!hasService || !customer) return;
    const list = await filesOf(customer);
    if (now.current === customer) setKnown({ of: customer, list });
  }, [customer]);
  useEffect(() => {
    // The page asks the service what it knows; nothing is set before it answers.
    look().catch((e: unknown) => setError(why(e)));
    // What the others do shows up here, too.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') look().catch(() => undefined);
    }, AGAIN_MS);
    return () => window.clearInterval(timer);
  }, [look, why]);
  const act = useCallback(
    async (work: () => Promise<unknown>) => {
      setError(null);
      try {
        await work();
        void lookUpEnds(true);
        await look();
        return true;
      } catch (e) {
        setError(why(e));
        // It may be another one by now.
        await look().catch(() => undefined);
        return false;
      }
    },
    [look, why],
  );
  const send = useCallback<Files['send']>(
    async (files, about) => {
      setError(null);
      const failed: string[] = [];
      let n = 0;
      for (const f of files) {
        setSending(f.name);
        try {
          await uploadFile(f, { name: f.name, kind: guessKind(f.name), ...about });
          n++;
        } catch (e) {
          failed.push(`${notAdded(f.name)}. ${why(e)}`);
        }
      }
      setSending(null);
      await look().catch((e: unknown) => failed.push(why(e)));
      if (failed.length > 0) setError(failed.join('\n'));
      return n;
    },
    [look, why, notAdded],
  );
  const list = known?.of === customer ? known.list : null;
  return { list, error, dismiss: () => setError(null), act, sending, send };
}
