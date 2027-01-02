// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Component, type ReactNode } from 'react';
import { FolderOpen, RotateCcw, Undo2 } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { tellUndone } from '../../lib/undone.ts';
import { designHistory, useDesignHistory } from '../../store/useDesignHistory.ts';
import { Banner } from '../ui/Banner.tsx';
import { Button } from '../ui/Button.tsx';

/**
 * Catches what goes wrong while a page is drawn. Without it one mistake empties the whole window,
 * and as the project is opened again at the next start, for good (test round 10).
 */
export class PageGuard extends Component<
  {
    /** What it shows; something else is tried anew. */
    about: string;
    children: ReactNode;
  },
  { error: Error | null; about: string }
> {
  override state = { error: null as Error | null, about: this.props.about };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(
    { about }: { about: string },
    state: { error: Error | null; about: string },
  ) {
    return about === state.about ? null : { about, error: null };
  }

  override render() {
    const { error } = this.state;
    return error ? (
      <Broken error={error} onAgain={() => this.setState({ error: null })} />
    ) : (
      this.props.children
    );
  }
}

function Broken({ error, onAgain }: { error: Error; onAgain: () => void }) {
  const s = useT().app.broken;
  const { undo } = useDesignHistory();
  return (
    <div className="p-4">
      <Banner tone="error" title={s.title}>
        <p>{s.text}</p>
        <p className="mt-1">{undo ? s.undoText : s.versions}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {undo && (
            <Button
              variant="primary"
              icon={<Undo2 className="h-4 w-4" aria-hidden />}
              onClick={() => {
                designHistory.undo();
                tellUndone();
                onAgain();
              }}
            >
              {s.undo}
            </Button>
          )}
          <Button icon={<RotateCcw className="h-4 w-4" aria-hidden />} onClick={onAgain}>
            {s.again}
          </Button>
          <Button
            icon={<FolderOpen className="h-4 w-4" aria-hidden />}
            onClick={() => {
              window.location.hash = '#/projects';
              onAgain();
            }}
          >
            {s.projects}
          </Button>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer">{s.detail}</summary>
          <p translate="no" className="mt-1 font-mono text-xs wrap-anywhere">
            {error.message}
          </p>
        </details>
      </Banner>
    </div>
  );
}
