/** Últimas acciones rápidas usadas en este dispositivo (como "Recientes" en Figma). */

const KEY = 'oblik.acciones.recientes';
export const MAX_RECENT = 5;

export function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

export function rememberRecent(id: string): void {
  const next = [id, ...readRecent().filter((other) => other !== id)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Sin almacenamiento (modo privado estricto): las recientes no se recuerdan.
  }
}
