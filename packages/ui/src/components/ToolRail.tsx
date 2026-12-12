import type { ReactNode } from 'react';
import {
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Tooltip,
  TooltipTrigger,
} from 'react-aria-components';
import { Kbd } from './Kbd';
import './ToolRail.css';

export interface ToolRailItem<T extends string> {
  id: T;
  label: string;
  /** Tecla que activa la herramienta, por ejemplo "R". */
  shortcut?: string;
  icon: ReactNode;
}

export interface ToolRailProps<T extends string> {
  /** Nombre accesible de la barra completa, por ejemplo "Herramientas". */
  label: string;
  /** Nombre accesible del grupo de selección, por ejemplo "Herramienta activa". */
  groupLabel: string;
  items: readonly ToolRailItem<T>[];
  selected: T;
  onSelect: (id: T) => void;
  /** Vertical (por defecto) o horizontal, para una barra flotante. */
  orientation?: 'vertical' | 'horizontal';
}

/**
 * Barra de herramientas (vertical u horizontal). Es un grupo de opción única: siempre hay
 * exactamente una herramienta activa. Se recorre con flechas y cada botón
 * muestra su nombre y atajo en un tooltip.
 */
export function ToolRail<T extends string>({
  label,
  groupLabel,
  items,
  selected,
  onSelect,
  orientation = 'vertical',
}: ToolRailProps<T>) {
  return (
    <Toolbar
      aria-label={label}
      orientation={orientation}
      className={'ob-toolrail'}
      data-orientation={orientation}
    >
      <ToggleButtonGroup
        aria-label={groupLabel}
        orientation={orientation}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[selected]}
        onSelectionChange={(keys) => {
          const [first] = keys;
          const item = items.find((candidate) => candidate.id === first);
          if (item && item.id !== selected) onSelect(item.id);
        }}
        className={'ob-toolrail__group'}
      >
        {items.map((item) => (
          <TooltipTrigger key={item.id} delay={500} closeDelay={0}>
            <ToggleButton id={item.id} aria-label={item.label} className={'ob-toolrail__tool'}>
              {item.icon}
            </ToggleButton>
            <Tooltip
              placement={orientation === 'vertical' ? 'end' : 'bottom'}
              offset={8}
              className={'ob-toolrail__tooltip'}
            >
              <span>{item.label}</span>
              {item.shortcut ? <Kbd>{item.shortcut}</Kbd> : null}
            </Tooltip>
          </TooltipTrigger>
        ))}
      </ToggleButtonGroup>
    </Toolbar>
  );
}
