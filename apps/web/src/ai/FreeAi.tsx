import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Plural, useLingui } from '@lingui/react/macro';
import {
  describeLayer,
  editableTexts,
  imageFill,
  type NodeId,
  renameLayers,
  rewriteTexts,
  type Session,
  unnamedLayers,
  updateNodes,
} from '@oblicua-canvas/core';
import { visibleRect } from '@oblicua-canvas/renderer/camera';
import { Button as UiButton } from '@oblicua-canvas/ui';
import {
  ImagePlus,
  Languages,
  LogIn,
  PaintBucket,
  Scissors,
  Smile,
  Sparkles,
  SpellCheck,
  Tags,
  UserRoundCheck,
  WandSparkles,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Label, TextArea, TextField } from 'react-aria-components';
import { useAccount } from '../account/auth';
import { loadRenderEngine } from '../canvas/engine';
import { useViewStore } from '../canvas/view-store';
import { usePanelVersion, useSelection } from '../document';
import { placeImageFiles } from '../images/place';
import { isAutomaticName } from '../layer-names';
import { pushToast } from '../plugins/store';
import {
  editTexts,
  FreeAiError,
  generateImage,
  type KindQuota,
  MAX_PROMPT,
  MAX_TEXTS,
  refreshQuota,
  type TextAction,
  takeBatch,
  useFreeAi,
} from './free';

/** Lo gratis pide la cuenta de Canvas: sin ella se explica qué es y se ofrece entrar. */
export function FreeAi({ session, kind }: { session: Session; kind: 'texto' | 'imagen' }) {
  const { t } = useLingui();
  const status = useAccount((state) => state.status);
  const off = useFreeAi((state) => state.off);
  useEffect(() => {
    if (status === 'signed-in') void refreshQuota();
  }, [status]);

  if (status === 'loading') return null;
  if (status !== 'signed-in') {
    return (
      <div className="ai-panel__body">
        <p className="ai-panel__text">
          {kind === 'texto'
            ? t`Corrige, acorta o traduce los textos de tu diseño. Es gratis con tu cuenta de Oblicua Canvas, con un tope por día.`
            : t`Crea imágenes para tu diseño. Es gratis con tu cuenta de Oblicua Canvas, con un tope por día.`}
        </p>
        <UiButton
          variant="primary"
          onPress={() => useAccount.getState().setDialogOpen(true, 'sign-in')}
        >
          <LogIn size={15} aria-hidden="true" />
          {t`Iniciar sesión`}
        </UiButton>
      </div>
    );
  }
  if (off) {
    return (
      <div className="ai-panel__body">
        <p className="ai-panel__text">{t`La IA gratis no está disponible en este momento.`}</p>
      </div>
    );
  }
  return kind === 'texto' ? <TextTools session={session} /> : <ImageTools session={session} />;
}

function describe(caught: unknown, i18n: I18n): string {
  const code = caught instanceof FreeAiError ? caught.code : 'modelo';
  switch (code) {
    case 'sesion':
      return i18n._(msg`Tu sesión venció. Vuelve a entrar para seguir.`);
    case 'persona':
      return i18n._(msg`Ya usaste tu cupo gratis de hoy.`);
    case 'app':
      return i18n._(msg`Hoy se agotó la IA gratis para todos. Vuelve mañana.`);
    case 'apagada':
      return i18n._(msg`La IA gratis no está disponible en este momento.`);
    case 'contenido':
      return i18n._(msg`Esa imagen no se puede generar. Prueba con otra descripción.`);
    case 'conexion':
      return i18n._(msg`No se pudo conectar. Revisa tu conexión.`);
    default:
      return i18n._(msg`La IA no respondió bien. No se descontó de tu cupo: prueba otra vez.`);
  }
}

function Quota({ quota, children }: { quota: KindQuota | undefined; children?: ReactNode }) {
  const { t, i18n } = useLingui();
  const renews = useFreeAi((state) => state.quota?.renueva);
  if (!quota) return <div className="ai-panel__balance">{t`Leyendo tu cupo…`}</div>;
  const time = renews
    ? new Intl.DateTimeFormat(i18n.locale, { hour: '2-digit', minute: '2-digit' }).format(renews)
    : '';
  return (
    <div className="ai-panel__balance" aria-live="polite">
      {quota.quedan > 0 ? (
        <strong>{t`Gratis: quedan ${quota.quedan} de ${quota.tope} hoy`}</strong>
      ) : (
        <strong>
          {quota.agotado === 'app'
            ? t`Hoy se agotó la IA gratis para todos.`
            : t`Ya usaste tu cupo gratis de hoy.`}
        </strong>
      )}
      {quota.quedan === 0 && time ? <span>{t`Se renueva a las ${time}.`}</span> : null}
      {children}
    </div>
  );
}

// ── Textos ───────────────────────────────────────────────────────────────────────

interface Proposal {
  readonly id: NodeId;
  readonly before: string;
  readonly after: string;
  /** Cambia el nombre de la capa, no lo que dice. */
  readonly name?: true;
}

function TextTools({ session }: { session: Session }) {
  const { t, i18n } = useLingui();
  const version = usePanelVersion(session);
  const selection = useSelection(session);
  const quota = useFreeAi((state) => state.quota?.cupo.texto);
  const [busy, setBusy] = useState<TextAction>();
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const [proposals, setProposals] = useState<readonly Proposal[]>();
  const [skipped, setSkipped] = useState<ReadonlySet<NodeId>>(new Set());

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` cambia con el documento.
  const found = useMemo(() => {
    const roots = selection.length > 0 ? selection : [session.currentPage];
    return editableTexts(session.doc, roots).map((id) => {
      const node = session.doc.get(id);
      return { id, before: node?.type === 'text' ? node.characters : '' };
    });
  }, [session, version, selection]);
  const batch = useMemo(() => takeBatch(found), [found]);

  // Capas que siguen con el nombre automático ("Marco 12"). Describirlas cuesta: recién al pedirlo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` cambia con el documento.
  const unnamed = useMemo(
    () =>
      unnamedLayers(
        session.doc,
        selection.length > 0 ? selection : [session.currentPage],
        isAutomaticName,
      ),
    [session, version, selection],
  );

  const actions: readonly { id: TextAction; label: string; icon: ReactNode }[] = [
    { id: 'corregir', label: t`Corregir`, icon: <SpellCheck aria-hidden="true" /> },
    { id: 'mejorar', label: t`Mejorar`, icon: <WandSparkles aria-hidden="true" /> },
    { id: 'acortar', label: t`Acortar`, icon: <Scissors aria-hidden="true" /> },
    { id: 'formal', label: t`Más formal`, icon: <UserRoundCheck aria-hidden="true" /> },
    { id: 'cercano', label: t`Más cercano`, icon: <Smile aria-hidden="true" /> },
    { id: 'traducir-es', label: t`Al español`, icon: <Languages aria-hidden="true" /> },
    { id: 'traducir-en', label: t`Al inglés`, icon: <Languages aria-hidden="true" /> },
    { id: 'traducir-pt', label: t`Al portugués`, icon: <Languages aria-hidden="true" /> },
  ];

  const run = async (action: TextAction) => {
    setBusy(action);
    setError(undefined);
    setNote(undefined);
    try {
      const texts = await editTexts(
        action,
        batch.map((item) => item.before),
      );
      const changed = batch
        .map((item, index) => ({ ...item, after: texts[index] ?? item.before }))
        .filter((item) => item.after !== item.before);
      setSkipped(new Set());
      setProposals(changed.length > 0 ? changed : undefined);
      if (changed.length === 0) {
        setNote(action === 'corregir' ? t`No hay nada que corregir.` : t`No hay cambios.`);
      }
    } catch (caught) {
      setError(describe(caught, i18n));
    } finally {
      setBusy(undefined);
    }
  };

  const nameLayers = async () => {
    const language = i18n.locale === 'en' ? 'en' : i18n.locale === 'pt-BR' ? 'pt' : 'es';
    const action = `nombrar-${language}` as const;
    setBusy(action);
    setError(undefined);
    setNote(undefined);
    try {
      const layers = takeBatch(
        unnamed.slice(0, MAX_TEXTS).map((id) => ({
          id,
          name: session.doc.get(id)?.name ?? '',
          before: describeLayer(session.doc, id, isAutomaticName),
        })),
      );
      const names = await editTexts(
        action,
        layers.map((layer) => layer.before),
      );
      const changed = layers
        .map(({ id, name }, index) => ({
          id,
          before: name,
          after: (names[index] ?? '').trim(),
          name: true as const,
        }))
        .filter((item) => item.after !== '' && item.after !== item.before);
      setSkipped(new Set());
      setProposals(changed.length > 0 ? changed : undefined);
      if (changed.length === 0) setNote(t`No hay cambios.`);
    } catch (caught) {
      setError(describe(caught, i18n));
    } finally {
      setBusy(undefined);
    }
  };

  const chosen = (proposals ?? []).filter((item) => !skipped.has(item.id));
  const apply = () => {
    if (session.readOnly || session.gestureActive) return;
    if (chosen.some((item) => item.name)) {
      const renamed = session.execute(renameLayers, { names: chosen });
      setProposals(undefined);
      pushToast(renamed === 1 ? t`Se nombró 1 capa` : t`Se nombraron ${renamed} capas`);
      return;
    }
    const count = session.execute(rewriteTexts, { texts: chosen });
    setProposals(undefined);
    pushToast(count === 1 ? t`Se cambió 1 texto` : t`Se cambiaron ${count} textos`);
  };

  if (proposals) {
    return (
      <div className="ai-panel__body">
        <p className="ai-panel__text">{t`Revisa los cambios y quita los que no quieras.`}</p>
        <ul className="ai-changes" aria-label={t`Cambios propuestos`}>
          {proposals.map((item) => (
            <li key={item.id}>
              <Checkbox
                className="checkbox ai-change"
                isSelected={!skipped.has(item.id)}
                onChange={(selected) =>
                  setSkipped((previous) => {
                    const next = new Set(previous);
                    if (selected) next.delete(item.id);
                    else next.add(item.id);
                    return next;
                  })
                }
              >
                <span className="checkbox__box" aria-hidden="true" />
                <span className="ai-change__texts">
                  <del>{item.before || t`Sin nombre`}</del>
                  <ins>{item.after}</ins>
                </span>
              </Checkbox>
            </li>
          ))}
        </ul>
        <div className="ai-changes__actions">
          <UiButton variant="secondary" onPress={() => setProposals(undefined)}>
            {t`Descartar`}
          </UiButton>
          <UiButton
            variant="primary"
            isDisabled={chosen.length === 0 || session.readOnly}
            onPress={apply}
          >
            <Plural value={chosen.length} one="Aplicar # cambio" other="Aplicar # cambios" />
          </UiButton>
        </div>
      </div>
    );
  }

  const available = !busy && (quota?.quedan ?? 0) > 0 && !session.readOnly;
  const ready = batch.length > 0 && available;
  return (
    <div className="ai-panel__body">
      <Quota quota={quota} />
      <p className="ai-panel__text">
        {found.length === 0 ? (
          selection.length > 0 ? (
            t`Lo elegido no tiene textos.`
          ) : (
            t`Esta página todavía no tiene textos.`
          )
        ) : selection.length > 0 ? (
          <Plural value={found.length} one="# texto elegido." other="# textos elegidos." />
        ) : (
          <Plural
            value={found.length}
            one="# texto en la página. Elige capas para cambiar solo algunas."
            other="# textos en la página. Elige capas para cambiar solo algunas."
          />
        )}
        {batch.length < found.length
          ? ` ${t`Entran ${batch.length} por pedido: sigue después con el resto.`}`
          : ''}
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: un grupo de botones, no de campos. */}
      <div className="ai-actions" role="group" aria-label={t`Qué hacer con los textos`}>
        {actions.map((action) => (
          <Button
            key={action.id}
            className="ai-action"
            isDisabled={!ready}
            onPress={() => void run(action.id)}
          >
            {busy === action.id ? <span className="ai-spinner" aria-hidden="true" /> : action.icon}
            {action.label}
          </Button>
        ))}
      </div>
      <Button
        className="ai-action"
        isDisabled={unnamed.length === 0 || !available}
        onPress={() => void nameLayers()}
      >
        {busy?.startsWith('nombrar') ? (
          <span className="ai-spinner" aria-hidden="true" />
        ) : (
          <Tags aria-hidden="true" />
        )}
        {unnamed.length === 0 ? (
          t`Las capas ya tienen nombre`
        ) : (
          <Plural
            value={Math.min(unnamed.length, MAX_TEXTS)}
            one="Nombrar # capa"
            other="Nombrar # capas"
          />
        )}
      </Button>
      {busy ? (
        <p className="ai-panel__hint" role="status">
          {busy.startsWith('nombrar') ? t`Mirando tus capas…` : t`Leyendo tus textos…`}
        </p>
      ) : null}
      {note ? (
        <p className="ai-panel__text" role="status">
          {note}
        </p>
      ) : null}
      {error ? (
        <p className="share__error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="ai-panel__hint">
        {t`Antes de cambiar algo ves cómo queda. Los textos se envían a Cloudflare solo para esto: no se guardan ni se usan para entrenar.`}
      </p>
    </div>
  );
}

// ── Imágenes ─────────────────────────────────────────────────────────────────────

interface FreeImage {
  readonly blob: Blob;
  readonly url: string;
  readonly prompt: string;
}

function ImageTools({ session }: { session: Session }) {
  const { t, i18n } = useLingui();
  usePanelVersion(session);
  const selection = useSelection(session);
  const quota = useFreeAi((state) => state.quota?.cupo.imagen);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [images, setImages] = useState<readonly FreeImage[]>([]);

  // Al cerrar la ventana se liberan las imágenes en memoria.
  const shown = useRef(images);
  shown.current = images;
  useEffect(
    () => () => {
      for (const item of shown.current) URL.revokeObjectURL(item.url);
    },
    [],
  );

  const generate = async () => {
    const asked = prompt.trim();
    setBusy(true);
    setError(undefined);
    try {
      const blob = await generateImage(asked);
      setImages((previous) => [
        { blob, url: URL.createObjectURL(blob), prompt: asked },
        ...previous,
      ]);
    } catch (caught) {
      setError(describe(caught, i18n));
    } finally {
      setBusy(false);
    }
  };

  const place = async (item: FreeImage) => {
    const { camera, viewport } = useViewStore.getState();
    const view = visibleRect(camera, viewport);
    const file = Object.assign(item.blob, { name: item.prompt.slice(0, 40) });
    await placeImageFiles(session, [file], {
      x: view.x + view.width / 2,
      y: view.y + view.height / 2,
    });
  };

  const fillable = selection.filter((id) => {
    const node = session.doc.get(id);
    return node !== undefined && 'fills' in node && node.type !== 'text';
  });
  const fill = async (item: FreeImage) => {
    const engine = await loadRenderEngine();
    const image = await engine.images.importImage(item.blob);
    if (!image || fillable.length === 0) return;
    session.execute(updateNodes, { ids: fillable, props: { fills: [imageFill(image)] } });
  };

  return (
    <div className="ai-panel__body">
      <Quota quota={quota} />
      <TextField value={prompt} onChange={setPrompt} maxLength={MAX_PROMPT} className="ai-field">
        <Label className="ai-field__label">{t`Describe la imagen`}</Label>
        <TextArea
          className="ai-prompt"
          rows={3}
          placeholder={t`Una empanada salteña dorada sobre una mesa de madera, luz cálida`}
        />
      </TextField>
      {busy ? (
        <div className="ai-panel__progress" role="status">
          <span className="ai-spinner" aria-hidden="true" />
          <span>{t`Generando…`}</span>
        </div>
      ) : (
        <UiButton
          variant="primary"
          className="ai-generate"
          isDisabled={prompt.trim() === '' || (quota?.quedan ?? 0) === 0 || session.readOnly}
          onPress={() => void generate()}
        >
          <Sparkles size={15} aria-hidden="true" />
          {t`Generar gratis`}
        </UiButton>
      )}
      {error ? (
        <p className="share__error" role="alert">
          {error}
        </p>
      ) : null}
      {images.length > 0 ? (
        <ul className="ai-results" aria-label={t`Imágenes generadas`}>
          {images.map((item) => (
            <li key={item.url} className="ai-result">
              <img src={item.url} alt={item.prompt} />
              <div className="ai-result__actions">
                <Button
                  className="icon-button"
                  aria-label={t`Colocar en el lienzo`}
                  isDisabled={session.readOnly}
                  onPress={() => void place(item)}
                >
                  <ImagePlus aria-hidden="true" />
                </Button>
                <Button
                  className="icon-button"
                  aria-label={t`Usar como relleno de la selección`}
                  isDisabled={fillable.length === 0 || session.readOnly}
                  onPress={() => void fill(item)}
                >
                  <PaintBucket aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="ai-panel__hint">
        {t`Imágenes cuadradas de 1024 × 1024. Para otros formatos y modelos, usa tus créditos de OBLICUA AI. La descripción se envía a Cloudflare y no se guarda.`}
      </p>
    </div>
  );
}
