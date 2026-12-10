# ADR 0048: Acciones rápidas (paleta de comandos)

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** ADR 0021 (atajos), [investigación de Figma](../informes/investigacion-figma.md) §5 (P1, punto 1)

## Contexto

Figma tiene "Quick actions": Ctrl/⌘+/ o Ctrl/⌘+P abren un buscador de todos los menús, comandos y plugins. Es la función que más se extraña al venir de Figma, porque permite usar el editor sin conocer los atajos ni dónde está cada botón. En Oblicua Canvas, Ctrl/⌘+/ abría el diálogo de atajos.

## Decisión

**Atajos, como en Figma.** Ctrl/⌘+/ y Ctrl/⌘+P abren las acciones rápidas, y Ctrl/⌘+Mayús+? abre los atajos de teclado. En la barra superior hay un botón con una lupa.

**Un catálogo, la misma acción.** `apps/web/src/commands/registry.ts` arma la lista en el momento de abrir:

- todas las acciones de la tabla de atajos (edición, selección, capas, alinear, vista, archivo, plugins), cada una con su atajo a la vista;
- las herramientas;
- lo que no tiene atajo: documento nuevo, ir al inicio, variables locales, presentar, compartir y administrar plugins;
- los plugins instalados y las demás páginas del documento.

Cada comando ejecuta `performAction`, la misma función que atiende el teclado (antes estaba dentro del hook de atajos). Así el teclado y la búsqueda no pueden comportarse distinto.

**Solo lo que se puede hacer ahora.** Las acciones que necesitan una selección no aparecen sin selección, y las que cambian el documento no aparecen en solo lectura. Figma las muestra deshabilitadas; esconderlas da listas más cortas y no suma ruido.

**Búsqueda propia, sin dependencias** (`commands/search.ts`):

- ignora mayúsculas y tildes;
- acepta palabras sueltas en cualquier orden ("izq alin");
- cada palabra tiene que aparecer; vale más al principio de una palabra del nombre que en el medio, y el nombre vale más que la sección o los sinónimos en inglés ("group", "boolean");
- a igual puntaje, el nombre más corto queda primero.

**Recientes.** Sin texto, arriba aparecen las últimas cinco acciones usadas en este dispositivo (`localStorage`, clave `oblik.acciones.recientes`, con el prefijo de las demás claves locales).

**Accesible.** Es un diálogo con `Autocomplete` de React Aria: el foco queda en la búsqueda, las flechas recorren la lista con foco virtual, Enter ejecuta y Esc cierra. La acción corre después de cerrar, para que el foco vuelva al lienzo y para que pueda abrir otro diálogo.

## Consecuencias

- Las funciones nuevas de los próximos hitos se registran en el catálogo y quedan disponibles en la búsqueda sin tocar la interfaz.
- El texto de ayuda del lienzo y el diálogo de atajos muestran las teclas nuevas.
- Quien ya usaba Ctrl/⌘+/ para los atajos ahora ve las acciones rápidas. Los atajos también se encuentran desde ahí ("atajos").

## Pruebas

- `commands/search.test.ts`: tildes, palabras sueltas, orden, sinónimos y sin texto.
- `shortcuts.test.ts`: Ctrl/⌘+/, Ctrl/⌘+P y Ctrl/⌘+Mayús+?.
- `e2e/palette.spec.ts`: abrir con el teclado y con el botón, buscar sin tildes, agrupar con Enter, recientes, cambiar de herramienta, sin resultados y nada que necesite selección cuando no la hay.
