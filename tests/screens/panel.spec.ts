import { expect, test, type Page } from '@playwright/test';

// The panel's flows in a plain browser against the fakes in src/platform/mock.ts (?state=…). Mock compositions: 11 Summer Sale 16x9,
// 12 Summer Sale 9x16 and 13 Logo sting have destinations (13 also a report); 14 Lower third and 15 Price tag have none.

async function open(page: Page, query: string, size = { width: 880, height: 580 }): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
  await page.setViewportSize(size);
  await page.goto('/panel/index.html?' + query);
  await expect(page.locator('[data-account]')).toBeVisible();
  return errors;
}

const row = (page: Page, id: number) => page.locator(`[data-comp="${id}"]`);
const tick = (page: Page, id: number) => row(page, id).locator('input[type="checkbox"]');
const option = (page: Page, title: string) =>
  page
    .locator('.opt')
    .filter({ has: page.locator('.title', { hasText: new RegExp('^' + title + '$') }) })
    .locator('input');
const ticked = (page: Page) =>
  page.locator('[data-comp] input[type="checkbox"]').evaluateAll((boxes) => boxes.map((b) => (b as HTMLInputElement).checked));

test('exports the ticked composition to its folder and says where it went', async ({ page }) => {
  const errors = await open(page, 'state=export');
  await expect(tick(page, 11)).toBeChecked();
  await page.locator('[data-export-folder]').click();
  await expect(page.locator('[data-run="done"]')).toContainText('Exported locally');
  await expect(page.locator('[data-run="done"]')).toContainText('C:/Work/Summer campaign/Summer Sale 16x9');
  await expect(page.locator('[data-validator]')).toContainText('1 error');
  await page.locator('[data-run-done]').click();
  await expect(row(page, 11)).toContainText('exported just now');
  expect(errors).toEqual([]);
});

test("asks where to save a composition that has none, like Bodymovin's Save dialog", async ({ page }) => {
  await open(page, 'state=export');
  await expect(row(page, 14)).toContainText('Choose a folder');
  await tick(page, 11).uncheck();
  await tick(page, 14).check();
  await page.locator('[data-export-folder]').click();
  await expect(page.locator('[data-run="done"]')).toContainText('C:/Users/You/Desktop');
  await page.locator('[data-run-done]').click();
  await expect(row(page, 14).locator('.comp-dest')).toContainText('C:/Users/You/Desktop');
});

test('lets the fonts be renamed before data.json is written, and keeps the rename for the next composition', async ({ page }) => {
  const errors = await open(page, 'state=fonts');
  const sent: string[] = [];
  page.on('console', (msg) => msg.text().startsWith('mock fonts') && sent.push(msg.text()));
  await tick(page, 12).check();
  await page.locator('[data-export-folder]').click();
  const family = page.locator('[data-font="Recoleta-Black"] [data-font-field="fFamily"]');
  await expect(page.locator('[data-fonts]')).toContainText('Summer Sale 16x9');
  await family.fill('Recoleta Alt');
  await page.locator('[data-fonts-continue]').click();
  await expect(page.locator('[data-fonts]')).toContainText('Summer Sale 9x16');
  await expect(family).toHaveValue('Recoleta Alt');
  await page.locator('[data-fonts-continue]').click();
  await expect(page.locator('[data-run="done"]')).toContainText('Exported locally');
  expect(sent).toHaveLength(2);
  for (const line of sent) expect(line).toContain('"fFamily":"Recoleta Alt"');
  expect(errors).toEqual([]);
});

test('cancelling on the fonts screen stops the export', async ({ page }) => {
  await open(page, 'state=fonts');
  await page.locator('[data-export-folder]').click();
  await page.locator('[data-fonts]').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('[data-run="done"]')).toContainText('stopped');
});

test('stops two compositions from writing over each other', async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('[data-choose-folder="14"]').click();
  await page.locator('[data-choose-folder="15"]').click();
  await tick(page, 11).uncheck();
  await tick(page, 14).check();
  await tick(page, 15).check();
  await page.locator('[data-export-folder]').click();
  await expect(page.locator('[data-clash-notice]')).toBeVisible();
  await expect(page.locator('[data-run]')).toHaveCount(0);
});

test('Include comp name as folder adds a folder named after each composition', async ({ page }) => {
  await open(page, 'state=export');
  const before = await row(page, 12).locator('.tail').getAttribute('title');
  await page.locator('[data-open-project-settings]').click();
  await page.locator('[data-project-setting="compNameAsFolder"] input').check();
  await page.locator('[data-project-close]').click();
  expect(await row(page, 12).locator('.tail').getAttribute('title')).toBe(before + '/Summer Sale 9x16');
});

test('Shift-click ticks and unticks a range', async ({ page }) => {
  await open(page, 'state=export');
  await tick(page, 12).click();
  await tick(page, 15).click({ modifiers: ['Shift'] });
  expect(await ticked(page)).toEqual([true, true, true, true, true]);
  await tick(page, 13).click({ modifiers: ['Shift'] });
  expect(await ticked(page)).toEqual([true, true, false, false, false]);
});

test('shows only the selected compositions, and finds them by name', async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('[data-show-selected]').click();
  await expect(page.locator('[data-comp]')).toHaveCount(1);
  await page.locator('[data-show-selected]').click();
  await expect(page.locator('[data-comp]')).toHaveCount(5);
  await page.getByLabel('Search compositions').fill('logo');
  await expect(page.locator('[data-comp]')).toHaveCount(1);
  await expect(page.locator('[data-comp-list] mark')).toHaveText('Logo');
  await page.getByLabel('Search compositions').press('Escape');
  await expect(page.locator('[data-comp]')).toHaveCount(5);
});

test('asks to save the project before exporting edited gradients', async ({ page }) => {
  await open(page, 'state=save-notice');
  await page.locator('[data-export-folder]').click();
  await expect(page.locator('[data-save-notice]')).toBeVisible();
  await page.getByRole('button', { name: 'Export anyway' }).click();
  await expect(page.locator('[data-run="done"]')).toBeVisible();
});

test('a project that was never saved must be saved before it exports, with no Export anyway', async ({ page }) => {
  await open(page, 'state=never-saved');
  await page.locator('[data-export-folder]').click();
  const notice = page.locator('[data-save-notice]');
  await expect(notice).toContainText('never been saved');
  await expect(notice.getByRole('button', { name: 'Export anyway' })).toHaveCount(0);
  await notice.getByRole('button', { name: 'Save and export' }).click();
  await expect(page.locator('[data-run="done"]')).toContainText('Exported locally');
});

test('cancels an export that is running', async ({ page }) => {
  await open(page, 'state=exporting');
  await page.locator('[data-export-folder]').click();
  await expect(page.locator('[data-run="running"]')).toBeVisible();
  await page.locator('[data-run-cancel]').click();
  await expect(page.locator('[data-run="done"]')).toContainText('Not exported');
});

test('a failed export says what went wrong', async ({ page }) => {
  await open(page, 'state=export-failed');
  await page.locator('[data-export-folder]').click();
  await expect(page.locator('[data-run-item="failed"]')).toContainText('The composition could not be read.');
});

test('exports to Blitframe, and the Validator lists what to fix with a link to the project', async ({ page }) => {
  await open(page, 'state=blitframe');
  await page.locator('[data-export-blitframe]').click();
  await expect(page.locator('[data-run="done"]')).toContainText('In Blitframe · version 1');
  await page.locator('[data-validator-toggle]').click();
  await expect(page.locator('[data-validator]')).toContainText('Exported to Blitframe');
  await expect(page.locator('[data-validator] .vrow:not(.head)')).toHaveCount(4);
});

test('sends again after a failed send, without exporting again', async ({ page }) => {
  await open(page, 'state=send-fails');
  await page.locator('[data-export-blitframe]').click();
  await expect(page.locator('[data-run-item="failed"]')).toContainText('Exported, not sent');
  await page.getByRole('button', { name: 'Send again' }).click();
  await expect(page.locator('[data-run="done"]')).toContainText('In Blitframe');
});

test('signed out, the main button connects first', async ({ page }) => {
  await open(page, 'state=export');
  await expect(page.locator('[data-export-blitframe]')).toHaveText('Connect to Blitframe');
  await page.locator('[data-export-blitframe]').click();
  await expect(page.locator('[data-export-blitframe]')).toHaveText('Export to Blitframe');
});

test('settings belong to each composition, and Cancel throws changes away', async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('[data-comp-settings="11"]').click();
  await option(page, 'Hidden').check();
  await page.locator('[data-settings-save]').click();
  await page.locator('[data-comp-settings="11"]').click();
  await expect(option(page, 'Hidden')).toBeChecked();
  await option(page, 'Guides').check();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('[data-comp-settings="11"]').click();
  await expect(option(page, 'Guides')).not.toBeChecked();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('[data-comp-settings="12"]').click();
  await expect(option(page, 'Hidden')).not.toBeChecked();
});

test('remembered settings apply to the selected compositions', async ({ page }) => {
  await open(page, 'state=export');
  await expect(page.locator('[data-apply-settings]')).toBeDisabled();
  await page.locator('[data-comp-settings="11"]').click();
  await option(page, 'Hidden').check();
  await page.getByRole('button', { name: 'Remember settings' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await tick(page, 11).uncheck();
  await tick(page, 14).check();
  await page.locator('[data-apply-settings]').click();
  await page.locator('[data-comp-settings="14"]').click();
  await expect(option(page, 'Hidden')).toBeChecked();
});

test('images are never compressed and original assets are always copied', async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('[data-comp-settings="11"]').click();
  await expect(option(page, 'Copy original assets')).toBeChecked();
  await expect(option(page, 'Copy original assets')).toBeDisabled();
  await expect(page.getByText('compression', { exact: false })).toHaveCount(0);
});

test('Split asks how many seconds per file', async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('[data-comp-settings="11"]').click();
  await expect(page.getByText('Seconds per file')).toHaveCount(0);
  await page.locator('[data-mode="split"]').click();
  await expect(page.getByText('Seconds per file')).toBeVisible();
});

test('Use AE location and a custom location exclude each other', async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('[data-open-project-settings]').click();
  await page.locator('[data-project-setting="useAeLocation"] input').check();
  await page.locator('[data-project-setting="useCustomLocation"] input').check();
  await expect(page.locator('[data-project-setting="useAeLocation"] input')).not.toBeChecked();
  await expect(page.locator('.folder-line')).toContainText('C:/Projects/summer-sale');
});

test("opens a composition's report from its Report link, and Close goes back to the list", async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('[data-open-report="13"]').click();
  await expect(page.locator('#view-report')).toContainText('Headline');
  await expect(page.locator('#view-report')).toContainText('Bg');
  await page.locator('[data-report-close]').click();
  await expect(page.locator('#view-report')).toHaveCount(0);
  await expect(row(page, 13)).toBeVisible();
});

test('the Blitframe button is the main one and Export locally the second, connected or not', async ({ page }) => {
  for (const query of ['state=export&signedIn=0', 'state=blitframe']) {
    await open(page, query);
    await expect(page.locator('[data-export-blitframe]')).toHaveClass(/primary/);
    await expect(page.locator('[data-export-folder]')).toHaveText('Export locally');
    await expect(page.locator('[data-export-folder]')).toHaveClass(/outline/);
  }
});

test('with nothing ticked, both export buttons keep their green, only faded', async ({ page }) => {
  await open(page, 'state=blitframe');
  await tick(page, 11).uncheck();
  const css = (selector: string, prop: string) => page.locator(selector).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  await expect(page.locator('[data-export-blitframe]')).toBeDisabled();
  await expect(page.locator('[data-export-folder]')).toBeDisabled();
  expect(await css('[data-export-blitframe]', 'background-color')).not.toBe(await css('[data-refresh]', 'background-color'));
  expect(await css('[data-export-folder]', 'border-top-color')).toBe(await css('.tab[aria-selected="true"]', 'border-bottom-color'));
  expect(await css('[data-export-blitframe]', 'opacity')).toBe('0.45');
  expect(await css('[data-export-folder]', 'opacity')).toBe('0.45');
});

test('imports a project folder and can take it out again', async ({ page }) => {
  await open(page, 'state=import');
  await page.locator('[data-import-local]').click();
  await page.locator('[data-import-folder]').click();
  await expect(page.locator('[data-import-log]')).toContainText('Imported Summer Sale 16x9');
  await expect(page.locator('[data-import-log]')).toContainText('1 of 2 files missing');
  await expect(page.locator('[data-open-composition]')).toBeEnabled();
  await page.locator('[data-remove-import]').click();
  await expect(page.locator('[data-import-log]')).toContainText('Removed Summer Sale 16x9');
  await expect(page.locator('[data-open-composition]')).toBeDisabled();
});

test('imports a version from Blitframe and links the composition to it', async ({ page }) => {
  await open(page, 'state=import');
  await page.locator('[data-import-blitframe]').click();
  await page.locator('[data-pick-project="p-1"] input').check();
  await expect(page.locator('[data-pick-project="p-1"] select[aria-label="Version"]')).toBeVisible();
  await page.locator('[data-picker-import]').click();
  await expect(page.locator('[data-import-log]')).toContainText('Linked to Summer Sale 16x9 in Blitframe');
});

test('signed out, Import from Blitframe connects first', async ({ page }) => {
  await open(page, 'state=import&signedIn=0');
  await expect(page.locator('[data-import-blitframe]')).toHaveText('Connect to Blitframe');
});

for (const width of [880, 560, 300]) {
  test(`every tab can be reached at ${width}px`, async ({ page }) => {
    await open(page, 'state=blitframe', { width, height: 560 });
    for (const id of ['import', 'features', 'studio', 'export']) {
      await page.locator('#tab-' + id).click();
      await expect(page.locator('#view-' + id)).toBeVisible();
      if (width < 520) await expect(page.locator('#tab-' + id)).toHaveAttribute('title', /.+/);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test('the workspace name stays visible in a narrow panel', async ({ page }) => {
  await open(page, 'state=blitframe', { width: 340, height: 560 });
  await expect(page.locator('[data-account-menu] .name')).toBeVisible();
  await open(page, 'state=export', { width: 500, height: 560 });
  await expect(page.locator('[data-account-menu] .name')).toHaveText('Not connected');
});

test('the account menu switches workspace and disconnects, and Escape closes it', async ({ page }) => {
  await open(page, 'state=blitframe');
  await page.locator('[data-account-menu]').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.locator('[data-account-menu]').click();
  await page.locator('[data-switch-workspace]').click();
  await expect(page.locator('[data-account-menu]')).toContainText('Client work');
  await page.locator('[data-account-menu]').click();
  await page.locator('[data-disconnect]').click();
  await expect(page.locator('[data-account]')).toHaveAttribute('data-status', 'signedOut');
});

test('says when a newer version is out', async ({ page }) => {
  await open(page, 'state=export&update=1.0.1');
  await expect(page.locator('[data-update-dot]')).toBeVisible();
});

test('a connection error floats over the screen and can be dismissed', async ({ page }) => {
  await open(page, 'state=connect-error');
  await expect(page.locator('[data-notice="error"]')).toContainText('You declined the connection.');
  await page.locator('[data-notice]').getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.locator('[data-notice]')).toHaveCount(0);
});

test('a project with no compositions says what to do', async ({ page }) => {
  await open(page, 'state=empty');
  await expect(page.locator('[data-export-empty]')).toContainText('No composition to export');
});

test('Supported Features shows each selected property per platform', async ({ page }) => {
  await open(page, 'state=features');
  await expect(page.locator('#view-features')).toContainText('Gaussian Blur');
  await expect(page.locator('#view-features')).toContainText('Not supported');
});

test('the panel claims no keyboard shortcuts of its own', async ({ page }) => {
  await open(page, 'state=export');
  await page.locator('body').click();
  const claimed = await page.evaluate(() => {
    const e = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(claimed).toBe(false);
});
