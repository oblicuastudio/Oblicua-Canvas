import type { StartSize } from './actions';

/** Tamaños con los que arranca una idea escrita en el Inicio. */
export const IDEA_SIZES = {
  phone: { name: 'iPhone 17 Pro', width: 402, height: 874 },
  tablet: { name: 'iPad Pro 11"', width: 834, height: 1210 },
  desktop: { name: 'Escritorio', width: 1440, height: 1024 },
  slides: { name: 'Diapositiva 16:9', width: 1920, height: 1080 },
  post: { name: 'Instagram (vertical)', width: 1080, height: 1350 },
  story: { name: 'Historia o reel', width: 1080, height: 1920 },
  thumbnail: { name: 'Miniatura de YouTube', width: 1280, height: 720 },
  paper: { name: 'A4', width: 595, height: 842 },
} as const satisfies Record<string, StartSize>;

/** Palabras que eligen cada tamaño (en español, portugués e inglés), de lo más específico a lo general. */
const RULES: readonly [RegExp, keyof typeof IDEA_SIZES][] = [
  [/\b(historia|story|stories|reel|reels|tiktok)\b/, 'story'],
  [/\b(miniatura|thumbnail|youtube|portada de video)\b/, 'thumbnail'],
  [/\b(instagram|post|publicaci[oó]n|redes|social|feed|flyer)\b/, 'post'],
  [/\b(presentaci[oó]n|apresenta[cç][aã]o|diapositiva|slides?|pitch|deck|keynote)\b/, 'slides'],
  [/\b(ipad|tablet|tableta)\b/, 'tablet'],
  [
    /\b(app|aplicaci[oó]n|aplicativo|m[oó]vil|celular|iphone|android|pixel|mobile|phone)\b/,
    'phone',
  ],
  [
    /\b(landing|web|sitio|p[aá]gina|site|dashboard|panel|escritorio|desktop|e-?commerce|tienda)\b/,
    'desktop',
  ],
  [/\b(cv|curr[ií]culum|a4|documento|folleto|papel|carta|invitaci[oó]n|afiche|poster)\b/, 'paper'],
];

/**
 * A partir de lo que escribió la persona ("una app de delivery", "post para Instagram"):
 * el tamaño del primer marco (o ninguno, si no se reconoce) y el nombre del documento.
 */
export function readIdea(text: string): { name: string; size: StartSize | undefined } {
  const clean = text.trim().replace(/\s+/g, ' ');
  const lower = clean.toLocaleLowerCase('es');
  const rule = RULES.find(([pattern]) => pattern.test(lower));
  const name = clean.length > 0 ? clean.charAt(0).toLocaleUpperCase('es') + clean.slice(1, 80) : '';
  return { name, size: rule ? IDEA_SIZES[rule[1]] : undefined };
}
