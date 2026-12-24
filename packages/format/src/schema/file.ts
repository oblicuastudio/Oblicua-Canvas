import { z } from 'zod';
import { CommentThread } from './comments';
import { DocumentNode } from './nodes';
import { registry } from './primitives';

/** Versión del formato que escribe esta versión del SDK (`mayor.menor`). */
export const FORMAT_VERSION = '1.13';

export const OblicuaFile = z
  .object({
    formatVersion: z.string().regex(/^\d+\.\d+$/, 'La versión del formato debe ser "mayor.menor"'),
    /** Programa que escribió el archivo, por ejemplo "Oblicua Canvas 0.1.0". */
    generator: z.string().optional(),
    document: DocumentNode,
    /**
     * Assets en línea (variante `.ocanvas.json`): por clave (SHA-256), su tipo y sus bytes en
     * base64. En el `.ocanvas` (ZIP) van como archivos en `assets/` y este campo no se usa.
     */
    assets: z.record(z.string(), z.object({ mime: z.string(), data: z.string() })).optional(),
    /** Hilos de comentarios (1.8). No son parte del diseño. */
    comments: z.array(CommentThread).optional(),
  })
  .register(registry, {
    id: 'OblicuaFile',
    title: 'Archivo Oblicua Canvas',
    description:
      'Documento de Oblicua Canvas en JSON (variante plana .ocanvas.json, o document.json dentro de un .ocanvas).',
  });

export type OblicuaFile = z.output<typeof OblicuaFile>;
export type OblicuaFileInput = z.input<typeof OblicuaFile>;
