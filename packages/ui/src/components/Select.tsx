import {
  Select as AriaSelect,
  Button,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  SelectValue,
} from 'react-aria-components';
import './Select.css';

export interface SelectOption<T extends string> {
  id: T;
  label: string;
}

export interface SelectProps<T extends string> {
  label: string;
  /** Oculta la etiqueta visualmente; sigue disponible para lectores de pantalla. */
  hideLabel?: boolean;
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Lista desplegable de opción única. */
export function Select<T extends string>({
  label,
  hideLabel = false,
  options,
  value,
  onChange,
}: SelectProps<T>) {
  return (
    <AriaSelect
      value={value}
      onChange={(key) => {
        const option = options.find((candidate) => candidate.id === key);
        if (option) onChange(option.id);
      }}
      className={'ob-select'}
    >
      <Label className={hideLabel ? 'ob-select__hidden-label' : 'ob-select__label'}>{label}</Label>
      <Button className={'ob-select__trigger'}>
        <SelectValue className={'ob-select__value'} />
        <svg viewBox="0 0 16 16" aria-hidden="true" className={'ob-select__chevron'}>
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </Button>
      <Popover className={'ob-select__popover'} offset={4}>
        <ListBox items={options} className={'ob-select__listbox'}>
          {(option) => (
            <ListBoxItem id={option.id} className={'ob-select__option'}>
              {option.label}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
