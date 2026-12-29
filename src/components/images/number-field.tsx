import { useState } from 'react';

/** A number that can be cleared and typed freely, and counts once it makes sense. */
export function NumberField({ label, value, most, placeholder, onChange, onDone }: { label: string; value: number | null; most: number; placeholder?: string; onChange: (n: number | null) => void; onDone?: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text" inputMode="numeric" autoComplete="off" aria-label={label} placeholder={placeholder} value={draft ?? value ?? ''}
      onFocus={(e) => {
        setDraft(String(value ?? ''));
        e.target.select();
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        // Focus may move to a button now, which the same key press would then click
        e.preventDefault();
        e.currentTarget.blur();
        onDone?.();
      }}
      onChange={(e) => {
        const text = e.target.value.replace(/\D/g, '').slice(0, 6);
        setDraft(text);
        const n = Number(text);
        if (n > 0) onChange(Math.min(most, n));
        else if (placeholder) onChange(null);
      }}
    />
  );
}
