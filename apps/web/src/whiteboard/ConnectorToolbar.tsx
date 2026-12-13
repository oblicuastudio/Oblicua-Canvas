import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import {
  type ConnectorCap,
  type ConnectorLineType,
  type Session,
  setConnectorStyle,
} from '@oblicua-canvas/core';
import type { NodePropsOf } from '@oblicua-canvas/format';
import type { ReactNode } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { useTextEditStore } from '../text/edit-store';
import { ContextBar } from './ContextBar';
import { boardTargets, contextBarPlacement } from './context-bar';
import './whiteboard.css';

const LINE_TYPES: readonly { id: ConnectorLineType; label: MessageDescriptor; d: string }[] = [
  { id: 'straight', label: msg`Recta`, d: 'M3 15 L15 3' },
  { id: 'elbowed', label: msg`En codo`, d: 'M3 15 H9 V3 H15' },
  { id: 'curved', label: msg`Curva`, d: 'M3 15 C10 15 8 3 15 3' },
];

const CAPS: readonly { id: ConnectorCap; label: MessageDescriptor }[] = [
  { id: 'none', label: msg`Sin punta` },
  { id: 'arrow', label: msg`Flecha` },
  { id: 'triangle', label: msg`Triángulo` },
  { id: 'circle', label: msg`Círculo` },
];

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 18 18"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Una línea con la punta del lado que corresponde. */
function CapIcon({ cap, side }: { cap: ConnectorCap; side: 'start' | 'end' }) {
  const flip = side === 'start' ? 'scale(-1 1) translate(-18 0)' : undefined;
  return (
    <Icon>
      <g transform={flip}>
        <path d={cap === 'arrow' || cap === 'none' ? 'M2 9 H15' : 'M2 9 H11'} />
        {cap === 'arrow' ? <path d="M11 5 L15 9 L11 13" /> : null}
        {cap === 'triangle' ? <path d="M11 5 L16 9 L11 13 Z" fill="currentColor" /> : null}
        {cap === 'circle' ? <circle cx="13" cy="9" r="2.6" fill="currentColor" /> : null}
      </g>
    </Icon>
  );
}

/**
 * Barra contextual de los conectores (ADR 0065), como la de FigJam: el tipo de línea y las
 * puntas de cada extremo, a la vista.
 */
export function ConnectorToolbar({ session }: { session: Session }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const selection = useSelection(session);
  useDocumentVersion(session);
  const camera = useViewStore((state) => state.camera);
  const editing = useTextEditStore((state) => state.editing);
  const doc = session.doc;

  const ids = boardTargets(session, 'connector', selection, editing?.id);
  if (ids.length === 0) return null;
  const place = contextBarPlacement(session, camera, ids);
  if (!place) return null;
  const nodes = ids.map((id) => doc.require(id) as NodePropsOf<'connector'>);
  const common = <K extends 'lineType' | 'startCap' | 'endCap'>(key: K) => {
    const values = new Set(nodes.map((node) => node[key]));
    return values.size === 1 ? [...values][0] : undefined;
  };
  const apply = (args: Parameters<typeof setConnectorStyle.run>[1]) => {
    if (session.gestureActive) return;
    session.execute(setConnectorStyle, { ...args, ids });
  };
  const lineType = common('lineType');
  const startCap = common('startCap');
  const endCap = common('endCap');

  const capGroup = (side: 'start' | 'end', current: ConnectorCap | undefined) => (
    <ToggleButtonGroup
      aria-label={side === 'start' ? t`Punta del inicio` : t`Punta del final`}
      className="shape-toolbar__shapes"
      selectionMode="single"
      selectedKeys={current ? [current] : []}
      onSelectionChange={(keys) => {
        const [next] = keys;
        if (!next || next === current) return;
        apply(
          side === 'start' ? { startCap: next as ConnectorCap } : { endCap: next as ConnectorCap },
        );
      }}
    >
      {CAPS.map((cap) => (
        <ToggleButton
          key={cap.id}
          id={cap.id}
          className="shape-toolbar__shape"
          aria-label={i18n._(cap.label)}
        >
          <CapIcon cap={cap.id} side={side} />
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );

  return (
    <ContextBar className="sticky-toolbar shape-toolbar" place={place}>
      <ToggleButtonGroup
        aria-label={t`Tipo de línea`}
        className="shape-toolbar__shapes"
        selectionMode="single"
        selectedKeys={lineType ? [lineType] : []}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (!next || next === lineType) return;
          apply({ lineType: next as ConnectorLineType });
        }}
      >
        {LINE_TYPES.map((line) => (
          <ToggleButton
            key={line.id}
            id={line.id}
            className="shape-toolbar__shape"
            aria-label={i18n._(line.label)}
          >
            <Icon>
              <path d={line.d} />
            </Icon>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <span className="shape-toolbar__divider" aria-hidden="true" />
      {capGroup('start', startCap)}
      <span className="shape-toolbar__divider" aria-hidden="true" />
      {capGroup('end', endCap)}
    </ContextBar>
  );
}
