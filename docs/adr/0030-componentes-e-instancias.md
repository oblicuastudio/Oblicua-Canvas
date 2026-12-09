# ADR 0030: Componentes e instancias (formato 1.3)

- **Estado:** Aceptada
- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.2, §4.3 y §9 (H13); amplía ADR 0017 y 0029

## Contexto

H13 trae los componentes de Figma:

- un componente principal reutilizable;
- instancias que siguen sus cambios;
- cambios propios por instancia (overrides);
- desacoplar, restablecer e intercambiar.

Había que decidir cómo representar las instancias. Las opciones eran dos:

1. **Instancias virtuales:** solo el vínculo y los overrides, y la escena arma sus capas al dibujar.
2. **Copias reales:** nodos de verdad con un puntero a su original.

## Decisión

**Copias reales**, como Penpot. Los hijos de una instancia son nodos del documento con `componentRef`. Así todo lo que ya existe sirve tal cual:

- render, hit-testing, selección y panel de capas;
- exportación, Loro y el historial.

La propagación es un paso explícito del núcleo. Las instancias virtuales habrían obligado a inventar ids para capas que no existen, en todos esos lugares.

**Formato 1.3:**

- Nodos `component` (un marco con `description`) e `instance` (un marco con `componentId`).
- En todos los nodos de escena, opcionales:
  - `componentRef`: vacío u omitido si no es una copia;
  - `overrides`: la lista de propiedades cambiadas a mano.
- Para desvincular se escribe `''` o `[]`, nunca `undefined`, que Loro no guarda.
- `isFrameLike` (en `@oblicua-canvas/format`) reúne lo que comparten marcos, componentes e instancias: geometría, recorte, título en el lienzo y toma por toda la caja.

**Reglas en el núcleo**: `applyComponentRules`, después de cada comando y antes de medir textos.

1. **Overrides.**
   - Un `set` del comando sobre una copia, o sobre la raíz de una instancia, agrega la propiedad a sus `overrides`. El lugar de la raíz no cuenta.
   - Si el valor nuevo es igual al del original, no es un override y, si lo era, deja de serlo. Así "restablecer" y la propia actualización no marcan nada.
2. **Estructura.** Dentro de una instancia no se crean, borran ni mueven capas: el comando se rechaza con un `ModelError` y no queda en el historial.
3. **Propagación.**
   - Se buscan los componentes que contienen algo tocado y se actualizan sus instancias de primer nivel. En cada copia se copian las propiedades sin override y se agregan, borran o reordenan copias según el original.
   - Se repite en cadena hasta 8 vueltas, por si una instancia está dentro de otro componente.
   - Todo va en la misma transacción que el cambio: deshacer lo deshace junto.

**Comandos y comportamiento de Figma:**

- **Crear componente** (Ctrl/⌘+Alt+K): un marco pasa a ser componente; cualquier otra selección queda dentro de un componente nuevo de su tamaño.
- **Instancias:**
  - "Crear una instancia" desde el panel la pone a la derecha del componente;
  - duplicar un componente (Ctrl/⌘+D o Alt+arrastrar) crea una instancia.
- **Desacoplar** (Ctrl/⌘+Alt+B): la instancia pasa a ser un marco y sus capas pierden el vínculo.
- **Restablecer los cambios:** borra los overrides y vuelve a copiar.
- **Intercambiar:** el selector "Componente principal" rehace la instancia desde otro componente, en su lugar.
- **"Ir al componente principal"** cambia de página si hace falta.
- En el panel de capas, componentes e instancias van en violeta y con su ícono.

## Consecuencias

- Las instancias ocupan lo mismo que sus copias, en memoria y en el archivo. A cambio, cualquier lector del formato las dibuja sin saber de componentes.
- La propagación recorre el documento buscando instancias cada vez que cambia un componente. Alcanza para el uso normal; un índice de instancias por componente queda para el cierre de la Fase 2 (H18).
- Con colaboración (Fase 3), dos personas pueden propagar a la vez. Loro converge, pero la regla de overrides se aplica en quien hace el cambio: quedará revisarlo en H19.
- Pendientes, con su hito:
  - **H14:** propiedades de componente y variantes.
  - **Al intercambiar:** conservar los overrides de capas con el mismo nombre (hoy se pierden).
  - **Al pegar:** un componente pegado en el mismo documento crea otro componente, no una instancia como en Figma.
  - **H29:** el panel de recursos (Assets) para arrastrar componentes, junto con las bibliotecas compartidas.
