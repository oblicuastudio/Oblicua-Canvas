import { parseSvg } from '@oblicua-canvas/vector';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { iconSvg, searchIcons } from './iconify';
import { toEnglish } from './words';

describe('Iconify', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('traduce la búsqueda, con plurales y acentos', () => {
    expect(toEnglish('Flecha derecha')).toBe('arrow right');
    expect(toEnglish('corazón')).toBe('heart');
    expect(toEnglish('flores')).toBe('flower');
    expect(toEnglish('notificaciones')).toBe('notification');
    expect(toEnglish('whatsapp')).toBe('whatsapp');
  });

  it('arma el SVG de un alias espejado', () => {
    const svg = iconSvg(
      {
        width: 24,
        height: 24,
        icons: { left: { body: '<path d="M0 0L4 0"/>' } },
        aliases: { right: { parent: 'left', hFlip: true } },
      },
      'right',
    );
    expect(parseSvg(svg ?? '')[0]?.commands).toEqual([
      ['M', 24, 0],
      ['L', 20, 0],
    ]);
    expect(iconSvg({ icons: {} }, 'nada')).toBeUndefined();
  });

  it('deja fuera las licencias no libres y lo que no se puede dibujar', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (input: string) => {
      asked.push(input);
      const set = (spdx: string) => ({ name: spdx, license: { title: spdx, spdx } });
      const body = input.includes('/search')
        ? {
            icons: ['ok:a', 'ok:b', 'nc:a', 'gpl:a'],
            collections: { ok: set('MIT'), nc: set('CC-BY-NC-4.0'), gpl: set('GPL-3.0') },
          }
        : { icons: { a: { body: '<path d="M0 0L1 1"/>' }, b: { body: '<mask id="m"/>' } } };
      return new Response(JSON.stringify(body));
    });
    const result = await searchIcons('prueba', 96);
    expect(result.icons.map((icon) => icon.id)).toEqual(['ok:a']);
    expect(result.more).toBe(false);
    // Un pedido por colección, y nada a las que no se usan.
    expect(asked).toHaveLength(2);
  });
});
