# ADR 0089: Escribir y mover sin trabas

- **Estado:** Aceptada
- **Fecha:** 2026-12-24

## Contexto

Se midió con 2.000 capas y el procesador cuatro veces más lento. El lienzo iba a 60 cuadros por segundo, pero cada letra escrita trababa unos 200 ms, y cada toque de flecha también. El costo no era del lienzo: con cada cambio se volvía a pintar toda la interfaz (barras, capas, propiedades y ventanas).

## Decisión

- **El editor ya no depende de cada cambio del documento**, solo de lo que muestra: el nombre y el modo (`useDocumentValue`).
- **Los paneles juntan las ráfagas** (`usePanelVersion`): el primer cambio se ve enseguida; si siguen otros pegados desde el lienzo, se pintan al hacer una pausa. La pausa sale de lo que tarda en pintar esa computadora (entre 50 y 250 ms, y nunca más de 1 s sin actualizar).
- Un clic o un cambio de foco muestran antes lo pendiente: un botón nunca actúa sobre datos viejos.
- Con el foco en un panel no se junta nada: un campo o un deslizador muestra al instante lo que cambia.
- El cursor de texto sigue el mismo ritmo (`usePanelTextEditing`).

## Consecuencias

| 2.000 capas, procesador 4× más lento | Antes            | Después         |
| ------------------------------------ | ---------------- | --------------- |
| Escribir 30 letras                   | 33 trabas, 8,8 s | 5 trabas, 3,1 s |
| Diez toques de flecha                | 10 trabas        | 1 traba         |

- Mientras se escribe rápido, las medidas del panel derecho llegan un instante después.
- Lo que se dibuja sobre el lienzo (barras de notas, presencia, mediciones) sigue usando `useDocumentVersion`.
- Elegir una capa todavía cuesta unos 100 ms en esa computadora lenta.
