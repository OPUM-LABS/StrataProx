import { FileUp } from 'lucide-react';
import { useId, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { hasService } from '../../lib/service.ts';
import { ReadServers } from '../service/ReadServers.tsx';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';

export interface CollectorText {
  source: string;
  text: string;
}

/**
 * Collector files by drop, file picker or paste, and with the self-hosted service straight
 * from the servers; hands their text on as is. `peers`: addresses the servers should ping.
 */
export function CollectorInput({
  onLoad,
  peers,
  service = true,
  pasting = true,
  dropText,
}: {
  onLoad: (items: CollectorText[]) => void;
  peers?: string[];
  service?: boolean;
  /** Also takes the text of a file. */
  pasting?: boolean;
  dropText?: string;
}) {
  const s = useT().wizard.inventory;
  const [paste, setPaste] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileId = useId();
  const pasteId = useId();

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    onLoad(
      await Promise.all([...files].map(async (f) => ({ source: f.name, text: await f.text() }))),
    );
  };

  return (
    <>
      {hasService && service && <ReadServers onLoad={onLoad} peers={peers} />}
      <div
        // Dropped here, a file is for this place and not for the import of the whole page.
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-5 text-center text-sm ${
          dragging
            ? 'border-accent-500 bg-accent-50 dark:bg-accent-950/30'
            : 'border-slate-300 dark:border-slate-700'
        }`}
      >
        <FileUp className="h-5 w-5 text-slate-500" aria-hidden />
        <p>{dropText ?? s.drop}</p>
        <label
          htmlFor={fileId}
          className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-100 focus-within:outline-2 focus-within:outline-accent-500 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          {s.choose}
          <input
            id={fileId}
            type="file"
            accept=".json,application/json"
            multiple
            className="sr-only"
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {pasting && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={pasteId} className="text-sm font-medium">
            {s.paste}
          </label>
          <textarea
            id={pasteId}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            rows={3}
            spellCheck={false}
            placeholder='{"strataprox":"collector", …}'
            className={`${inputClass} font-mono text-xs`}
          />
          <div>
            <Button
              disabled={paste.trim() === ''}
              onClick={() => {
                onLoad([{ source: s.pasted, text: paste }]);
                setPaste('');
              }}
            >
              {s.read}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
