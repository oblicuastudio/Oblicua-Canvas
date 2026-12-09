import { useLingui } from '@lingui/react/macro';
import { type Session, stylesOf, updateStyle } from '@oblicua-canvas/core';
import type { Style } from '@oblicua-canvas/format';
import { Trash2 } from 'lucide-react';
import { Button } from 'react-aria-components';
import { CommitTextField } from './CommitTextField';
import { runCommand } from './run-command';
import { StylePreview } from './StylePicker';

/**
 * "Estilos locales" de la página: los estilos del documento por tipo (color, texto y efectos),
 * con su vista previa; se renombran y se borran desde acá. Los crea y aplica cada sección de la
 * capa seleccionada.
 */
export function LocalStyles({ session }: { session: Session }) {
  const { t } = useLingui();
  const styles = stylesOf(session.doc);
  if (styles.length === 0) return null;

  const groups: { type: Style['type']; title: string }[] = [
    { type: 'paint', title: t`Color` },
    { type: 'text', title: t`Texto` },
    { type: 'effect', title: t`Efectos` },
  ];

  return (
    <section className="prop-section" aria-label={t`Estilos locales`}>
      <h3 className="prop-section__title">{t`Estilos locales`}</h3>
      {groups.map(({ type, title }) => {
        const own = styles.filter((style) => style.type === type);
        if (own.length === 0) return null;
        return (
          <div key={type} className="local-styles__group">
            <h4 className="local-styles__title">{title}</h4>
            <ul className="local-styles">
              {own.map((style) => (
                <li key={style.id} className="local-styles__item">
                  <StylePreview style={style} />
                  <CommitTextField
                    className="text-field local-styles__name"
                    label={t`Nombre del estilo ${style.name}`}
                    value={style.name}
                    onCommit={(name) =>
                      name.trim() &&
                      runCommand(session, updateStyle, { styleId: style.id, name: name.trim() })
                    }
                  />
                  <Button
                    className="icon-button"
                    aria-label={t`Eliminar el estilo ${style.name}`}
                    onPress={() =>
                      runCommand(session, updateStyle, { styleId: style.id, remove: true })
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
