import { describe, expect, it } from 'vitest';
import { buildUi, exportFlutter, exportRoblox, exportUnity } from '../src/code';
import { store } from './code-fixture';

/**
 * Generadores nativos (H24). Sin los compiladores de cada destino en la máquina
 * (`luau-analyze`, `dart`, Unity), se verifica la estructura: bloques de Lua equilibrados,
 * XML bien formado y paréntesis, corchetes y llaves equilibrados en Dart.
 */

/** Saca cadenas y comentarios para poder contar símbolos. */
function strip(code: string, line: string, block: [string, string] | undefined, quotes: string[]) {
  let out = '';
  let i = 0;
  while (i < code.length) {
    if (code.startsWith(line, i)) {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    if (block && code.startsWith(block[0], i)) {
      const end = code.indexOf(block[1], i + block[0].length);
      i = end < 0 ? code.length : end + block[1].length;
      continue;
    }
    const quote = quotes.find((q) => code.startsWith(q, i));
    if (quote) {
      i += 1;
      while (i < code.length && code[i] !== quote) i += code[i] === '\\' ? 2 : 1;
      i += 1;
      out += '""';
      continue;
    }
    out += code[i];
    i++;
  }
  return out;
}

function expectBalanced(code: string, pairs: [string, string][]) {
  const stack: string[] = [];
  for (const char of code) {
    const open = pairs.find(([o]) => o === char);
    const close = pairs.find(([, c]) => c === char);
    if (open) stack.push(open[1]);
    else if (close) expect(stack.pop()).toBe(char);
  }
  expect(stack).toEqual([]);
}

const tree = () => buildUi(store(), 'card');

describe('Roblox (Luau)', () => {
  const [file] = exportRoblox(tree());
  const code = file?.content ?? '';

  it('un LocalScript que arma un ScreenGui con instancias y modificadores', () => {
    expect(file?.name).toBe('TarjetaDeProducto.client.luau');
    expect(code).toContain('local _screen = Instance.new("ScreenGui")');
    expect(code).toContain('local tarjetaDeProducto = Instance.new("Frame")');
    expect(code).toContain('tarjetaDeProducto.BackgroundColor3 = Color3.fromRGB(255, 255, 255)');
    expect(code).toContain('tarjetaDeProductoList.FillDirection = Enum.FillDirection.Vertical');
    expect(code).toContain('tarjetaDeProductoList.Padding = UDim.new(0, 16)');
    expect(code).toContain('tarjetaDeProductoPadding.PaddingTop = UDim.new(0, 24)');
    expect(code).toContain('local titulo = Instance.new("TextLabel")');
    expect(code).toContain('titulo.Text = "Zapatilla <Pro> \\"rápida\\"\\n{nueva}"');
    expect(code).toContain('titulo.FontFace = Font.fromName("Manrope", Enum.FontWeight.Regular');
    expect(code).toContain('circuloCorner.CornerRadius = UDim.new(0.5, 0)');
    // La foto y la estrella van como ImageLabel, con la nota de subirlas.
    expect(code).toContain('local foto = Instance.new("ImageLabel")');
    expect(code).toContain('local estrella = Instance.new("ImageLabel")');
    expect(code).toContain('-- Oblicua Canvas: Roblox no dibuja vectores');
    expect(code).toContain('_screen.Parent = _playerGui');
  });

  it('bloques equilibrados y cada instancia con su padre', () => {
    const bare = strip(code, '--', undefined, ['"']);
    const words = bare.match(/\b(function|do|then|repeat|end|until)\b/g) ?? [];
    const opens = words.filter((w) => w !== 'end' && w !== 'until').length;
    expect(words.length - opens).toBe(opens);
    expectBalanced(bare, [
      ['(', ')'],
      ['{', '}'],
    ]);
    for (const [, name] of code.matchAll(/local (\w+) = Instance\.new/g)) {
      expect(code).toContain(`${name}.Parent = `);
    }
  });
});

describe('Unity UI Toolkit (UXML + USS)', () => {
  const [uxml, uss] = exportUnity(tree());

  it('estructura en UXML y estilos en USS, con flexbox', () => {
    expect(uxml?.name).toBe('TarjetaDeProducto.uxml');
    expect(uss?.name).toBe('TarjetaDeProducto.uss');
    expect(uxml?.content).toContain('<Style src="TarjetaDeProducto.uss" />');
    expect(uxml?.content).toContain(
      '<ui:Label name="Título" class="titulo" text="Zapatilla &lt;Pro&gt; &quot;rápida&quot;&#10;{nueva}" />',
    );
    expect(uxml?.content).toContain('<ui:Image name="Estrella" class="estrella" />');
    expect(uss?.content).toContain('.tarjetaDeProducto {\n  width: 320px;');
    expect(uss?.content).toContain('flex-direction: column;');
    expect(uss?.content).toContain('padding-top: 24px;');
    // USS no tiene gap: el segundo hijo en adelante lleva margen.
    expect(uss?.content).toMatch(/\.titulo \{[^}]*margin-top: 16px;/);
    expect(uss?.content).toContain('-unity-text-align: upper-left;');
    expect(uss?.content).toContain('position: absolute;');
  });

  it('XML bien formado y llaves equilibradas', () => {
    const tags = [...(uxml?.content ?? '').matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)];
    const stack: string[] = [];
    for (const [, closing, name, selfClosing] of tags) {
      if (name === 'xml' || selfClosing) continue;
      if (closing) expect(stack.pop()).toBe(name);
      else stack.push(name as string);
    }
    expect(stack).toEqual([]);
    expectBalanced(strip(uss?.content ?? '', '//', ['/*', '*/'], ['"']), [['{', '}']]);
  });
});

describe('Flutter (Dart)', () => {
  const [file] = exportFlutter(tree());
  const code = file?.content ?? '';

  it('un StatelessWidget con Container, Column, Stack, Text y SVG', () => {
    expect(file?.name).toBe('tarjeta_de_producto.dart');
    expect(code).toContain("import 'package:flutter/material.dart';");
    expect(code).toContain("import 'package:flutter_svg/flutter_svg.dart';");
    expect(code).toContain('class TarjetaDeProducto extends StatelessWidget {');
    expect(code).toContain('const TarjetaDeProducto({super.key});');
    expect(code).toContain('padding: const EdgeInsets.fromLTRB(24, 24, 24, 24)');
    expect(code).toContain('Column(');
    expect(code).toContain('spacing: 16');
    expect(code).toContain('Text.rich(');
    expect(code).toContain(
      "TextSpan(text: '<Pro>', style: TextStyle(fontWeight: FontWeight.w800))",
    );
    expect(code).toContain("'Zapatilla '");
    expect(code).toContain('SvgPicture.string(');
    expect(code).toContain('Positioned(');
    expect(code).toContain('color: const Color(0xFFFFFFFF)');
    expect(code).toContain("AssetImage('assets/");
  });

  it('paréntesis, corchetes y llaves equilibrados', () => {
    expectBalanced(strip(code, '//', ['/*', '*/'], ["'"]), [
      ['(', ')'],
      ['[', ']'],
      ['{', '}'],
    ]);
  });
});
