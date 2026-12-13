# ADR 0068: Temporizador, votación y spotlight

- **Estado:** Aceptada
- **Fecha:** 2026-12-13

## Contexto

Hito W7, el último del [plan de la Pizarra](../informes/plan-pizarra.md): las herramientas para facilitar una sesión en vivo, como las de FigJam.

## Decisión

**Nada de esto se guarda en el documento.** Viaja por la **presencia** (la sala efímera de H20), que suma cuatro campos validados: `timer`, `voting`, `votes` y `spotlight`. Sin compartir, el temporizador y la votación funcionan para quien los usa.

**Manda lo más reciente.** Temporizador y votación llevan `startedAt`; entre lo propio y lo de los demás vale el de `startedAt` mayor. Así cualquiera puede empezar, sumar un minuto, detener o terminar, sin un dueño ni un servidor que arbitre. El fin del temporizador es una hora absoluta (`endsAt`): una diferencia de reloj entre equipos de pocos segundos se tolera.

**Temporizador:** 1, 3, 5 o 10 minutos, +1 minuto y detener. Cuenta abajo al centro del lienzo; al terminar suena un aviso corto de dos notas (Web Audio, sin archivos) y se lee "¡Tiempo!" unos segundos.

**Votación:**

- Quien la abre elige los votos por persona (1, 3, 5 o 10).
- Mientras está abierta, **un clic en una nota o forma es un voto** (se puede votar varias veces lo mismo) y **Alt+clic saca uno**. El doble clic no entra a escribir.
- Cada uno ve solo sus votos mientras se vota, para no influir. Al terminar se ven los de todos y un panel con las más votadas.
- **Poner en la pizarra** deja un círculo violeta con la cantidad en la esquina de arriba a la izquierda de cada objeto votado (la otra esquina es la de los sellos), marcado en `pluginData` (`votos`). Es un solo paso del historial.

**Spotlight (presentar):** "Que todos me sigan" marca `spotlight` en la presencia; los demás empiezan a seguir a quien presenta (el seguimiento de H20) y ven quién presenta y cómo dejar de seguirlo. Mover la vista a mano corta el seguimiento, como siempre. Necesita el archivo compartido.

**En el editor:** un botón **Herramientas de la sesión** arriba a la derecha, solo en el modo Pizarra, abre un panel con todo a la vista (sin desplegables). Los avisos (temporizador, votación, quién presenta, resultados) van abajo al centro del lienzo.

**Barra de arriba en pantallas angostas:** la columna de la derecha ya no se achica por debajo de lo que ocupa; si falta lugar, la barra flotante del centro se corre en vez de tapar los botones.

## Consecuencias

- Si quien abrió la votación (o todos) se va, la votación se pierde; por eso existe "Poner en la pizarra".
- Los votos de alguien que se va antes de terminar no cuentan en los resultados.
- Con esto termina el plan de la Pizarra (W1–W7). Quedan para después: tablas, mapas mentales automáticos y agrupar o resumir notas con IA.
