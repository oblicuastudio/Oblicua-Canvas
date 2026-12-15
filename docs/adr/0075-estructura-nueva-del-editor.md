# ADR 0075: Estructura nueva del editor (modos arriba, herramientas abajo)

- **Estado:** Aceptada (el zoom: reemplazado por el ADR 0077)
- **Fecha:** 2026-12-14

## Contexto

El equipo armó un diseño nuevo de la pantalla del editor (con ayuda de ChatGPT, ver `docs/README-para-ChatGPT.md`): los modos como pestañas arriba al centro, las herramientas en una barra abajo, el zoom abajo a la derecha, el panel derecho con pestañas Diseño y Variables y un panel izquierdo con Capas y Recursos. Este ADR es la primera parte: la estructura. El panel de Recursos (Elementos, Íconos, Subidos, Marca) y las fotos llegan después.

## Decisión

- **Arriba:** a la izquierda, el símbolo y el menú del archivo; **al centro, los modos como pestañas de texto** (Diseño, Prototipo, Desarrollo, Pizarra), con la elegida en violeta; a la derecha, las herramientas de la sesión (en la Pizarra), los avatares, Presentar y Compartir.
- **Abajo al centro, la barra de herramientas** del modo, con OBLICUA AI como botón de ícono. Las opciones de la herramienta (formas, colores y grosores de la lapicera, sellos) aparecen **encima** de la barra. El temporizador y la votación de la Pizarra y la ventana de OBLICUA AI se corren hacia arriba para no taparla.
- **Abajo a la derecha, el zoom:** alejar, el porcentaje (con su menú de siempre, que ahora abre hacia arriba), acercar y ver todo. En ventanas de menos de 1240 px pasa arriba, junto a Propiedades.
- **Abajo a la izquierda, el aviso de guardado**, debajo de la tarjeta de Capas.
- **Panel derecho con pestañas Diseño y Variables.** Diseño son las propiedades de siempre; Variables muestra las variables del archivo por colección, con su valor en el modo por defecto, y abre la tabla para editarlas. El panel se sigue llamando "Propiedades" para los lectores de pantalla.
- **"Ver todo" y la cámara inicial** encuadran entre los modos de arriba y la barra de abajo.
- **Tipografía y paneles un poco más grandes:** textos de 12, 13, 14 y 16 px (antes 11, 12, 13 y 15) y paneles de 272 px (antes 248).
- Se conserva el violeta de la marca (`#8b2cf5`); el mockup usaba uno más lavanda.

## Consecuencias

- Sigue: pestañas Capas y Recursos en el panel izquierdo, con el panel de Recursos; las fotos de stock necesitan elegir un proveedor (recurso externo, se aprueba aparte).
- `docs/identidad-visual.md` queda por reescribir con esta estructura.
