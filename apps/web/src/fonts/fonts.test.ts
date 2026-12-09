import { Session, sequentialIds } from '@oblicua-canvas/core';
import { FontLibrary } from '@oblicua-canvas/renderer';
import { describe, expect, it } from 'vitest';
import { cssUrl, decodeCatalog, type GoogleFamily, nearest } from './google';
import type { LocalFace } from './local';
import { FontService } from './service';
import {
  codepointsOf,
  coversAny,
  parseFontFaceCss,
  parseUnicodeRange,
  partsFor,
  weightFromStyleName,
} from './sources';

/** CSS como el que entrega `fonts.googleapis.com/css2` (recortado). */
const INTER_CSS = `
/* cyrillic */
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url(https://fonts.gstatic.com/s/inter/cyrillic.woff2) format('woff2');
  unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116;
}
/* latin-ext */
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url(https://fonts.gstatic.com/s/inter/latin-ext.woff2) format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+1E00-1E9F;
}
/* latin */
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url(https://fonts.gstatic.com/s/inter/latin.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153;
}
`;

const INTER: GoogleFamily = {
  family: 'Inter',
  category: 'sans-serif',
  weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  italicWeights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
  variable: [100, 900],
};

const LOBSTER: GoogleFamily = {
  family: 'Lobster Two',
  category: 'display',
  weights: [400, 700],
  italicWeights: [400, 700],
  variable: undefined,
};

describe('rangos Unicode y partes', () => {
  it('lee unicode-range con rangos, sueltos y comodines', () => {
    expect(parseUnicodeRange('U+0000-00FF, U+0131,U+04??')).toEqual([
      [0, 0xff],
      [0x131, 0x131],
      [0x400, 0x4ff],
    ]);
  });

  it('elige las partes que cubren el texto, y siempre la latina', () => {
    const [face] = parseFontFaceCss(INTER_CSS, 'Inter');
    if (!face) throw new Error('falta la cara');
    expect(face.parts[0]?.url).toContain('latin.woff2');
    expect(face.weight).toEqual([100, 900]);
    expect(face.variable).toBe(true);
    expect(partsFor(face, 'Hola').map((part) => part.url)).toEqual([
      'https://fonts.gstatic.com/s/inter/latin.woff2',
    ]);
    expect(partsFor(face, 'Łódź Привет').map((part) => part.url.split('/').at(-1))).toEqual([
      'latin.woff2',
      'latin-ext.woff2',
      'cyrillic.woff2',
    ]);
    expect(coversAny('', codepointsOf('x'))).toBe(true);
  });

  it('el peso sale del nombre del estilo de una fuente del equipo', () => {
    expect(weightFromStyleName('Regular')).toBe(400);
    expect(weightFromStyleName('Bold Italic')).toBe(700);
    expect(weightFromStyleName('SemiBold')).toBe(600);
    expect(weightFromStyleName('Extra Light')).toBe(200);
    expect(weightFromStyleName('Black')).toBe(900);
  });
});

describe('Google Fonts', () => {
  it('decodifica el catálogo compacto', () => {
    const [entry] = decodeCatalog([['Inter', 's', 511, 0b000001000, 100, 900]]);
    expect(entry).toEqual({
      family: 'Inter',
      category: 'sans-serif',
      weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
      italicWeights: [400],
      variable: [100, 900],
    });
  });

  it('pide el rango completo de una variable y el peso más cercano de una estática', () => {
    expect(cssUrl(INTER, 700, false)).toBe(
      'https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,100..900&display=block',
    );
    expect(cssUrl(LOBSTER, 600, true)).toBe(
      'https://fonts.googleapis.com/css2?family=Lobster+Two:ital,wght@1,700&display=block',
    );
    expect(nearest([400, 700], 300)).toBe(400);
  });
});

function fakeService(options: { local?: LocalFace[] } = {}) {
  const library = new FontLibrary();
  const requests: string[] = [];
  const service = new FontService(library, {
    fetchText: async (url) => {
      requests.push(url);
      if (url.includes('family=Inter')) return INTER_CSS;
      if (url.includes('family=Noto+Sans+Arabic')) {
        return "@font-face { font-family: 'Noto Sans Arabic'; font-style: normal; font-weight: 100 900; src: url(https://fonts.gstatic.com/s/arabic.woff2) format('woff2'); unicode-range: U+0600-06FF; }";
      }
      throw new Error('404');
    },
    fetchBytes: async (url) => {
      requests.push(url);
      return new Uint8Array([1, 2, 3]);
    },
    googleCatalog: async () => [
      INTER,
      LOBSTER,
      { ...INTER, family: 'Noto Sans Arabic', italicWeights: [] },
    ],
    localFonts: {
      state: async () => (options.local ? 'granted' : 'prompt'),
      list: async () => options.local ?? [],
    },
  });
  return { library, service, requests };
}

describe('servicio de fuentes', () => {
  it('al empezar carga Manrope (incluida) y el catálogo, sin pedir nada a Google', async () => {
    const { service, library, requests } = fakeService();
    await service.init();
    expect(library.has('Manrope')).toBe(true);
    expect(requests.some((url) => url.includes('google'))).toBe(false);
    expect(service.originOf('Manrope')).toBe('bundled');
    expect(service.originOf('inter')).toBe('google');
    expect(service.families().map((info) => info.family)).toEqual(
      expect.arrayContaining(['Manrope', 'Montserrat', 'JetBrains Mono', 'Inter', 'Lobster Two']),
    );
  });

  it('una fuente de Google se descarga una vez, solo con las partes que hacen falta', async () => {
    const { service, library, requests } = fakeService();
    await service.init();
    expect(await service.ensure('Inter', 700, false, 'Hola')).toBe(true);
    expect(await service.ensure('Inter', 400, false, 'Hola')).toBe(true);
    expect(requests.filter((url) => url.includes('googleapis'))).toHaveLength(1);
    expect(requests.filter((url) => url.includes('gstatic'))).toEqual([
      'https://fonts.gstatic.com/s/inter/latin.woff2',
    ]);
    await service.ensure('Inter', 400, false, 'Привет');
    expect(library.facesOf('Inter')[0]?.files).toHaveLength(2);
  });

  it('una familia que no existe, o que no se puede bajar, queda como no disponible', async () => {
    const { service } = fakeService();
    await service.init();
    expect(await service.ensure('No Existe', 400, false, 'x')).toBe(false);
    expect(service.isMissing('No Existe')).toBe(true);
    expect(await service.ensure('Lobster Two', 400, false, 'x')).toBe(false);
    expect(service.isMissing('Lobster Two')).toBe(true);
    expect(service.isMissing('Inter')).toBe(false);
  });

  it('carga las fuentes que usa el documento', async () => {
    const { service, library } = fakeService();
    await service.init();
    const session = Session.create({ idGenerator: sequentialIds('f') });
    const page = session.currentPage;
    session.applyRemoteChange((tx) => {
      tx.create(
        'text',
        {
          characters: 'Hola',
          size: { width: 10, height: 10 },
          style: { fontFamily: 'Inter', fontWeight: 600 },
        },
        page,
      );
    });
    await service.ensureDocument(session.doc);
    expect(library.has('Inter')).toBe(true);
  });

  it('las fuentes del equipo se usan si no están en otro origen', async () => {
    const local: LocalFace[] = [
      {
        family: 'Mi Fuente',
        italic: false,
        weight: 400,
        postscriptName: 'MiFuente-Regular',
        load: async () => new Uint8Array([9]),
      },
      {
        family: 'Mi Fuente',
        italic: false,
        weight: 700,
        postscriptName: 'MiFuente-Bold',
        load: async () => new Uint8Array([9, 9]),
      },
    ];
    const { service, library } = fakeService({ local });
    await service.init();
    expect(service.localFonts).toBe('granted');
    expect(service.stylesOf('Mi Fuente')).toEqual([
      { weight: 400, italic: false },
      { weight: 700, italic: false },
    ]);
    expect(await service.ensure('Mi Fuente', 650, false, 'x')).toBe(true);
    expect(library.facesOf('Mi Fuente')[0]?.weight).toEqual([700, 700]);
  });

  it('un carácter sin fuente trae la de reemplazo de su alfabeto', async () => {
    const { service, library, requests } = fakeService();
    await service.init();
    await service.handleMissing(['م'.codePointAt(0) as number, 'あ'.codePointAt(0) as number]);
    expect(library.fallbackFamilies).toEqual(['Manrope', 'Noto Sans Arabic']);
    expect(requests).toContain('https://fonts.gstatic.com/s/arabic.woff2');
    // "Noto Sans JP" no está en el catálogo de prueba: no se pide.
    expect(requests.some((url) => url.includes('JP'))).toBe(false);
  });
});
