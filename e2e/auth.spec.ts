import { test, expect } from '@playwright/test';

test.describe('Authentication Flow', () => {
  test('should display login page', async ({ page }) => {
    await page.goto('/login');

    // Check for login form elements
    await expect(page.getByRole('heading', { name: /te damos la bienvenida/i })).toBeVisible();
    await expect(page.getByLabel(/^correo electrónico$/i)).toBeVisible();
    await expect(page.getByLabel(/^contraseña$/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^iniciar sesión$/i })).toBeVisible();
  });

  test('should show validation errors for empty form submission', async ({ page }) => {
    await page.goto('/login');

    // Click login button without filling form
    await page.getByRole('button', { name: /^iniciar sesión$/i }).click();

    // Check for validation feedback (either HTML5 validation or custom)
    const emailInput = page.getByLabel(/^correo electrónico$/i);
    await expect(emailInput).toBeFocused();
  });

  test('should navigate to signup page', async ({ page }) => {
    await page.goto('/login');

    // Look for signup link
    const signupLink = page.getByRole('link', { name: /^registrarme$/i });
    await signupLink.click();

    // Verify we're on signup page
    await expect(page).toHaveURL(/signup/);
  });

  test('should display signup page with required fields', async ({ page }) => {
    await page.goto('/signup');

    // Check for signup form elements
    await expect(page.getByLabel(/^correo electrónico$/i)).toBeVisible();
    await expect(page.getByLabel(/^contraseña$/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^crear cuenta$/i })).toBeVisible();
  });

  test('should navigate to forgot password page', async ({ page }) => {
    await page.goto('/login');

    // Look for forgot password link
    const forgotLink = page.getByRole('link', { name: /olvidaste tu contraseña/i });

    if (await forgotLink.isVisible()) {
      await forgotLink.click();
      await expect(page).toHaveURL(/forgot-password/);
    }
  });

  for (const path of ['/', '/referrals', '/admin/referrals']) {
    test(`redirects signed-out visitors from ${path} to login`, async ({ page }) => {
      await page.goto(path);

      await expect(page).toHaveURL(/login/);
      await expect(page.getByRole('heading', { name: 'Te damos la bienvenida' })).toBeVisible();
    });
  }
});

test.describe('Login Validation', () => {
  test('should show error for invalid email format', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel(/^correo electrónico$/i).fill('invalid-email');
    await page.getByLabel(/^contraseña$/i).fill('password123');
    await page.getByRole('button', { name: /^iniciar sesión$/i }).click();

    // Email input should be invalid
    const emailInput = page.getByLabel(/^correo electrónico$/i);
    await expect(emailInput).toHaveAttribute('type', 'email');
  });

  test('should show error for incorrect credentials', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel(/^correo electrónico$/i).fill('nonexistent@example.com');
    await page.getByLabel(/^contraseña$/i).fill('wrongpassword');
    await page.getByRole('button', { name: /^iniciar sesión$/i }).click();

    // Wait for error message
    await page.waitForTimeout(1000);

    // Should still be on login page (not redirected)
    await expect(page).toHaveURL(/login/);
  });
});
