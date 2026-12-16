/**
 * Íconos de Iconify (ADR 0081): cientos de colecciones abiertas detrás de una API pública, sin
 * clave. El editor le pide directo: solo viaja la palabra buscada. Los dibujos se piden de a
 * una colección por vez (no de a un ícono) y quedan en memoria, para no abusar del servicio.
 */
const API = 'https://api.iconify.design';

export interface IconSet {
  readonly name: string;
  readonly license: { readonly title: string; readonly spdx?: string; readonly url?: string };
  readonly author?: { readonly name: string; readonly url?: string };
  /** `true` si sus íconos traen colores propios. */
  readonly palette?: boolean;
}

export interface FoundIcon {
  /** `colección:nombre`. */
  readonly id: string;
  readonly name: string;
  readonly set: IconSet;
  readonly svg: string;
}

/**
 * Licencias que dejan usar el ícono en un trabajo comercial sin contagiar su licencia. Quedan
 * fuera las no comerciales, las que obligan a compartir igual y las que no se reconocen.
 */
const FREE = /^(MIT|ISC|Apache-2\.0|CC0-1\.0|CC-BY-[34]\.0|OFL-1\.1|Unlicense|BSD-\d-Clause|0BSD)$/;
/** Estas piden nombrar al autor. */
export const needsCredit = (set: IconSet) => /^CC-BY-/.test(set.license.spdx ?? '');

interface IconData {
  readonly body: string;
  readonly width?: number;
  readonly height?: number;
  readonly left?: number;
  readonly top?: number;
  readonly rotate?: number;
  readonly hFlip?: boolean;
  readonly vFlip?: boolean;
}
export interface IconPack extends Omit<IconData, 'body'> {
  readonly icons: Readonly<Record<string, IconData>>;
  readonly aliases?: Readonly<Record<string, Partial<IconData> & { readonly parent: string }>>;
}

/** El SVG completo de un ícono de una colección; resuelve alias, giros y espejados. */
export function iconSvg(pack: IconPack, name: string): string | undefined {
  let data: Partial<IconData> = {};
  let key = name;
  for (let depth = 0; depth < 6; depth++) {
    const icon = pack.icons[key];
    if (icon) {
      data = { ...icon, ...data };
      break;
    }
    const alias = pack.aliases?.[key];
    if (!alias) return undefined;
    const { parent, ...own } = alias;
    data = { ...own, ...data };
    key = parent;
  }
  if (!data.body) return undefined;
  const left = data.left ?? pack.left ?? 0;
  const top = data.top ?? pack.top ?? 0;
  const width = data.width ?? pack.width ?? 16;
  const height = data.height ?? pack.height ?? 16;
  const [cx, cy] = [left + width / 2, top + height / 2];
  const transforms: string[] = [];
  if (data.rotate) transforms.push(`rotate(${(data.rotate % 4) * 90} ${cx} ${cy})`);
  if (data.hFlip) transforms.push(`translate(${2 * cx} 0) scale(-1 1)`);
  if (data.vFlip) transforms.push(`translate(0 ${2 * cy}) scale(1 -1)`);
  const body = transforms.length
    ? `<g transform="${transforms.join(' ')}">${data.body}</g>`
    : data.body;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${width} ${height}">${body}</svg>`;
}

/** Lo que el lienzo no puede dibujar como vectores: máscaras, animaciones, texto e imágenes. */
const drawable = (svg: string) =>
  !/<(mask|animate|animateTransform|animateMotion|set|text|image|use|filter|foreignObject)\b/i.test(
    svg,
  );

const cache = new Map<string, Promise<unknown>>();

/** Pide un JSON una sola vez; si falla, la próxima vuelve a intentar. */
function getJson<T>(path: string): Promise<T> {
  let request = cache.get(path) as Promise<T> | undefined;
  if (!request) {
    request = fetch(`${API}${path}`, { referrerPolicy: 'no-referrer', credentials: 'omit' }).then(
      (response) => {
        if (!response.ok) throw new Error(`Iconify respondió ${response.status}`);
        return response.json() as Promise<T>;
      },
    );
    cache.set(path, request);
    request.catch(() => cache.delete(path));
  }
  return request;
}

interface SearchAnswer {
  readonly icons: readonly string[];
  readonly collections: Readonly<Record<string, IconSet>>;
}

/** Todos, de un solo color (toman el del diseño) o con colores propios. */
export type IconKind = 'all' | 'mono' | 'color';

export interface SearchResult {
  readonly icons: readonly FoundIcon[];
  /** Puede haber más si se pide un límite mayor. */
  readonly more: boolean;
}

/** Busca íconos de uso libre, en inglés (ver `toEnglish`). */
export async function searchIcons(
  query: string,
  limit: number,
  kind: IconKind = 'all',
): Promise<SearchResult> {
  const palette = kind === 'all' ? '' : ` palette:${kind === 'color'}`;
  const answer = await getJson<SearchAnswer>(
    `/search?query=${encodeURIComponent(query + palette)}&limit=${limit}`,
  );
  const bySet = new Map<string, string[]>();
  for (const id of answer.icons) {
    const [prefix, name] = id.split(':');
    const set = prefix ? answer.collections[prefix] : undefined;
    if (!prefix || !name || !set || !FREE.test(set.license?.spdx ?? '')) continue;
    bySet.set(prefix, [...(bySet.get(prefix) ?? []), name]);
  }
  const packs = new Map<string, IconPack>();
  const results = await Promise.allSettled(
    [...bySet].map(async ([prefix, names]) => {
      const list = [...names].sort().map(encodeURIComponent).join(',');
      packs.set(prefix, await getJson<IconPack>(`/${prefix}.json?icons=${list}`));
    }),
  );
  if (results.length > 0 && results.every((result) => result.status === 'rejected')) {
    throw new Error('Iconify no respondió');
  }
  const icons: FoundIcon[] = [];
  for (const id of answer.icons) {
    const [prefix = '', name = ''] = id.split(':');
    const pack = packs.get(prefix);
    const set = answer.collections[prefix];
    const svg = pack && iconSvg(pack, name);
    if (set && svg && drawable(svg)) icons.push({ id, name, set, svg });
  }
  return { icons, more: answer.icons.length >= limit };
}
