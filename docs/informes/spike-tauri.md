# Informe: spike de Tauri en Windows (H10)

- **Fecha:** 2026-12-07
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §8 (riesgo 12) y §9 (H10); ADR 0012
- **Alcance decidido por el equipo:** solo Windows. macOS y Linux quedan pendientes hasta que haya máquinas o CI con esos sistemas.

## Qué se probó

El editor web de Oblicua Canvas, sin cambios, empaquetado como app de escritorio con **Tauri 2** (Rust 1.100.1 y WebView2) en la máquina de referencia:

- Ryzen 7 5700G, Radeon integrada y 16 GB;
- Windows 11, compilación 26300;
- WebView2 basado en Chromium 158.

El proyecto está en [`spikes/tauri/`](../../spikes/tauri/), fuera del workspace de pnpm, así no toca los controles del monorepo. Toma el build de `apps/web/dist` y lo empaqueta dentro del ejecutable.

- Sin argumentos, abre el editor normal.
- Con `--medir`, abre la escena sintética de 10.000 nodos y corre los mismos recorridos de pan y zoom que `pnpm bench:fps`. Después escribe `oblicua-canvas-medicion.json` y se cierra.

Para reproducirlo:

```powershell
pnpm build
cd spikes/tauri/src-tauri; cargo build --release; .\target\release\oblicua-canvas-escritorio.exe --medir
```

## Resultados

| Medición                                              | Tauri (WebView2)           | Chromium (`pnpm bench:fps`) |
| ----------------------------------------------------- | -------------------------- | --------------------------- |
| Pan con todo a la vista (~6.300 nodos)                | 59,8 fps · CPU p95 10 ms   | 59,8 fps · CPU p95 14,4 ms  |
| Zoom con todo a la vista                              | 59,8 fps · CPU p95 12,8 ms | 59,8 fps · CPU p95 18,1 ms  |
| Pan al 100 %                                          | 59,8 fps · CPU p95 3 ms    | 59,8 fps · CPU p95 3,8 ms   |
| Lienzo listo desde que arranca el proceso             | 1,6 s                      | —                           |
| Heap de WASM de CanvasKit                             | 128 MiB                    | 128 MiB                     |
| Memoria del proceso y sus procesos de WebView2 (pico) | 554 MiB                    | —                           |
| Ejecutable, con el editor adentro                     | 6,6 MB                     | —                           |

Otras comprobaciones:

- El backend es WebGL2 sobre Direct3D 11 (ANGLE): la misma GPU y el mismo camino que en Chrome.
- El arranque normal abre el editor, y WebView2 crea su propia base IndexedDB (`%LOCALAPPDATA%\com.oblicuacore.ocanvas`): el guardado local funciona igual que en el navegador.

## Conclusiones

- **En Windows, Tauri anda tan bien o mejor que Chrome.** Da los mismos 60 fps, con menos tiempo de CPU por cuadro, y un ejecutable de 6,6 MB. El riesgo 12 (rendimiento de WebView) queda descartado en Windows.
- **La memoria total (554 MiB)** suma todos los procesos de WebView2 (navegador, GPU y renderer), con sus páginas compartidas. No se compara con el presupuesto de 500 MB de §5, que mide lo que ocupa el documento (JS y WASM: 161 MiB, ver ADR 0027). Conviene medir lo mismo en Chrome con su administrador de tareas, cuando se decida la app de escritorio (H30).
- **Pendiente:**
  - **macOS (WKWebView)** es el caso más incierto, por WebGL2 sobre Metal.
  - **Linux (WebKitGTK)** es el riesgo señalado en §8: su WebGL suele ser más lento.
  - Las dos plataformas hacen falta antes de decidir el plan B (Electron o CEF).

## Lo que no se hizo (a propósito)

- Firmar el ejecutable y armar un instalador: `bundle.active` está en `false`.
- Usar las APIs de escritorio (archivos del sistema, fuentes del sistema, menú nativo): es H30.
- Sumar el spike al CI.
