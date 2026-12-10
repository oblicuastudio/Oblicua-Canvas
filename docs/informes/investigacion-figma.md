# Informe: Figma por dentro, y dónde puede ganar Oblicua Canvas

- **Fecha:** 2026-12-09
- **Qué se analizó:** Figma Desktop **126.12.8** (canal estable, Windows x64) y el editor web que esa app tenía guardado en su caché ese día.
- **Herramienta:** [REA 7.1.0](https://github.com/morluto/rea) (análisis estático), más lectura de los archivos con Node.
- **Primero de una serie:** después vienen otros programas (ver §7). El objetivo es sacar funciones e ideas, no copiar.

## Cómo se obtuvo y qué límites tiene

- Todo salió de archivos que ya estaban en el equipo: la instalación de Figma (`%LOCALAPPDATA%\Figma\app-126.12.8`) y la caché HTTP de su perfil (`%APPDATA%\Figma\DesktopProfile\v44\Cache`). No se ejecutó código de Figma, no se tocó su red y no se leyó el formato `.fig`.
- El análisis es **estático**: muestra lo que el código contiene, no si cada función está activa para todos los usuarios. Hay muchas funciones detrás de flags; las que parecen internas o de depuración están marcadas.
- La app no se pudo inspeccionar en vivo: el fusible de Electron `EnableNodeCliInspectArguments` está desactivado, así que ignora `--inspect`. El servidor MCP local de Figma (puerto 3845) estaba apagado.
- **Regla para el equipo:** este informe lista funciones y decisiones de arquitectura observadas. No copiamos código, textos, íconos ni la interfaz de Figma (ver la [arquitectura](../arquitectura.md), §interfaz e importación). Cada función se diseña e implementa desde cero, con la identidad de Oblicua.
- **Para decidir:** los términos de uso de Figma pueden limitar la ingeniería inversa de su app. El análisis fue local y no se redistribuye nada de Figma, pero conviene que el equipo lo revise antes de publicar este informe o de citarlo fuera del repositorio.

### Evidencia

| Pieza                                   | Identidad                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `app.asar` (shell de escritorio)        | SHA-256 `560885a5…af13408`; REA Evidence `ev_f615d151…438a0e7` (análisis JS completo)       |
| Archivos extraídos del `app.asar`       | REA Evidence `ev_e164f300…961c80`                                                          |
| Catálogo de textos del editor (inglés)  | `figma_app.min.en.json`, SHA-256 `13c401dc…a2d066`                                          |
| JavaScript principal del editor         | `figma_app.min.js` (16,6 MB), SHA-256 `0c20cb49…2165f2`                                     |
| Motor del editor (WebAssembly)          | `compiled_wasm.wasm` (55,6 MB), SHA-256 `956a3a63…27f772`                                   |

Los paquetes de evidencia (228 MB) quedaron en una carpeta temporal del equipo y **no** se suben al repositorio.

## 1. Cómo está armado Figma

**Observado** = está en los archivos. **Inferido** = conclusión razonable a partir de lo observado.

### La app de escritorio es una cáscara fina

- Electron con 45 archivos JavaScript propios y una sola dependencia npm (`chokidar`). El `package.json` lo dice explícitamente: cada dependencia nueva "se considera con cuidado" por peso y tiempo de carga. *(observado)*
- Dos módulos nativos: `bindings.node` y `desktop_rust.node` (2,5 MB, en Rust). Además, `figma_agent.exe`, un proceso aparte que escucha en `127.0.0.1:44950` y se ocupa de las fuentes locales (inferido por el puerto y los textos "Estado del agente"/"Reiniciar agente"). *(observado/inferido)*
- Lo que la cáscara le expone a la web (`contextBridge`): *(observado)*
  - `__figmaShell`, con 56 funciones, es el sistema de **pestañas**: grupos con nombre y color, colapsar grupos, arrastrar pestañas entre ventanas, **pestaña dividida**, anclar, silenciar audio, renombrar, "recientemente cerrado" (pestañas, grupos y ventanas), vista previa en miniatura al pasar por una pestaña y explorador de archivos.
  - `bellFeedAPI`, para la **bandeja del sistema** y las notificaciones push (Firebase Cloud Messaging), con una vista "en vivo" del archivo abierto.
  - `__figmaOverlayWindow` y `__figmaDesktopGetPopoutAPI`: **ventanas flotantes** y paneles que se sacan a otra ventana.
  - `__figmaCodeConnect` y `__figmaPreviewIpc`, de `make_local`: una vista previa local de código conectada a componentes.
- Menú de escritorio: gestión de color (sRGB, gestionado o sin gestionar), elegir el backend gráfico, preferir la GPU de alto rendimiento, escala de la interfaz, "Guardar copia local", y registros de rendimiento, de red y de memoria para soporte. *(observado)*

### El editor de verdad se baja de figma.com

- La caché tenía 6 versiones del editor. La actual pesa 16,6 MB de JavaScript, 55,6 MB de WebAssembly, 3,7 MB de CSS y **34.520 textos** en 467 áreas. *(observado)*
- **Render:** el código pregunta `isWebGPUSupportedAndAllowed`, por separado para el visor y para el editor, crea pipelines de WebGPU y conserva WebGL2 como respaldo. El perfil guarda cachés `DawnWebGPUCache` y `DawnGraphiteCache`. *(observado)* Concuerda con la migración a WebGPU de 2025 citada en la arquitectura.
- **Rendimiento:** los comandos de depuración muestran cómo trabaja el motor: tiles sucios y caros, mapa de calor de píxeles, oclusores, métricas de GPU, render de edición repartido en varios cuadros (*time-sliced*), carga incremental de páginas, "modo de rendimiento", indicador de memoria y "purgar memoria no esencial". *(observado)*
- **Multijugador:** WebSocket con el formato binario *kiwi* (73 apariciones). Tiene comandos de prueba para "cliente muy viejo", "demasiadas conexiones" y "protocolo de actualización". *(observado)*
- **Figma Weave** usa un candado: "varias personas pueden ver un archivo Weave, pero solo una puede editar" y se "pasa la posta" de edición. *(observado en los textos)*

### El MCP de escritorio solo reenvía

- `codegen_mcp_server.js` levanta un servidor HTTP (SSE y *streamable HTTP*) en `127.0.0.1`. Cada `tools/list`, `tools/call`, recurso, prompt o imagen lo reenvía con `sendMCPQuery` a **la ventana de Figma que tiene el foco**. Sin ventana abierta responde "No Figma window open". *(observado)*
- Las herramientas las define el editor web. Nombres encontrados en el código: `get_design_context`, `get_screenshot`, `get_variable_defs`, `get_code_connect_map`, `get_code_connect_suggestions`, `generate_code_connect_templates`, `get_motion_context`, `generate_designs`, `use_figma`. *(observado)*
- Opciones del panel: código en React + Tailwind o JSX, usar Code Connect y "permitir sobrescribir archivos en disco". También muestra las sesiones de clientes MCP conectados y ofrece *sampling*. *(observado)*

## 2. Inventario de funciones y estado en Oblicua Canvas

✓ = Oblicua Canvas lo tiene · ◐ = parcial · ✗ = no lo tiene (según el README y una búsqueda en el código, 2026-12-09).

### Dibujo y vectores

| Función de Figma                                                                                 | Oblicua |
| ------------------------------------------------------------------------------------------------ | :-----: |
| Marco, rectángulo, elipse, polígono, estrella, línea, flecha, pluma, redes vectoriales, balde     |    ✓    |
| Booleanas vivas, máscaras, aplanar                                                               |    ✓    |
| **Constructor de formas** (*shape builder*: unir o restar zonas arrastrando)                     |    ✗    |
| Lápiz con **presión**, **pinceles** de estirar y de dispersión                                   |    ✗    |
| **Trazo de grosor variable**, trazos dinámicos                                                   |    ✗    |
| Herramientas Doblar (*bend*), Cortar, Lazo vectorial, Borrador vectorial, Simplificar, Desplazar trazo (*offset*) | ✗ |
| **Texto sobre un camino**                                                                        |    ✗    |
| **Modificadores de transformación** no destructivos: repetición lineal y radial, sesgar          |    ✗    |
| Unir, unir suave, partir vectores; contornear trazo; crear arco                                  |    ◐    |
| **Rellenos de patrón** y estilos de patrón                                                       |    ✗    |
| Rasterizar selección, vectorizar imagen, recortar imagen, **corregir perspectiva**               |    ✗    |

### Texto

| Función de Figma                                                                 | Oblicua |
| -------------------------------------------------------------------------------- | :-----: |
| Edición en el lienzo, estilos por tramo, bidireccional, fuentes variables, IME   |    ✓    |
| **Listas** con viñetas y numeradas, sangría                                      |    ✗    |
| Versalitas, versalitas forzadas                                                  |    ✗    |
| **Corrector ortográfico** por idioma, comillas tipográficas                      |    ✗    |
| Hipervínculos en el texto                                                        |    ✗    |
| Fuentes compartidas por organización (subir fuentes propias)                     |    ✗    |

### Estructura y layout

| Función de Figma                                                                              | Oblicua |
| --------------------------------------------------------------------------------------------- | :-----: |
| Auto-layout (horizontal, vertical, grilla), constraints, reglas y guías                        |    ✓    |
| **Secciones** en el lienzo                                                                     |    ✗    |
| **Tablas** (filas, columnas, estilos de celda)                                                 |    ✗    |
| **Sugerir auto-layout**, "constraints automáticos", ordenar (*tidy up*), empaquetar            |    ✗    |
| **Breakpoints y multi-edición** (un cambio llega a la misma capa en cada breakpoint)           |    ✗    |
| Estado de página (en curso, para revisar, completa, archivada) y separadores de páginas        |    ✗    |

### Componentes y sistemas de diseño

| Función de Figma                                                                                       | Oblicua |
| ------------------------------------------------------------------------------------------------------ | :-----: |
| Componentes, instancias, variantes, propiedades, variables con modos, estilos                          |    ✓    |
| **Slots** (huecos dentro de un componente donde la instancia pone su contenido)                        |    ✗    |
| **Bibliotecas compartidas** con avisos de actualización                                                |  ✗ (H29) |
| Reparadores: reconectar instancias, arreglar overrides, quitar variables huérfanas                      |    ✗    |
| **Revisar diseños** (*linter*: contraste, uso de la biblioteca, chequeo para imprimir)                  |    ✗    |
| "Publicar la biblioteca para la IA"                                                                    |    ✗    |

### Selección y edición masiva

| Función de Figma                                                                         | Oblicua |
| ---------------------------------------------------------------------------------------- | :-----: |
| Selección, grupos, recorrer capas con el teclado                                         |    ✓    |
| **Seleccionar lo igual**: mismo relleno, trazo, fuente, efecto, instancia o variante     |    ✗    |
| Invertir selección, seleccionar capas ocultas, capas coincidentes                        |    ✗    |
| **Buscar y reemplazar** en el lienzo                                                     |    ✗    |
| **Copiar y pegar propiedades**, pegar para reemplazar, pegar sobre la selección          |    ✗    |
| Intercambiar capas, renombrar en lote                                                    |    ◐    |
| **Acciones rápidas** (buscar menús, comandos y plugins con el teclado)                   |    ✗    |

### Vista y precisión

| Función de Figma                                                                              | Oblicua |
| --------------------------------------------------------------------------------------------- | :-----: |
| Zoom, reglas, guías, grillas de layout                                                         |    ✓    |
| **Modo contornos** (incluye capas ocultas y límites)                                           |    ✗    |
| **Vista previa de píxeles**, grilla de píxeles, redondear a píxel                              |    ✗    |
| Unidades en cm y pulgadas, **marcas de impresión**                                             |    ✗    |
| Perfil de color del archivo **Display P3**                                                     |    ✗    |
| Anotaciones y medidas visibles en el diseño                                                    |    ◐    |
| Temas: claro, oscuro, del sistema, **contraste alto**                                          | ✗ (solo oscuro) |

### Prototipo y movimiento

| Función de Figma                                                                              | Oblicua |
| --------------------------------------------------------------------------------------------- | :-----: |
| Interacciones, transiciones, presentar                                                        |    ✓    |
| **Línea de tiempo con fotogramas clave**, estilos de animación, cuantizar a la grilla         |    ✗    |
| Audio sincronizado con la animación                                                           |    ✗    |
| **Exportar video**, copiar como **SVG animado**                                                |    ✗    |
| Vista previa en línea con marco de dispositivo                                                |    ◐    |

### Colaboración y versiones

| Función de Figma                                                                                   | Oblicua |
| -------------------------------------------------------------------------------------------------- | :-----: |
| Tiempo real, cursores, seguir a alguien, comentarios con hilos                                     |    ✓    |
| **Historial de versiones** con puntos guardados                                                    |    ✗    |
| **Ramas**: crear, revisar cambios, fusionar, actualizar desde la principal                         |    ✗    |
| Chat en el cursor, *spotlight*, emotes y sellos, **votaciones**, temporizador                      |    ✗    |
| Guardar copia parcial, mover una página a un archivo nuevo                                         |    ✗    |

### Desarrollo y código

| Función de Figma                                                                             | Oblicua |
| -------------------------------------------------------------------------------------------- | :-----: |
| Modo desarrollador, CSS con tokens, exportar a código                                         |    ✓    |
| Vincular componentes a código (Code Connect / `codeBindings`)                                 |    ✓    |
| **Listo para desarrollo** (estado por marco) y vista de foco con diferencias                  |    ✗    |
| Copiar como iOS, Android, CSS de todas las capas                                              |    ◐    |
| **Capas de código** (componentes reales que corren dentro del lienzo)                         |    ✗    |
| **Servidor MCP** de escritorio y remoto                                                       |  ✗ (planeado) |
| Conexión con GitHub, GitLab y Azure DevOps, y vista previa local con git (`make_local`)       |    ✗    |

### IA

| Función de Figma                                                                                      | Oblicua |
| ----------------------------------------------------------------------------------------------------- | :-----: |
| Generar imágenes                                                                                      | ✓ (OBLICUA AI) |
| Editar imagen con un pedido, **ampliar** imagen, **borrar o aislar** un objeto, quitar fondo, subir resolución | ◐ (quitar fondo, pendiente) |
| **Primer borrador** (pantallas desde un pedido) y "pedir cambios" sobre el diseño                     |    ✗    |
| **Renombrar capas** automáticamente                                                                   |    ✗    |
| Llenar con contenido realista, reescribir, acortar, traducir, ajustar el tono                         |    ✗    |
| Buscar diseños parecidos (con imagen o selección)                                                     |    ✗    |
| Agente en el lienzo, cola de mensajes, registro de decisiones del proyecto ("willow")                 |    ✗    |
| Plugins generativos y **rellenos con *shaders*** propios                                              |    ✗    |

### Otros productos dentro del mismo editor

Figma ya no es un editor de interfaces: es una suite. Cada producto es un tipo de archivo nuevo sobre el mismo motor.

| Producto (nombre interno)                 | Qué es                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------- |
| FigJam (`whiteboard`)                     | Pizarra: notas, conectores, formas de diagrama, sellos, votaciones, mapas mentales     |
| Slides                                    | Presentaciones con notas del presentador y temas                                      |
| Sites + CMS (`sites`, `dakota`)           | Sitios publicados con dominio, contraseña y colecciones de contenido                  |
| Make (`figmake`, `make_local`)            | De diseño a app con código, git, Supabase y servidor de desarrollo                     |
| Buzz (`buzz`, `cooper`)                   | Plantillas de marca para piezas de marketing, con campos bloqueados y revisiones      |
| Weave (`weave`)                           | Flujos de IA con modelos (un solo editor a la vez)                                    |
| Spec (`figspec`)                          | Documentos de especificación con bloques y archivos de Figma incrustados             |

### Escritorio, rendimiento y accesibilidad

| Función de Figma                                                                                    | Oblicua |
| --------------------------------------------------------------------------------------------------- | :-----: |
| Pestañas con grupos de color, pestaña dividida, reabrir lo cerrado, ventanas flotantes              | ◐ (pestañas del navegador) |
| Bandeja del sistema con notificaciones                                                              |    ✗    |
| HUD de rendimiento, indicador de memoria, registros para soporte                                    |    ◐    |
| Adaptar el contenido para lectores de pantalla, orden de foco del lienzo                            |    ◐    |
| Escala de la interfaz                                                                               |    ✗    |

## 3. Dónde Oblicua Canvas ya es mejor

1. **Trabajo sin conexión de verdad.** Loro fusiona después de días offline. El multijugador de Figma depende del servidor, y Weave ni siquiera deja editar a dos personas a la vez.
2. **Formato abierto y local.** `.ocanvas` tiene esquema JSON y SDK, y el archivo es tuyo. En Figma el archivo vive en su servidor, y "Guardar copia local" es un extra.
3. **Destinos de código que Figma no tiene:** Roblox (Luau), Unity UI Toolkit y Flutter, además de React y HTML.
4. **Plugins más seguros y simples:** QuickJS con presupuesto de tiempo y memoria, y cada turno del plugin es un solo paso del historial.
5. **Color moderno:** el selector ya trabaja en OKLCH.
6. **Liviano:** la carga inicial es de 384 KiB y Tauri en lugar de Electron. Figma descarga 16 MB de JavaScript y 55 MB de WebAssembly.
7. **Español primero**, con portugués de Brasil e inglés.

## 4. Dónde puede ser mejor: oportunidades

Estas son las ideas en las que Oblicua Canvas puede **superar** a Figma, no solo alcanzarlo.

1. **Un MCP que no necesita la ventana abierta.** El de Figma solo reenvía preguntas a la ventana con foco. El de Oblicua puede leer y escribir el documento Loro directamente (en el dispositivo o en una sala), sin interfaz, y cada pedido queda como un paso del historial que se sincroniza. Así un agente diseña aunque nadie tenga el editor abierto. Ya está planeado en el README: esta diferencia debería ser su argumento principal.
2. **Ramas y versiones gratis y offline.** Loro guarda la historia completa. Las ramas, la comparación visual de cambios y la fusión pueden ser una función base, no de un plan empresarial como en Figma.
3. **Diferencias legibles por git.** `.ocanvas.json` puede revisarse en un pull request. Con un visor de diferencias visual, diseño y código se revisan en el mismo lugar.
4. **IA con costo claro.** Figma tiene 227 textos de "paywall" de consumo y un sistema de créditos complejo. Oblicua ya muestra el costo antes de generar: conviene mantenerlo como principio para todas las funciones de IA.
5. **Revisión de diseños sin plan pago.** Contraste, tamaños táctiles y uso de variables, incluido y local: una ventaja clara para equipos chicos y para la educación.
6. **Interfaces de juegos.** Nadie más exporta a Roblox y Unity. Se puede profundizar con 9-slice, áreas seguras por dispositivo, hojas de sprites y vista previa con la resolución del juego.
7. **Rendimiento visible.** Figma esconde su HUD de rendimiento en menús de depuración. Oblicua ya mide fps y memoria en CI: mostrarlo en el editor genera confianza.

## 5. Prioridades sugeridas

Ordenadas por impacto en el uso diario y por lo que el núcleo ya tiene resuelto. Son una propuesta para discutir, no un plan cerrado.

**P1: lo que más se extraña al pasar desde Figma**

1. Acciones rápidas (paleta de comandos con búsqueda): un solo lugar para todos los comandos y plugins.
2. Seleccionar lo igual, buscar y reemplazar, copiar y pegar propiedades.
3. Historial de versiones con puntos guardados (sobre las versiones de Loro).
4. Secciones en el lienzo y estado por página.
5. Modo contornos y vista previa de píxeles.
6. Listas en el texto e hipervínculos.

**P2: funciones que distinguen a un editor profesional**

7. Slots en los componentes.
8. Ramas con revisión visual de cambios y fusión.
9. Listo para desarrollo, con comparación de cambios en el modo desarrollador.
10. Constructor de formas, grosor variable y texto sobre un camino.
11. Revisión de diseños (contraste y uso de variables).
12. El MCP de Oblicua Canvas, sin depender de la ventana (§4.1).

**P3: más adelante o como productos aparte**

13. Línea de tiempo de animación y exportación a video.
14. Modificadores de transformación (repeticiones) y rellenos de patrón.
15. Funciones de IA sobre el diseño: renombrar capas, contenido realista, primer borrador.
16. Breakpoints con multi-edición (si Oblicua va hacia sitios web).
17. Pizarra, presentaciones o sitios como tipos de archivo nuevos: decisión de producto, no de editor.

## 6. Lecciones de arquitectura

- **La cáscara de escritorio tiene que ser mínima.** Figma tiene una sola dependencia npm y todo lo pesado vive en la web y en módulos nativos. Esto confirma la elección de Tauri (ver el [spike](spike-tauri.md)).
- **Un agente de sistema aparte** para fuentes y otras tareas locales evita pedirle permisos al navegador. Sirve para la app de escritorio (H30).
- **WebGPU con respaldo en WebGL2,** decidido por separado para el visor y para el editor. CanvasKit no publica build WebGPU (arquitectura §render), así que esto confirma que los tiles y el render repartido en cuadros son el camino para escalar antes de pensar en WebGPU.
- **Herramientas de diagnóstico dentro del producto** (tiles sucios, mapa de calor, métricas de GPU) para depurar el rendimiento en la máquina de quien reporta el problema.
- **Reparadores en el menú:** Figma tiene más de 15 comandos "Reparar…" para documentos dañados. Conviene que el formato de Oblicua tenga desde ya una función `reparar` probada con fuzzing.

## 7. Próximos programas para analizar

Sugeridos por lo que pueden aportar a Oblicua Canvas:

- **Penpot:** el competidor abierto, con motor en Rust + Skia. Solo leer su documentación y su formato: el código es MPL-2.0 y no lo copiamos.
- **Framer:** sitios, componentes con código y animación.
- **Rive:** máquinas de estado y animación interactiva, útil para la línea de tiempo y para juegos.
- **Lunacy:** editor nativo de Windows que funciona offline.
- **Sketch:** el modelo clásico de bibliotecas y símbolos.
- **Canva:** plantillas de marca y edición para no diseñadores (lo que Figma busca con Buzz).
