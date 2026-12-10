# ADR 0047: Licencia: código privado y uso personal gratis

- **Estado:** Aceptada
- **Fecha:** 2026-12-09
- **Referencia:** [arquitectura](../arquitectura.md), §10 (decisiones abiertas 1 y 2); [investigación de Figma](../informes/investigacion-figma.md)

## Contexto

La licencia de Oblicua Canvas estaba abierta desde H0. La arquitectura recomendaba MIT para el formato y el SDK, y MPL-2.0 para el editor y el servidor, con el repositorio público.

El 2026-12-09 el equipo definió el objetivo: un editor que funcione y sea mejor que Figma, **gratis para uso personal por ahora**, sin descartar cobrar en el futuro.

## Opciones

| Opción                                          | A favor                                                                              | En contra                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| **Código privado + términos de uso** (elegida)  | Deja todas las opciones abiertas: plan pago, licencias comerciales, publicar después | Sin comunidad que contribuya código; el CI corre en el plan privado de GitHub |
| Código visible con PolyForm Noncommercial 1.0.0 | Transparencia; gratis para uso no comercial                                          | Publicar es irreversible; hay que vigilar el uso comercial sin licencia       |
| Código abierto (MPL-2.0) y cobrar por servicios | Comunidad y adopción                                                                 | Cualquiera puede ofrecer el editor gratis, también con fines comerciales      |

## Decisión

1. **El código es privado.** El repositorio sigue privado y el archivo [`LICENSE`](../../LICENSE) dice "todos los derechos reservados". Los paquetes no se publican en npm.
2. **La app es gratis para uso personal y no comercial**, según unos [términos de uso](../legal/terminos-de-uso.md). El uso comercial (empresas, trabajo por encargo, reventa) queda **sin definir**: los términos dicen que se acordará más adelante y que, mientras tanto, se pide por contacto.
3. **El formato `.ocanvas` sigue documentado** en `docs/formato` y se lee como JSON. Publicar la especificación con una licencia abierta, para que otros programas lo adopten, es una decisión aparte para cuando se publique la app.
4. **Las dependencias no cambian:** la política de licencias permisivas (arquitectura §7) sigue igual, porque es compatible con software privado.

## Consecuencias

- La decisión abierta 1 (licencia) queda resuelta; la 2 (repositorio público) también: privado.
- Los términos de uso son un **borrador**. Antes de publicar la app tienen que revisarlos quienes conozcan la ley de cada país donde se ofrezca, con datos legales reales (titular, domicilio, contacto) que hoy faltan.
- Contribuciones externas: no se aceptan por ahora. Si el código se abre más adelante, se decide con otro ADR.
