/**
 * Los nombres que una capa se pone sola ("Marco 12", "Rectangle 3"), en los idiomas de Canvas y
 * los de un archivo que viene de Figma. Sirve para nombrar con la IA solo lo que nadie nombró.
 */
const AUTOMATIC = [
  // Español
  'sección',
  'marco',
  'grupo',
  'operación booleana',
  'rectángulo',
  'elipse',
  'polígono',
  'estrella',
  'línea',
  'vector',
  'imagen',
  // Inglés (también Figma)
  'section',
  'frame',
  'group',
  'boolean operation',
  'union',
  'subtract',
  'intersect',
  'exclude',
  'rectangle',
  'ellipse',
  'polygon',
  'star',
  'line',
  'image',
  // Portugués
  'seção',
  'quadro',
  'operação booleana',
  'retângulo',
  'estrela',
  'linha',
  'imagem',
];
const PATTERN = new RegExp(`^(?:${AUTOMATIC.join('|')})?(?:\\s*\\d+)?$`, 'iu');

export function isAutomaticName(name: string): boolean {
  return PATTERN.test(name.trim());
}
