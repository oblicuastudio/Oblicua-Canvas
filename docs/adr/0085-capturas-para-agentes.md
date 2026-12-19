# ADR 0085: Capturas para los agentes (MCP M4)

- **Estado:** Aceptada
- **Fecha:** 2026-12-19

## Contexto

Con el MCP (ADR 0071 a 0073) un agente lee y edita, pero no ve cómo queda: no nota un texto que no entra o dos cosas encimadas. Quedaban dos caminos: abrir el editor en el navegador de Cloudflare, o llevar el motor del lienzo al servidor.

## Decisión

- **El navegador de Cloudflare** (Browser Run, que ya importaba páginas web). Abre el editor publicado, así la captura es igual a lo que se ve, con sus fuentes e imágenes, y no hay un segundo motor que mantener.
- **Herramienta `get_screenshot`**: un PNG de una capa o de una página, al doble de tamaño y con un lado máximo de 1.568 px. Aparece también con un enlace de "Puede ver".
- **Cómo:** el servidor firma un enlace de solo ver que dura 3 minutos y abre `?captura`. El editor espera a que dos capturas seguidas sean iguales (las imágenes y las fuentes ya llegaron) y devuelve la imagen. Ese navegador no aparece como una persona en la sala.
- **Topes por día:** 15 capturas por archivo y 40 en total, con los mismos contadores que la IA gratis (ADR 0082). El navegador gratis de Cloudflare da 10 minutos por día, compartidos con importar páginas web. Un id equivocado no gasta.
- **En Node**, con `OBLICUA_EDITOR_URL` y el Chromium de Playwright. Así se prueba de punta a punta.

## Consecuencias

- El agente puede diseñar, mirar y corregir. Las instrucciones del servidor se lo piden.
- `export_svg`, que estaba en el plan, queda afuera: con la imagen y `export_code` alcanza por ahora.
- El servidor tiene que publicarse junto con el editor: uno viejo no tiene `?captura` y la herramienta contesta que no pudo abrir el archivo.
