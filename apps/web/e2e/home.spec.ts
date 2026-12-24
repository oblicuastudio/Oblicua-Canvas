import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('inicio', () => {
  test('arranca en el Inicio, con crear, recientes y comunidad', async ({ page, browserName }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Inicio — Oblicua Canvas');
    await expect(
      page.getByRole('heading', { name: '¿Qué quieres crear hoy?', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recientes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Plantillas destacadas' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Usar la plantilla/ })).toHaveCount(4);
    // Explorar comunidad muestra todas.
    await page.getByRole('button', { name: 'Explorar comunidad' }).click();
    await expect(page.getByRole('button', { name: /Usar la plantilla/ })).toHaveCount(12);
    if (browserName === 'chromium') {
      const results = await new AxeBuilder({ page }).analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(serious.map((v) => v.id)).toEqual([]);
    }
  });

  test('un diseño con tamaño abre el editor con ese marco, y el logo vuelve al Inicio', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'App móvil', exact: true }).click();
    await expect(page.getByRole('row', { name: 'iPhone 17 Pro' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
    await page.getByRole('button', { name: 'Oblicua Canvas' }).click();
    const recientes = page.getByRole('list', { name: 'Archivos recientes' });
    await expect(recientes.getByRole('button', { name: 'Abrir Sin título' }).first()).toBeVisible();
    // La miniatura se guarda al volver.
    await expect(recientes.locator('img').first()).toBeVisible();
  });

  test('volver al Inicio antes de que cargue el lienzo no deja la tarjeta sin miniatura', async ({
    page,
  }) => {
    // Una compu lenta: el motor del lienzo tarda en llegar.
    await page.route(/canvaskit.*\.wasm/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'App móvil', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Guardado en este dispositivo');
    await expect(page.locator('[data-ready]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Oblicua Canvas' }).click();
    const recientes = page.getByRole('list', { name: 'Archivos recientes' });
    // Volver no espera al motor.
    await expect(recientes.getByRole('button', { name: 'Abrir Sin título' }).first()).toBeVisible({
      timeout: 1500,
    });
    // La miniatura llega sola cuando el motor termina de cargar.
    await expect(recientes.locator('img').first()).toBeVisible({ timeout: 15_000 });
  });

  test('escribir una idea abre un documento con su nombre y el tamaño que corresponde', async ({
    page,
  }) => {
    await page.goto('/');
    const idea = page.getByRole('searchbox', { name: 'Buscar archivos' });
    await idea.fill('una presentación para inversores');
    await expect(page.getByRole('button', { name: /Diapositiva 16:9 1920 × 1080/ })).toBeVisible();
    await idea.press('Enter');
    await expect(page).toHaveTitle('Una presentación para inversores — Oblicua Canvas');
    await expect(page.getByRole('row', { name: 'Diapositiva 16:9' })).toBeVisible();
  });

  test('una plantilla de la comunidad abre una copia editable', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Usar la plantilla Presentación' }).click();
    await expect(page).toHaveTitle('Presentación — Oblicua Canvas');
    await expect(page.getByRole('row', { name: 'Portada' })).toBeVisible();
    await expect(page.getByRole('row', { name: 'Agenda' })).toBeVisible();
  });

  test('buscar filtra los recientes; borrar pasa por la papelera', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Usar la plantilla Redes sociales' }).click();
    await expect(page.getByRole('row', { name: 'Historia' })).toBeVisible();
    await page.getByRole('button', { name: 'Oblicua Canvas' }).click();
    const recientes = page.getByRole('list', { name: 'Archivos recientes' });
    await expect(recientes.getByRole('button', { name: 'Abrir Redes sociales' })).toBeVisible();

    await page.getByRole('searchbox', { name: 'Buscar archivos' }).fill('zzz');
    await expect(page.getByText('No hay archivos con ese nombre.')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Buscar archivos' }).fill('redes');
    await expect(recientes.getByRole('listitem')).toHaveCount(1);

    await page.getByRole('button', { name: 'Más opciones para Redes sociales' }).click();
    await page.getByRole('menuitem', { name: 'Mover a la papelera' }).click();
    await expect(page.getByText('No hay archivos con ese nombre.')).toBeVisible();

    await page.getByRole('button', { name: 'Papelera' }).click();
    const papelera = page.getByRole('list', { name: 'Archivos en la papelera' });
    await expect(papelera.getByText('Redes sociales')).toBeVisible();
    await page.getByRole('button', { name: 'Más opciones para Redes sociales' }).click();
    await page.getByRole('menuitem', { name: 'Eliminar para siempre…' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('No se puede deshacer');
    await page.getByRole('button', { name: 'Eliminar para siempre', exact: true }).click();
    await expect(page.getByText('La papelera está vacía.')).toBeVisible();
  });

  test('renombrar, duplicar, favoritos y proyectos desde la tarjeta', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Usar la plantilla Presentación' }).click();
    await expect(page.getByRole('row', { name: 'Portada' })).toBeVisible();
    await page.getByRole('button', { name: 'Oblicua Canvas' }).click();
    const recientes = page.getByRole('list', { name: 'Archivos recientes' });

    await page.getByRole('button', { name: 'Más opciones para Presentación' }).click();
    await page.getByRole('menuitem', { name: 'Renombrar' }).click();
    const campo = page.getByRole('textbox', { name: 'Nombre del archivo' });
    await expect(campo).toBeFocused();
    await campo.fill('Pitch');
    await campo.press('Enter');
    await expect(recientes.getByRole('button', { name: 'Abrir Pitch' })).toBeVisible();

    await page.getByRole('button', { name: 'Más opciones para Pitch' }).click();
    await page.getByRole('menuitem', { name: 'Duplicar' }).click();
    await expect(recientes.getByRole('button', { name: 'Abrir Pitch (copia)' })).toBeVisible();

    await page.getByRole('button', { name: 'Más opciones para Pitch (copia)' }).click();
    await page.getByRole('menuitem', { name: 'Agregar a favoritos' }).click();
    await page.getByRole('button', { name: 'Favoritos' }).click();
    await expect(
      page
        .getByRole('list', { name: 'Favoritos' })
        .getByRole('button', { name: 'Abrir Pitch (copia)' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
    await page.getByRole('textbox', { name: 'Nombre del proyecto' }).fill('Clientes');
    await page.getByRole('button', { name: 'Crear proyecto' }).click();
    await expect(page.getByRole('heading', { name: 'Clientes', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Inicio' }).click();
    await page.getByRole('button', { name: 'Más opciones para Pitch', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Mover a un proyecto' }).click();
    await page.getByRole('menuitem', { name: 'Clientes' }).click();
    await page.getByRole('button', { name: /^Clientes/ }).click();
    const proyecto = page.getByRole('list', { name: 'Archivos del proyecto' });
    await expect(proyecto.getByRole('listitem')).toHaveCount(1);
    await expect(proyecto.getByRole('button', { name: 'Abrir Pitch' })).toBeVisible();

    // Quitarlo del costado no lo borra: sigue en Proyectos, y desde ahí se vuelve a fijar.
    const costado = page.getByRole('complementary', { name: 'Navegación del inicio' });
    const menu = 'Más opciones para el proyecto Clientes';
    await costado.getByRole('button', { name: menu }).click();
    await page.getByRole('menuitem', { name: 'Quitar del costado' }).click();
    await expect(costado.getByRole('button', { name: /^Clientes/ })).toHaveCount(0);
    await page.reload();
    await expect(costado.getByText('Fija un proyecto desde su menú')).toBeVisible();
    await costado.getByRole('button', { name: 'Proyectos', exact: true }).click();
    await page.getByRole('main').getByRole('button', { name: menu }).click();
    await page.getByRole('menuitem', { name: 'Fijar en el costado' }).click();
    await costado.getByRole('button', { name: /^Clientes/ }).click();

    // Abrir el archivo renombrado muestra el nombre nuevo.
    await proyecto.getByRole('button', { name: 'Abrir Pitch' }).click();
    await expect(page).toHaveTitle('Pitch — Oblicua Canvas');
  });
});
