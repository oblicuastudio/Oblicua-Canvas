import { z } from 'zod';
import { DocumentNode } from './nodes';
import { registry } from './primitives';

/** Versión del formato que escribe esta versión del SDK (`mayor.menor`). */
export const FORMAT_VERSION = '1.0';

export const OblikFile = z
  .object({
    formatVersion: z.string().regex(/^\d+\.\d+$/, 'La versión del formato debe ser "mayor.menor"'),
    /** Programa que escribió el archivo, por ejemplo "Oblik 0.1.0". */
    generator: z.string().optional(),
    document: DocumentNode,
  })
  .register(registry, {
    id: 'OblikFile',
    title: 'Archivo Oblik',
    description:
      'Documento de Oblik en JSON (variante plana .oblik.json, o document.json dentro de un .oblik).',
  });

export type OblikFile = z.output<typeof OblikFile>;
export type OblikFileInput = z.input<typeof OblikFile>;
