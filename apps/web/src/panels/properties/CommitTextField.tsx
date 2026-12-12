import { useState } from 'react';

/** Campo de texto que confirma con Enter o al salir (un solo paso del historial). */
export function CommitTextField({
  label,
  caption,
  value,
  onCommit,
  className = 'text-field property-field',
  id,
  placeholder,
}: {
  id?: string;
  placeholder?: string;
  /** Nombre accesible del campo. */
  label: string;
  /** Texto visible junto al campo (si no, solo el nombre accesible). */
  caption?: string;
  value: string;
  onCommit: (value: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const commit = () => {
    if (draft === undefined) return;
    setDraft(undefined);
    if (draft !== value) onCommit(draft);
  };
  return (
    <label className={className}>
      {caption ? <span className="text-field__label">{caption}</span> : null}
      <input
        className="text-field__input"
        aria-label={label}
        {...(id ? { id } : {})}
        {...(placeholder ? { placeholder } : {})}
        value={draft ?? value}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          else if (event.key === 'Escape' && draft !== undefined) {
            // Descarta lo escrito sin cerrar el diálogo o el popover que lo contiene.
            event.stopPropagation();
            setDraft(undefined);
          }
        }}
        onBlur={commit}
      />
    </label>
  );
}
