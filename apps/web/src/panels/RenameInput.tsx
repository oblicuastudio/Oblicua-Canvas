import { useEffect, useRef, useState } from 'react';

/**
 * Campo para renombrar en el lugar: Enter confirma, Esc cancela y perder el foco confirma.
 * Las teclas no llegan a la lista que lo contiene (que las usaría para navegar).
 */
export function RenameInput({
  label,
  value,
  onCommit,
  onCancel,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (commit) onCommit(draft.trim());
    else onCancel();
  };

  return (
    <input
      ref={ref}
      className="rename-input"
      aria-label={label}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') finish(true);
        else if (event.key === 'Escape') finish(false);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onBlur={() => finish(true)}
    />
  );
}
