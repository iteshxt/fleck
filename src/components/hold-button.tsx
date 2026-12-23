'use client';

/** Shows the original for as long as it is pressed, by pointer or keyboard. */
export function HoldButton({ holding, onHold, className }: { holding: boolean; onHold: (on: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      style={{ touchAction: 'none', WebkitTouchCallout: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      aria-pressed={holding}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onHold(true);
      }}
      onPointerUp={() => onHold(false)}
      onPointerCancel={() => onHold(false)}
      onKeyDown={(e) => {
        if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
        e.preventDefault();
        onHold(true);
      }}
      onKeyUp={() => onHold(false)}
      onBlur={() => holding && onHold(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      Hold to see the original
    </button>
  );
}
