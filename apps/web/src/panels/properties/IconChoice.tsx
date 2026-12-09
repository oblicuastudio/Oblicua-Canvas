import type { ReactNode } from 'react';
import {
  type Key,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  TooltipTrigger,
} from 'react-aria-components';

export interface IconChoiceOption<T extends string> {
  readonly id: T;
  /** Nombre accesible y texto del tooltip. */
  readonly label: string;
  /** Ícono; sin él, se muestra `text` (o `label`). */
  readonly icon?: ReactNode;
  /** Texto corto en lugar de un ícono ("PNG", "2×"). */
  readonly text?: string;
}

/**
 * Elección entre pocas opciones con botones a la vista (como en Figma), en lugar de un
 * desplegable. Es un grupo de radios: con las flechas se cambia de opción. Si el valor es mixto
 * (varias capas con valores distintos), no queda ninguna marcada.
 */
export function IconChoice<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly IconChoiceOption<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={value === undefined ? [] : [value]}
      onSelectionChange={(keys: Set<Key>) => {
        const [next] = keys;
        if (next !== undefined) onChange(String(next) as T);
      }}
      className={['icon-choice', className].filter(Boolean).join(' ')}
    >
      {options.map((option) => (
        <TooltipTrigger key={option.id} delay={500} closeDelay={0}>
          <ToggleButton
            id={option.id}
            aria-label={option.label}
            className="icon-choice__option"
            data-text={option.icon ? undefined : ''}
          >
            {option.icon ?? <span>{option.text ?? option.label}</span>}
          </ToggleButton>
          <Tooltip offset={6} className="ob-toolrail__tooltip icon-choice__tooltip">
            {option.label}
          </Tooltip>
        </TooltipTrigger>
      ))}
    </ToggleButtonGroup>
  );
}

/** Íconos de tipo de pintura: una muestra chica de cada uno, como los de Figma. */
export function PaintKindIcon({ kind }: { kind: string }) {
  return <span className="paint-kind-icon" data-kind={kind} aria-hidden="true" />;
}

/** Íconos de trazo dibujados a mano (Lucide no los tiene). */
export function StrokeIcon({
  kind,
}: {
  kind:
    | 'inside'
    | 'center'
    | 'outside'
    | 'cap-none'
    | 'cap-round'
    | 'cap-square'
    | 'join-miter'
    | 'join-round'
    | 'join-bevel';
}) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
  } as const;
  switch (kind) {
    case 'inside':
    case 'center':
    case 'outside': {
      const inset = kind === 'inside' ? 4.5 : kind === 'center' ? 3 : 1.5;
      return (
        <svg {...common} aria-hidden="true">
          <rect
            x="3"
            y="3"
            width="10"
            height="10"
            rx="1"
            strokeWidth="1"
            strokeDasharray="1.5 1.5"
          />
          <rect
            x={inset}
            y={inset}
            width={16 - inset * 2}
            height={16 - inset * 2}
            rx="1.5"
            strokeWidth="1.75"
          />
        </svg>
      );
    }
    case 'cap-none':
    case 'cap-round':
    case 'cap-square':
      return (
        <svg {...common} aria-hidden="true">
          <line
            x1="4"
            y1="8"
            x2="12"
            y2="8"
            strokeWidth="4"
            strokeLinecap={kind === 'cap-none' ? 'butt' : kind === 'cap-round' ? 'round' : 'square'}
          />
          <line x1="12" y1="3" x2="12" y2="13" strokeWidth="1" strokeDasharray="1.5 1.5" />
        </svg>
      );
    default:
      return (
        <svg {...common} aria-hidden="true">
          <polyline
            points="3,13 3,3 13,3"
            strokeWidth="3.5"
            strokeLinejoin={
              kind === 'join-miter' ? 'miter' : kind === 'join-round' ? 'round' : 'bevel'
            }
          />
        </svg>
      );
  }
}
