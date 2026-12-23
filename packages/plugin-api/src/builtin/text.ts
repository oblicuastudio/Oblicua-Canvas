import { builtin, pills } from './kit';

/** Texto de relleno: para los textos elegidos o en uno nuevo. */
export const fillerText = builtin({
  id: 'texto-relleno',
  name: 'Texto de relleno',
  description: 'Llena los textos elegidos con lorem ipsum o español, o crea uno nuevo.',
  size: [280, 306],
  code: String.raw`
const WORDS = {
  latin: 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' '),
};
const PARTS = {
  who: ['El equipo', 'Cada persona', 'La marca', 'Nuestro taller', 'La comunidad', 'El proyecto', 'Una buena idea', 'La ciudad'],
  does: ['encuentra', 'construye', 'comparte', 'imagina', 'cuida', 'descubre', 'prepara', 'transforma'],
  what: ['nuevas formas de trabajar', 'espacios simples y luminosos', 'historias que vale la pena contar', 'soluciones para todos los días', 'momentos que se recuerdan', 'productos hechos con paciencia', 'una manera más clara de empezar', 'detalles que hacen la diferencia'],
  how: ['con calma y buen criterio', 'sin perder de vista lo importante', 'desde el primer día', 'junto a quienes más lo necesitan', 'paso a paso', 'con materiales nobles', 'en cualquier momento del año', 'para llegar un poco más lejos'],
};
const any = (list) => list[Math.floor(Math.random() * list.length)];
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const latinWords = (count, start) =>
  Array.from({ length: count }, (_, i) => (start && i < 5 ? WORDS.latin[i] : any(WORDS.latin)));
const sentence = (language, first) => language === 'latin'
  ? capital(latinWords(6 + Math.floor(Math.random() * 8), first).join(' ')) + '.'
  : any(PARTS.who) + ' ' + any(PARTS.does) + ' ' + any(PARTS.what) + ' ' + any(PARTS.how) + '.';
const generate = (language, unit, count) => {
  if (unit === 'words') {
    if (language === 'latin') return capital(latinWords(count, true).join(' '));
    let words = [];
    while (words.length < count) words = words.concat(sentence(language).slice(0, -1).toLowerCase().split(' '));
    return capital(words.slice(0, count).join(' '));
  }
  if (unit === 'sentences') {
    return Array.from({ length: count }, (_, i) => sentence(language, i === 0)).join(' ');
  }
  return Array.from({ length: count }, (_, p) =>
    Array.from({ length: 4 }, (_, i) => sentence(language, p === 0 && i === 0)).join(' ')).join('\n\n');
};
oblicua.ui.onmessage = (message) => {
  if (message.type !== 'fill') return;
  const limit = { words: 500, sentences: 50, paragraphs: 20 }[message.unit];
  if (!limit) return;
  const make = () => generate(message.language, message.unit, clampInt(message.count, 1, limit));
  const texts = selectedTexts();
  if (texts.length > 0) {
    for (const node of texts) setText(node.id, make());
    oblicua.notify(texts.length === 1 ? '1 texto rellenado' : texts.length + ' textos rellenados');
    return;
  }
  // Con un marco elegido, el texto nuevo va adentro.
  const [chosen, ...rest] = oblicua.selection;
  const frame = chosen && chosen.type === 'frame' && rest.length === 0 ? chosen : null;
  const width = frame ? Math.max(40, Math.min(360, frame.width - 48)) : 360;
  const at = frame ? { x: Math.min(24, (frame.width - width) / 2), y: 24 } : placeFor(width, 200);
  const fill = frame && (frame.fills || []).filter((p) => p.type === 'solid' && p.visible !== false).pop();
  const text = oblicua.create('text', {
    name: 'Texto de relleno', characters: make(), x: at.x, y: at.y, width, height: 24,
    autoResize: 'height', style: { fontSize: 16, lineHeight: { unit: 'percent', value: 150 } },
    fills: paint(inkOn(fill ? fill.color : pageColor())),
  }, frame ? { parent: frame.id } : {});
  oblicua.setSelection([text.id]);
  oblicua.zoomToSelection();
  oblicua.notify('Texto creado');
};
`,
  html: `
<p>Elige textos para rellenarlos. Si no hay ninguno elegido, se crea uno.</p>
${pills('language', 'Idioma', [
  ['latin', 'Lorem ipsum'],
  ['spanish', 'Español'],
])}
${pills('unit', 'Medida', [
  ['words', 'Palabras'],
  ['sentences', 'Oraciones'],
  ['paragraphs', 'Párrafos'],
])}
<label class="line"><span class="label">Cantidad</span><input id="count" type="number" min="1" max="500" value="12"></label>
<button class="primary" id="fill">Rellenar</button>
`,
  script: `
  const amounts = { words: 12, sentences: 3, paragraphs: 2 };
  for (const radio of document.querySelectorAll('input[name=unit]')) {
    radio.onchange = () => { $('count').value = amounts[radio.value]; };
  }
  $('fill').onclick = () => send({ type: 'fill', language: picked('language'), unit: picked('unit'), count: $('count').value });
`,
});

/** Datos de ejemplo: un dato distinto en cada texto elegido. */
export const sampleData = builtin({
  id: 'datos-ejemplo',
  name: 'Datos de ejemplo',
  description: 'Pone nombres, mails, precios, fechas y más en los textos elegidos.',
  size: [300, 248],
  code: String.raw`
const NAMES = ['Lucía Fernández', 'Mateo Romero', 'Valentina Suárez', 'Santiago Molina', 'Camila Herrera', 'Joaquín Castro', 'Martina Ríos', 'Tomás Aguirre', 'Sofía Navarro', 'Benjamín Vega', 'Renata Campos', 'Emiliano Torres', 'Julieta Paz', 'Bruno Cabrera', 'Abril Medina', 'Ignacio Soto', 'Paula Benítez', 'Thiago Luna', 'Elena Duarte', 'Franco Peralta'];
const LISTS = {
  name: NAMES,
  job: ['Diseñadora de producto', 'Ingeniero de datos', 'Jefa de proyecto', 'Analista contable', 'Fotógrafo', 'Redactora', 'Directora de arte', 'Desarrollador web', 'Coordinadora de eventos', 'Arquitecto'],
  company: ['Estudio Norte', 'Café del Puente', 'Librería Alba', 'Taller Sur', 'Viento Digital', 'Panadería Trigo', 'Grupo Lapacho', 'Casa Olmo', 'Mercado Central', 'Ruta 40 Viajes'],
  city: ['Buenos Aires', 'Montevideo', 'Santiago', 'Lima', 'Bogotá', 'Ciudad de México', 'Mendoza', 'Quito', 'Asunción', 'Madrid', 'Córdoba', 'Valparaíso'],
};
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const random = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const MAKERS = {
  email: (i) => { const [first, last] = plain(NAMES[i % NAMES.length]).split(' '); return first + '.' + last + '@example.com'; },
  phone: () => '(555) ' + random(100, 999) + '-' + String(random(0, 9999)).padStart(4, '0'),
  price: () => '$ ' + thousands(random(12, 480) * 100),
  date: () => random(1, 28) + ' ' + MONTHS[random(0, 11)] + ' ' + new Date().getFullYear(),
  percent: () => random(1, 100) + ' %',
  number: (i) => String(i + 1),
};
oblicua.ui.onmessage = (message) => {
  const texts = selectedTexts();
  if (texts.length === 0) {
    oblicua.notify('Primero elige los textos, o un marco que los tenga', { error: true });
    return;
  }
  const list = LISTS[message.kind];
  const make = MAKERS[message.kind];
  if (!list && !make) return;
  // Siempre en orden desde un lugar al azar: así no se repite hasta que se acaba la lista.
  const start = message.kind === 'number' ? 0 : random(0, 50);
  texts.forEach((node, i) => setText(node.id, list ? list[(start + i) % list.length] : make(start + i)));
  oblicua.notify(texts.length === 1 ? '1 texto completado' : texts.length + ' textos completados');
};
`,
  html: `
<p>Elige textos (o un marco que los tenga) y toca qué poner. Los datos son inventados.</p>
<div id="kinds" class="pills"></div>
`,
  script: `
  const kinds = [['name','Nombres'],['email','Mails'],['phone','Teléfonos'],['job','Cargos'],['company','Empresas'],['city','Ciudades'],['price','Precios'],['date','Fechas'],['percent','Porcentajes'],['number','1, 2, 3…']];
  for (const [kind, text] of kinds) {
    const button = document.createElement('button');
    button.textContent = text;
    button.onclick = () => send({ kind });
    $('kinds').append(button);
  }
`,
});
