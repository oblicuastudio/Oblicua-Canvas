/**
 * Fuentes instaladas en el equipo, con Local Font Access (solo Chrome y Edge). El navegador
 * pide permiso la primera vez; después se listan sin preguntar.
 */
import { weightFromStyleName } from './sources';

/** Lo que entrega `queryLocalFonts()` por cada cara (no está en los tipos de TypeScript). */
interface LocalFontData {
  readonly family: string;
  readonly fullName: string;
  readonly postscriptName: string;
  readonly style: string;
  blob(): Promise<Blob>;
}

export interface LocalFace {
  readonly family: string;
  readonly italic: boolean;
  readonly weight: number;
  readonly postscriptName: string;
  load(): Promise<Uint8Array>;
}

export type LocalFontsState = 'unsupported' | 'prompt' | 'granted' | 'denied';

type QueryLocalFonts = () => Promise<LocalFontData[]>;

function query(): QueryLocalFonts | undefined {
  const candidate = (globalThis as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts;
  return typeof candidate === 'function' ? candidate.bind(globalThis) : undefined;
}

/** ¿El navegador las ofrece, y con qué permiso? */
export async function localFontsState(): Promise<LocalFontsState> {
  if (!query()) return 'unsupported';
  try {
    const status = await navigator.permissions.query({ name: 'local-fonts' as PermissionName });
    return status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'prompt';
  }
}

/** Lista las caras instaladas. Si todavía no hay permiso, tiene que llamarse desde un clic. */
export async function listLocalFonts(): Promise<LocalFace[]> {
  const run = query();
  if (!run) return [];
  const fonts = await run();
  return fonts.map((font) => ({
    family: font.family,
    italic: /italic|oblique/i.test(font.style),
    weight: weightFromStyleName(font.style),
    postscriptName: font.postscriptName,
    load: async () => new Uint8Array(await (await font.blob()).arrayBuffer()),
  }));
}
