import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { type AlignEdge, type Session, updateNodes } from '@oblicua-canvas/core';
import { i18n } from '@oblicua-canvas/i18n';
import { useOblicuaAi } from '../ai/OblicuaPanel';
import type { CanvasController } from '../canvas/controller';
import type { ZoomAction } from '../canvas/navigation';
import { useViewStore } from '../canvas/view-store';
import { hasCopiedNodes } from '../clipboard';
import { useCollabStore } from '../collab/collab';
import { fileActions } from '../files/actions';
import { goHome } from '../home/actions';
import { STATUSES } from '../panels/PagesList';
import { canRunPlugins, pluginActions } from '../plugins/actions';
import { usePlugins } from '../plugins/store';
import { hasCopiedProperties } from '../properties-clipboard';
import { usePlayer } from '../prototype/PrototypePlayer';
import {
  type ActionContext,
  type ArrangeAction,
  type KeyToken,
  performAction,
  type ShortcutAction,
} from '../shortcuts';
import { READ_ONLY_TOOLS, TOOLS, useToolStore } from '../tools';
import { useWebImport } from '../web-import/actions';
import type { Searchable } from './search';

/**
 * Catálogo de las acciones rápidas (ADR 0048): todo lo que el editor sabe hacer, con su nombre,
 * su sección y su atajo. Cada comando ejecuta la misma acción que su atajo (`performAction`),
 * así el teclado y la búsqueda no pueden comportarse distinto.
 */

export interface PaletteCommand extends Searchable {
  /** Estable entre sesiones: se usa para "Recientes". */
  id: string;
  keys?: readonly (readonly KeyToken[])[] | undefined;
  run: () => void;
}

export interface CommandContext {
  session: Session | undefined;
  controller: CanvasController | undefined;
  /** Punto de la página del clic derecho: "Pegar aquí" pega ahí. */
  point?: { x: number; y: number } | undefined;
}

interface Definition {
  id: string;
  label: MessageDescriptor;
  section: MessageDescriptor;
  keywords?: string;
  keys?: readonly (readonly KeyToken[])[] | undefined;
  action: ShortcutAction;
  /** Necesita capas elegidas. */
  needsSelection?: boolean;
  /** Cambia el documento: no se ofrece en solo lectura. */
  edits?: boolean;
  /** Otra condición para ofrecerlo (haber copiado propiedades, que haya un grupo elegido…). */
  available?: (session: Session) => boolean;
}

/** Alguna capa elegida cumple. */
const anySelected = (test: (node: Record<string, unknown>) => boolean) => (session: Session) =>
  session.selection.some((id) => {
    const node = session.doc.get(id) as Record<string, unknown> | undefined;
    return node !== undefined && test(node);
  });

const S = {
  tools: msg`Herramientas`,
  edit: msg`Edición`,
  selection: msg`Selección`,
  layers: msg`Capas`,
  align: msg`Alinear`,
  view: msg`Vista`,
  file: msg`Archivo`,
  plugins: msg`Plugins`,
  pages: msg`Páginas`,
  prototype: msg`Prototipo`,
};

const arrange = (
  id: ArrangeAction,
  label: MessageDescriptor,
  keys: Definition['keys'],
  keywords: string,
  available?: Definition['available'],
): Definition => ({
  ...(available ? { available } : {}),
  id: `arrange.${id}`,
  label,
  section: S.layers,
  keywords,
  keys,
  action: { type: 'arrange', action: id },
  needsSelection: id !== 'rename',
  edits: true,
});

const align = (edge: AlignEdge, label: MessageDescriptor, key: string): Definition => ({
  id: `align.${edge}`,
  label,
  section: S.align,
  keywords: `align ${edge}`,
  keys: [['alt', key]],
  action: { type: 'align', edge },
  needsSelection: true,
  edits: true,
});

const zoom = (action: ZoomAction, label: MessageDescriptor, keys: Definition['keys']) => ({
  id: `zoom.${action}`,
  label,
  section: S.view,
  keywords: 'zoom',
  keys,
  action: { type: 'zoom', action } as const,
});

const DEFINITIONS: readonly Definition[] = [
  // Edición
  {
    id: 'edit.undo',
    label: msg`Deshacer`,
    section: S.edit,
    keywords: 'undo',
    keys: [['mod', 'Z']],
    action: { type: 'edit', action: 'undo' },
    edits: true,
  },
  {
    id: 'edit.redo',
    label: msg`Rehacer`,
    section: S.edit,
    keywords: 'redo',
    keys: [['mod', 'shift', 'Z']],
    action: { type: 'edit', action: 'redo' },
    edits: true,
  },
  {
    id: 'clipboard.copy',
    label: msg`Copiar`,
    section: S.edit,
    keywords: 'copy',
    keys: [['mod', 'C']],
    action: { type: 'clipboard', action: 'copy' },
    needsSelection: true,
  },
  {
    id: 'clipboard.cut',
    label: msg`Cortar`,
    section: S.edit,
    keywords: 'cut',
    keys: [['mod', 'X']],
    action: { type: 'clipboard', action: 'cut' },
    needsSelection: true,
    edits: true,
  },
  {
    id: 'clipboard.paste',
    label: msg`Pegar aquí`,
    section: S.edit,
    keywords: 'paste pegar',
    keys: [['mod', 'V']],
    action: { type: 'clipboard', action: 'paste' },
    edits: true,
    available: () => hasCopiedNodes(),
  },
  {
    id: 'edit.find',
    label: msg`Buscar y reemplazar…`,
    section: S.edit,
    keywords: 'find replace search buscar reemplazar texto',
    keys: [['mod', 'F']],
    action: { type: 'find' },
  },
  {
    id: 'edit.duplicate',
    label: msg`Duplicar`,
    section: S.edit,
    keywords: 'duplicate copiar',
    keys: [['mod', 'D']],
    action: { type: 'edit', action: 'duplicate' },
    needsSelection: true,
    edits: true,
  },
  {
    id: 'edit.delete',
    label: msg`Eliminar la selección`,
    section: S.edit,
    keywords: 'delete borrar suprimir',
    keys: [['delete']],
    action: { type: 'edit', action: 'delete' },
    needsSelection: true,
    edits: true,
  },
  // Selección
  {
    id: 'select.all',
    label: msg`Seleccionar todo`,
    section: S.selection,
    keywords: 'select all',
    keys: [['mod', 'A']],
    action: { type: 'edit', action: 'select-all' },
  },
  {
    id: 'select.none',
    label: msg`Quitar la selección`,
    section: S.selection,
    keywords: 'deselect ninguno',
    keys: [['esc']],
    action: { type: 'edit', action: 'deselect' },
    needsSelection: true,
  },
  {
    id: 'select.children',
    label: msg`Seleccionar los hijos`,
    section: S.selection,
    keywords: 'children',
    keys: [['enter']],
    action: { type: 'enter' },
    needsSelection: true,
  },
  {
    id: 'select.parent',
    label: msg`Seleccionar el contenedor`,
    section: S.selection,
    keywords: 'parent padre',
    keys: [['shift', 'enter']],
    action: { type: 'parent' },
    needsSelection: true,
  },
  {
    id: 'select.inverse',
    label: msg`Invertir la selección`,
    section: S.selection,
    keywords: 'select inverse invert',
    keys: [['mod', 'shift', 'A']],
    action: { type: 'select', action: 'inverse' },
  },
  {
    id: 'select.similar.properties',
    label: msg`Seleccionar todo con las mismas propiedades`,
    section: S.selection,
    keywords: 'select same properties igual',
    action: { type: 'select', action: 'properties' },
    needsSelection: true,
  },
  {
    id: 'select.similar.fill',
    label: msg`Seleccionar todo con el mismo relleno`,
    section: S.selection,
    keywords: 'select same fill color igual',
    action: { type: 'select', action: 'fill' },
    needsSelection: true,
  },
  {
    id: 'select.similar.stroke',
    label: msg`Seleccionar todo con el mismo trazo`,
    section: S.selection,
    keywords: 'select same stroke borde igual',
    action: { type: 'select', action: 'stroke' },
    needsSelection: true,
  },
  {
    id: 'select.similar.effect',
    label: msg`Seleccionar todo con el mismo efecto`,
    section: S.selection,
    keywords: 'select same effect sombra igual',
    action: { type: 'select', action: 'effect' },
    needsSelection: true,
  },
  {
    id: 'select.similar.font',
    label: msg`Seleccionar todo con la misma fuente`,
    section: S.selection,
    keywords: 'select same font texto tipografia igual',
    action: { type: 'select', action: 'font' },
    needsSelection: true,
    available: anySelected((node) => node.type === 'text'),
  },
  {
    id: 'select.similar.instance',
    label: msg`Seleccionar todas las instancias del componente`,
    section: S.selection,
    keywords: 'select same instance componente igual',
    action: { type: 'select', action: 'instance' },
    needsSelection: true,
    available: anySelected((node) => node.type === 'instance'),
  },
  {
    id: 'properties.copy',
    label: msg`Copiar propiedades`,
    section: S.edit,
    keywords: 'copy properties estilo aspecto',
    keys: [['mod', 'alt', 'C']],
    action: { type: 'properties', action: 'copy' },
    needsSelection: true,
  },
  {
    id: 'properties.paste',
    label: msg`Pegar propiedades`,
    section: S.edit,
    keywords: 'paste properties estilo aspecto',
    keys: [['mod', 'alt', 'V']],
    action: { type: 'properties', action: 'paste' },
    needsSelection: true,
    edits: true,
    available: () => hasCopiedProperties(),
  },
  // Capas
  arrange('group', msg`Agrupar la selección`, [['mod', 'G']], 'group'),
  arrange(
    'ungroup',
    msg`Desagrupar`,
    [['mod', 'shift', 'G']],
    'ungroup',
    anySelected((node) => node.type === 'group' || node.type === 'boolean'),
  ),
  arrange('section', msg`Crear sección`, undefined, 'section seccion zona agrupar', (session) =>
    session.selection.every((id) => {
      const parent = session.doc.parentOf(id);
      return (
        parent !== undefined &&
        (session.doc.typeOf(parent) === 'page' || session.doc.typeOf(parent) === 'section')
      );
    }),
  ),
  arrange(
    'unsection',
    msg`Quitar la sección`,
    undefined,
    'remove section quitar seccion',
    anySelected((node) => node.type === 'section'),
  ),
  arrange('forward', msg`Traer adelante`, [['mod', ']']], 'bring forward ordenar'),
  arrange('backward', msg`Mandar atrás`, [['mod', '[']], 'send backward ordenar'),
  arrange('front', msg`Traer al frente`, [['mod', 'shift', ']']], 'bring to front ordenar'),
  arrange('back', msg`Mandar al fondo`, [['mod', 'shift', '[']], 'send to back ordenar'),
  arrange('toggle-visible', msg`Ocultar o mostrar`, [['mod', 'shift', 'H']], 'hide show visible'),
  arrange('toggle-locked', msg`Bloquear o desbloquear`, [['mod', 'shift', 'L']], 'lock unlock'),
  arrange('rename', msg`Renombrar`, [['F2']], 'rename nombre'),
  arrange('flatten', msg`Aplanar (convertir a vector)`, [['mod', 'E']], 'flatten vector'),
  arrange('mask', msg`Usar como máscara`, [['mod', 'alt', 'M']], 'mask'),
  arrange(
    'component',
    msg`Crear componente`,
    [['mod', 'alt', 'K']],
    'component symbol',
    anySelected((node) => node.type !== 'component' && node.type !== 'componentSet'),
  ),
  arrange(
    'detach',
    msg`Desacoplar instancia`,
    [['mod', 'alt', 'B']],
    'detach instance',
    anySelected((node) => node.type === 'instance'),
  ),
  arrange('union', msg`Unión`, [['alt', 'shift', 'U']], 'boolean union unir'),
  arrange('subtract', msg`Resta`, [['alt', 'shift', 'S']], 'boolean subtract restar'),
  arrange('intersect', msg`Intersección`, [['alt', 'shift', 'I']], 'boolean intersect'),
  arrange('exclude', msg`Exclusión`, [['alt', 'shift', 'E']], 'boolean exclude excluir'),
  {
    id: 'layout.add',
    label: msg`Agregar auto-layout`,
    section: S.layers,
    keywords: 'auto layout flex stack',
    keys: [['shift', 'A']],
    action: { type: 'layout', action: 'add' },
    needsSelection: true,
    edits: true,
  },
  {
    id: 'layout.remove',
    label: msg`Quitar el auto-layout`,
    section: S.layers,
    keywords: 'auto layout remove',
    keys: [['alt', 'shift', 'A']],
    action: { type: 'layout', action: 'remove' },
    needsSelection: true,
    edits: true,
    available: anySelected((node) => node.layout !== undefined),
  },
  // Alinear
  align('left', msg`Alinear a la izquierda`, 'A'),
  align('center', msg`Alinear al centro horizontal`, 'H'),
  align('right', msg`Alinear a la derecha`, 'D'),
  align('top', msg`Alinear arriba`, 'W'),
  align('middle', msg`Alinear al medio vertical`, 'V'),
  align('bottom', msg`Alinear abajo`, 'S'),
  {
    id: 'distribute.x',
    label: msg`Distribuir en horizontal`,
    section: S.align,
    keywords: 'distribute spacing espaciado',
    keys: [['alt', 'shift', 'H']],
    action: { type: 'distribute', axis: 'x' },
    needsSelection: true,
    edits: true,
  },
  {
    id: 'distribute.y',
    label: msg`Distribuir en vertical`,
    section: S.align,
    keywords: 'distribute spacing espaciado',
    keys: [['alt', 'shift', 'V']],
    action: { type: 'distribute', axis: 'y' },
    needsSelection: true,
    edits: true,
  },
  {
    id: 'tidy',
    label: msg`Ordenar en fila, columna o grilla`,
    section: S.align,
    keywords: 'tidy up grilla grid emparejar espaciado',
    keys: [],
    action: { type: 'tidy' },
    needsSelection: true,
    edits: true,
  },
  // Vista
  zoom('in', msg`Acercar`, [['mod', '+']]),
  zoom('out', msg`Alejar`, [['mod', '−']]),
  zoom('reset', msg`Zoom al 100 %`, [['shift', '0']]),
  zoom('fit-all', msg`Ver todo`, [['shift', '1']]),
  { ...zoom('fit-selection', msg`Ver la selección`, [['shift', '2']]), needsSelection: true },
  {
    id: 'view.rulers',
    label: msg`Mostrar u ocultar las reglas`,
    section: S.view,
    keywords: 'rulers guides guias',
    keys: [['shift', 'R']],
    action: { type: 'rulers' },
  },
  {
    id: 'view.outlines',
    label: msg`Modo contornos`,
    section: S.view,
    keywords: 'outline mode wireframe contorno lineas',
    keys: [['mod', 'Y']],
    action: { type: 'view', option: 'outlines' },
  },
  {
    id: 'view.pixel-preview',
    label: msg`Vista previa de píxeles`,
    section: S.view,
    keywords: 'pixel preview pixeles 1x',
    action: { type: 'view', option: 'pixel-preview' },
  },
  {
    id: 'view.layout-guides',
    label: msg`Guías de los marcos`,
    section: S.view,
    keywords: 'layout guide grid columnas filas cuadricula reticula',
    keys: [['shift', 'G']],
    action: { type: 'view', option: 'layout-guides' },
  },
  {
    id: 'view.pixel-grid',
    label: msg`Grilla de píxeles`,
    section: S.view,
    keywords: 'pixel grid cuadricula pixeles',
    keys: [['shift', "'"]],
    action: { type: 'view', option: 'pixel-grid' },
  },
  {
    id: 'view.devmode',
    label: msg`Modo desarrollador`,
    section: S.view,
    keywords: 'dev mode inspect inspeccionar codigo css',
    keys: [['shift', 'D']],
    action: { type: 'devmode' },
  },
  {
    id: 'view.shortcuts',
    label: msg`Atajos de teclado`,
    section: S.view,
    keywords: 'shortcuts keyboard teclas ayuda help',
    keys: [['mod', 'shift', '?']],
    action: { type: 'help' },
  },
  // Archivo
  {
    id: 'file.open',
    label: msg`Abrir un archivo…`,
    section: S.file,
    keywords: 'open importar',
    keys: [['mod', 'O']],
    action: { type: 'file', action: 'open' },
  },
  {
    id: 'file.save',
    label: msg`Guardar`,
    section: S.file,
    keywords: 'save',
    keys: [['mod', 'S']],
    action: { type: 'file', action: 'save' },
  },
  {
    id: 'file.save-as',
    label: msg`Guardar como…`,
    section: S.file,
    keywords: 'save as',
    keys: [['mod', 'shift', 'S']],
    action: { type: 'file', action: 'save-as' },
  },
  {
    id: 'file.export',
    label: msg`Exportar la selección`,
    section: S.file,
    keywords: 'export png svg pdf',
    keys: [['mod', 'shift', 'E']],
    action: { type: 'file', action: 'export' },
    needsSelection: true,
  },
  {
    id: 'file.place-image',
    label: msg`Colocar una imagen…`,
    section: S.file,
    keywords: 'place image imagen foto',
    keys: [['mod', 'shift', 'K']],
    action: { type: 'file', action: 'place-image' },
    edits: true,
  },
  {
    id: 'file.version-save',
    label: msg`Guardar en el historial de versiones…`,
    section: S.file,
    keywords: 'version history historial punto guardar save checkpoint',
    keys: [['mod', 'alt', 'S']],
    action: { type: 'versions', action: 'save' },
    edits: true,
  },
  {
    id: 'file.version-history',
    label: msg`Ver el historial de versiones`,
    section: S.file,
    keywords: 'version history historial restaurar restore',
    action: { type: 'versions', action: 'show' },
  },
  // Plugins
  {
    id: 'plugin.run-last',
    label: msg`Ejecutar el último plugin`,
    section: S.plugins,
    keywords: 'run last plugin',
    keys: [['mod', 'alt', 'P']],
    action: { type: 'plugin', action: 'run-last' },
    edits: true,
  },
];

/** Comandos sin acción de atajo: abren diálogos o cambian de pantalla. */
function extraCommands(readOnly: boolean, session: Session | undefined): PaletteCommand[] {
  const t = (descriptor: MessageDescriptor) => i18n._(descriptor);
  const commands: PaletteCommand[] = [
    {
      id: 'file.new',
      label: t(msg`Documento nuevo`),
      section: t(S.file),
      keywords: 'new nuevo crear',
      run: () => void fileActions.create(),
    },
    ...(readOnly || !session
      ? []
      : [
          {
            id: 'ai.texts',
            label: t(msg`Corregir textos con IA…`),
            section: t(S.edit),
            keywords: 'ai ia corregir ortografia traducir translate acortar spelling',
            run: () => useOblicuaAi.getState().setOpen(true, 'texts'),
          },
          {
            id: 'ai.image',
            label: t(msg`Crear una imagen con IA…`),
            section: t(S.edit),
            keywords: 'ai ia image generar imagen foto',
            run: () => useOblicuaAi.getState().setOpen(true, 'images'),
          },
        ]),
    {
      id: 'file.home',
      label: t(msg`Ir al inicio`),
      section: t(S.file),
      keywords: 'home recientes',
      run: () => void goHome(),
    },
    {
      id: 'view.variables',
      label: t(msg`Variables locales`),
      section: t(S.view),
      keywords: 'variables tokens modos colecciones',
      run: () => useViewStore.getState().setVariablesOpen(true),
    },
    {
      id: 'prototype.present',
      label: t(msg`Presentar el prototipo`),
      section: t(S.prototype),
      keywords: 'present play prototype',
      run: () => usePlayer.getState().setOpen(true),
    },
    {
      id: 'collab.share',
      label: t(msg`Compartir`),
      section: t(S.file),
      keywords: 'share enlace link colaborar',
      run: () => useCollabStore.getState().setShareOpen(true),
    },
  ];
  if (!readOnly) {
    commands.push({
      id: 'file.import-web',
      label: t(msg`Importar una página web…`),
      section: t(S.file),
      keywords: 'import web html url sitio pagina landing html.to.design',
      run: () => useWebImport.getState().setOpen(true),
    });
    commands.push({
      id: 'plugin.manage',
      label: t(msg`Administrar plugins…`),
      section: t(S.plugins),
      keywords: 'manage plugins importar',
      run: () => usePlugins.getState().setManageOpen(true),
    });
  }
  if (canRunPlugins()) {
    for (const entry of usePlugins.getState().catalog) {
      commands.push({
        id: `plugin.run.${entry.manifest.id}`,
        label: entry.manifest.name,
        section: t(S.plugins),
        keywords: 'plugin',
        run: () => void pluginActions.run(entry.manifest.id),
      });
    }
  }
  if (session && !readOnly) {
    // Estado de la página actual (formato 1.11), también desde el teclado.
    const page = session.currentPage;
    const current = session.doc.get(page);
    const status = current?.type === 'page' ? current.status : undefined;
    for (const entry of STATUSES) {
      if (entry.id === status) continue;
      commands.push({
        id: `page.status.${entry.id}`,
        label: t(msg`Estado de la página: ${t(entry.label)}`),
        section: t(S.pages),
        keywords: 'status estado pagina revisar completa archivada en curso',
        run: () => session.execute(updateNodes, { ids: [page], props: { status: entry.id } }),
      });
    }
    if (status) {
      commands.push({
        id: 'page.status.none',
        label: t(msg`Quitar el estado de la página`),
        section: t(S.pages),
        keywords: 'status estado pagina',
        run: () => session.execute(updateNodes, { ids: [page], props: { status: undefined } }),
      });
    }
  }
  if (session) {
    for (const page of session.doc.pages()) {
      if (page === session.currentPage) continue;
      const name = session.doc.require(page).name;
      commands.push({
        id: `page.go.${page}`,
        label: t(msg`Ir a la página ${name}`),
        section: t(S.pages),
        keywords: 'page pagina',
        run: () => session.setCurrentPage(page),
      });
    }
  }
  return commands;
}

/** Comandos disponibles ahora, ya traducidos, en el orden en que se listan sin búsqueda. */
export function buildCommands({ session, controller, point }: CommandContext): PaletteCommand[] {
  const readOnly = useToolStore.getState().readOnly;
  const selected = (session?.selection.length ?? 0) > 0;
  const context: ActionContext = {
    session,
    canvas: controller,
    // Las acciones rápidas actúan sobre el lienzo, como si el foco estuviera ahí.
    onCanvas: true,
    repeat: false,
    inPages: false,
    point,
    openHelp: () => useViewStore.getState().setHelpOpen(true),
    openPalette: () => useViewStore.getState().setPaletteOpen(true),
  };
  const run = (action: ShortcutAction) => () => {
    performAction(action, context);
  };

  const tools: PaletteCommand[] = TOOLS.filter(
    (tool) => !readOnly || READ_ONLY_TOOLS.includes(tool.id),
  ).map((tool) => ({
    id: `tool.${tool.id}`,
    label: i18n._(tool.label),
    section: i18n._(S.tools),
    keywords: `tool herramienta ${tool.id}`,
    keys: [[tool.shortcut]],
    run: run({ type: 'tool', tool: tool.id }),
  }));

  const definitions = DEFINITIONS.filter(
    (definition) =>
      (!definition.needsSelection || selected) &&
      (!definition.edits || !readOnly) &&
      (session === undefined || (definition.available?.(session) ?? true)) &&
      (session !== undefined || definition.action.type === 'help'),
  ).map((definition) => ({
    id: definition.id,
    label: i18n._(definition.label),
    section: i18n._(definition.section),
    keywords: definition.keywords,
    keys: definition.keys,
    run: run(definition.action),
  }));

  return [...definitions, ...tools, ...extraCommands(readOnly, session)];
}
