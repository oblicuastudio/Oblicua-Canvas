# Registro de decisiones (ADR)

| N.º  | Decisión                                                                                                                | Estado                                                    |
| ---- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 0001 | [Registrar las decisiones de arquitectura en ADRs](0001-registrar-decisiones.md)                                        | Aceptada                                                  |
| 0002 | [TypeScript estricto; Rust solo cuando un benchmark lo pida](0002-typescript-y-rust-bajo-demanda.md)                    | Aceptada                                                  |
| 0003 | [Monorepo con pnpm, TypeScript 7, Biome, Vitest y Playwright](0003-monorepo-y-herramientas.md)                          | Aceptada                                                  |
| 0004 | [Modelo en `core` con comandos, transacciones y parches](0004-modelo-comandos-y-parches.md)                             | Aceptada                                                  |
| 0005 | [Loro como CRDT, detrás del puerto `DocBackend`](0005-loro-como-crdt.md)                                                | Aceptada                                                  |
| 0006 | [Formato `.ocanvas`: ZIP con JSON documentado](0006-formato-oblicua.md)                                                 | Aceptada                                                  |
| 0007 | [CanvasKit sobre WebGL2; WebGPU como investigación](0007-canvaskit-webgl2.md)                                           | Aceptada                                                  |
| 0008 | [Taffy para el auto-layout](0008-taffy-auto-layout.md)                                                                  | Aceptada                                                  |
| 0009 | [Redes vectoriales en el formato; booleanas con PathOps](0009-redes-vectoriales.md)                                     | Aceptada                                                  |
| 0010 | [Plugins en QuickJS-WASM con UI en iframe aislado](0010-plugins-quickjs.md)                                             | Propuesta (se confirma con un spike al iniciar la Fase 4) |
| 0011 | [Local-first: IndexedDB, File System Access y Loro Protocol](0011-local-first.md)                                       | Aceptada                                                  |
| 0012 | [Tauri 2 para escritorio, validado con un spike](0012-tauri-escritorio.md)                                              | Aceptada                                                  |
| 0013 | [Interfaz: React, React Aria, Lingui y sistema de diseño propio](0013-interfaz-web.md)                                  | Aceptada                                                  |
| 0014 | [Política de licencias verificada en CI](0014-politica-de-licencias.md)                                                 | Aceptada                                                  |
| 0015 | [Presupuesto de carga inicial del editor web](0015-presupuesto-de-carga.md)                                             | Aceptada                                                  |
| 0016 | [Límites entre paquetes verificados en CI](0016-limites-entre-paquetes.md)                                              | Aceptada                                                  |
| 0017 | [Detalles del modelo: parches, gestos y deshacer colaborativo](0017-modelo-parches-gestos-y-deshacer.md)                | Aceptada                                                  |
| 0018 | [Implementación del formato con Zod](0018-implementacion-del-formato.md)                                                | Aceptada                                                  |
| 0019 | [Sincronización con Loro: reconciliación, ids repetidos, guardado y pestañas](0019-sincronizacion-con-loro.md)          | Aceptada                                                  |
| 0020 | [Render del lienzo: escena neutral, descarte, navegación y snapshots](0020-render-del-lienzo.md)                        | Aceptada                                                  |
| 0021 | [Selección y transformación: herramientas, hit-testing, portapapeles y atajos](0021-seleccion-y-transformacion.md)      | Aceptada                                                  |
| 0022 | [Paneles, color, alinear y guías](0022-paneles-color-y-guias.md)                                                        | Aceptada                                                  |
| 0023 | [Texto I: render, fuentes y tamaño automático](0023-texto-render-y-fuentes.md)                                          | Aceptada                                                  |
| 0024 | [Texto II: edición en el lienzo y estilos por tramo](0024-edicion-de-texto.md)                                          | Aceptada                                                  |
| 0025 | [Vectores: pluma, edición de puntos, aplanar y pegar SVG](0025-vectores-y-pluma.md)                                     | Aceptada                                                  |
| 0026 | [Archivos `.ocanvas` y exportación PNG y SVG](0026-archivos-y-exportacion.md)                                           | Aceptada                                                  |
| 0027 | [Cierre de la Fase 1: rendimiento, auditorías, formato estable y spike de escritorio](0027-cierre-de-la-fase-1.md)      | Aceptada                                                  |
| 0028 | [Imágenes, assets y efectos (formato 1.1)](0028-imagenes-y-efectos.md)                                                  | Aceptada                                                  |
| 0029 | [Máscaras, operaciones booleanas vivas y redes vectoriales completas (formato 1.2)](0029-mascaras-booleanas-y-redes.md) | Aceptada                                                  |
| 0030 | [Componentes e instancias (formato 1.3)](0030-componentes-e-instancias.md)                                              | Aceptada                                                  |
| 0031 | [Variantes y propiedades de componente (formato 1.4)](0031-variantes-y-propiedades.md)                                  | Aceptada                                                  |
| 0032 | [Variables y estilos locales (formato 1.5)](0032-variables-y-estilos.md)                                                | Aceptada                                                  |
| 0033 | [Auto-layout con Taffy y constraints (formato 1.6)](0033-auto-layout-y-constraints.md)                                  | Aceptada                                                  |
| 0034 | [Grilla y exportación PDF (formato 1.7)](0034-grilla-y-pdf.md)                                                          | Aceptada                                                  |
| 0035 | [Cierre de la Fase 2 (Oblicua Canvas 0.2.0)](0035-cierre-de-la-fase-2.md)                                               | Aceptada                                                  |
| 0036 | [Servidor de sync y compartir con enlaces](0036-servidor-de-sync-y-compartir.md)                                        | Aceptada                                                  |
| 0037 | [Presencia: cursores, selección ajena y seguir a alguien](0037-presencia.md)                                            | Aceptada                                                  |
| 0038 | [Comentarios anclados, con hilos (formato 1.8)](0038-comentarios.md)                                                    | Aceptada                                                  |
| 0039 | [Modo desarrollador: inspección, medidas, CSS y tokens, assets](0039-modo-desarrollador.md)                             | Aceptada                                                  |
| 0040 | [Representación intermedia y exportación a React y HTML + CSS (formato 1.9)](0040-codigo-react-y-html.md)               | Aceptada                                                  |
| 0041 | [Exportación a Roblox (Luau), Unity UI Toolkit y Flutter](0041-roblox-unity-flutter.md)                                 | Aceptada                                                  |
| 0042 | [Prototipado: interacciones, transiciones y vista previa (formato 1.10)](0042-prototipado.md)                           | Aceptada                                                  |
| 0043 | [Runtime de plugins y API v1](0043-plugins.md)                                                                          | Aceptada                                                  |
| 0045 | [Integración con OBLICUA AI](0045-oblicua-ai.md)                                                                        | Aceptada                                                  |
| 0046 | [Variables, estilos y propiedades de componente como mapas por id en Loro](0046-variables-y-estilos-por-id.md)          | Aceptada                                                  |
| 0047 | [Licencia: código privado y uso personal gratis](0047-licencia-uso-personal-gratis.md)                                  | Aceptada                                                  |
| 0048 | [Acciones rápidas (paleta de comandos)](0048-acciones-rapidas.md)                                                       | Aceptada                                                  |
| 0049 | [Seleccionar lo igual, invertir la selección y copiar y pegar propiedades](0049-seleccionar-lo-igual-y-propiedades.md)  | Aceptada                                                  |
| 0050 | [Menú contextual (clic derecho)](0050-menu-contextual.md)                                                               | Aceptada                                                  |
| 0051 | [Modo contornos, vista previa de píxeles y grilla de píxeles](0051-contornos-y-pixeles.md)                              | Aceptada                                                  |
| 0052 | [Buscar y reemplazar](0052-buscar-y-reemplazar.md)                                                                      | Aceptada                                                  |
| 0053 | [Importar páginas web](0053-importar-paginas-web.md)                                                                    | Aceptada                                                  |
| 0054 | [Publicación en Cloudflare](0054-publicacion-en-cloudflare.md)                                                          | Aceptada                                                  |
| 0055 | [Cuentas y documentos en la nube](0055-cuentas-y-documentos-en-la-nube.md)                                              | Aceptada; identidad reemplazada por 0057                  |
| 0056 | [Importar páginas web en lo publicado](0056-importar-paginas-web-en-la-nube.md)                                         | Aceptada                                                  |
| 0057 | [Cuentas propias de Oblicua Canvas](0057-cuentas-propias.md)                                                            | Aceptada                                                  |
| 0058 | [Organizar los archivos del Inicio](0058-organizar-el-inicio.md)                                                        | Aceptada                                                  |
| 0059 | [Historial de versiones con puntos guardados](0059-historial-de-versiones.md)                                           | Aceptada                                                  |
| 0060 | [Secciones y estado de página](0060-secciones-y-estado-de-pagina.md)                                                    | Aceptada                                                  |
| 0061 | [Hipervínculos en el texto](0061-hipervinculos-en-el-texto.md)                                                          | Aceptada                                                  |
| 0062 | [Barra flotante y modos del editor](0062-barra-flotante-y-modos.md)                                                     | Aceptada                                                  |
| 0063 | [Notas adhesivas](0063-notas-adhesivas.md)                                                                              | Aceptada                                                  |
| 0064 | [Formas con texto](0064-formas-con-texto.md)                                                                            | Aceptada                                                  |
| 0065 | [Conectores](0065-conectores.md)                                                                                        | Aceptada                                                  |
| 0066 | [Lapicera, resaltador, sellos y reacciones](0066-lapicera-sellos-y-reacciones.md)                                       | Aceptada                                                  |
| 0067 | [Plantillas de pizarra](0067-plantillas-de-pizarra.md)                                                                  | Aceptada                                                  |
| 0068 | [Temporizador, votación y spotlight](0068-temporizador-votacion-y-spotlight.md)                                         | Aceptada                                                  |
| 0069 | [Listas en el texto](0069-listas-en-el-texto.md)                                                                        | Aceptada                                                  |
| 0070 | [Arreglos de la interfaz y sellos pegados](0070-arreglos-de-la-interfaz-y-sellos-pegados.md)                            | Aceptada                                                  |
| 0071 | [El MCP de Oblicua Canvas, en el servidor (M1)](0071-mcp-en-el-servidor.md)                                             | Aceptada                                                  |
| 0072 | [El MCP edita (M2)](0072-mcp-edicion.md)                                                                                | Aceptada                                                  |
| 0073 | [El MCP en la Pizarra, los comentarios y el código (M3)](0073-mcp-pizarra-comentarios-codigo.md)                        | Aceptada                                                  |
| 0074 | [La Pizarra es un espacio aparte del archivo](0074-pizarra-espacio-aparte.md)                                           | Aceptada                                                  |
| 0075 | [Estructura nueva del editor (modos arriba, herramientas abajo)](0075-estructura-nueva-del-editor.md)                   | Aceptada                                                  |
| 0076 | [Panel de Recursos](0076-panel-de-recursos.md)                                                                          | Aceptada                                                  |
| 0077 | [Imágenes livianas en memoria y zoom simple](0077-imagenes-livianas-y-zoom-simple.md)                                   | Aceptada                                                  |
| 0078 | [Zoom que se despliega y arrastre en todos los campos numéricos](0078-zoom-desplegable-y-arrastre-en-campos.md)         | Aceptada                                                  |
| 0079 | [Inicio nuevo](0079-inicio-nuevo.md)                                                                                    | Aceptada                                                  |
| 0080 | [El nombre del archivo se edita con un clic](0080-nombre-del-archivo-editable.md)                                       | Aceptada                                                  |
| 0081 | [Iconify en Recursos y mejor lectura de SVG](0081-iconify-en-recursos.md)                                               | Aceptada                                                  |
| 0082 | [IA gratis con topes](0082-ia-gratis-con-topes.md)                                                                      | Aceptada                                                  |
| 0083 | [Encuadre al abrir y recuperarse de fallas](0083-encuadre-y-recuperacion.md)                                            | Aceptada                                                  |
| 0084 | [Arrastrar recursos al lienzo](0084-arrastrar-recursos.md)                                                              | Aceptada                                                  |
| 0085 | [Capturas para los agentes (MCP M4)](0085-capturas-para-agentes.md)                                                     | Aceptada                                                  |
| 0086 | [Avisos de comentarios (la campanita)](0086-avisos-de-comentarios.md)                                                   | Aceptada                                                  |
| 0087 | [Plugins incluidos para todos](0087-plugins-incluidos.md)                                                               | Aceptada                                                  |
| 0088 | [Nombrar capas con la IA y proyectos fijados](0088-nombrar-capas-y-proyectos-fijados.md)                                | Aceptada                                                  |
| 0089 | [Escribir y mover sin trabas](0089-paneles-sin-trabas.md)                                                               | Aceptada                                                  |
| 0090 | [Auto-layout, grilla y alineamientos como en Figma](0090-auto-layout-como-figma.md)                                     | Aceptada                                                  |
| 0091 | [Espacios del auto-layout sobre el lienzo](0091-espacios-en-el-lienzo.md)                                               | Aceptada                                                  |
| 0092 | [Guías de los marcos (formato 1.13)](0092-guias-de-los-marcos.md)                                                       | Aceptada                                                  |

Para una decisión nueva, copiá el formato de cualquier ADR y usá el número siguiente.
