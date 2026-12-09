import type { GradientPaint } from '@oblicua-canvas/format';
import type { CodeFile } from './generators';
import { pascalIdentifier, type UiNode, type UiTree } from './ir';
import {
  characters,
  cornerRadius,
  effects,
  fills,
  firstColor,
  layout,
  layoutChild,
  num,
  opacity,
  type Rgba,
  strokes,
  strokeWeight,
  textStyle,
} from './shared';

/**
 * Roblox (H24, ADR 0041): un LocalScript de Luau que arma la interfaz con instancias de
 * Roblox (`Frame`, `TextLabel`, `ImageLabel`) y sus modificadores (`UIListLayout`,
 * `UIGridLayout`, `UIPadding`, `UICorner`, `UIStroke`, `UIGradient`). Va en
 * `StarterPlayerScripts` y crea un `ScreenGui` en la `PlayerGui`.
 *
 * Lo que Roblox no dibuja queda anotado en el script: sombras, desenfoques, modos de fusión,
 * más de una pintura, vectores (van como `ImageLabel` para reemplazar por un asset subido) e
 * imágenes (hay que subirlas a Roblox y poner su `rbxassetid`).
 */

const LUA_KEYWORDS = new Set([
  'and',
  'break',
  'do',
  'else',
  'elseif',
  'end',
  'false',
  'for',
  'function',
  'if',
  'in',
  'local',
  'nil',
  'not',
  'or',
  'repeat',
  'return',
  'then',
  'true',
  'until',
  'while',
  'continue',
  'type',
  'export',
  'typeof',
]);

const variable = (name: string) => (LUA_KEYWORDS.has(name) ? `${name}_` : name);

/** Texto de Lua entre comillas. */
const luaString = (text: string) =>
  `"${text
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')}"`;

const color3 = (color: Rgba) => `Color3.fromRGB(${color.r}, ${color.g}, ${color.b})`;

const FONT_WEIGHTS: [number, string][] = [
  [150, 'Thin'],
  [250, 'ExtraLight'],
  [350, 'Light'],
  [450, 'Regular'],
  [550, 'Medium'],
  [650, 'SemiBold'],
  [750, 'Bold'],
  [850, 'ExtraBold'],
  [1000, 'Heavy'],
];

const fontWeight = (weight: number) =>
  (FONT_WEIGHTS.find(([max]) => weight <= max) ?? FONT_WEIGHTS[3])?.[1] ?? 'Regular';

const ALIGN: Record<string, string> = { start: 'Left', center: 'Center', end: 'Right' };
const VALIGN: Record<string, string> = { start: 'Top', center: 'Center', end: 'Bottom' };

function gradientLines(target: string, paint: GradientPaint, lines: string[]): void {
  const keypoints = paint.stops
    .map((stop) => {
      const r = Math.round(stop.color.r * 255);
      const g = Math.round(stop.color.g * 255);
      const b = Math.round(stop.color.b * 255);
      return `ColorSequenceKeypoint.new(${num(stop.position)}, Color3.fromRGB(${r}, ${g}, ${b}))`;
    })
    .join(', ');
  const [a, b] = paint.transform;
  // Roblox gira el gradiente desde "de izquierda a derecha", en grados y en sentido del reloj.
  const rotation = (Math.atan2(b ?? 0, a ?? 1) * 180) / Math.PI;
  lines.push(
    `local ${target}Gradient = Instance.new("UIGradient")`,
    `${target}Gradient.Color = ColorSequence.new({ ${keypoints} })`,
    ...(Math.abs(rotation) > 0.01 ? [`${target}Gradient.Rotation = ${num(rotation)}`] : []),
    `${target}Gradient.Parent = ${target}`,
  );
}

function nodeLines(node: UiNode, parent: string, order: number, lines: string[]): void {
  const name = variable(node.className);
  const source = node.source;
  const notes: string[] = [];
  const isText = node.element === 'text';
  const isImage =
    node.element === 'svg' ||
    node.element === 'img' ||
    fills(node).some((paint) => paint.type === 'image');
  const kind = isText ? 'TextLabel' : isImage ? 'ImageLabel' : 'Frame';

  lines.push('', `-- ${node.name || node.className}`, `local ${name} = Instance.new("${kind}")`);
  lines.push(`${name}.Name = ${luaString(node.name || node.className)}`);

  const child = layoutChild(node);
  const fillW = node.inFlow && child?.horizontal === 'fill';
  const fillH = node.inFlow && child?.vertical === 'fill';
  // Llenar el eje se hace con UIFlexItem (con el layout de flex de UIListLayout).
  lines.push(
    `${name}.Size = UDim2.new(${fillW ? '1, 0' : `0, ${num(node.box.width)}`}, ${fillH ? '1, 0' : `0, ${num(node.box.height)}`})`,
  );
  if (!node.inFlow && order >= 0) {
    lines.push(`${name}.Position = UDim2.fromOffset(${num(node.box.x)}, ${num(node.box.y)})`);
  }
  if (order >= 0) lines.push(`${name}.LayoutOrder = ${order}`);
  if (Math.abs(node.box.rotation) > 0.01)
    lines.push(`${name}.Rotation = ${num(node.box.rotation)}`);
  lines.push(`${name}.BorderSizePixel = 0`);

  const alpha = opacity(node);
  const paints = fills(node);
  const background = isText ? undefined : firstColor(paints);
  if (background && !isImage) {
    lines.push(`${name}.BackgroundColor3 = ${color3(background)}`);
    lines.push(`${name}.BackgroundTransparency = ${num(1 - background.a * alpha)}`);
  } else {
    lines.push(`${name}.BackgroundTransparency = 1`);
  }
  if (paints.length > 1) notes.push('Roblox usa una sola pintura: van la primera y su gradiente.');
  const gradient = paints.find(
    (paint): paint is GradientPaint => paint.type !== 'solid' && paint.type !== 'image',
  );
  if (gradient && !isImage && !isText) {
    if (gradient.type !== 'linear-gradient') notes.push('Roblox solo tiene gradientes lineales.');
    gradientLines(name, gradient, lines);
  }

  if (isImage) {
    lines.push(`${name}.Image = "rbxassetid://0" -- Sube la imagen a Roblox y pon su id.`);
    if (node.element === 'svg')
      notes.push('Roblox no dibuja vectores: exporta la capa como PNG y súbela.');
    if (alpha < 1) lines.push(`${name}.ImageTransparency = ${num(1 - alpha)}`);
  }

  if (source.clipsContent === true) lines.push(`${name}.ClipsDescendants = true`);

  if (isText) {
    const style = textStyle(node);
    const color = firstColor(paints) ?? { r: 0, g: 0, b: 0, a: 1 };
    const italic = style.fontStyle === 'italic' ? 'Italic' : 'Normal';
    lines.push(
      `${name}.Text = ${luaString(characters(node))}`,
      `${name}.FontFace = Font.fromName(${luaString(style.fontFamily.replaceAll(' ', ''))}, Enum.FontWeight.${fontWeight(style.fontWeight)}, Enum.FontStyle.${italic})`,
      `${name}.TextSize = ${num(style.fontSize)}`,
      `${name}.TextColor3 = ${color3(color)}`,
      `${name}.TextTransparency = ${num(1 - color.a * alpha)}`,
      `${name}.TextWrapped = true`,
      `${name}.TextXAlignment = Enum.TextXAlignment.${style.textAlign === 'center' ? 'Center' : style.textAlign === 'right' ? 'Right' : 'Left'}`,
      `${name}.TextYAlignment = Enum.TextYAlignment.${style.verticalAlign === 'center' ? 'Center' : style.verticalAlign === 'bottom' ? 'Bottom' : 'Top'}`,
    );
    if (style.lineHeight.unit === 'percent') {
      lines.push(`${name}.LineHeight = ${num(style.lineHeight.value / 100)}`);
    } else if (style.lineHeight.unit === 'px') {
      lines.push(`${name}.LineHeight = ${num(style.lineHeight.value / style.fontSize)}`);
    }
    if ((node.text ?? []).some((span) => span.styles.length > 0)) {
      notes.push('Los tramos con otro estilo van con el estilo del texto (RichText los admite).');
    }
  }

  // Modificadores.
  const radius = cornerRadius(node);
  if (source.type === 'ellipse') {
    lines.push(
      `local ${name}Corner = Instance.new("UICorner")`,
      `${name}Corner.CornerRadius = UDim.new(0.5, 0)`,
      `${name}Corner.Parent = ${name}`,
    );
  } else if ((typeof radius === 'number' && radius > 0) || Array.isArray(radius)) {
    const value = Array.isArray(radius) ? Math.max(...radius) : radius;
    if (Array.isArray(radius) && new Set(radius).size > 1) {
      notes.push('Roblox no tiene un radio por esquina: va el mayor.');
    }
    if (value > 0) {
      lines.push(
        `local ${name}Corner = Instance.new("UICorner")`,
        `${name}Corner.CornerRadius = UDim.new(0, ${num(value)})`,
        `${name}Corner.Parent = ${name}`,
      );
    }
  }

  const stroke = firstColor(strokes(node));
  if (stroke && strokeWeight(node) > 0 && node.element !== 'svg') {
    lines.push(
      `local ${name}Stroke = Instance.new("UIStroke")`,
      `${name}Stroke.Color = ${color3(stroke)}`,
      `${name}Stroke.Thickness = ${num(strokeWeight(node))}`,
      `${name}Stroke.Transparency = ${num(1 - stroke.a)}`,
      ...(isText ? [] : [`${name}Stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border`]),
      `${name}Stroke.Parent = ${name}`,
    );
  }

  const auto = layout(node);
  if (auto) {
    const { top, right, bottom, left } = auto.padding;
    if (top || right || bottom || left) {
      lines.push(
        `local ${name}Padding = Instance.new("UIPadding")`,
        `${name}Padding.PaddingTop = UDim.new(0, ${num(top)})`,
        `${name}Padding.PaddingRight = UDim.new(0, ${num(right)})`,
        `${name}Padding.PaddingBottom = UDim.new(0, ${num(bottom)})`,
        `${name}Padding.PaddingLeft = UDim.new(0, ${num(left)})`,
        `${name}Padding.Parent = ${name}`,
      );
    }
    if (auto.mode === 'grid') {
      const columns = Math.max(1, auto.columns.length);
      const cell = node.children[0]?.box;
      lines.push(
        `local ${name}Grid = Instance.new("UIGridLayout")`,
        `${name}Grid.FillDirectionMaxCells = ${columns}`,
        `${name}Grid.CellSize = UDim2.fromOffset(${num(cell?.width ?? 100)}, ${num(cell?.height ?? 100)})`,
        `${name}Grid.CellPadding = UDim2.fromOffset(${num(auto.gap)}, ${num(auto.counterGap)})`,
        `${name}Grid.SortOrder = Enum.SortOrder.LayoutOrder`,
        `${name}Grid.Parent = ${name}`,
      );
      notes.push('La grilla va con celdas del tamaño del primer hijo.');
    } else {
      const horizontal = auto.mode === 'horizontal';
      const mainAlign = auto.primaryAlign === 'space-between' ? 'start' : auto.primaryAlign;
      lines.push(
        `local ${name}List = Instance.new("UIListLayout")`,
        `${name}List.FillDirection = Enum.FillDirection.${horizontal ? 'Horizontal' : 'Vertical'}`,
        `${name}List.Padding = UDim.new(0, ${num(auto.gap)})`,
        `${name}List.SortOrder = Enum.SortOrder.LayoutOrder`,
        `${name}List.HorizontalAlignment = Enum.HorizontalAlignment.${ALIGN[horizontal ? mainAlign : auto.counterAlign] ?? 'Left'}`,
        `${name}List.VerticalAlignment = Enum.VerticalAlignment.${VALIGN[horizontal ? auto.counterAlign : mainAlign] ?? 'Top'}`,
        ...(auto.wrap ? [`${name}List.Wraps = true`] : []),
        ...(auto.primaryAlign === 'space-between'
          ? [
              `${name}List.${horizontal ? 'HorizontalFlex' : 'VerticalFlex'} = Enum.UIFlexAlignment.SpaceBetween`,
            ]
          : []),
        `${name}List.Parent = ${name}`,
      );
    }
  }
  if (node.inFlow && (child?.horizontal === 'fill' || child?.vertical === 'fill')) {
    lines.push(
      `local ${name}Flex = Instance.new("UIFlexItem")`,
      `${name}Flex.FlexMode = Enum.UIFlexMode.Fill`,
      `${name}Flex.Parent = ${name}`,
    );
  }

  for (const effect of effects(node)) {
    notes.push(
      effect.type === 'drop-shadow' || effect.type === 'inner-shadow'
        ? 'Roblox no tiene sombras.'
        : 'Roblox no tiene desenfoques.',
    );
  }
  const blendMode = source.blendMode as string | undefined;
  if (blendMode && blendMode !== 'normal' && blendMode !== 'pass-through') {
    notes.push('Roblox no tiene modos de fusión.');
  }
  if (node.element === 'component')
    notes.push('Es una instancia de un componente de código: va su caja.');
  for (const note of [...new Set(notes)]) lines.push(`-- Oblicua Canvas: ${note}`);

  if (node.element !== 'component') {
    node.children.forEach((childNode, index) => {
      nodeLines(childNode, name, index + 1, lines);
    });
  }
  lines.push(`${name}.Parent = ${parent}`);
}

/** Un LocalScript de Luau que arma la capa en la interfaz de quien juega. */
export function exportRoblox(tree: UiTree): CodeFile[] {
  const name = pascalIdentifier(tree.root.name, 'Diseno');
  const lines = [
    '--!strict',
    `-- ${name}: interfaz generada por Oblicua Canvas. Va en StarterPlayerScripts.`,
    '',
    // Con guion bajo: los nombres de las capas nunca empiezan así.
    'local _Players = game:GetService("Players")',
    'local _playerGui = _Players.LocalPlayer:WaitForChild("PlayerGui")',
    '',
    'local _screen = Instance.new("ScreenGui")',
    `_screen.Name = ${luaString(name)}`,
    '_screen.ResetOnSpawn = false',
    '_screen.ZIndexBehavior = Enum.ZIndexBehavior.Sibling',
  ];
  nodeLines(tree.root, '_screen', -1, lines);
  lines.push('', '_screen.Parent = _playerGui', '');
  return [{ name: `${name}.client.luau`, content: lines.join('\n') }];
}
