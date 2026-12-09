# ADR 0037: Presencia: cursores, selección ajena y seguir a alguien

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Referencia:** [docs/arquitectura.md](../arquitectura.md), §4.11 y §9 (H20); sigue al ADR 0036

## Contexto

Con H19, varias personas editan el mismo documento, pero no se ven entre sí. H20 suma lo que en Figma se llama _multiplayer_:

- quién está en el documento;
- dónde tiene el puntero cada persona y qué eligió;
- seguir a alguien: ver lo mismo que esa persona.

La presencia ya viajaba por la sala efímera (`%EPH`) del servidor, con el `EphemeralStore` de Loro: sin historial y con vencimiento. Faltaba decidir:

- qué se manda y cada cuánto;
- cómo se identifica cada persona sin cuentas;
- qué pasa con quien solo puede ver;
- qué pasa con quien se va sin avisar;
- cómo se sigue a alguien y cuándo se deja de seguir.

## Decisión

**Estado de cada pestaña** (`Presence` en `@oblicua-canvas/sync`):

- Cada pestaña es una clave `oblicua-canvas:<id>` del `EphemeralStore` de la sala.
- Manda: nombre, color, página, puntero (en coordenadas de esa página, o `null` fuera del lienzo), selección y la parte de la página que tiene a la vista.
- **Los envíos se agrupan:** como mucho uno cada 40 ms, siempre con el último estado. Limita el tráfico del puntero y evita un problema del `EphemeralStore`: dos estados de la misma clave en el mismo milisegundo se resuelven del otro lado quedándose con el primero.
- **Se renueva cada 4 s** para no vencer. El servidor olvida a los 10 s y cada cliente a los 15 s.
- **Lo ajeno se valida:** cualquiera en la sala puede escribir en la presencia, así que se descartan los valores que no tienen forma y se recortan el nombre (64 caracteres) y la selección (500 nodos). Las claves que no empiezan con `oblicua-canvas:` se ignoran.
- Un color por clave, de una paleta de 10 que se distingue sobre el lienzo claro y el oscuro. El texto encima (nombres, avatares) es blanco o casi negro, el que contraste más (4,5 o más en toda la paleta).

**Identidad sin cuentas:**

- Cada persona elige su nombre desde su avatar ("Cómo te ven los demás") y se recuerda en el dispositivo.
- La primera vez es un animal de la región (Carpincho, Yaguareté, Hornero…), como los "animales anónimos" de Google Docs.
- Cuando haya cuentas, el nombre va a salir de la cuenta.

**Servidor:**

- **Quien solo ve también manda su presencia:** su cursor se ve, como en Figma. El documento sigue exigiendo permiso de edición.
- **Quien se va desaparece enseguida:** la sala efímera recuerda qué claves mandó cada miembro y, cuando se desconecta (cierra la pestaña, se corta la red o deja la sala), las borra y avisa al resto. Es lo mismo que hace el _awareness_ de Yjs. Sin esto, alguien que cierra la pestaña seguiría visible hasta que venza su estado.

**Interfaz (como en Figma):**

- **Avatares** en la barra superior: uno por persona, en su color, hasta 5 y después "+N". El propio va al final y abre el cambio de nombre.
- **Cursores** sobre el lienzo, con el nombre en una etiqueta del color de la persona.
- **Selección ajena:** el contorno de lo que eligió cada persona, en su color. Gira con el nodo.
- Solo se ve a quien está en la misma página.
- Es interfaz, no documento: va en el DOM encima del lienzo, sin recibir el puntero, y se acomoda con la cámara.
- **Seguir a alguien:** un clic en su avatar.
  - La vista pasa a su página y muestra exactamente la parte que esa persona tiene a la vista, sin margen ni tope de zoom (`CanvasController.showArea`).
  - Un borde de su color y "Siguiendo a …" marcan el modo, con un botón para dejar de seguir.
  - Se deja de seguir moviendo la vista propia (rueda, zoom, teclado, cambiar de página), con otro clic en el avatar o cuando esa persona se va.

**Pruebas:**

- Unitarias: presencia entre dos pestañas, agrupado, renovación, validación, contraste de la paleta, y el servidor que borra a quien se desconecta y deja mandar presencia a quien solo ve.
- E2E en los tres motores: avatar, puntero, selección, salir del lienzo e irse; seguir la vista y la página hasta mover la propia; axe del diálogo Compartir y de los avatares.

## Consecuencias

- Colaborar se parece a Figma: se ve quién está, dónde y qué hace.
- Una pestaña es una persona: quien abre el documento en dos pestañas aparece dos veces. Con cuentas se pueden agrupar por persona.
- Cualquiera en la sala puede pisar la clave de otra persona (no hay firma por clave). Lo que pise se corrige en 4 s, con la siguiente renovación. Cuando haya cuentas, el servidor puede atar cada clave a su sesión.
- Quien sigue a alguien con otra proporción de pantalla ve un poco más de los costados (se muestra entera la vista ajena).

## Alternativas descartadas

- **Presencia dentro del documento Loro:** guardaría historial de cada movimiento del puntero.
- **Dibujar los cursores con CanvasKit:** obliga a redibujar el lienzo con cada movimiento ajeno. El DOM encima es más barato y ya tiene texto y accesibilidad.
- **Borrar la presencia solo desde el cliente** (`pagehide`): no cubre cortes de red ni cierres forzados.
- **Que quien solo ve sea invisible:** Figma los muestra, y ver a quién está mirando es parte de colaborar.
