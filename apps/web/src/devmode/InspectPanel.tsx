import { useLingui as useLinguiRuntime } from '@lingui/react';
import { useLingui } from '@lingui/react/macro';
import type { NodeId, Session } from '@oblik/core';
import { cssColor, cssNumber, cssText, nodeCss, tokensCss } from '@oblik/export/css';
import type { DocumentNode, ExportSetting, Paint, TextStyle } from '@oblik/format';
import { Button, EmptyState } from '@oblik/ui';
import { Check, Copy, MousePointerClick } from 'lucide-react';
import { useState } from 'react';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion, useSelection } from '../document';
import { download } from '../files/files';
import { NODE_KINDS } from '../nodes';

/** Exportaciones rápidas del panel, sin tocar la configuración de exportación de la capa. */
const QUICK_EXPORTS: readonly { label: string; setting: ExportSetting }[] = [
  { label: 'PNG 1×', setting: { format: 'png', scale: 1, suffix: '' } },
  { label: 'PNG 2×', setting: { format: 'png', scale: 2, suffix: '@2x' } },
  { label: 'SVG', setting: { format: 'svg', scale: 1, suffix: '' } },
  { label: 'PDF', setting: { format: 'pdf', scale: 1, suffix: '' } },
];

/** Copia al portapapeles y avisa unos segundos. */
function useCopy(): [string | undefined, (key: string, text: string) => void] {
  const [copied, setCopied] = useState<string>();
  const copy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(
      () => {
        setCopied(key);
        setTimeout(() => setCopied((current) => (current === key ? undefined : current)), 1500);
      },
      () => undefined,
    );
  };
  return [copied, copy];
}

/**
 * Panel Inspeccionar del modo desarrollador (H22, como el de Figma): medidas, colores con sus
 * variables, tipografía, el CSS de la capa para copiar y exportaciones rápidas.
 */
export function InspectPanel({ session }: { session: Session }) {
  const { t } = useLingui();
  const { i18n: runtime } = useLinguiRuntime();
  const selection = useSelection(session);
  useDocumentVersion(session);
  const [copied, copy] = useCopy();
  const [exporting, setExporting] = useState(false);

  const id = selection.find((candidate) => session.doc.has(candidate)) as NodeId | undefined;
  if (!id) {
    return (
      <EmptyState
        icon={<MousePointerClick />}
        title={t`Nada seleccionado`}
        description={t`Elige una capa para ver sus medidas, sus colores y su CSS.`}
      />
    );
  }

  const doc = session.doc;
  const node = doc.require(id) as Record<string, unknown> & { type: string; name: string };
  const kind = NODE_KINDS[node.type as keyof typeof NODE_KINDS];
  const { declarations, tokens } = nodeCss(doc, id);
  const css = cssText(declarations);
  const root = tokensCss(tokens);
  const size = node.size as { width: number; height: number } | undefined;
  const transform = (node.transform as number[] | undefined) ?? [1, 0, 0, 1, 0, 0];
  const rotation = (Math.atan2(transform[1] ?? 0, transform[0] ?? 1) * 180) / Math.PI;
  const variables = (doc.require(doc.rootId) as unknown as DocumentNode).variables ?? [];
  const bound = (node.boundVariables as Record<string, string> | undefined) ?? {};
  const variableName = (key: string) =>
    variables.find((variable) => variable.id === bound[key])?.name;

  const paints = (key: 'fills' | 'strokes') =>
    ((node[key] as Paint[] | undefined) ?? [])
      .map((paint, index) => ({ paint, index }))
      .filter(({ paint }) => paint.visible);
  const colorRows = [
    ...paints('fills').map((entry) => ({
      ...entry,
      key: `fills/${entry.index}`,
      kind: t`Relleno`,
    })),
    ...paints('strokes').map((entry) => ({
      ...entry,
      key: `strokes/${entry.index}`,
      kind: t`Trazo`,
    })),
  ];
  const textStyle = node.type === 'text' ? (node.style as TextStyle) : undefined;

  const exportAs = async (setting: ExportSetting) => {
    const controller = useViewStore.getState().controller;
    if (!controller) return;
    setExporting(true);
    try {
      const file = await controller.exportNodes([id], setting);
      if (file) download(file.bytes, file.name, file.type);
    } catch (error) {
      console.error('Oblik: no se pudo exportar', error);
    } finally {
      setExporting(false);
    }
  };

  const measures: [string, string][] = [
    ...(size
      ? ([
          [t`Ancho`, cssNumber(size.width)],
          [t`Alto`, cssNumber(size.height)],
        ] as [string, string][])
      : []),
    [t`X`, cssNumber(transform[4] ?? 0)],
    [t`Y`, cssNumber(transform[5] ?? 0)],
    ...(Math.abs(rotation) > 0.01
      ? ([[t`Rotación`, `${cssNumber(rotation)}°`]] as [string, string][])
      : []),
  ];

  return (
    <div className="inspect">
      <header className="inspect__header">
        <h3 className="inspect__name">{node.name || (kind ? runtime._(kind.label) : node.type)}</h3>
        <span className="inspect__kind">{kind ? runtime._(kind.label) : node.type}</span>
        {selection.length > 1 ? (
          <span className="inspect__count">{t`${selection.length} capas elegidas: se muestra la primera`}</span>
        ) : null}
      </header>

      <section className="inspect__section" aria-label={t`Medidas`}>
        <h4 className="inspect__title">{t`Medidas`}</h4>
        <dl className="inspect__grid">
          {measures.map(([label, value]) => (
            <div key={label} className="inspect__pair">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {colorRows.length > 0 ? (
        <section className="inspect__section" aria-label={t`Colores`}>
          <h4 className="inspect__title">{t`Colores`}</h4>
          <ul className="inspect__colors">
            {colorRows.map(({ paint, key, kind: label }) => {
              const value =
                paint.type === 'solid'
                  ? cssColor(paint.color, paint.opacity)
                  : paint.type === 'image'
                    ? t`Imagen`
                    : t`Gradiente`;
              const token = variableName(key);
              return (
                <li key={key}>
                  <button type="button" className="inspect__color" onClick={() => copy(key, value)}>
                    <span className="visually-hidden">{t`Copiar`} </span>
                    <span
                      className="inspect__swatch"
                      style={{ background: paint.type === 'solid' ? value : undefined }}
                      data-kind={paint.type}
                    />
                    <span className="inspect__color-value">{value}</span>
                    <span className="inspect__color-kind">{token ?? label}</span>
                    {copied === key ? <Check size={14} aria-label={t`Copiado`} /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {textStyle ? (
        <section className="inspect__section" aria-label={t`Tipografía`}>
          <h4 className="inspect__title">{t`Tipografía`}</h4>
          <dl className="inspect__grid">
            <div className="inspect__pair">
              <dt>{t`Fuente`}</dt>
              <dd>{textStyle.fontFamily}</dd>
            </div>
            <div className="inspect__pair">
              <dt>{t`Peso`}</dt>
              <dd>{textStyle.fontWeight}</dd>
            </div>
            <div className="inspect__pair">
              <dt>{t`Tamaño`}</dt>
              <dd>{cssNumber(textStyle.fontSize)}</dd>
            </div>
            <div className="inspect__pair">
              <dt>{t`Interlineado`}</dt>
              <dd>
                {textStyle.lineHeight.unit === 'auto'
                  ? t`Automático`
                  : textStyle.lineHeight.unit === 'px'
                    ? cssNumber(textStyle.lineHeight.value)
                    : `${cssNumber(textStyle.lineHeight.value)} %`}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      <section className="inspect__section" aria-label="CSS">
        <div className="inspect__title-row">
          <h4 className="inspect__title">CSS</h4>
          <Button
            variant="ghost"
            onPress={() => copy('css', root ? `${root}\n\n${css}` : css)}
            aria-label={t`Copiar el CSS`}
          >
            {copied === 'css' ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <Copy size={14} aria-hidden="true" />
            )}
            {copied === 'css' ? t`Copiado` : t`Copiar`}
          </Button>
        </div>
        <pre className="inspect__code" data-testid="css">
          <code>{css}</code>
        </pre>
        {root ? (
          <>
            <h5 className="inspect__subtitle">{t`Variables`}</h5>
            <pre className="inspect__code" data-testid="tokens">
              <code>{root}</code>
            </pre>
          </>
        ) : null}
      </section>

      <section className="inspect__section" aria-label={t`Exportar`}>
        <h4 className="inspect__title">{t`Exportar`}</h4>
        <div className="inspect__exports">
          {QUICK_EXPORTS.map(({ label, setting }) => (
            <Button key={label} onPress={() => void exportAs(setting)} isDisabled={exporting}>
              {label}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
