/**
 * Biblioteca de fuentes del render: qué caras (familia, peso, estilo) hay registradas y
 * con qué archivos. No conoce CanvasKit ni de dónde vienen los archivos (incluidas, Google
 * Fonts o del equipo): eso lo resuelve la app, que llama a `add`. El motor de texto se
 * suscribe y registra cada archivo nuevo en Skia.
 */

/** Rango de pesos de una cara: `[400, 400]` en una estática, `[100, 900]` en una variable. */
export type WeightRange = readonly [number, number];

export interface FontFile {
  /** Identificador estable del archivo (su URL, o un nombre propio). */
  readonly key: string;
  readonly bytes: Uint8Array;
}

export interface FontFace {
  readonly family: string;
  readonly italic: boolean;
  readonly weight: WeightRange;
  /** La cara tiene eje `wght` (fuente variable): el peso se aplica como variación. */
  readonly variable: boolean;
  /**
   * Archivos de la cara. Las fuentes web vienen partidas por alfabeto (latin, latin-ext,
   * cyrillic…): cada parte se registra como una familia propia y se pasan todas juntas.
   */
  readonly files: readonly FontFile[];
}

/** Cara elegida para un estilo pedido. */
export interface ResolvedFace {
  readonly face: FontFace;
  /** La familia pedida no está: se usa la de reemplazo. */
  readonly fallback: boolean;
}

/** Familia que se usa cuando falta la pedida (también para caracteres que no tiene). */
export const FALLBACK_FAMILY = 'Manrope';

type Listener = () => void;

export class FontLibrary {
  private readonly faces = new Map<string, FontFace[]>();
  private readonly listeners = new Set<Listener>();
  private readonly fallbacks: string[] = [FALLBACK_FAMILY];
  private revision = 0;

  /** Crece con cada cambio: sirve como parte de una clave de caché. */
  get version(): number {
    return this.revision;
  }

  /**
   * Agrega una cara, o suma archivos a una que ya existe (otra parte del alfabeto).
   * Devuelve `false` si no había nada nuevo.
   */
  add(face: FontFace): boolean {
    const key = familyKey(face.family);
    const list = this.faces.get(key) ?? [];
    const existing = list.find(
      (other) =>
        other.italic === face.italic &&
        other.weight[0] === face.weight[0] &&
        other.weight[1] === face.weight[1],
    );
    if (existing) {
      const known = new Set(existing.files.map((file) => file.key));
      const fresh = face.files.filter((file) => !known.has(file.key));
      if (fresh.length === 0) return false;
      list[list.indexOf(existing)] = { ...existing, files: [...existing.files, ...fresh] };
    } else {
      list.push(face);
    }
    this.faces.set(key, list);
    this.changed();
    return true;
  }

  has(family: string): boolean {
    return this.faces.has(familyKey(family));
  }

  /** Caras registradas de una familia (copia). */
  facesOf(family: string): FontFace[] {
    return [...(this.faces.get(familyKey(family)) ?? [])];
  }

  families(): string[] {
    return [...this.faces.values()].map((list) => (list[0] as FontFace).family);
  }

  /**
   * Familias que se prueban, en orden, para los caracteres que la principal no tiene
   * (árabe, hebreo…). La primera es la de reemplazo general.
   */
  get fallbackFamilies(): readonly string[] {
    return this.fallbacks;
  }

  addFallback(family: string): void {
    if (this.fallbacks.some((other) => familyKey(other) === familyKey(family))) return;
    this.fallbacks.push(family);
    this.changed();
  }

  /**
   * La cara que mejor responde al estilo pedido, como en CSS: el mismo estilo (normal o
   * itálica) si existe, y dentro de él una variable que cubra el peso o la estática más
   * cercana. Si la familia no está, la de reemplazo.
   */
  resolve(family: string, weight: number, italic: boolean): ResolvedFace | undefined {
    const own = this.faces.get(familyKey(family));
    if (own && own.length > 0) return { face: bestFace(own, weight, italic), fallback: false };
    const fallback = this.faces.get(familyKey(FALLBACK_FAMILY));
    if (fallback && fallback.length > 0) {
      return { face: bestFace(fallback, weight, italic), fallback: true };
    }
    return undefined;
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    this.revision++;
    for (const listener of this.listeners) listener();
  }
}

/** Las familias se comparan sin distinguir mayúsculas (como en CSS). */
export function familyKey(family: string): string {
  return family.trim().toLowerCase();
}

function bestFace(faces: readonly FontFace[], weight: number, italic: boolean): FontFace {
  const sameStyle = faces.filter((face) => face.italic === italic);
  const pool = sameStyle.length > 0 ? sameStyle : faces;
  let best = pool[0] as FontFace;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const face of pool) {
    const [min, max] = face.weight;
    const distance = weight < min ? min - weight : weight > max ? weight - max : 0;
    // A igual distancia, la más pesada si se pidió negrita, la más liviana si no (CSS).
    const better =
      distance < bestDistance ||
      (distance === bestDistance && (weight >= 500 ? min > best.weight[0] : min < best.weight[0]));
    if (better) {
      best = face;
      bestDistance = distance;
    }
  }
  return best;
}
