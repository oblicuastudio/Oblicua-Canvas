import { useLingui } from '@lingui/react/macro';
import {
  collectionsOf,
  createCollection,
  createVariable,
  resolveVariable,
  type Session,
  type UpdateCollectionArgs,
  updateCollection,
  updateVariable,
  variablesOf,
} from '@oblicua-canvas/core';
import type {
  Variable,
  VariableCollection,
  VariableMode,
  VariableValue,
} from '@oblicua-canvas/format';
import { Button as UiButton } from '@oblicua-canvas/ui';
import { Hash, type LucideIcon, Palette, Plus, ToggleLeft, Trash2, Type, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogTrigger,
  Heading,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
} from 'react-aria-components';
import { useViewStore } from './canvas/view-store';
import { useDocumentVersion } from './document';
import { ColorEditor } from './panels/properties/ColorEditor';
import { CommitTextField } from './panels/properties/CommitTextField';
import { NumberField } from './panels/properties/NumberField';
import { runCommand } from './panels/properties/run-command';
import { colorCss, VariablePicker } from './panels/properties/VariablePicker';
import { toHex } from './panels/properties/values';

type VariableType = Variable['type'];

const TYPE_ICONS: Record<VariableType, LucideIcon> = {
  color: Palette,
  number: Hash,
  string: Type,
  boolean: ToggleLeft,
};

const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const DEFAULT_VALUES: Record<VariableType, VariableValue> = {
  color: BLACK,
  number: 0,
  string: '',
  boolean: true,
};
const TYPES: VariableType[] = ['color', 'number', 'string', 'boolean'];

const isAlias = (value: VariableValue | undefined): value is { alias: string } =>
  typeof value === 'object' && value !== null && 'alias' in value;

/**
 * Diálogo "Variables locales" (como la tabla de variables de Figma): colecciones a la
 * izquierda; de la elegida, una fila por variable y una columna por modo.
 */
export function VariablesDialog({ session }: { session: Session }) {
  const { t } = useLingui();
  const open = useViewStore((state) => state.variablesOpen);
  const setOpen = useViewStore((state) => state.setVariablesOpen);

  return (
    <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="shortcuts__overlay">
      <Modal className="variables__modal">
        <Dialog className="variables">
          {({ close }) => (
            <>
              <header className="shortcuts__header">
                <Heading slot="title" className="shortcuts__title">
                  {t`Variables locales`}
                </Heading>
                <UiButton variant="ghost" onPress={close} aria-label={t`Cerrar`}>
                  <X aria-hidden="true" />
                </UiButton>
              </header>
              <VariablesBody session={session} />
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function VariablesBody({ session }: { session: Session }) {
  const { t } = useLingui();
  useDocumentVersion(session);
  const collections = collectionsOf(session.doc);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const current = collections.find((collection) => collection.id === selected) ?? collections[0];

  const addCollection = () => {
    const names = collections.map((collection) => collection.name);
    let n = collections.length + 1;
    while (names.includes(t`Colección ${n}`)) n++;
    const id = runCommand(session, createCollection, {
      name: t`Colección ${n}`,
      modeName: t`Modo 1`,
    });
    if (id !== undefined) setSelected(id);
  };

  return (
    <div className="variables__layout">
      <nav className="variables__collections" aria-label={t`Colecciones`}>
        <ul className="variables__collection-list">
          {collections.map((collection) => (
            <li key={collection.id}>
              <Button
                className="variables__collection"
                aria-pressed={collection.id === current?.id}
                onPress={() => setSelected(collection.id)}
              >
                {collection.name}
              </Button>
            </li>
          ))}
        </ul>
        <UiButton variant="ghost" className="variables__add" onPress={addCollection}>
          <Plus aria-hidden="true" />
          {t`Crear colección`}
        </UiButton>
      </nav>
      {current ? (
        <CollectionTable
          key={current.id}
          session={session}
          collection={current}
          onRemoved={() => setSelected(undefined)}
        />
      ) : (
        <p className="variables__empty">{t`Aún no hay colecciones. Crea una para empezar a definir variables.`}</p>
      )}
    </div>
  );
}

function CollectionTable({
  session,
  collection,
  onRemoved,
}: {
  session: Session;
  collection: VariableCollection;
  onRemoved: () => void;
}) {
  const { t } = useLingui();
  const variables = variablesOf(session.doc).filter(
    (variable) => variable.collectionId === collection.id,
  );
  const update = (args: Omit<UpdateCollectionArgs, 'collectionId'>) =>
    runCommand(session, updateCollection, { collectionId: collection.id, ...args });

  const typeName = (type: VariableType) =>
    type === 'color'
      ? t`Color`
      : type === 'number'
        ? t`Número`
        : type === 'string'
          ? t`Texto`
          : t`Booleano`;
  const freeName = (type: VariableType) => {
    const taken = new Set(variables.map((variable) => variable.name));
    const name = (n: number) =>
      type === 'color'
        ? t`Color ${n}`
        : type === 'number'
          ? t`Número ${n}`
          : type === 'string'
            ? t`Texto ${n}`
            : t`Booleano ${n}`;
    let n = variables.filter((variable) => variable.type === type).length + 1;
    while (taken.has(name(n))) n++;
    return name(n);
  };

  const addVariable = (type: VariableType) =>
    runCommand(session, createVariable, {
      collectionId: collection.id,
      name: freeName(type),
      type,
      value: DEFAULT_VALUES[type],
    });
  const addMode = () => {
    const names = collection.modes.map((mode) => mode.name);
    let n = collection.modes.length + 1;
    while (names.includes(t`Modo ${n}`)) n++;
    update({ addMode: t`Modo ${n}` });
  };

  return (
    <div className="variables__main">
      <div className="variables__toolbar">
        <CommitTextField
          className="text-field variables__collection-name"
          label={t`Nombre de la colección`}
          value={collection.name}
          onCommit={(name) => name.trim() && update({ name: name.trim() })}
        />
        <MenuTrigger>
          <UiButton variant="secondary" className="variables__add">
            <Plus aria-hidden="true" />
            {t`Crear variable`}
          </UiButton>
          <Popover className="file-menu__popover" placement="bottom start">
            <Menu
              className="file-menu"
              aria-label={t`Tipo de variable`}
              onAction={(key) => addVariable(key as VariableType)}
            >
              {TYPES.map((type) => (
                <MenuItem key={type} id={type} className="file-menu__item">
                  {typeName(type)}
                </MenuItem>
              ))}
            </Menu>
          </Popover>
        </MenuTrigger>
        <Button
          className="icon-button"
          aria-label={t`Eliminar la colección ${collection.name}`}
          onPress={() => {
            update({ remove: true });
            onRemoved();
          }}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>

      <div className="variables__scroll">
        <table className="variables__table">
          <thead>
            <tr>
              <th scope="col" className="variables__name-col">
                {t`Nombre`}
              </th>
              {collection.modes.map((mode) => (
                <th key={mode.id} scope="col" className="variables__mode-col">
                  <div className="variables__mode">
                    <CommitTextField
                      className="text-field variables__mode-name"
                      label={t`Nombre del modo ${mode.name}`}
                      value={mode.name}
                      onCommit={(name) =>
                        name.trim() &&
                        update({ renameMode: { modeId: mode.id, name: name.trim() } })
                      }
                    />
                    {collection.modes.length > 1 ? (
                      <Button
                        className="icon-button"
                        aria-label={t`Quitar el modo ${mode.name}`}
                        onPress={() => update({ removeMode: mode.id })}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </th>
              ))}
              <th scope="col" className="variables__add-col">
                <Button className="icon-button" aria-label={t`Agregar modo`} onPress={addMode}>
                  <Plus aria-hidden="true" />
                </Button>
              </th>
            </tr>
          </thead>
          <tbody>
            {variables.map((variable) => (
              <VariableRow
                key={variable.id}
                session={session}
                collection={collection}
                variable={variable}
                typeLabel={typeName(variable.type)}
              />
            ))}
          </tbody>
        </table>
        {variables.length === 0 ? (
          <p className="variables__empty">{t`Esta colección no tiene variables.`}</p>
        ) : null}
      </div>
    </div>
  );
}

function VariableRow({
  session,
  collection,
  variable,
  typeLabel,
}: {
  session: Session;
  collection: VariableCollection;
  variable: Variable;
  typeLabel: string;
}) {
  const { t } = useLingui();
  const Icon = TYPE_ICONS[variable.type];
  const name = variable.name;
  return (
    <tr>
      <th scope="row" className="variables__name-cell">
        <span className="variables__name">
          <Icon role="img" aria-label={typeLabel} className="variables__type" />
          <CommitTextField
            className="text-field variables__name-field"
            label={t`Nombre de la variable ${name}`}
            value={name}
            onCommit={(next) =>
              next.trim() &&
              runCommand(session, updateVariable, { variableId: variable.id, name: next.trim() })
            }
          />
          <Button
            className="icon-button"
            aria-label={t`Eliminar la variable ${name}`}
            onPress={() =>
              runCommand(session, updateVariable, { variableId: variable.id, remove: true })
            }
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </span>
      </th>
      {collection.modes.map((mode) => (
        <td key={mode.id} className="variables__value-cell">
          <ValueCell session={session} collection={collection} variable={variable} mode={mode} />
        </td>
      ))}
      <td />
    </tr>
  );
}

function ValueCell({
  session,
  collection,
  variable,
  mode,
}: {
  session: Session;
  collection: VariableCollection;
  variable: Variable;
  mode: VariableMode;
}) {
  const { t } = useLingui();
  const doc = session.doc;
  const value = variable.valuesByMode[mode.id];
  const name = variable.name;
  const label = t`${name} en ${mode.name}`;
  const set = (next: VariableValue) =>
    runCommand(session, updateVariable, {
      variableId: variable.id,
      value: { modeId: mode.id, value: next },
    });

  const aliasId = isAlias(value) ? value.alias : undefined;
  const aliasName = aliasId
    ? (variablesOf(doc).find((item) => item.id === aliasId)?.name ?? '')
    : undefined;

  const picker = (
    <VariablePicker
      session={session}
      type={variable.type}
      selected={aliasId}
      exclude={variable.id}
      modes={{ [collection.id]: mode.id }}
      label={t`Usar otra variable como valor de ${label}`}
      detachLabel={t`Quitar el alias`}
      {...(aliasName ? { chip: aliasName } : {})}
      onPick={(picked) => {
        if (picked) {
          set({ alias: picked });
          return;
        }
        // Quitar el alias deja el valor al que apuntaba.
        const resolved = resolveVariable(doc, variable.id, { [collection.id]: mode.id });
        set(resolved ?? DEFAULT_VALUES[variable.type]);
      }}
    />
  );

  if (aliasId !== undefined) return <div className="variables__cell">{picker}</div>;
  if (value === undefined) return null;

  let editor: ReactNode = null;
  if (variable.type === 'color' && typeof value === 'object' && 'r' in value) {
    const color = { ...value };
    editor = (
      <DialogTrigger>
        <Button
          className="paint-row__swatch variables__swatch"
          aria-label={t`${toHex(color)}, editar ${label}`}
        >
          <span className="paint-row__chip" style={{ background: colorCss(color) }} />
          <span className="paint-row__label">{toHex(color)}</span>
        </Button>
        <Popover className="paint-popover" placement="bottom start" offset={8}>
          <Dialog className="paint-popover__dialog" aria-label={label}>
            <ColorEditor value={color} onChange={set} />
          </Dialog>
        </Popover>
      </DialogTrigger>
    );
  } else if (variable.type === 'number' && typeof value === 'number') {
    editor = (
      <NumberField
        label={label}
        value={value}
        mixedLabel=""
        snap={false}
        formatOptions={{ maximumFractionDigits: 4 }}
        onChange={set}
      />
    );
  } else if (variable.type === 'string' && typeof value === 'string') {
    editor = (
      <CommitTextField
        className="text-field variables__text"
        label={label}
        value={value}
        onCommit={set}
      />
    );
  } else if (variable.type === 'boolean' && typeof value === 'boolean') {
    editor = (
      <Checkbox
        className="checkbox variables__checkbox"
        aria-label={label}
        isSelected={value}
        onChange={set}
      >
        <span className="checkbox__box" aria-hidden="true" />
        {value ? t`Verdadero` : t`Falso`}
      </Checkbox>
    );
  }
  return (
    <div className="variables__cell">
      <div className="variables__editor">{editor}</div>
      {picker}
    </div>
  );
}
