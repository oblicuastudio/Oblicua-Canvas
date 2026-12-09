// Spike de H10 (docs/informes/spike-tauri.md): el editor web de Oblicua Canvas dentro de Tauri 2.
//
// Sin argumentos abre el editor. Con `--medir` abre la escena sintética de 10.000 nodos,
// corre los mismos recorridos de pan y zoom que `pnpm bench:fps`, escribe el resultado en
// `oblicua-canvas-medicion.json` y se cierra.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::time::Instant;
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// Recorridos de medición, inyectados en la página (lo mismo que apps/web/perf/fps.spec.ts).
const MEDIR: &str = include_str!("medir.js");

struct Inicio(Instant);

/// La página avisa cuándo el lienzo está listo (para medir el arranque).
#[tauri::command]
fn listo(inicio: tauri::State<Inicio>) -> u128 {
    inicio.0.elapsed().as_millis()
}

/// La página manda el resultado de la medición: queda en `oblicua-canvas-medicion.json` (en la
/// carpeta actual) y la app se cierra.
#[tauri::command]
fn reportar(app: tauri::AppHandle, json: String) {
    let _ = std::fs::write("oblicua-canvas-medicion.json", &json);
    println!("{json}");
    app.exit(0);
}

fn main() {
    let inicio = Instant::now();
    let medir = std::env::args().any(|arg| arg == "--medir");
    tauri::Builder::default()
        .manage(Inicio(inicio))
        .invoke_handler(tauri::generate_handler![listo, reportar])
        .setup(move |app| {
            let url = if medir {
                "index.html?escena=sintetica&nodos=10000"
            } else {
                "index.html"
            };
            let mut ventana = WebviewWindowBuilder::new(app, "main", WebviewUrl::App(url.into()))
                .title("Oblicua Canvas")
                .inner_size(1280.0, 800.0);
            if medir {
                ventana = ventana.initialization_script(MEDIR);
            }
            ventana.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar Oblicua Canvas");
}
