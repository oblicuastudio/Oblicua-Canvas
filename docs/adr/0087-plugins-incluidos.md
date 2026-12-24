# ADR 0087: Plugins incluidos para todos

- **Estado:** Aceptada
- **Fecha:** 2026-12-22

## Contexto

El equipo pidió que cualquier persona tenga plugins desde el primer momento, gratis, como los más usados de Figma. Hasta acá el editor traía dos ejemplos, escondidos en un menú.

Los plugins de Figma no se pueden traer: su código es de sus autores y usa la API de Figma.

## Decisión

**22 plugins propios que vienen con el editor.** Cumplen la función de los más conocidos, con código escrito para Canvas. No piden cuenta, no gastan créditos, no salen a la red y ven solo la página actual.

| Grupo             | Plugins                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| Contenido         | Texto de relleno, Datos de ejemplo, Gráfico, Tabla, Código QR, Calendario                                  |
| Color y estilo    | Paleta de colores, Degradados, Sombras suaves, Escala tipográfica                                          |
| Dibujar           | Manchas y ondas, Isométrico, Maqueta de dispositivo, Repetir, Grilla de rectángulos, Flechas de flujo      |
| Revisar y ordenar | Contraste, Revisar el diseño, Elegir parecidas, Renombrar capas, Renombrar en secuencia, Limpiar la página |

- **Son plugins comunes.** Corren en el mismo sandbox y con la misma API que cualquiera, así que lo que hacen se deshace de una vez y sirven de muestra.
- **Están a la vista:** Recursos → Plugins, por grupos y con buscador. También siguen en el menú y en las acciones rápidas. Se bajan recién al abrir esa sección.
- **Lo que crean son capas comunes:** la tabla usa auto-layout, el gráfico son formas y textos, y el QR es un solo vector.
- **Lo nuevo entra en el centro de lo que se ve.** Si ahí ya hay algo, va a la derecha de todo, y la vista lo encuadra sin pasar del 100 %.

**La API v1 suma cuatro funciones**, sin romper nada: `getBounds`, `getViewport`, `duplicate` y `zoomToSelection`.

**El QR lo arma código propio** (bytes, corrección M, versiones 1 a 20, hasta 666 bytes), sin sumar una dependencia. Se comprobó con un lector independiente en las 20 versiones. Rechaza los colores claros, que no se podrían leer.

**La IA gratis no cambia:** sigue abierta a cualquier cuenta, con los topes del ADR 0082, que son los que evitan que genere gastos.

**Segunda tanda (2026-12-24), 30 en total:** Avatares, Wireframes, Botones, Modo oscuro, Cambiar letras, Patrones, Confeti y Medidas. `create('text')` ya no pide un tamaño: el texto se ajusta solo.

## Consecuencias

- Los nombres y las ventanas de los plugins están solo en español. Para traducirlos, la API tendría que decirles el idioma.
- Contraste mira el color principal de cada texto contra los colores lisos que tiene detrás. Sobre imágenes y degradados avisa que hay que mirarlo a ojo.
- Quedan afuera los que necesitan algo que la API o el servidor no tienen:
  - fotos (falta la clave de Pexels);
  - quitar el fondo de una imagen (falta un modelo, con su costo);
  - vectorizar imágenes y texto en curva (la API no da los píxeles ni las formas de las letras).
- Los plugins de terceros siguen pendientes de la revisión de seguridad del ADR 0043.
