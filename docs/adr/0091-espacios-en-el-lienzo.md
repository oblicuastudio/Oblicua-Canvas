# ADR 0091: Espacios del auto-layout sobre el lienzo

- **Estado:** Aceptada
- **Fecha:** 2026-12-24

## Contexto

El espacio y los márgenes de un auto-layout solo se cambiaban con números en el panel. En Figma también se arrastran sobre el lienzo.

## Decisión

Con un solo marco con auto-layout elegido y el puntero adentro, cada margen y cada espacio entre capas muestra una manija rosa.

- **Tocarla** resalta las zonas que cambian y muestra el valor.
- **Arrastrarla** cambia el valor en píxeles enteros, en un solo paso del historial. Con Mayús va de a 10; con Alt cambia también el margen de enfrente, y con Alt+Mayús, los cuatro.
- **Un clic** lleva el foco a su campo en el panel, para escribir el valor.
- Vale para filas, columnas, varias filas y grillas (ahí hay un espacio entre columnas y otro entre filas), y para marcos girados.

No se muestran:

- con el espacio repartido ("Auto"): es el que sobra, no se elige;
- si el marco se ve muy chico (menos de 72 px de ancho o 36 de alto), está bloqueado o el archivo es de solo lectura;
- las de los espacios, con más de 60 capas (los márgenes sí).

El cálculo (`spacing.ts`) no depende del dibujo ni del puntero. El arrastre usa el mismo comando que el panel (`patchLayout`).

## Consecuencias

- Las manijas de redimensionar tienen prioridad; la de un margen en cero va 14 px adentro del borde para no encimarse.
- Un marco elegido no se mueve si se lo agarra justo de una manija, igual que en Figma.
