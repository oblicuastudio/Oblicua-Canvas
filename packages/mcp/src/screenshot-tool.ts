/** Ver el diseño (M4, ADR 0085): una imagen de una capa o de una página. */
import { z } from 'zod';
import { DocumentIndex } from './describe';
import { defineTool, type McpTool, McpToolError } from './tool';

export const getScreenshot = defineTool({
  name: 'get_screenshot',
  title: 'Ver una captura',
  description:
    'Una imagen PNG de una capa o de una página entera, dibujada por el mismo editor. Usala para revisar cómo quedó lo que hiciste: textos que no entran, cosas encimadas, colores que no se leen. Tarda unos segundos y hay un tope por día: pedí el marco que estás trabajando, después de terminar un grupo de cambios.',
  input: z.object({ nodeId: z.string().describe('Id de la capa o de la página.') }),
  readOnly: true,
  async run({ nodeId }, context) {
    if (!context.screenshot) throw new McpToolError('Este servidor no hace capturas.');
    // Un id equivocado no gasta una captura.
    const index = new DocumentIndex(await context.file());
    const name = index.get(nodeId)?.node.name ?? index.page(nodeId)?.name;
    if (name === undefined) {
      throw new McpToolError(`No hay ninguna capa ni página con id ${nodeId}.`);
    }
    return {
      text: `Captura de «${name}» (${nodeId}).`,
      images: [await context.screenshot(nodeId)],
    };
  },
});

export const SCREENSHOT_TOOLS: readonly McpTool[] = [getScreenshot];
