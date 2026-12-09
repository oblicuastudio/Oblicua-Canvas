import type { Effect, GradientPaint } from '@oblicua-canvas/format';
import type { CodeFile } from './generators';
import { pascalIdentifier, type UiNode, type UiTree } from './ir';
import {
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
 * Flutter (H24, ADR 0041): un `StatelessWidget` en Dart. Los marcos son `Container` con su
 * `BoxDecoration`; el auto-layout, `Row`, `Column` o `Wrap` (con `spacing`); lo que va en su
 * posición, un `Stack` con `Positioned`; los textos, `Text` o `Text.rich`. Los vectores usan
 * `SvgPicture.string` del paquete `flutter_svg` (MIT), y las imágenes, `Image.asset`.
 */

const INDENT = '  ';

const color = (value: Rgba) => {
  const hex = (part: number) => part.toString(16).padStart(2, '0').toUpperCase();
  return `const Color(0x${hex(Math.round(value.a * 255))}${hex(value.r)}${hex(value.g)}${hex(value.b)})`;
};

/** Texto de Dart entre comillas simples (sin interpolación). */
const dartString = (text: string) =>
  `'${text
    .replaceAll('\\', '\\\\')
    .replaceAll("'", "\\'")
    .replaceAll('$', '\\$')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')}'`;

const MAIN: Record<string, string> = {
  start: 'MainAxisAlignment.start',
  center: 'MainAxisAlignment.center',
  end: 'MainAxisAlignment.end',
  'space-between': 'MainAxisAlignment.spaceBetween',
};
const CROSS: Record<string, string> = {
  start: 'CrossAxisAlignment.start',
  center: 'CrossAxisAlignment.center',
  end: 'CrossAxisAlignment.end',
};

/** Argumentos con nombre, uno por línea, con coma al final (el estilo de `dart format`). */
function call(name: string, args: (string | undefined)[], depth: number): string {
  const present = args.filter((arg): arg is string => arg !== undefined);
  if (present.length === 0) return `${name}()`;
  const pad = INDENT.repeat(depth + 1);
  return `${name}(\n${present.map((arg) => `${pad}${arg},`).join('\n')}\n${INDENT.repeat(depth)})`;
}

function gradient(paint: GradientPaint, depth: number): string {
  const colors = paint.stops
    .map((stop) =>
      color({
        r: Math.round(stop.color.r * 255),
        g: Math.round(stop.color.g * 255),
        b: Math.round(stop.color.b * 255),
        a: (stop.color.a ?? 1) * paint.opacity,
      }),
    )
    .join(', ');
  const stops = paint.stops.map((stop) => num(stop.position)).join(', ');
  if (paint.type === 'linear-gradient') {
    const [a, b, c, d, e, f] = paint.transform;
    // De (0, 0,5) a (1, 0,5) en el espacio de la capa, como Alignment de -1 a 1.
    const point = (x: number, y: number) =>
      `Alignment(${num((a * x + c * y + e) * 2 - 1)}, ${num((b * x + d * y + f) * 2 - 1)})`;
    return call(
      'LinearGradient',
      [
        `begin: ${point(0, 0.5)}`,
        `end: ${point(1, 0.5)}`,
        `colors: [${colors}]`,
        `stops: [${stops}]`,
      ],
      depth,
    );
  }
  if (paint.type === 'angular-gradient') {
    return call('SweepGradient', [`colors: [${colors}]`, `stops: [${stops}]`], depth);
  }
  return call('RadialGradient', [`colors: [${colors}]`, `stops: [${stops}]`], depth);
}

function shadow(effect: Effect): string | undefined {
  if (effect.type !== 'drop-shadow') return undefined;
  const value = {
    r: Math.round(effect.color.r * 255),
    g: Math.round(effect.color.g * 255),
    b: Math.round(effect.color.b * 255),
    a: effect.color.a ?? 1,
  };
  return `BoxShadow(color: ${color(value)}, offset: Offset(${num(effect.offset.x)}, ${num(effect.offset.y)}), blurRadius: ${num(effect.radius)}, spreadRadius: ${num(effect.spread)})`;
}

function textWidget(node: UiNode, depth: number): string {
  const style = textStyle(node);
  const base = fills(node);
  const textColor = firstColor(base);
  const weight = Math.min(900, Math.max(100, Math.round(style.fontWeight / 100) * 100));
  const styleArgs = [
    `fontFamily: ${dartString(style.fontFamily)}`,
    `fontSize: ${num(style.fontSize)}`,
    `fontWeight: FontWeight.w${weight}`,
    style.fontStyle === 'italic' ? 'fontStyle: FontStyle.italic' : undefined,
    textColor ? `color: ${color(textColor)}` : undefined,
    style.lineHeight.unit === 'percent'
      ? `height: ${num(style.lineHeight.value / 100)}`
      : style.lineHeight.unit === 'px'
        ? `height: ${num(style.lineHeight.value / style.fontSize)}`
        : undefined,
    style.letterSpacing.value !== 0
      ? `letterSpacing: ${num(
          style.letterSpacing.unit === 'px'
            ? style.letterSpacing.value
            : (style.letterSpacing.value / 100) * style.fontSize,
        )}`
      : undefined,
    style.textDecoration === 'underline'
      ? 'decoration: TextDecoration.underline'
      : style.textDecoration === 'strikethrough'
        ? 'decoration: TextDecoration.lineThrough'
        : undefined,
  ];
  const align =
    style.textAlign === 'center'
      ? 'TextAlign.center'
      : style.textAlign === 'right'
        ? 'TextAlign.right'
        : style.textAlign === 'justify'
          ? 'TextAlign.justify'
          : undefined;
  const spans = node.text ?? [];
  const textStyleCode = call('TextStyle', styleArgs, depth + 1);
  if (spans.every((span) => span.styles.length === 0)) {
    const text = spans.map((span) => span.text).join('');
    return call(
      'Text',
      [dartString(text), `style: ${textStyleCode}`, align ? `textAlign: ${align}` : undefined],
      depth,
    );
  }
  // Tramos con otro estilo: Text.rich con un TextSpan por tramo.
  const children = spans.map((span) => {
    const weightDecl = span.styles.find((d) => d.property === 'font-weight');
    const italicDecl = span.styles.find((d) => d.property === 'font-style');
    const spanWeight = weightDecl
      ? Math.min(900, Math.max(100, Math.round(Number(weightDecl.value) / 100) * 100))
      : undefined;
    const args = [
      spanWeight ? `fontWeight: FontWeight.w${spanWeight}` : undefined,
      italicDecl?.value === 'italic' ? 'fontStyle: FontStyle.italic' : undefined,
    ].filter(Boolean);
    return args.length > 0
      ? `TextSpan(text: ${dartString(span.text)}, style: TextStyle(${args.join(', ')}))`
      : `TextSpan(text: ${dartString(span.text)})`;
  });
  return call(
    'Text.rich',
    [
      call('TextSpan', [`children: [${children.join(', ')}]`], depth + 1),
      `style: ${textStyleCode}`,
      align ? `textAlign: ${align}` : undefined,
    ],
    depth,
  );
}

function svgString(node: UiNode): string {
  const svg = node.svg;
  if (!svg) return '<svg/>';
  const paths = svg.paths
    .map((path) => {
      const attrs = [`d="${path.d}"`];
      if (path.fill) attrs.push(`fill="${path.fill}"`);
      if (path.fillRule && path.fillRule !== 'nonzero') attrs.push(`fill-rule="${path.fillRule}"`);
      if (path.stroke)
        attrs.push(`stroke="${path.stroke}" stroke-width="${num(path.strokeWidth ?? 1)}"`);
      return `<path ${attrs.join(' ')}/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(svg.width)} ${num(svg.height)}">${paths}</svg>`;
}

function widget(
  node: UiNode,
  depth: number,
  uses: Set<string>,
  parentMode?: 'horizontal' | 'vertical',
): string {
  let result: string;
  const source = node.source;
  if (node.element === 'text') {
    result = textWidget(node, depth);
  } else if (node.element === 'svg') {
    uses.add('svg');
    result = call(
      'SvgPicture.string',
      [
        dartString(svgString(node)),
        `width: ${num(node.box.width)}`,
        `height: ${num(node.box.height)}`,
      ],
      depth,
    );
  } else {
    const paints = fills(node);
    const image = paints.find((paint) => paint.type === 'image');
    const solid = paints.find((paint) => paint.type === 'solid');
    const grad = paints.find(
      (paint): paint is GradientPaint => paint.type !== 'solid' && paint.type !== 'image',
    );
    const stroke = firstColor(strokes(node));
    const radius = cornerRadius(node);
    const shadows = effects(node)
      .map(shadow)
      .filter((value): value is string => value !== undefined);
    const decoration = [
      solid?.type === 'solid' && !grad ? `color: ${color(firstColor([solid]) as Rgba)}` : undefined,
      grad ? `gradient: ${gradient(grad, depth + 2)}` : undefined,
      image?.type === 'image'
        ? `image: const DecorationImage(image: AssetImage(${dartString(`assets/${image.asset.slice(0, 16)}.png`)}), fit: BoxFit.${image.scaleMode === 'fit' ? 'contain' : 'cover'})`
        : undefined,
      stroke && strokeWeight(node) > 0 && node.element !== 'component'
        ? `border: Border.all(color: ${color(stroke)}, width: ${num(strokeWeight(node))})`
        : undefined,
      source.type === 'ellipse'
        ? `borderRadius: BorderRadius.all(Radius.elliptical(${num(node.box.width / 2)}, ${num(node.box.height / 2)}))`
        : Array.isArray(radius)
          ? `borderRadius: const BorderRadius.only(topLeft: Radius.circular(${num(radius[0])}), topRight: Radius.circular(${num(radius[1])}), bottomRight: Radius.circular(${num(radius[2])}), bottomLeft: Radius.circular(${num(radius[3])}))`
          : radius > 0
            ? `borderRadius: BorderRadius.circular(${num(radius)})`
            : undefined,
      shadows.length > 0 ? `boxShadow: [${shadows.join(', ')}]` : undefined,
    ];
    const auto = layout(node);
    const padding = auto?.padding;
    const hasPadding = padding && (padding.top || padding.right || padding.bottom || padding.left);
    const children = node.element === 'component' ? [] : node.children;
    let child: string | undefined;
    if (children.length > 0) {
      const flow = children.filter((item) => item.inFlow);
      const placed = children.filter((item) => !item.inFlow);
      const mode = auto && auto.mode !== 'grid' && !auto.wrap ? auto.mode : undefined;
      const rendered = (items: readonly UiNode[], innerDepth: number) =>
        items.map((item) => widget(item, innerDepth + 1, uses, mode));
      const list = (items: string[], innerDepth: number) =>
        `[\n${items.map((item) => `${INDENT.repeat(innerDepth + 1)}${item},`).join('\n')}\n${INDENT.repeat(innerDepth)}]`;
      let flowWidget: string | undefined;
      if (auto && flow.length > 0) {
        const d = depth + 2 + (placed.length > 0 ? 2 : 0);
        if (auto.mode === 'grid' || auto.wrap) {
          flowWidget = call(
            'Wrap',
            [
              `spacing: ${num(auto.gap)}`,
              `runSpacing: ${num(auto.counterGap)}`,
              `children: ${list(rendered(flow, d), d + 1)}`,
            ],
            d,
          );
        } else {
          flowWidget = call(
            auto.mode === 'horizontal' ? 'Row' : 'Column',
            [
              'mainAxisSize: MainAxisSize.min',
              `mainAxisAlignment: ${MAIN[auto.primaryAlign] ?? 'MainAxisAlignment.start'}`,
              `crossAxisAlignment: ${CROSS[auto.counterAlign] ?? 'CrossAxisAlignment.start'}`,
              auto.gap ? `spacing: ${num(auto.gap)}` : undefined,
              `children: ${list(rendered(flow, d), d + 1)}`,
            ],
            d,
          );
        }
      }
      if (placed.length > 0 || !auto) {
        const d = depth + 2;
        const positioned = (auto ? placed : children).map((item) =>
          call(
            'Positioned',
            [
              `left: ${num(item.box.x)}`,
              `top: ${num(item.box.y)}`,
              `child: ${widget(item, d + 2, uses)}`,
            ],
            d + 1,
          ),
        );
        child = call(
          'Stack',
          [`children: ${list([...(flowWidget ? [flowWidget] : []), ...positioned], d)}`],
          d,
        );
      } else {
        child = flowWidget;
      }
    }
    // Llenar el eje principal de un Row o Column va con Expanded (más abajo); el otro eje,
    // con el tamaño infinito que el padre acota.
    const fillW = node.inFlow && layoutChild(node)?.horizontal === 'fill';
    const fillH = node.inFlow && layoutChild(node)?.vertical === 'fill';
    const mainFill = (parentMode === 'horizontal' && fillW) || (parentMode === 'vertical' && fillH);
    result = call(
      'Container',
      [
        fillW
          ? parentMode === 'horizontal'
            ? undefined
            : 'width: double.infinity'
          : `width: ${num(node.box.width)}`,
        fillH
          ? parentMode === 'vertical'
            ? undefined
            : 'height: double.infinity'
          : `height: ${num(node.box.height)}`,
        hasPadding && padding
          ? `padding: const EdgeInsets.fromLTRB(${num(padding.left)}, ${num(padding.top)}, ${num(padding.right)}, ${num(padding.bottom)})`
          : undefined,
        source.clipsContent === true ? 'clipBehavior: Clip.antiAlias' : undefined,
        decoration.some(Boolean)
          ? `decoration: ${call('BoxDecoration', decoration, depth + 1)}`
          : undefined,
        child ? `child: ${child}` : undefined,
      ],
      depth,
    );
    if (node.element === 'component' && node.component) {
      result = `${result} /* Oblicua Canvas: componente de código ${node.component.name} (${node.component.package}) */`;
    }
    if (mainFill) result = call('Expanded', [`child: ${result}`], depth);
  }
  if (Math.abs(node.box.rotation) > 0.01) {
    result = call(
      'Transform.rotate',
      [`angle: ${num((node.box.rotation * Math.PI) / 180)}`, `child: ${result}`],
      depth,
    );
  }
  if (opacity(node) < 1) {
    result = call('Opacity', [`opacity: ${num(opacity(node))}`, `child: ${result}`], depth);
  }
  return result;
}

/** `<nombre>.dart` con un `StatelessWidget`. */
export function exportFlutter(tree: UiTree): CodeFile[] {
  const name = pascalIdentifier(tree.root.name, 'Diseno');
  const uses = new Set<string>();
  const body = widget(tree.root, 2, uses);
  const file = name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  const lines = [
    `// ${name}: widget generado por Oblicua Canvas.`,
    "import 'package:flutter/material.dart';",
    ...(uses.has('svg') ? ["import 'package:flutter_svg/flutter_svg.dart';"] : []),
    '',
    `class ${name} extends StatelessWidget {`,
    `  const ${name}({super.key});`,
    '',
    '  @override',
    '  Widget build(BuildContext context) {',
    `    return ${body};`,
    '  }',
    '}',
    '',
  ];
  return [{ name: `${file}.dart`, content: lines.join('\n') }];
}
