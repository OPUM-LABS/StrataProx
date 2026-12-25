import { inputClass } from '../ui/Field.tsx';
import { useLiveGuests } from './useLiveGuests.ts';

/** One of the guests that are on the servers. */
export function GuestSelect({
  label,
  empty,
  value,
  onChange,
}: {
  label: string;
  /** What stands there while none is chosen. */
  empty: string;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const list = useLiveGuests();
  return (
    <label className="flex w-fit max-w-full flex-col gap-1 text-sm font-medium">
      {label}
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        className={`${inputClass} w-auto! font-normal`}
      >
        <option value="">{empty}</option>
        {list.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name ? `${g.name} (${g.id})` : g.id} · {g.node}
          </option>
        ))}
      </select>
    </label>
  );
}
