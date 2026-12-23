import { useLingui } from '@lingui/react/macro';
import {
  applyStyle,
  applyToPoint,
  bindVariable,
  collectionsOf,
  createNode,
  defineCommand,
  invert,
  type NodeId,
  placeImages,
  type Session,
  stylesOf,
  variablesOf,
} from '@oblicua-canvas/core';
import type { Paint, VariableValue } from '@oblicua-canvas/format';
import { parseSvg, pasteSvg, scaleSvgShapes } from '@oblicua-canvas/vector';
import {
  ArrowLeft,
  ArrowRight,
  Battery,
  Bell,
  Blocks,
  Bookmark,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Coffee,
  CreditCard,
  Download,
  Eye,
  Filter,
  Gift,
  Globe,
  Heart,
  House,
  Image as ImageIcon,
  Landmark,
  Lock,
  type LucideIcon,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  Music,
  Palette,
  Pencil,
  Phone,
  Play,
  Plus,
  QrCode,
  Search,
  Settings,
  Shapes,
  Share2,
  ShoppingCart,
  Sparkles,
  SpellCheck,
  Star,
  Sun,
  ThumbsUp,
  Trash2,
  Type,
  Upload,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { type CSSProperties, createElement, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Input,
  SearchField,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  TooltipTrigger,
} from 'react-aria-components';
import { renderToStaticMarkup } from 'react-dom/server';
import { useOblicuaAi } from '../ai/OblicuaPanel';
import { useDocumentVersion, useSelection } from '../document';
import { pickImages, placeImageFiles } from '../images/place';
import { useAssetUrl } from '../images/react';
import { type CreatableKind, creationArgs, nextName, readableInk } from '../nodes';
import { colorCss } from '../panels/properties/VariablePicker';
import { toHex } from '../panels/properties/values';
import { Draggable, defaultPlace, type Place } from './drag';
import {
  type FoundIcon,
  type IconKind,
  needsCredit,
  type SearchResult,
  searchIcons,
} from './iconify';
import { PluginsSection } from './PluginsSection';
import { fold, toEnglish } from './words';

/**
 * Panel de Recursos (ADR 0076), a la izquierda junto a Capas, como en el diseño nuevo:
 * elementos (formas e íconos), estilos de texto, imágenes subidas, colores de la marca, plugins
 * e IA. Un clic coloca el recurso en el centro de la vista; arrastrarlo, donde se suelte.
 */
export function ResourcesPanel({ session }: { session: Session }) {
  const { t } = useLingui();
  const sections = [
    { id: 'elements', label: t`Elementos`, Icon: Shapes },
    { id: 'text', label: t`Texto`, Icon: Type },
    { id: 'uploads', label: t`Subidos`, Icon: Upload },
    { id: 'brand', label: t`Marca`, Icon: Palette },
    { id: 'plugins', label: t`Plugins`, Icon: Blocks },
    { id: 'ai', label: t`IA`, Icon: Sparkles },
  ] as const;
  return (
    <Tabs className="resources" orientation="vertical" defaultSelectedKey="elements">
      <TabList className="resources__rail" aria-label={t`Secciones de recursos`}>
        {sections.map(({ id, label, Icon }) => (
          <Tab key={id} id={id} className="resources__section">
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </Tab>
        ))}
      </TabList>
      <TabPanel id="elements" className="resources__body">
        <Elements session={session} />
      </TabPanel>
      <TabPanel id="text" className="resources__body">
        <TextStyles session={session} />
      </TabPanel>
      <TabPanel id="uploads" className="resources__body">
        <Uploads session={session} />
      </TabPanel>
      <TabPanel id="brand" className="resources__body">
        <Brand session={session} />
      </TabPanel>
      <TabPanel id="plugins" className="resources__body">
        <PluginsSection session={session} />
      </TabPanel>
      <TabPanel id="ai" className="resources__body">
        <Ai />
      </TabPanel>
    </Tabs>
  );
}

/** Coloca un nodo nuevo con su centro en ese lugar de la página. */
function insertAt(
  session: Session,
  args: ReturnType<typeof creationArgs>,
  { center, parent }: Place,
): NodeId {
  const size = (args.props as { size?: { width: number; height: number } }).size ?? {
    width: 0,
    height: 0,
  };
  // El lugar viene en coordenadas de la página; el nodo se ubica en las de su contenedor.
  const inverse = invert(session.doc.worldTransform(parent));
  const local = inverse ? applyToPoint(inverse, center) : center;
  const transform = [
    1,
    0,
    0,
    1,
    Math.round(local.x - size.width / 2),
    Math.round(local.y - size.height / 2),
  ] as [number, number, number, number, number, number];
  return session.execute(createNode, {
    ...args,
    props: { ...args.props, transform },
    parent,
  } as Parameters<typeof createNode.run>[1]);
}

const SHAPES: readonly { kind: CreatableKind }[] = [
  { kind: 'rectangle' },
  { kind: 'ellipse' },
  { kind: 'star' },
  { kind: 'polygon' },
  { kind: 'line' },
  { kind: 'frame' },
];

/** Íconos de Lucide (licencia ISC), con palabras para buscarlos también en castellano. */
const ICONS: readonly { name: string; Icon: LucideIcon; words: string }[] = [
  { name: 'House', Icon: House, words: 'inicio casa home' },
  { name: 'Search', Icon: Search, words: 'buscar lupa' },
  { name: 'Bell', Icon: Bell, words: 'notificaciones campana' },
  { name: 'User', Icon: User, words: 'usuario perfil persona' },
  { name: 'Settings', Icon: Settings, words: 'ajustes configuracion' },
  { name: 'Heart', Icon: Heart, words: 'favorito corazon me gusta' },
  { name: 'Star', Icon: Star, words: 'estrella favorito' },
  { name: 'ShoppingCart', Icon: ShoppingCart, words: 'carrito compras tienda' },
  { name: 'CreditCard', Icon: CreditCard, words: 'tarjeta pago' },
  { name: 'Landmark', Icon: Landmark, words: 'banco' },
  { name: 'ArrowRight', Icon: ArrowRight, words: 'flecha derecha siguiente' },
  { name: 'ArrowLeft', Icon: ArrowLeft, words: 'flecha izquierda volver' },
  { name: 'ChevronRight', Icon: ChevronRight, words: 'flecha mas' },
  { name: 'Plus', Icon: Plus, words: 'mas agregar sumar' },
  { name: 'X', Icon: X, words: 'cerrar cruz' },
  { name: 'Check', Icon: Check, words: 'listo tilde ok' },
  { name: 'Menu', Icon: Menu, words: 'menu hamburguesa' },
  { name: 'Mail', Icon: Mail, words: 'correo mail email' },
  { name: 'Phone', Icon: Phone, words: 'telefono llamar' },
  { name: 'MessageCircle', Icon: MessageCircle, words: 'mensaje chat' },
  { name: 'Calendar', Icon: Calendar, words: 'calendario fecha' },
  { name: 'Clock', Icon: Clock, words: 'reloj hora tiempo' },
  { name: 'MapPin', Icon: MapPin, words: 'mapa ubicacion lugar' },
  { name: 'Camera', Icon: Camera, words: 'camara foto' },
  { name: 'Image', Icon: ImageIcon, words: 'imagen foto' },
  { name: 'Lock', Icon: Lock, words: 'candado seguridad contraseña' },
  { name: 'Eye', Icon: Eye, words: 'ver ojo mostrar' },
  { name: 'Share2', Icon: Share2, words: 'compartir' },
  { name: 'Download', Icon: Download, words: 'descargar bajar' },
  { name: 'Upload', Icon: Upload, words: 'subir cargar' },
  { name: 'Trash2', Icon: Trash2, words: 'borrar papelera eliminar' },
  { name: 'Pencil', Icon: Pencil, words: 'editar lapiz' },
  { name: 'Filter', Icon: Filter, words: 'filtrar filtro' },
  { name: 'Bookmark', Icon: Bookmark, words: 'guardar marcador' },
  { name: 'ThumbsUp', Icon: ThumbsUp, words: 'me gusta pulgar' },
  { name: 'Gift', Icon: Gift, words: 'regalo' },
  { name: 'Coffee', Icon: Coffee, words: 'cafe comida' },
  { name: 'Music', Icon: Music, words: 'musica' },
  { name: 'Play', Icon: Play, words: 'reproducir play video' },
  { name: 'Wifi', Icon: Wifi, words: 'wifi conexion internet' },
  { name: 'Battery', Icon: Battery, words: 'bateria' },
  { name: 'QrCode', Icon: QrCode, words: 'qr codigo' },
  { name: 'Globe', Icon: Globe, words: 'mundo idioma web' },
  { name: 'Sun', Icon: Sun, words: 'sol claro dia' },
  { name: 'Moon', Icon: Moon, words: 'luna oscuro noche' },
];

/** Tamaño con el que entran los íconos. */
const ICON_SIZE = 48;

/** Coloca un ícono y le guarda de dónde salió (colección, autor y licencia). */
const insertIconCommand = defineCommand<
  Parameters<typeof pasteSvg.run>[1] & { source?: Record<string, string> },
  void
>({
  id: 'resources.insertIcon',
  run(ctx, { source, ...args }) {
    const id = pasteSvg.run(ctx, args);
    if (id && source) ctx.tx.set(id, 'pluginData', { iconify: source });
  },
});

/** Dibuja un SVG de 24 × 24 (o del tamaño que diga su `viewBox`) con su centro en ese lugar. */
function insertSvgIcon(
  session: Session,
  svg: string,
  name: string,
  { center, parent }: Place,
  icon?: FoundIcon,
) {
  if (session.readOnly) return;
  const color = toHex(readableInk(session, parent));
  const box = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(/\s+/).map(Number) ?? [];
  const side = Math.max(box[2] ?? 24, box[3] ?? 24) || 24;
  const shapes = scaleSvgShapes(
    parseSvg(svg.replace(/currentColor/gi, color)),
    ICON_SIZE / side,
  ).map((shape) =>
    // Sin relleno ni trazo propios, un ícono de un color usa el que se lee sobre el fondo.
    shape.fill === undefined && !icon?.set.palette ? { ...shape, fill: color } : shape,
  );
  if (shapes.length === 0) return;
  const credit = icon && {
    icono: icon.id,
    coleccion: icon.set.name,
    autor: icon.set.author?.name ?? '',
    licencia: icon.set.license.title,
  };
  session.execute(insertIconCommand, {
    shapes,
    parent,
    center,
    name,
    groupName: name,
    ...(credit ? { source: credit } : {}),
  });
}

function Elements({ session }: { session: Session }) {
  const { t } = useLingui();
  const [query, setQuery] = useState('');
  const icons = useMemo(() => {
    const words = fold(query.trim());
    if (!words) return ICONS;
    return ICONS.filter((icon) => fold(`${icon.name} ${icon.words}`).includes(words));
  }, [query]);
  const shapeLabels: Record<string, string> = {
    rectangle: t`Rectángulo`,
    ellipse: t`Elipse`,
    star: t`Estrella`,
    polygon: t`Polígono`,
    line: t`Línea`,
    frame: t`Marco`,
  };

  const insertShape = (kind: CreatableKind, place = defaultPlace(session)) => {
    if (session.readOnly) return;
    const label = shapeLabels[kind] ?? kind;
    insertAt(session, creationArgs(kind, 0, 0, nextName(session, kind, label), ''), place);
  };

  const insertIcon = (name: string, Icon: LucideIcon, place = defaultPlace(session)) =>
    insertSvgIcon(session, renderToStaticMarkup(createElement(Icon, { size: 24 })), name, place);

  return (
    <div className="resources__content">
      <SearchField
        className="resources__search"
        aria-label={t`Buscar elementos`}
        value={query}
        onChange={setQuery}
      >
        <Search aria-hidden="true" />
        <Input placeholder={t`Buscar elementos`} />
      </SearchField>
      {!query ? (
        <section className="resources__group">
          <h3 className="resources__title">{t`Formas`}</h3>
          <div className="resources__grid resources__grid--shapes">
            {SHAPES.map(({ kind }) => (
              <Draggable
                key={kind}
                disabled={session.readOnly}
                onDrop={(place) => insertShape(kind, place)}
              >
                <Button
                  className="resources__tile"
                  aria-label={t`Insertar ${shapeLabels[kind] ?? kind}`}
                  isDisabled={session.readOnly}
                  onPress={() => insertShape(kind)}
                >
                  <span
                    className={`resources__shape resources__shape--${kind}`}
                    aria-hidden="true"
                  />
                </Button>
              </Draggable>
            ))}
          </div>
        </section>
      ) : null}
      {icons.length === 0 ? null : (
        <section className="resources__group">
          <h3 className="resources__title">{t`Íconos`}</h3>
          <div className="resources__grid">
            {icons.map(({ name, Icon }) => (
              <Draggable
                key={name}
                disabled={session.readOnly}
                onDrop={(place) => insertIcon(name, Icon, place)}
              >
                <TooltipTrigger delay={500}>
                  <Button
                    className="resources__tile"
                    aria-label={t`Insertar el ícono ${name}`}
                    isDisabled={session.readOnly}
                    onPress={() => insertIcon(name, Icon)}
                  >
                    <Icon aria-hidden="true" />
                  </Button>
                  <Tooltip className="ob-toolrail__tooltip icon-choice__tooltip" offset={6}>
                    {name}
                  </Tooltip>
                </TooltipTrigger>
              </Draggable>
            ))}
          </div>
        </section>
      )}
      <OnlineIcons session={session} query={query} />
    </div>
  );
}

const FIRST_PAGE = 96;
const FULL_PAGE = 480;

/** Resultados de Iconify para lo que se busca (ADR 0081). */
function OnlineIcons({ session, query }: { session: Session; query: string }) {
  const { t } = useLingui();
  const [kind, setKind] = useState<IconKind>('all');
  const [limit, setLimit] = useState(FIRST_PAGE);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SearchResult | 'loading' | 'error'>('loading');
  const words = toEnglish(query);
  const active = words.length >= 2;

  // biome-ignore lint/correctness/useExhaustiveDependencies: otra búsqueda vuelve a la primera tanda.
  useEffect(() => setLimit(FIRST_PAGE), [words, kind]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` es el botón Reintentar.
  useEffect(() => {
    if (!active) return;
    let current = true;
    setState((previous) =>
      limit > FIRST_PAGE && typeof previous === 'object' ? previous : 'loading',
    );
    // Se espera a que se termine de escribir.
    const timer = setTimeout(() => {
      searchIcons(words, limit, kind).then(
        (result) => current && setState(result),
        () => current && setState('error'),
      );
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [words, active, limit, attempt, kind]);

  if (!active) {
    return (
      <p className="resources__hint">
        {t`Busca para ver miles de íconos más, de colecciones de uso libre.`}
      </p>
    );
  }
  const found = typeof state === 'object' ? state.icons : [];
  return (
    <section className="resources__group" aria-label={t`Más íconos`}>
      <h3 className="resources__title">{t`Más íconos`}</h3>
      <ToggleButtonGroup
        aria-label={t`Tipo de ícono`}
        className="resources__kinds"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[kind]}
        onSelectionChange={(keys) => {
          const [next] = keys;
          if (next) setKind(next as IconKind);
        }}
      >
        <ToggleButton id="all" className="resources__kind">{t`Todos`}</ToggleButton>
        <ToggleButton id="mono" className="resources__kind">{t`Un color`}</ToggleButton>
        <ToggleButton id="color" className="resources__kind">{t`A color`}</ToggleButton>
      </ToggleButtonGroup>
      {state === 'loading' ? (
        <p className="resources__empty" role="status">{t`Buscando íconos…`}</p>
      ) : state === 'error' ? (
        <div className="resources__empty" role="alert">
          <p>{t`No se pudo buscar en Iconify. Revisa tu conexión.`}</p>
          <Button
            className="ob-button"
            data-variant="secondary"
            onPress={() => setAttempt((value) => value + 1)}
          >
            {t`Reintentar`}
          </Button>
        </div>
      ) : found.length === 0 ? (
        <p className="resources__empty">{t`No hay íconos con ese nombre.`}</p>
      ) : (
        <>
          <div className="resources__grid">
            {found.map((icon) => (
              <OnlineIcon key={icon.id} icon={icon} session={session} />
            ))}
          </div>
          {state.more && limit < FULL_PAGE ? (
            <Button
              className="ob-button"
              data-variant="secondary"
              onPress={() => setLimit(FULL_PAGE)}
            >
              {t`Ver más íconos`}
            </Button>
          ) : null}
        </>
      )}
      <p className="resources__hint">
        {t`Íconos de Iconify. Pasa el cursor por uno para ver su colección y su licencia.`}
      </p>
    </section>
  );
}

function OnlineIcon({ icon, session }: { icon: FoundIcon; session: Session }) {
  const { t } = useLingui();
  // Siempre como imagen: el SVG viene de afuera y así no puede ejecutar nada.
  const url = `url("data:image/svg+xml,${encodeURIComponent(icon.svg)}")`;
  const style: CSSProperties = icon.set.palette
    ? { backgroundImage: url }
    : { maskImage: url, backgroundColor: 'currentColor' };
  const author = icon.set.author?.name ?? icon.set.name;
  const insert = (place: Place) => insertSvgIcon(session, icon.svg, icon.name, place, icon);
  return (
    <Draggable disabled={session.readOnly} onDrop={insert}>
      <TooltipTrigger delay={500}>
        <Button
          className="resources__tile"
          aria-label={t`Insertar el ícono ${icon.name} de ${icon.set.name}`}
          isDisabled={session.readOnly}
          onPress={() => insert(defaultPlace(session))}
        >
          <span className="resources__icon" style={style} aria-hidden="true" />
        </Button>
        <Tooltip className="ob-toolrail__tooltip icon-choice__tooltip" offset={6}>
          {icon.name} · {icon.set.name} · {icon.set.license.title}
          {needsCredit(icon.set) ? ` · ${t`Nombra a ${author}`}` : ''}
        </Tooltip>
      </TooltipTrigger>
    </Draggable>
  );
}

function TextStyles({ session }: { session: Session }) {
  const { t } = useLingui();
  const presets = [
    { label: t`Título`, fontSize: 32, fontWeight: 700 },
    { label: t`Subtítulo`, fontSize: 20, fontWeight: 600 },
    { label: t`Cuerpo`, fontSize: 16, fontWeight: 400 },
    { label: t`Leyenda`, fontSize: 12, fontWeight: 500 },
  ];
  const textStyles = stylesOf(session.doc).filter((style) => style.type === 'text');
  useDocumentVersion(session);

  const insert = (label: string, style: Record<string, unknown>, place = defaultPlace(session)) => {
    if (session.readOnly) return;
    const args = creationArgs('text', 0, 0, label, label);
    const props = {
      ...args.props,
      fills: [solidPaint(readableInk(session, place.parent))],
      style,
    };
    insertAt(session, { ...args, props } as ReturnType<typeof creationArgs>, place);
  };

  return (
    <div className="resources__content">
      <section className="resources__group">
        <h3 className="resources__title">{t`Agregar texto`}</h3>
        {presets.map(({ label, ...style }) => (
          <Draggable
            key={label}
            disabled={session.readOnly}
            onDrop={(place) => insert(label, style, place)}
          >
            <Button
              className="resources__text"
              isDisabled={session.readOnly}
              onPress={() => insert(label, style)}
            >
              <span style={{ ...style, fontSize: Math.min(style.fontSize, 26) }}>{label}</span>
            </Button>
          </Draggable>
        ))}
      </section>
      {textStyles.length > 0 ? (
        <section className="resources__group">
          <h3 className="resources__title">{t`Estilos del archivo`}</h3>
          {textStyles.map((style) =>
            style.type === 'text' ? (
              <Draggable
                key={style.id}
                disabled={session.readOnly}
                onDrop={(place) => insert(style.name, { ...style.style }, place)}
              >
                <Button
                  className="resources__text"
                  isDisabled={session.readOnly}
                  onPress={() => insert(style.name, { ...style.style })}
                >
                  <span>{style.name}</span>
                  <span className="resources__meta">
                    {style.style.fontFamily} · {style.style.fontSize}
                  </span>
                </Button>
              </Draggable>
            ) : null,
          )}
        </section>
      ) : null}
    </div>
  );
}

const solidPaint = (color: { r: number; g: number; b: number; a: number }): Paint => ({
  type: 'solid',
  color,
  opacity: 1,
  visible: true,
  blendMode: 'normal',
});

interface Uploaded {
  asset: string;
  width: number;
  height: number;
  name: string;
}

/** Las imágenes que ya usa el archivo, una vez cada una. */
function uploadedImages(session: Session): Uploaded[] {
  const found = new Map<string, Uploaded>();
  for (const id of session.doc.ids()) {
    const node = session.doc.get(id) as { name?: string; fills?: readonly Paint[] } | undefined;
    for (const paint of node?.fills ?? []) {
      if (paint.type === 'image' && !found.has(paint.asset)) {
        found.set(paint.asset, {
          asset: paint.asset,
          width: paint.imageSize.width,
          height: paint.imageSize.height,
          name: node?.name ?? '',
        });
      }
    }
  }
  return [...found.values()];
}

function Uploads({ session }: { session: Session }) {
  const { t } = useLingui();
  useDocumentVersion(session);
  const images = uploadedImages(session);
  const upload = async () => {
    const files = await pickImages();
    if (files.length > 0) await placeImageFiles(session, files, defaultPlace(session).center);
  };
  return (
    <div className="resources__content">
      <Button
        className="ob-button resources__upload"
        data-variant="primary"
        isDisabled={session.readOnly}
        onPress={() => void upload()}
      >
        <Upload size={14} aria-hidden="true" />
        {t`Subir imágenes`}
      </Button>
      {images.length === 0 ? (
        <p className="resources__empty">{t`Las imágenes que subas al archivo aparecen aquí para volver a usarlas.`}</p>
      ) : (
        <div className="resources__photos">
          {images.map((image) => (
            <UploadedTile
              key={image.asset}
              image={image}
              disabled={session.readOnly}
              onInsert={(place = defaultPlace(session)) =>
                session.execute(placeImages, { images: [image], ...place })
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

function UploadedTile({
  image,
  disabled,
  onInsert,
}: {
  image: Uploaded;
  disabled: boolean;
  onInsert: (place?: Place) => void;
}) {
  const { t } = useLingui();
  const url = useAssetUrl(image.asset);
  return (
    <Draggable disabled={disabled} onDrop={onInsert}>
      <Button
        className="resources__photo"
        aria-label={t`Insertar la imagen ${image.name}`}
        isDisabled={disabled}
        onPress={() => onInsert()}
      >
        {url ? <img src={url} alt="" draggable={false} /> : <ImageIcon aria-hidden="true" />}
      </Button>
    </Draggable>
  );
}

/** Rellena la selección con una variable de color: le pone el color y lo vincula. */
const fillWithVariable = defineCommand<
  { ids: readonly NodeId[]; variableId: string; color: Paint },
  void
>({
  id: 'resources.fillWithVariable',
  run(ctx, args) {
    for (const id of args.ids) ctx.tx.set(id, 'fills', [args.color]);
    bindVariable.run(ctx, { ids: args.ids, key: 'fills/0', variableId: args.variableId });
  },
});

function Brand({ session }: { session: Session }) {
  const { t } = useLingui();
  useDocumentVersion(session);
  const selection = useSelection(session);
  const styles = stylesOf(session.doc).filter((style) => style.type === 'paint');
  const collections = collectionsOf(session.doc);
  const colors = variablesOf(session.doc).filter((variable) => variable.type === 'color');
  const canApply = !session.readOnly && selection.length > 0;

  const resolved = (value: VariableValue | undefined) =>
    typeof value === 'object' && value !== null && 'r' in value ? value : undefined;

  if (styles.length === 0 && colors.length === 0) {
    return (
      <div className="resources__content">
        <p className="resources__empty">
          {t`Los colores de la marca son los estilos de color y las variables de color del archivo. Créalos desde el panel Diseño o la pestaña Variables.`}
        </p>
      </div>
    );
  }

  return (
    <div className="resources__content">
      <p className="resources__hint">
        {canApply
          ? t`Un clic rellena lo elegido con ese color.`
          : t`Elige una capa para rellenarla con un color.`}
      </p>
      {styles.length > 0 ? (
        <section className="resources__group">
          <h3 className="resources__title">{t`Estilos de color`}</h3>
          <div className="resources__swatches">
            {styles.map((style) => {
              const paint = style.type === 'paint' ? style.paints.at(-1) : undefined;
              return (
                <Button
                  key={style.id}
                  className="resources__swatch"
                  aria-label={style.name}
                  isDisabled={!canApply}
                  style={paint?.type === 'solid' ? { background: colorCss(paint.color) } : {}}
                  onPress={() =>
                    session.execute(applyStyle, { ids: selection, kind: 'fill', styleId: style.id })
                  }
                />
              );
            })}
          </div>
        </section>
      ) : null}
      {colors.length > 0 ? (
        <section className="resources__group">
          <h3 className="resources__title">{t`Variables de color`}</h3>
          <div className="resources__swatches">
            {colors.map((variable) => {
              const collection = collections.find((item) => item.id === variable.collectionId);
              const color = resolved(
                collection ? variable.valuesByMode[collection.defaultModeId] : undefined,
              );
              return (
                <Button
                  key={variable.id}
                  className="resources__swatch"
                  aria-label={variable.name}
                  isDisabled={!canApply || !color}
                  style={color ? { background: colorCss(color) } : {}}
                  onPress={() =>
                    color &&
                    session.execute(fillWithVariable, {
                      ids: selection,
                      variableId: variable.id,
                      color: solidPaint(color),
                    })
                  }
                />
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Ai() {
  const { t } = useLingui();
  return (
    <div className="resources__content">
      <p className="resources__hint">
        {t`Corrige los textos del diseño o crea imágenes, gratis con tu cuenta y con un tope por día.`}
      </p>
      <Button
        className="ob-button resources__upload"
        data-variant="primary"
        onPress={() => useOblicuaAi.getState().setOpen(true, 'images')}
      >
        <Sparkles size={14} aria-hidden="true" />
        {t`Crear una imagen`}
      </Button>
      <Button
        className="ob-button resources__upload"
        data-variant="secondary"
        onPress={() => useOblicuaAi.getState().setOpen(true, 'texts')}
      >
        <SpellCheck size={14} aria-hidden="true" />
        {t`Corregir los textos`}
      </Button>
    </div>
  );
}
