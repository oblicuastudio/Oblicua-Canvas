import { useLingui } from '@lingui/react/macro';
import type { NodeId, Session } from '@oblik/core';
import type { CodeFile } from '@oblik/export/code';
import { Button, Select } from '@oblik/ui';
import { Check, Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useViewStore } from '../canvas/view-store';
import { useDocumentVersion } from '../document';
import { download } from '../files/files';
import { assetStore, extensionOf } from '../images/assets';

type Language = 'css' | 'html' | 'react';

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
 * Código de la capa en el panel Inspeccionar (H22 y H23): el CSS de la capa sola, o la capa
 * con todo lo que tiene adentro en HTML + CSS o en React (TSX + CSS Modules), para copiar o
 * descargar en un `.zip` con sus imágenes. Los generadores se cargan al elegirlos.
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
    void import('@oblik/export/code').then((code) => {
      if (cancelled || !session.doc.has(id)) return;
      const pathOps = useViewStore.getState().controller?.pathOps;
      const tree = code.buildUi(session.doc, id, {
        assetFileName,
        ...(pathOps ? { pathOps } : {}),
      });
      setFiles(language === 'html' ? code.exportHtml(tree) : code.exportReact(tree));
    });
    return () => {
      cancelled = true;
    };
  }, [language, session, id, version]);

  const downloadZip = async () => {
    const code = await import('@oblik/export/code');
    const pathOps = useViewStore.getState().controller?.pathOps;
    const tree = code.buildUi(session.doc, id, { assetFileName, ...(pathOps ? { pathOps } : {}) });
    const generated = language === 'react' ? code.exportReact(tree) : code.exportHtml(tree);
    const images = tree.assets.flatMap(({ key, fileName }) => {
      const asset = assetStore.peek(key);
      return asset ? [{ name: fileName, bytes: asset.bytes }] : [];
    });
    const zip = code.zipCode(generated, images);
    const base = generated[0]?.name.replace(/\.[^.]+$/, '') ?? 'codigo';
    download(zip, `${language === 'react' ? base : 'html'}.zip`, 'application/zip');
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
