# ADR 0080: El nombre del archivo se edita con un clic

- **Estado:** Aceptada
- **Fecha:** 2026-12-14

## Contexto

El equipo esperaba poder renombrar el archivo desde el editor tocando su nombre arriba a la izquierda, y que el logo llevara al Inicio. Con el ADR 0062, tocar el nombre abría el menú del archivo.

## Decisión

- **Un clic en el nombre lo deja escribir:** Enter (o hacer clic afuera) guarda, Esc cancela. Es un paso del historial (cambia el nombre de la raíz del documento) y el Inicio lo muestra con el nombre nuevo. Con un enlace de solo ver no se puede.
- **La flecha de al lado abre el menú del archivo** (ir al inicio, acciones rápidas, Archivo, Plugins, Ver, atajos e idioma). Conserva su nombre accesible "Menú del archivo …".
- **El logo vuelve al Inicio**, como antes (guarda la miniatura y lo pendiente antes de salir).
