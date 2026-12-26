import { expect, test, type Page } from '@playwright/test';
import { newState, signIn, stubApi } from './stubApi';

test.use({ viewport: { width: 375, height: 667 } });

async function setup(page: Page) {
  await stubApi(page, newState());
  await page.route('**/api/analytics/events', (r) => r.fulfill({ status: 204 }));
  await page.route('**/api/profile/photo', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await signIn(page);
}

test('lands on General Reading (/dashboard/chat) with anchored header/footer and can exit to a board', async ({ page }) => {
  await setup(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard\/chat$/);

  const header = page.getByTestId('header-row');
  const footer = page.locator('[data-test-id="dashboard-footer"]');
  await expect(header).toBeVisible();
  await expect(footer).toBeVisible();

  const headerBox = await header.boundingBox();
  const footerBox = await footer.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(footerBox).not.toBeNull();
  expect(headerBox!.y).toBeLessThanOrEqual(4);
  expect(footerBox!.y + footerBox!.height).toBeGreaterThanOrEqual(660);
  expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(670);

  // Exit General Reading via the mobile profile menu to the You board
  await page.getByTestId('profile-menu-sheet-button').click();
  await page.getByTestId('menu-sheet-dashboard-self').click();
  await expect(page).toHaveURL(/\/dashboard\/you$/);
  await expect(header).toBeVisible();
  await expect(footer).toBeVisible();
});
