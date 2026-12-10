import { test, expect } from '@playwright/test';

const email = process.env.TEST_USER_EMAIL;
const password = process.env.TEST_USER_PASSWORD;

test.describe('Authenticated community', () => {
  test.skip(!email || !password, 'A staging test account is required');
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/^correo electrónico$/i).fill(email!);
    await page.getByLabel(/^contraseña$/i).fill(password!);
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: /Te damos la bienvenida,/ })).toBeVisible();
  });
  test('loads the authenticated feed on desktop and mobile', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Escribí algo…', exact: true })).toBeVisible();
    await expect(page.getByRole('article').first()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('button', { name: 'Escribí algo…', exact: true })).toBeVisible();
    await expect(page.getByRole('article').first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  test('persists a post, reaction and comment through reload', async ({ page }) => {
    const title = `Browser regression ${Date.now()}`;
    const comment = `Persisted browser comment ${Date.now()}`;
    await page.getByRole('button', { name: 'Escribí algo…', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Crear publicación', exact: true })).toBeVisible();
    await page.getByPlaceholder('Agregá un título (opcional)', { exact: true }).fill(title);
    await page.getByRole('textbox', { name: '¿Qué querés compartir con la comunidad?', exact: true }).fill('Staging browser regression content.');
    await page.getByRole('button', { name: 'Publicar', exact: true }).click();
    const article = page.getByRole('article').filter({ hasText: title });
    await expect(article).toBeVisible();
    await article.getByRole('button', { name: 'Reaccionar', exact: true }).click();
    await expect(article.getByRole('button', { name: '1 reacción', exact: true })).toBeVisible();
    await article.getByRole('button', { name: 'Comentar', exact: true }).click();
    await article.getByPlaceholder('Escribí un comentario…', { exact: true }).fill(comment);
    await article.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(article.getByText(comment, { exact: true })).toBeVisible();
    await page.reload();
    await expect(article).toBeVisible();
    await expect(article.getByRole('button', { name: '1 reaction', exact: true })).toBeVisible();
    await article.getByRole('button', { name: '1', exact: true }).last().click();
    await expect(article.getByText(comment, { exact: true })).toBeVisible();
  });
});
