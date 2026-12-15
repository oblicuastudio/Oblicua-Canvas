# ADR 0062: Barra flotante y modos del editor

- **Estado:** Aceptada (la Pizarra: reemplazado por el ADR 0074; la ubicación de la barra y el zoom: por el ADR 0075)
- **Fecha:** 2026-12-12

## Contexto

El equipo quiere el editor "muy cómodo, como Figma pero arriba", con los modos en el mismo lugar: Diseño, Prototipo, Desarrollo y Pizarra (como FigJam, pero dentro del mismo archivo). Armó dos imágenes de referencia, que están en `docs/referencias/` y se resumen en el [plan de la Pizarra](../informes/plan-pizarra.md). Este es el hito W1 del plan.

## Decisión

**Arriba, tres grupos sobre el lienzo**

- **A la izquierda:** el símbolo de Oblicua (vuelve al Inicio) y el nombre del archivo, que abre el **menú del archivo**. El menú tiene Ir al inicio, Acciones rápidas, **Archivo, Plugins y Ver como submenús**, Atajos de teclado e Idioma, como el menú principal de Figma.
- **Al centro, una barra flotante** con tres partes:
  - las **herramientas del modo**;
  - el **selector de modos**;
  - el botón **OBLICUA AI**, que abre la misma ventana de siempre.
- **A la derecha:** los avatares, presentar, Compartir y el **zoom como menú** (el porcentaje, acercar, alejar, 100 %, ver todo, ver la selección).

**Tarjetas flotantes.** Capas y Propiedades son tarjetas con margen y bordes redondeados. El lienzo va entre las dos tarjetas, con el mismo color alrededor, así se ven flotando. "Ver todo" y la cámara inicial encuadran en la parte libre, debajo de la barra.

**Sin barra de estado.** Lo que mostraba pasa a otros lugares:

- el guardado, la conexión y los avisos de archivo quedan en un aviso chico abajo a la izquierda del lienzo, que desaparece cuando no hay nada para decir;
- el zoom se ve en su menú;
- la herramienta activa se ve en la barra.

**Modos y sus herramientas.** La barra se agranda o se achica con una animación al cambiar de modo, porque cada modo trae sus herramientas:

| Modo           | Herramientas                                                            | Tarjeta de la derecha                       |
| -------------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| **Diseño**     | mover, marco, sección, rectángulo, elipse, pluma, texto, mano, comentar | Propiedades (sin la sección de prototipo)   |
| **Prototipo**  | mover, mano, comentar                                                   | Prototipo: las interacciones de lo elegido  |
| **Desarrollo** | mover, mano, comentar                                                   | Inspeccionar (el modo desarrollador de H22) |
| **Pizarra**    | mover, sección, rectángulo, elipse, pluma, texto, mano, comentar        | Propiedades, por ahora                      |

Diseño y Prototipo son estado de la interfaz. Desarrollo es el modo desarrollador. La **Pizarra es de la página**: `page.mode = "whiteboard"` (formato 1.12, aprobado el 2026-12-12). Así una página de ideas se abre en Pizarra para todos, y cambiar de modo es un paso más del historial. Con un enlace de solo lectura no se puede marcar una página como pizarra.

**Modo Pizarra:**

- El lienzo es claro (#F6F5F8) con una **grilla de puntos** que el render dibuja (`canvasColor` y `dots` en las opciones de vista). Los puntos se separan de a dos para quedar entre 16 y 32 píxeles en la pantalla.
- Lo que flota sobre el lienzo se adapta para leerse sobre fondo claro: el nombre del archivo, el zoom, el aviso de estado y los nombres de los marcos.

**Pantallas chicas.** Debajo de 1320 px, los modos y OBLICUA AI quedan solo con ícono (el nombre sigue para lectores de pantalla). Debajo de 980 px, las tarjetas se angostan.

## Consecuencias

- Las herramientas propias de la Pizarra (nota, forma con texto, conector, lapicera, resaltador y sellos) y la barra contextual que reemplaza a Propiedades llegan en los hitos W2 a W5.
- En ventanas muy angostas (menos de unos 800 px) la barra todavía tapa el nombre del archivo y Compartir.
- Los E2E abren Archivo, Plugins y Ver desde el menú del archivo (`openMenu` en `e2e/helpers.ts`), y el zoom se lee como "100 %".
