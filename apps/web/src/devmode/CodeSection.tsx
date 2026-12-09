import { useLingui } from '@lingui/react/macro';
import type { NodeId, Session } from '@oblicua-canvas/core';
import type { CodeFile, UiTree } from '@oblicua-canvas/export/code';
import { Button, Select } from '@oblicua-canvas/ui';
import { Check, Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion } from '../document';
import { download } from '../files/files';
import { assetStore, extensionOf } from '../images/assets';

type Language = 'css' | 'html' | 'react' | 'roblox' | 'unity' | 'flutter';
type CodeModule = typeof import('@oblicua-canvas/export/code');

/** Los archivos de un lenguaje (todos menos CSS, que es de la capa sola). */
function generate(code: CodeModule, language: Exclude<Language, 'css'>, tree: UiTree) {
  switch (language) {
    case 'html':
      return code.exportHtml(tree);
    case 'react':
      return code.exportReact(tree);
    case 'roblox':
      return code.exportRoblox(tree);
    case 'unity':
      return code.exportUnity(tree);
    case 'flutter':
      return code.exportFlutter(tree);
  }
}

interface CodeSectionProps {
  session: Session;
  id: NodeId;
  /** CSS de la capa sola y sus variables (ya calculados por el panel). */
  css: string;
  tokens: string;
  copied: string | undefined;
  copy: (key: string, text: string) => void;
}

/** Nombre del archivo de una imagen del documento, con la extensión de su tipo. */
const assetFileName = (key: string) => {
  const asset = assetStore.peek(key);
  return `assets/${key.slice(0, 16)}.${asset ? extensionOf(asset.mime) : 'png'}`;
};

/**
 * Código de la capa en el panel Inspeccionar (H22 a H24): el CSS de la capa sola, o la capa
 * con todo lo que tiene adentro en HTML + CSS, React (TSX + CSS Modules), Roblox (Luau), Unity
 * (UXML + USS) o Flutter (Dart), para copiar o descargar en un `.zip` con sus imágenes. Los
 * generadores se cargan al elegirlos.
 */
export function CodeSection({ session, id, css, tokens, copied, copy }: CodeSectionProps) {
  const { t } = useLingui();
  const version = useDocumentVersion(session);
  const [language, setLanguage] = useState<Language>('css');
  const [files, setFiles] = useState<readonly CodeFile[]>([]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` vuelve a generar el código cuando cambia el documento.
  useEffect(() => {
    if (language === 'css') return;
    let cancelled = false;
    void import('@oblicua-canvas/export/code').then((code) => {
      if (cancelled || !session.doc.has(id)) return;
      const pathOps = useViewStore.getState().controller?.pathOps;
      const tree = code.buildUi(session.doc, id, {
        assetFileName,
        ...(pathOps ? { pathOps } : {}),
      });
      setFiles(generate(code, language, tree));
    });
    return () => {
      cancelled = true;
    };
  }, [language, session, id, version]);

  const downloadZip = async () => {
    if (language === 'css') return;
    const code = await import('@oblicua-canvas/export/code');
    const pathOps = useViewStore.getState().controller?.pathOps;
    const tree = code.buildUi(session.doc, id, { assetFileName, ...(pathOps ? { pathOps } : {}) });
    const generated = generate(code, language, tree);
    const images = tree.assets.flatMap(({ key, fileName }) => {
      const asset = assetStore.peek(key);
      return asset ? [{ name: fileName, bytes: asset.bytes }] : [];
    });
    const zip = code.zipCode(generated, images);
    const base = generated[0]?.name.replace(/\.[^.]+$/, '') ?? 'codigo';
    download(zip, `${language === 'html' ? 'html' : base}.zip`, 'application/zip');
  };

  const [main, styles] = files;
  const text = language === 'css' ? (tokens ? `${tokens}\n\n${css}` : css) : (main?.content ?? '');

  return (
    <section className="inspect__section" aria-label={t`Código`}>
      <div className="inspect__title-row">
        <h4 className="inspect__title">{t`Código`}</h4>
        <Button
          variant="ghost"
          onPress={() => copy(`code:${language}`, text)}
          aria-label={t`Copiar el código`}
        >
          {copied === `code:${language}` ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          {copied === `code:${language}` ? t`Copiado` : t`Copiar`}
        </Button>
      </div>
      <Select
        label={t`Lenguaje`}
        options={[
          { id: 'css', label: 'CSS' },
          { id: 'html', label: 'HTML + CSS' },
          { id: 'react', label: 'React' },
          { id: 'roblox', label: 'Roblox (Luau)' },
          { id: 'unity', label: 'Unity (UI Toolkit)' },
          { id: 'flutter', label: 'Flutter' },
        ]}
        value={language}
        onChange={(next) => {
          setFiles([]);
          setLanguage(next);
        }}
      />
      {language === 'css' ? (
        <>
          <pre className="inspect__code" data-testid="css">
            <code>{css}</code>
          </pre>
          {tokens ? (
            <>
              <h5 className="inspect__subtitle">{t`Variables`}</h5>
              <pre className="inspect__code" data-testid="tokens">
                <code>{tokens}</code>
              </pre>
            </>
          ) : null}
        </>
      ) : main ? (
        <>
          <h5 className="inspect__subtitle">{main.name}</h5>
          <pre className="inspect__code" data-testid="codigo">
            <code>{main.content}</code>
          </pre>
          {styles ? (
            <>
              <h5 className="inspect__subtitle">{styles.name}</h5>
              <pre className="inspect__code" data-testid="codigo-css">
                <code>{styles.content}</code>
              </pre>
            </>
          ) : null}
          <Button onPress={() => void downloadZip()}>
            <Download size={14} aria-hidden="true" />
            {t`Descargar .zip`}
          </Button>
        </>
      ) : null}
    </section>
  );
}
