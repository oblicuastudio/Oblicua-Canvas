import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { Session } from '@oblicua-canvas/core';
import { CodeXml, Layers, type LucideIcon, Play, StickyNote } from 'lucide-react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { type EditorMode, isWhiteboardPage, setEditorMode, useEditorMode } from '../modes';

const MODES: readonly { id: EditorMode; label: MessageDescriptor; Icon: LucideIcon }[] = [
  { id: 'design', label: msg`Diseño`, Icon: Layers },
  { id: 'prototype', label: msg`Prototipo`, Icon: Play },
  { id: 'dev', label: msg`Desarrollo`, Icon: CodeXml },
  { id: 'whiteboard', label: msg`Pizarra`, Icon: StickyNote },
];

/** Selector de modos de la barra flotante (ADR 0062): siempre hay uno elegido. */
export function ModeSwitch({ session }: { session: Session | undefined }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const mode = useEditorMode(session);
  // Con un enlace de solo lectura no se puede marcar la página como pizarra.
  const lockWhiteboard = !session || (session.readOnly && !isWhiteboardPage(session));
  return (
    <ToggleButtonGroup
      aria-label={t`Modo del editor`}
      className="mode-switch"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[mode]}
      isDisabled={!session}
      onSelectionChange={(keys) => {
        const [next] = keys;
        if (next && next !== mode) setEditorMode(session, next as EditorMode);
      }}
    >
      {MODES.map(({ id, label, Icon }) => (
        <ToggleButton
          key={id}
          id={id}
          className="mode-switch__option"
          isDisabled={id === 'whiteboard' && lockWhiteboard}
        >
          <Icon aria-hidden="true" />
          <span>{i18n._(label)}</span>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
