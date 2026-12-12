# ADR 0058: Organizar los archivos del Inicio

- **Estado:** Aceptada
- **Fecha:** 2026-12-11

## Contexto

El Inicio rediseñado (2026-12-11) mostraba una sola lista de archivos. Solo se podía abrirlos o borrarlos para siempre. La lista de pendientes pedía lo que Figma ya resuelve: renombrar y duplicar desde la tarjeta, favoritos, papelera y proyectos (carpetas) en el costado.

## Decisión

Se sigue a Figma en cada caso:

- **Renombrar:** "Renombrar" en el menú de la tarjeta cambia el nombre en el lugar (Enter guarda, Esc cancela). El nombre se cambia **dentro del documento**, como un cambio más de Loro. Así llega a la sala si está compartido y el próximo guardado no vuelve al nombre viejo.
  - El documento abierto se renombra en su sesión. Se guarda y se deshace como cualquier cambio.
  - Uno guardado en el dispositivo se renombra sin abrirlo (`renameStoredDocument`).
  - Uno que solo está en la nube se renombra en la lista de la cuenta y, en segundo plano, entrando un momento a su sala (`renameRoomDocument`).
- **Duplicar:** crea "Nombre (copia)", un documento nuevo del dispositivo, sin sala (la copia es de quien la hace). Lleva la miniatura y el proyecto. Con la cuenta abierta sube solo. Uno que solo está en la nube se baja de su sala (`copyRoomToDevice`).
- **Favoritos:** una estrella sobre la miniatura y una vista "Favoritos" en el costado.
- **Papelera:** "Mover a la papelera" reemplaza a "Eliminar…". El archivo deja de verse, pero sigue guardado.
  - La vista "Papelera" permite restaurar, eliminar para siempre (con confirmación) y vaciarla.
  - A los **30 días** se borra solo, al abrir el Inicio, como en Figma.
- **Proyectos:** carpetas con nombre en el costado ("Proyectos", con "+").
  - Cada archivo está en uno o en ninguno.
  - Se mueve con "Mover a un proyecto" (con "Nuevo proyecto…" en el mismo submenú).
  - La vista de un proyecto tiene "Nuevo diseño en el proyecto".
  - Borrar un proyecto no borra sus archivos: vuelven a Tus archivos.

**Dónde se guarda:**

- **Sin cuenta:** en este navegador. Los datos de cada archivo van en su registro de IndexedDB (`favorite`, `trashedAt`, `project`, con `DocumentRepository.setMeta`, que no cambia la fecha de edición). Los proyectos van en `localStorage` (`oblik.proyectos`).
- **Con la cuenta:** en el servidor, así los ven todos los dispositivos.
  - Los archivos de la cuenta suman `favorite`, `trashedAt` y `project`. `PATCH /api/cuenta/archivos/:sala` los acepta (`null` los quita). Volver a sumar un archivo no los borra.
  - Los proyectos son una lista por cuenta: `GET` y `PUT /api/cuenta/proyectos`, hasta 200. Crear, renombrar y borrar reemplazan la lista entera.
  - Los almacenes de Node (`proyectos.json`), Durable Objects (clave `projects`) y memoria implementan `projects` y `setProjects`.
  - Al entrar, los proyectos creados sin cuenta se suman a los de la cuenta una vez. Al subir un documento, sus datos del Inicio suben con él.
  - Si un archivo está en los dos lados, mandan los datos de la cuenta. Cada cambio se escribe en los dos.

## Consecuencias

- La papelera solo se vacía sola cuando se abre el Inicio. Un archivo de la nube que nadie mira puede quedar más de 30 días.
- Renombrar un archivo que solo está en la nube tarda un segundo en llegar a la sala. Si no hay conexión, la lista queda con el nombre nuevo, pero el documento con el viejo hasta que se abra y se renombre otra vez.
- Todavía no se puede arrastrar una tarjeta a un proyecto del costado. Los proyectos son personales, no se comparten con un equipo.
