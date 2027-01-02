import { RefreshCw } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Button } from '../ui/Button.tsx';
import { useReading } from './useReading.ts';

/** Reads the connected cluster again, from wherever its state is told; nothing without a connection. */
export function ReadNow() {
  const t = useT().service.reading;
  const reading = useReading('state');
  const canEdit = useMayEdit();
  if (!canEdit || (reading.cluster === undefined && reading.backup === undefined)) return null;
  return (
    <Button
      className="ml-auto shrink-0"
      icon={<RefreshCw className={`h-4 w-4 ${reading.busy ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />} // prettier-ignore
      disabled={reading.busy || reading.outdated}
      onClick={() => void reading.read()}
    >
      <span aria-live="polite">{reading.busy ? t.running : t.again}</span>
    </Button>
  );
}
