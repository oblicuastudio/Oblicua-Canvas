import { useLingui } from '@lingui/react/macro';
import {
  collectionsOf,
  modesAt,
  type NodeId,
  type Session,
  setVariableMode,
  updateNodes,
} from '@oblicua-canvas/core';
import { Select } from '@oblicua-canvas/ui';
import { runCommand } from './run-command';

const AUTO = 'auto';

/**
 * Un "Modo de <colección>" por cada colección con más de un modo, para la capa (un marco,
 * un componente, una instancia) o para la página: lo que hay adentro usa ese modo. "Automático"
 * hereda el de más afuera, o el de por defecto de la colección.
 */
export function ModeControls({ session, ids }: { session: Session; ids: readonly NodeId[] }) {
  const { t } = useLingui();
  const doc = session.doc;
  const first = ids[0];
  if (first === undefined) return null;
  const collections = collectionsOf(doc).filter((collection) => collection.modes.length > 1);
  if (collections.length === 0) return null;

  const parent = doc.parentOf(first);
  const inherited = parent !== undefined ? modesAt(doc, parent) : {};
  const isPage = doc.typeOf(first) === 'page';

  const change = (collectionId: string, modeId: string) => {
    if (!isPage) {
      runCommand(session, setVariableMode, {
        ids,
        collectionId,
        modeId: modeId === AUTO ? '' : modeId,
      });
      return;
    }
    // Las páginas cuelgan de la raíz: el comando de modos solo atiende capas.
    const own = {
      ...((doc.get(first) as { variableModes?: Record<string, string> } | undefined)
        ?.variableModes ?? {}),
    };
    if (modeId === AUTO) delete own[collectionId];
    else own[collectionId] = modeId;
    runCommand(session, updateNodes, { ids, props: { variableModes: own } });
  };

  return (
    <div className="mode-controls">
      {collections.map((collection) => {
        const own = (doc.get(first) as { variableModes?: Record<string, string> } | undefined)
          ?.variableModes?.[collection.id];
        const effective = inherited[collection.id] ?? collection.defaultModeId;
        const inheritedName =
          collection.modes.find((mode) => mode.id === effective)?.name ??
          collection.modes[0]?.name ??
          '';
        const options = [
          { id: AUTO, label: t`Automático (${inheritedName})` },
          ...collection.modes.map((mode) => ({ id: mode.id, label: mode.name })),
        ];
        const value = own !== undefined && collection.modes.some((m) => m.id === own) ? own : AUTO;
        return (
          <Select
            key={collection.id}
            label={t`Modo de ${collection.name}`}
            options={options}
            value={value}
            onChange={(next) => change(collection.id, next)}
          />
        );
      })}
    </div>
  );
}
