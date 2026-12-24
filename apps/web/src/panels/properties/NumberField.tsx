import type { ReactNode } from 'react';
import { useRef } from 'react';
import { NumberField as AriaNumberField, Group, Input } from 'react-aria-components';
import { useSession } from '../../document';

export interface NumberFieldProps {
  /** Marca el campo para llevarle el foco desde el lienzo. */
  field?: string;
  /** Nombre accesible (también el texto de la etiqueta si no hay `prefix`). */
  label: string;
  /** Etiqueta visible corta ("X", "W", un ícono); el nombre accesible sigue siendo `label`. */
  prefix?: ReactNode;
  /** `null`: los nodos tienen valores distintos ("Mixto"). */
  value: number | null;
  mixedLabel: string;
  minValue?: number;
  maxValue?: number;
  step?: number;
  /** Con `false`, lo escrito no se redondea al paso (las flechas mueven de a 1). */
  snap?: boolean;
  /** Cuánto cambia el valor por píxel al arrastrar la etiqueta. */
  scrubStep?: number;
  formatOptions?: Intl.NumberFormatOptions;
  isDisabled?: boolean;
  /** Valor escrito o cambiado con las flechas. */
  onChange: (value: number) => void;
  /** Arrastrar la etiqueta: empieza, cambia y termina (para hacerlo un solo paso del historial). */
  onScrubStart?: () => void;
  onScrub?: (value: number) => void;
  onScrubEnd?: () => void;
}

/**
 * Campo numérico del panel de propiedades. Se escribe, se cambia con las flechas (±1, ±10
 * con Mayús, lo hace React Aria) o se arrastra la etiqueta hacia los lados, como en Figma.
 * Sin `onScrub`, arrastrar usa `onChange` y la sesión junta todo el arrastre en un solo paso
 * del historial (ADR 0078).
 */
export function NumberField({
  field,
  label,
  prefix,
  value,
  mixedLabel,
  minValue,
  maxValue,
  step = 1,
  snap = true,
  scrubStep = step,
  formatOptions = { maximumFractionDigits: 2 },
  isDisabled = false,
  onChange,
  onScrubStart,
  onScrub,
  onScrubEnd,
}: NumberFieldProps) {
  const scrub = useRef<{ start: number; startX: number; value: number } | undefined>(undefined);
  const session = useSession();
  // Sin manejo propio del arrastre, cada cambio pasa por onChange en un alcance de fusión.
  const custom = onScrub !== undefined;
  const scrubTo = custom ? onScrub : onChange;
  const clamp = (next: number) =>
    Math.min(
      maxValue ?? Number.POSITIVE_INFINITY,
      Math.max(minValue ?? Number.NEGATIVE_INFINITY, next),
    );

  return (
    <AriaNumberField
      className="number-field"
      aria-label={label}
      data-field={field}
      value={value ?? Number.NaN}
      {...(minValue !== undefined ? { minValue } : {})}
      {...(maxValue !== undefined ? { maxValue } : {})}
      {...(snap ? { step } : {})}
      formatOptions={formatOptions}
      isDisabled={isDisabled}
      onChange={(next) => {
        if (Number.isFinite(next)) onChange(next);
      }}
    >
      <Group className="number-field__group">
        {prefix !== undefined ? (
          <span
            aria-hidden="true"
            className="number-field__prefix"
            onPointerDown={(event) => {
              if (isDisabled || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              const start = value ?? 0;
              scrub.current = { start, startX: event.clientX, value: start };
              if (custom) onScrubStart?.();
              else session?.setMergeScope(`arrastre:${label}:${Date.now()}`);
            }}
            onPointerMove={(event) => {
              const state = scrub.current;
              if (!state) return;
              const multiplier = event.shiftKey ? 10 : 1;
              const next = clamp(
                Math.round(
                  (state.start + (event.clientX - state.startX) * scrubStep * multiplier) / step,
                ) * step,
              );
              if (next === state.value) return;
              state.value = next;
              scrubTo(next);
            }}
            onPointerUp={() => {
              if (!scrub.current) return;
              scrub.current = undefined;
              if (custom) onScrubEnd?.();
              else session?.setMergeScope(undefined);
            }}
            onPointerCancel={() => {
              if (!scrub.current) return;
              scrub.current = undefined;
              if (custom) onScrubEnd?.();
              else session?.setMergeScope(undefined);
            }}
          >
            {prefix}
          </span>
        ) : null}
        <Input
          className="number-field__input"
          {...(value === null ? { placeholder: mixedLabel } : {})}
        />
      </Group>
    </AriaNumberField>
  );
}
