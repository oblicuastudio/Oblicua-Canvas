import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { imageFill, type NodeId, type Session, updateNodes } from '@oblicua-canvas/core';
import { visibleRect } from '@oblicua-canvas/renderer/camera';
import { Select, Button as UiButton } from '@oblicua-canvas/ui';
import { ImagePlus, LogOut, PaintBucket, RefreshCw, Sparkles, X } from 'lucide-react';
import { type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  Input,
  Label,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  TextArea,
  TextField,
} from 'react-aria-components';
import { create } from 'zustand';
import { loadRenderEngine } from '../canvas/engine';
import { useViewStore } from '../canvas/view-store';
import { useCollabStore } from '../collab/collab';
import { useDocumentVersion, useSelection } from '../document';
import { placeImageFiles } from '../images/place';
import { IconChoice } from '../panels/properties/IconChoice';
import { FreeAi } from './FreeAi';
import {
  type Balance,
  type ImageFormat,
  type ImageRequest,
  isKeyShaped,
  type Job,
  type JobResult,
  type Model,
  OblicuaClient,
  OblicuaError,
  rememberKey,
  storedKey,
} from './oblicua';

/** Sin confirmación, un pedido no puede costar más que esto (lo mismo que pide OBLICUA). */
export const CONFIRM_ABOVE = 50;

/** Datos guardados en cada capa generada, para poder variarla después. */
const PLUGIN_KEY = 'oblicua-ai';

/** Textos e imágenes son gratis con la cuenta de Canvas; `credits` usa la de OBLICUA AI. */
export type AiTab = 'texts' | 'images' | 'credits';

interface AiStore {
  open: boolean;
  tab: AiTab;
  key: string | undefined;
  /** Abre o cierra la ventana; con `tab`, en esa pestaña. */
  setOpen(open: boolean, tab?: AiTab): void;
  setTab(tab: AiTab): void;
  setKey(key: string | undefined, remember?: boolean): void;
}

export const useOblicuaAi = create<AiStore>((set) => ({
  open: false,
  tab: 'texts',
  key: storedKey(),
  setOpen: (open, tab) => set(tab ? { open, tab } : { open }),
  setTab: (tab) => set({ tab }),
  setKey: (key, remember = true) => {
    rememberKey(remember ? key : undefined);
    set({ key });
  },
}));

interface Generated {
  readonly job: string;
  readonly result: JobResult;
  readonly blob: Blob;
  readonly url: string;
  readonly prompt: string;
}

interface Provenance {
  trabajo: string;
  indice: number;
  prompt: string;
}

function provenanceOf(session: Session, id: NodeId | undefined): Provenance | undefined {
  if (id === undefined) return undefined;
  const node = session.doc.get(id) as
    | { pluginData?: Record<string, Record<string, string>> }
    | undefined;
  const data = node?.pluginData?.[PLUGIN_KEY];
  if (!data?.trabajo) return undefined;
  return { trabajo: data.trabajo, indice: Number(data.indice ?? 0), prompt: data.prompt ?? '' };
}

const FORMATS: { id: ImageFormat; w: number; h: number }[] = [
  { id: '1:1', w: 12, h: 12 },
  { id: '4:5', w: 11, h: 14 },
  { id: '16:9', w: 16, h: 9 },
  { id: '9:16', w: 9, h: 16 },
];

/**
 * Ventana de OBLICUA AI: textos e imágenes gratis con la cuenta de Canvas (ADR 0082) y, en
 * "Con créditos", los modelos de OBLICUA AI con la cuenta de la persona (ADR 0045).
 */
export function OblicuaPanel({ session }: { session: Session }) {
  const { t } = useLingui();
  const open = useOblicuaAi((state) => state.open);
  const key = useOblicuaAi((state) => state.key);
  const setOpen = useOblicuaAi((state) => state.setOpen);
  const tab = useOblicuaAi((state) => state.tab);
  const setTab = useOblicuaAi((state) => state.setTab);
  const panel = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  // Con un enlace para ver no se edita: no hay nada que colocar.
  const readOnly = useCollabStore((state) => state.readOnly);
  if (readOnly) return null;

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    const header = event.currentTarget;
    const start = { x: event.clientX - offset.x, y: event.clientY - offset.y };
    header.setPointerCapture(event.pointerId);
    const move = (next: globalThis.PointerEvent) =>
      setOffset({ x: next.clientX - start.x, y: next.clientY - start.y });
    const end = () => {
      header.removeEventListener('pointermove', move);
      header.removeEventListener('pointerup', end);
    };
    header.addEventListener('pointermove', move);
    header.addEventListener('pointerup', end);
  };

  return (
    <div className="ai-dock">
      {open ? (
        <section
          ref={panel}
          className="ai-panel"
          aria-label="OBLICUA AI"
          style={{ translate: `${offset.x}px ${offset.y}px` }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        >
          <header className="ai-panel__header" onPointerDown={startDrag}>
            <span className="ai-panel__mark" aria-hidden="true">
              <Sparkles />
            </span>
            <h2 className="ai-panel__title">OBLICUA AI</h2>
            <Button
              className="icon-button"
              aria-label={t`Cerrar OBLICUA AI`}
              onPress={() => setOpen(false)}
            >
              <X aria-hidden="true" />
            </Button>
          </header>
          <Tabs
            className="ai-tabs"
            selectedKey={tab}
            onSelectionChange={(next) => setTab(next as AiTab)}
          >
            <TabList className="ai-tabs__list" aria-label={t`Qué hacer con la IA`}>
              <Tab id="texts" className="ai-tabs__tab">
                {t`Textos`}
              </Tab>
              <Tab id="images" className="ai-tabs__tab">
                {t`Imágenes`}
              </Tab>
              <Tab id="credits" className="ai-tabs__tab">
                {t`Con créditos`}
              </Tab>
            </TabList>
            <TabPanel id="texts" className="ai-tabs__panel">
              <FreeAi session={session} kind="texto" />
            </TabPanel>
            <TabPanel id="images" className="ai-tabs__panel">
              <FreeAi session={session} kind="imagen" />
            </TabPanel>
            <TabPanel id="credits" className="ai-tabs__panel">
              {key ? <Studio session={session} apiKey={key} /> : <Connect />}
            </TabPanel>
          </Tabs>
        </section>
      ) : null}
      {/* El botón para abrirlo está en la barra flotante de arriba (ADR 0062). */}
    </div>
  );
}

function Connect() {
  const { t, i18n } = useLingui();
  const setKey = useOblicuaAi((state) => state.setKey);
  const [value, setValue] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const connect = async () => {
    if (!isKeyShaped(value)) {
      setError(t`La clave empieza con obl_. Cópiala de OBLICUA → Cuenta.`);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await new OblicuaClient({ key: value }).balance();
      setKey(value.trim(), remember);
    } catch (caught) {
      setError(describeError(caught, i18n));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="ai-panel__body"
      onSubmit={(event) => {
        event.preventDefault();
        void connect();
      }}
    >
      <p className="ai-panel__text">
        {t`Genera imágenes con tu cuenta de OBLICUA AI y úsalas en el diseño. Cada generación gasta créditos de tu cuenta; antes de generar ves cuánto cuesta.`}
      </p>
      <TextField value={value} onChange={setValue} type="password" className="ai-field">
        <Label className="ai-field__label">{t`Clave de OBLICUA AI`}</Label>
        <Input className="share__link-input" placeholder="obl_…" autoComplete="off" />
      </TextField>
      <p className="ai-panel__hint">
        {t`Créala en`}{' '}
        <a href="https://oblicua-ai.vercel.app/cuenta" target="_blank" rel="noopener noreferrer">
          {t`OBLICUA → Cuenta`}
        </a>
        {'. '}
        {t`Viaja solo a OBLICUA, a través del servidor de Oblicua Canvas, que no la guarda.`}
      </p>
      <Checkbox className="checkbox" isSelected={remember} onChange={setRemember}>
        <span className="checkbox__box" aria-hidden="true" />
        {t`Recordar en este dispositivo`}
      </Checkbox>
      {error ? (
        <p className="share__error" role="alert">
          {error}
        </p>
      ) : null}
      <UiButton variant="primary" type="submit" isDisabled={busy || value.trim() === ''}>
        {busy ? t`Conectando…` : t`Conectar`}
      </UiButton>
    </form>
  );
}

function describeError(caught: unknown, i18n: I18n): string {
  if (caught instanceof OblicuaError) {
    if (caught.status === 0) {
      return i18n._(msg`No se pudo conectar con el servidor de Oblicua Canvas. ¿Está corriendo?`);
    }
    if (caught.status === 401 || caught.status === 403) {
      return i18n._(msg`OBLICUA rechazó la clave. Crea otra en OBLICUA → Cuenta.`);
    }
    return caught.message;
  }
  return caught instanceof Error ? caught.message : String(caught);
}

function Studio({ session, apiKey }: { session: Session; apiKey: string }) {
  const { t, i18n } = useLingui();
  const setKey = useOblicuaAi((state) => state.setKey);
  const client = useMemo(() => new OblicuaClient({ key: apiKey }), [apiKey]);
  useDocumentVersion(session);
  const selection = useSelection(session);
  const selected = selection.length === 1 ? selection[0] : undefined;
  const origin = provenanceOf(session, selected);

  const [balance, setBalance] = useState<Balance>();
  const [models, setModels] = useState<Model[]>([]);
  const [prompt, setPrompt] = useState('');
  const [format, setFormat] = useState<ImageFormat>('1:1');
  const [variants, setVariants] = useState(1);
  const [model, setModel] = useState('');
  const [cost, setCost] = useState<{ creditos: number; modelo: string }>();
  const [accepted, setAccepted] = useState(false);
  const [running, setRunning] = useState<Job>();
  const [error, setError] = useState<string>();
  const [results, setResults] = useState<Generated[]>([]);
  const [variation, setVariation] = useState<{ trabajo_id: string; indice: number }>();

  const refreshBalance = () =>
    void client
      .balance()
      .then(setBalance)
      .catch(() => undefined);
  useEffect(() => {
    void client
      .balance()
      .then(setBalance)
      .catch(() => undefined);
    void client
      .imageModels()
      .then((list) => setModels(list.filter((m) => m.conectado)))
      .catch((caught) => setError(describeError(caught, i18n)));
  }, [client, i18n]);

  const request: ImageRequest = {
    prompt: prompt.trim(),
    formato: format,
    variantes: variants,
    ...(model ? { modelo: model } : {}),
    ...(variation ? { desde_trabajo: variation } : {}),
  };
  const requestKey = JSON.stringify(request);

  // Costo estimado, un momento después de dejar de escribir.
  useEffect(() => {
    const pending = JSON.parse(requestKey) as ImageRequest;
    setAccepted(false);
    if (!pending.prompt && !pending.desde_trabajo) {
      setCost(undefined);
      return;
    }
    const timer = setTimeout(() => {
      void client
        .estimate(pending)
        .then(setCost)
        .catch((caught) => {
          setCost(undefined);
          setError(describeError(caught, i18n));
        });
    }, 450);
    return () => clearTimeout(timer);
  }, [client, requestKey, i18n]);

  // Al cerrar la ventana se liberan las imágenes en memoria.
  const shown = useRef(results);
  shown.current = results;
  useEffect(
    () => () => {
      for (const item of shown.current) URL.revokeObjectURL(item.url);
    },
    [],
  );

  const needsConsent = (cost?.creditos ?? 0) > CONFIRM_ABOVE;
  const canGenerate =
    running === undefined &&
    cost !== undefined &&
    (request.prompt !== '' || request.desde_trabajo !== undefined) &&
    (!needsConsent || accepted);

  const generate = async () => {
    if (!cost) return;
    setError(undefined);
    const clave = `canvas:${crypto.randomUUID()}`;
    try {
      const created = await client.generate(request, Math.max(cost.creditos, 1), clave);
      setRunning(created);
      const done =
        created.estado === 'completado' || created.estado === 'fallido'
          ? created
          : await client.waitFor(created.id, setRunning);
      if (done.estado !== 'completado') {
        setError(done.error ?? t`El trabajo no terminó. No se cobró.`);
        return;
      }
      const downloaded = await Promise.all(
        (done.resultados ?? []).map(async (result) => {
          const blob = await client.download(result);
          return {
            job: done.id,
            result,
            blob,
            url: URL.createObjectURL(blob),
            prompt: request.prompt || origin?.prompt || '',
          };
        }),
      );
      setResults((previous) => [...downloaded, ...previous].slice(0, 12));
      setVariation(undefined);
    } catch (caught) {
      setError(describeError(caught, i18n));
    } finally {
      setRunning(undefined);
      refreshBalance();
    }
  };

  const cancel = () => {
    if (running) void client.cancel(running.id).catch(() => undefined);
  };

  const remember = (ids: readonly NodeId[], item: Generated) => {
    for (const id of ids) {
      const node = session.doc.get(id) as { pluginData?: Record<string, unknown> } | undefined;
      if (!node) continue;
      session.execute(updateNodes, {
        ids: [id],
        props: {
          pluginData: {
            ...(node.pluginData ?? {}),
            [PLUGIN_KEY]: {
              trabajo: item.job,
              indice: String(item.result.indice),
              prompt: item.prompt.slice(0, 500),
            },
          },
        },
      });
    }
  };

  const place = async (item: Generated) => {
    const { camera, viewport } = useViewStore.getState();
    const view = visibleRect(camera, viewport);
    const file = Object.assign(item.blob, { name: item.prompt.slice(0, 40) || 'OBLICUA AI' });
    const count = await placeImageFiles(session, [file], {
      x: view.x + view.width / 2,
      y: view.y + view.height / 2,
    });
    if (count > 0) remember(session.selection, item);
  };

  const fillable = selection.filter((id) => {
    const node = session.doc.get(id);
    return node !== undefined && 'fills' in node && node.type !== 'text';
  });

  const fillSelection = async (item: Generated) => {
    const engine = await loadRenderEngine();
    const image = await engine.images.importImage(item.blob);
    if (!image || fillable.length === 0) return;
    session.execute(updateNodes, { ids: fillable, props: { fills: [imageFill(image)] } });
    remember(fillable, item);
  };

  const remaining = balance?.clave?.quedan_hoy;

  return (
    <div className="ai-panel__body">
      <div className="ai-panel__balance" aria-live="polite">
        {balance ? (
          <>
            <strong>{t`${balance.disponibles} créditos`}</strong>
            {remaining !== undefined ? (
              <span>{t`· quedan ${remaining} hoy con esta clave`}</span>
            ) : null}
          </>
        ) : (
          <span>{t`Leyendo tu saldo…`}</span>
        )}
      </div>

      {origin && !variation ? (
        <div className="ai-panel__origin">
          <span>{t`La capa elegida salió de OBLICUA AI.`}</span>
          <UiButton
            variant="secondary"
            onPress={() => {
              setVariation({ trabajo_id: origin.trabajo, indice: origin.indice });
              setPrompt('');
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
            {t`Variar esta imagen`}
          </UiButton>
        </div>
      ) : null}
      {variation ? (
        <div className="ai-panel__origin">
          <span>{t`Variando la imagen elegida. Describe el cambio o déjalo vacío para variaciones libres.`}</span>
          <Button className="link-button" onPress={() => setVariation(undefined)}>
            {t`Volver a crear desde cero`}
          </Button>
        </div>
      ) : null}

      <TextField value={prompt} onChange={setPrompt} className="ai-field">
        <Label className="ai-field__label">
          {variation ? t`Qué cambiar (opcional)` : t`Describe la imagen`}
        </Label>
        <TextArea
          className="ai-prompt"
          rows={3}
          placeholder={t`Una empanada salteña dorada sobre una mesa de madera, luz cálida`}
        />
      </TextField>

      <div className="ai-panel__row">
        <span className="ai-field__label">{t`Formato`}</span>
        <IconChoice
          label={t`Formato de la imagen`}
          value={format}
          onChange={setFormat}
          options={FORMATS.map((f) => ({
            id: f.id,
            label: f.id,
            icon: (
              <span className="ai-format" aria-hidden="true">
                <span style={{ width: f.w, height: f.h }} />
                {f.id}
              </span>
            ),
          }))}
        />
      </div>
      <div className="ai-panel__row">
        <span className="ai-field__label">{t`Variantes`}</span>
        <IconChoice
          label={t`Cantidad de variantes`}
          value={String(variants) as '1' | '2' | '3' | '4'}
          onChange={(next) => setVariants(Number(next))}
          options={(['1', '2', '3', '4'] as const).map((n) => ({ id: n, label: n }))}
        />
      </div>
      <div className="ai-panel__row">
        <span className="ai-field__label">{t`Modelo`}</span>
        <Select
          label={t`Modelo`}
          hideLabel
          value={model || 'auto'}
          onChange={(next) => setModel(next === 'auto' ? '' : next)}
          options={[
            { id: 'auto', label: t`Recomendado` },
            ...models.map((m) => ({
              id: m.id,
              label: m.id === 'muestra' ? t`Prueba (no es un modelo real)` : m.nombre,
            })),
          ]}
        />
      </div>

      <div className="ai-panel__cost" aria-live="polite">
        {cost
          ? t`Cuesta ${cost.creditos} créditos con ${cost.modelo}.`
          : request.prompt || variation
            ? t`Calculando el costo…`
            : t`Escribe qué imagen quieres para ver cuánto cuesta.`}
      </div>
      {needsConsent && cost ? (
        <Checkbox className="checkbox ai-consent" isSelected={accepted} onChange={setAccepted}>
          <span className="checkbox__box" aria-hidden="true" />
          {t`Acepto gastar ${cost.creditos} créditos en este pedido`}
        </Checkbox>
      ) : null}

      {running ? (
        <div className="ai-panel__progress" role="status">
          <span className="ai-spinner" aria-hidden="true" />
          <span>
            {running.estado === 'en_cola' ? t`En cola…` : t`Generando…`} {running.progreso ?? ''}
          </span>
          <Button className="link-button" onPress={cancel}>
            {t`Cancelar`}
          </Button>
        </div>
      ) : (
        <UiButton
          variant="primary"
          className="ai-generate"
          isDisabled={!canGenerate}
          onPress={() => void generate()}
        >
          <Sparkles size={15} aria-hidden="true" />
          {variation ? t`Variar` : t`Generar`}
          {cost ? ` · ${cost.creditos}` : ''}
        </UiButton>
      )}
      {error ? (
        <p className="share__error" role="alert">
          {error}
        </p>
      ) : null}

      {results.length > 0 ? (
        <ul className="ai-results" aria-label={t`Imágenes generadas`}>
          {results.map((item) => (
            <li key={`${item.job}-${item.result.indice}`} className="ai-result">
              <img src={item.url} alt={item.prompt} />
              <div className="ai-result__actions">
                <Button
                  className="icon-button"
                  aria-label={t`Colocar en el lienzo`}
                  onPress={() => void place(item)}
                >
                  <ImagePlus aria-hidden="true" />
                </Button>
                <Button
                  className="icon-button"
                  aria-label={t`Usar como relleno de la selección`}
                  isDisabled={fillable.length === 0}
                  onPress={() => void fillSelection(item)}
                >
                  <PaintBucket aria-hidden="true" />
                </Button>
                <Button
                  className="icon-button"
                  aria-label={t`Variar esta imagen`}
                  onPress={() => setVariation({ trabajo_id: item.job, indice: item.result.indice })}
                >
                  <RefreshCw aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <footer className="ai-panel__footer">
        <Button className="link-button" onPress={() => setKey(undefined)}>
          <LogOut size={13} aria-hidden="true" />
          {t`Desconectar esta clave`}
        </Button>
      </footer>
    </div>
  );
}
