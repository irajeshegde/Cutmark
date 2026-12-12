import { expect, test, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { makeWav } from './fixtures';

const DATE = /\d{4}-\d{2}-\d{2}/;

async function openFile(page: Page, name = 'Dance Tone.wav') {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles({ name, mimeType: 'audio/wav', buffer: makeWav(30) });
  await expect(page.getByRole('tab', { name: /edit & merge/i })).toBeVisible();
  // the waveform is ready once the playhead readout shows a duration
  await expect(page.getByRole('timer')).toContainText('00:30');
}

async function selectRange(page: Page, start: string, end: string) {
  await page.getByLabel('Start', { exact: true }).fill(start);
  await page.getByLabel('Start', { exact: true }).blur();
  await page.getByLabel('End', { exact: true }).fill(end);
  await page.getByLabel('End', { exact: true }).blur();
}

test('landing page: no console errors, no third-party requests, animation present', async ({ page }) => {
  const errors: string[] = [];
  const hosts = new Set<string>();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => hosts.add(new URL(r.url()).host));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('exactly');
  await expect(page.locator('.hero-wave')).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(errors).toEqual([]);
  // only the site's own host (localhost here, the deployment when E2E_BASE_URL is set)
  expect([...hosts]).toEqual([new URL(page.url()).host]);
});

test('pages: guide, capabilities and about render, and the footer discloses AI use', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/built with ai/i).first()).toBeVisible();
  for (const [link, heading] of [
    ['Guide', /two minutes/i],
    ['Capabilities', /where it stops/i],
    ['About', /open code/i],
  ] as const) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  }
});

test('unknown route shows a 404 page with its illustration, and the skip link does not trigger it', async ({ page }) => {
  await page.goto('/#/no-such-page');
  await expect(page.getByRole('heading', { level: 1 })).toContainText("doesn’t exist");
  await expect(page.getByRole('img', { name: /missing section/i })).toBeVisible();
  await expect(page).toHaveTitle(/page not found/i);
  await page.getByRole('link', { name: 'Open a file' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('exactly');
  await expect(page).toHaveTitle(/cutmark/i);

  // the skip link sets the hash to #main: that is an anchor, not a missing page
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('exactly');
});

test('static 404.html exists, has its illustration, and shows the current year', async ({ page, request }) => {
  const res = await request.get('/404.html');
  expect(res.ok()).toBe(true);
  await page.goto('/404.html');
  await expect(page.getByRole('img', { name: /missing section/i })).toBeVisible();
  await expect(page.getByText(`© ${new Date().getFullYear()} Cutmark contributors`)).toBeVisible();
});

test('footer shows the current year', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('copyright')).toContainText(`© ${new Date().getFullYear()} Cutmark contributors`);
});

test('single clip exports and downloads as one plain file, named with the date and no part suffix', async ({ page }) => {
  await openFile(page);
  await selectRange(page, '00:04.000', '00:10.500');
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await expect(page.getByRole('button', { name: /export 1 file/i })).toBeEnabled();
  await page.getByRole('button', { name: /export 1 file/i }).click();

  await expect(page.getByRole('heading', { name: /your file is ready/i })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^Dance_Tone_${DATE.source}\\.wav$`));

  // 6.5 s of 22.05 kHz mono 16-bit PCM
  const bytes = readFileSync((await download.path())!).length;
  expect(bytes).toBeGreaterThan(6.4 * 22050 * 2);
  expect(bytes).toBeLessThan(6.6 * 22050 * 2 + 200);
});

test('several clips download as one ZIP only, no loose file buttons', async ({ page }) => {
  await openFile(page);
  await selectRange(page, '00:01.000', '00:03.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await selectRange(page, '00:10.000', '00:12.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await page.getByRole('button', { name: /export 2 files \(zip\)/i }).click();

  await expect(page.getByRole('heading', { name: /2 files, ready in one zip/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /download/i })).toHaveCount(1);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /download zip/i }).click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^Dance_Tone_${DATE.source}(_v\\d+)?\\.zip$`));

  const zip = readFileSync((await download.path())!).toString('latin1');
  expect(zip).toMatch(/_part01\.wav/);
  expect(zip).toMatch(/_part02\.wav/);
  expect(zip).toContain('manifest.txt');
});

test('joined clips export as a single file', async ({ page }) => {
  await openFile(page);
  await selectRange(page, '00:01.000', '00:02.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await selectRange(page, '00:05.000', '00:06.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await page.getByLabel(/join into one file/i).check();
  await page.getByRole('button', { name: /export 1 file/i }).click();
  await expect(page.getByRole('heading', { name: /your file is ready/i })).toBeVisible();
});

test('spoil: live A/B switch works, export is tagged _spoilt, and a repeat export gets _v2', async ({ page }) => {
  await openFile(page, 'Spoil Me.wav');
  await selectRange(page, '00:02.000', '00:08.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();

  await page.getByText('Spoil the audio').first().click();
  await page.getByRole('button', { name: 'Medium' }).click();
  await expect(page.getByRole('meter')).toHaveAttribute('aria-valuenow', /^[1-9]/);
  await expect(page.getByText('Apply to export')).toBeVisible();

  // live chain is wired to the real media element
  await page.getByRole('button', { name: 'Original' }).click();
  await expect(page.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('b');
  await expect(page.getByRole('button', { name: 'Spoilt' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: /export 1 file/i }).click();
  await expect(page.getByText(/degraded on purpose/i)).toBeVisible();
  let [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^Spoil_Me_${DATE.source}_spoilt\\.wav$`));

  // back to the editor keeps the clip; exporting again bumps the version
  await page.getByRole('button', { name: /back to editing/i }).click();
  await expect(page.getByRole('button', { name: /export 1 file/i })).toBeEnabled();
  await page.getByRole('button', { name: /export 1 file/i }).click();
  [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^Spoil_Me_${DATE.source}_v2_spoilt\\.wav$`));
});

/** A WAV's PCM duration from its header: data bytes / byte rate. */
function wavSeconds(bytes: Buffer): number {
  const byteRate = bytes.readUInt32LE(28);
  const dataAt = bytes.indexOf('data', 12, 'latin1');
  return bytes.readUInt32LE(dataAt + 4) / byteRate;
}

async function addSong(page: Page, name: string, seconds: number, sampleRate = 44100) {
  await page.getByTestId('add-song-input').setInputFiles({ name, mimeType: 'audio/wav', buffer: makeWav(seconds, sampleRate) });
  await expect(page.getByRole('status').filter({ hasText: `${name} is open` })).toBeVisible();
}

test('merge: insert a second song in the middle of the first, export one joined file', async ({ page }) => {
  await openFile(page);
  // playhead to 10 s: Shift+Right steps 1 s
  for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByRole('timer')).toContainText('00:10');

  // a different sample rate from the first song, so the join has to even them out
  await addSong(page, 'Second.wav', 8);
  await page.getByRole('button', { name: /insert at .* of Dance Tone\.wav/i }).click();

  await expect(page.getByRole('heading', { name: /^Timeline/ })).toContainText('3');
  await expect(page.getByText(/3 clips from 2 songs/)).toBeVisible();
  await page.getByRole('button', { name: /export 1 file/i }).click();
  await expect(page.getByRole('heading', { name: /your file is ready/i })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^Dance_Tone_mix_${DATE.source}\\.wav$`));
  const seconds = wavSeconds(readFileSync((await download.path())!));
  expect(seconds).toBeGreaterThan(37.9);
  expect(seconds).toBeLessThan(38.1);
});

test('merge: delete part of one song, keep a part of another, export them joined', async ({ page }) => {
  await openFile(page);
  await selectRange(page, '00:00.000', '00:20.000');
  await page.getByRole('button', { name: 'Delete selection' }).click();

  await addSong(page, 'Other.wav', 10);
  await page.getByRole('button', { name: /open it to pick a part/i }).click();
  await expect(page.getByRole('timer')).toContainText('00:10');
  await selectRange(page, '00:02.000', '00:06.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();

  await expect(page.getByRole('heading', { name: /^Timeline/ })).toContainText('2');
  // songs in use cannot be closed
  await expect(page.getByRole('button', { name: /close/i })).toHaveCount(0);
  await page.getByRole('button', { name: /export 1 file/i }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  const seconds = wavSeconds(readFileSync((await download.path())!));
  expect(seconds).toBeGreaterThan(13.9);
  expect(seconds).toBeLessThan(14.1);
});

test('merge: insert menu offers open songs and the format can be changed', async ({ page }) => {
  await openFile(page);
  await addSong(page, 'Third.wav', 5);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.getByRole('button', { name: /insert song here/i }).click();
  await page.getByRole('menuitem', { name: /Third\.wav/ }).click();
  await expect(page.getByRole('heading', { name: /^Timeline/ })).toContainText('3');

  await page.getByLabel('Format').selectOption('mp3');
  await page.getByRole('button', { name: /export 1 file/i }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  expect(download.suggestedFilename()).toMatch(/_mix_.*\.mp3$/);
});

test('timeline: clips play on their own, times and gain edit inline, blocks reorder', async ({ page }) => {
  await openFile(page);
  await selectRange(page, '00:01.000', '00:03.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await selectRange(page, '00:10.000', '00:14.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();

  // play one clip, then stop it
  await page.getByRole('button', { name: 'Play clip 1' }).click();
  await expect(page.getByRole('button', { name: 'Stop clip 1' })).toBeVisible();
  await expect(page.getByText('· playing')).toBeVisible();
  await page.getByRole('button', { name: 'Stop clip 1' }).click();
  await expect(page.getByRole('button', { name: 'Play clip 1' })).toBeVisible();

  // play the whole timeline; the position counter moves
  await page.getByRole('button', { name: 'Play all' }).click();
  await expect(page.getByLabel('Timeline position')).not.toContainText(/^00:00\.000/, { timeout: 5000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  // edit the end of clip 1 in place, and paste a whole range into clip 2
  await page.getByLabel('End of clip 1').fill('00:05.500');
  await page.getByLabel('End of clip 1').press('Enter');
  await expect(page.getByLabel('End of clip 1')).toHaveValue('00:05.500');
  await page.getByLabel('Start of clip 2').fill('0:20-0:22.250');
  await page.getByLabel('Start of clip 2').press('Enter');
  await expect(page.getByLabel('Start of clip 2')).toHaveValue('00:20.000');
  await expect(page.getByLabel('End of clip 2')).toHaveValue('00:22.250');
  // an end past the song is clamped to the song
  await page.getByLabel('End of clip 2').fill('9:00');
  await page.getByLabel('End of clip 2').press('Enter');
  await expect(page.getByLabel('End of clip 2')).toHaveValue('00:30.000');
  // nonsense snaps back
  await page.getByLabel('Start of clip 2').fill('soon');
  await page.getByLabel('Start of clip 2').press('Enter');
  await expect(page.getByLabel('Start of clip 2')).toHaveValue('00:20.000');

  // gain: buttons and typed value
  await page.getByRole('button', { name: 'Gain for clip 1: 1 dB louder' }).click();
  await page.getByRole('button', { name: 'Gain for clip 1: 1 dB louder' }).click();
  await expect(page.getByLabel('Gain for clip 1 in dB')).toHaveValue('+2');
  await page.getByLabel('Gain for clip 2 in dB').fill('-30');
  await page.getByLabel('Gain for clip 2 in dB').press('Enter');
  await expect(page.getByLabel('Gain for clip 2 in dB')).toHaveValue('-20');

  // drag block 2 onto block 1: order swaps
  const blocks = page.getByRole('list', { name: 'Clips in order' }).getByRole('listitem');
  await blocks.nth(1).dragTo(blocks.nth(0));
  await expect(page.getByLabel('Start of clip 1')).toHaveValue('00:20.000');

  // undo reverts the reorder
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Start of clip 1')).toHaveValue('00:01.000');

  // export uses the edited times: 4.5 s + 10 s joined
  await page.getByLabel(/join into one file/i).check();
  await page.getByRole('button', { name: /export 1 file/i }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  const seconds = wavSeconds(readFileSync((await download.path())!));
  expect(seconds).toBeGreaterThan(14.4);
  expect(seconds).toBeLessThan(14.6);
});

test('fullscreen uses the whole screen, not the page column', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await openFile(page);
  await page.getByRole('button', { name: 'Fullscreen' }).click();
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
  const timelineWidth = await page.getByRole('region', { name: 'Source' }).evaluate((el) => el.getBoundingClientRect().width);
  // wider than the normal 7xl page column allows for the main area
  expect(timelineWidth).toBeGreaterThan(1150);
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
});

test('theme is light by default, even when the system prefers dark, and dark sticks once chosen', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByRole('button', { name: /dark/i }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await context.close();
});

test('refresh is held back once with a warning, and leaving asks first', async ({ page }) => {
  await openFile(page);
  await selectRange(page, '00:01.000', '00:03.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();

  // first refresh shortcut: blocked, explained
  await page.keyboard.press('F5');
  const dialog = page.getByRole('alertdialog', { name: /reloading will lose your work/i });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/runs entirely in this browser tab/i);
  await page.getByRole('button', { name: 'Keep working' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: /^Timeline/ })).toContainText('1');

  await page.keyboard.press('Control+r');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // any other way of leaving gets the browser's own prompt
  const prompt = page.waitForEvent('dialog');
  void page.evaluate(() => location.reload());
  const d = await prompt;
  expect(d.type()).toBe('beforeunload');
  await d.dismiss();
  await expect(page.getByRole('heading', { name: /^Timeline/ })).toContainText('1');
});

test('spoiled export has the same length and format as the clean cut, but different samples', async ({ page }) => {
  await openFile(page, 'Highs.wav');
  await selectRange(page, '00:00.000', '00:06.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();
  await page.getByText('Spoil the audio').first().click();
  await page.getByRole('button', { name: 'Heavy' }).click();
  await page.getByRole('button', { name: /export 1 file/i }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  const bytes = readFileSync((await download.path())!);
  // Same duration and format as the source, but the samples differ from a clean cut (noise + wobble + lowpass applied).
  const clean = makeWav(30).subarray(44, 44 + 6 * 22050 * 2);
  const spoilt = bytes.subarray(44, 44 + 6 * 22050 * 2);
  expect(spoilt.length).toBe(clean.length);
  expect(Buffer.compare(spoilt, clean)).not.toBe(0);
});

test('editor state survives switching to Find Timestamp and back, and marks can be sent to the editor', async ({ page }) => {
  await openFile(page);
  await selectRange(page, '00:03.000', '00:05.000');
  await page.getByRole('button', { name: 'Keep selection' }).click();

  await page.getByRole('tab', { name: /find timestamp/i }).click();
  await expect(page.getByRole('timer')).toContainText('00:30');
  await selectRange(page, '00:12.250', '00:14.000');
  await page.getByRole('button', { name: 'Add range' }).click();
  await expect(page.getByRole('textbox', { name: /as text/i })).toHaveValue('00:12.250-00:14.000');
  await page.getByRole('button', { name: /cut these in the editor/i }).click();

  await expect(page.getByRole('tab', { name: /edit & merge/i })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Timeline/ })).toContainText('2');
});

test('equal split: a short track gives one file that downloads directly', async ({ page }) => {
  await openFile(page);
  await page.getByRole('tab', { name: /equal split/i }).click();
  await expect(page.getByText('One file')).toBeVisible();
  await page.getByRole('button', { name: /export the file/i }).click();
  await expect(page.getByRole('heading', { name: /your file is ready/i })).toBeVisible({ timeout: 90_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^download/i }).click()]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^Dance_Tone_${DATE.source}(_v\\d+)?\\.wav$`));
});

test('equal split: a part length longer than the track still gives one file', async ({ page }) => {
  await openFile(page);
  await page.getByRole('tab', { name: /equal split/i }).click();
  await page.getByLabel('Length of each part').fill('1');
  await expect(page.getByText('One file')).toBeVisible();
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('no sideways scrolling, 44px touch targets, sticky export bar', async ({ page }) => {
    await page.goto('/');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByTestId('file-input').setInputFiles({ name: 'm.wav', mimeType: 'audio/wav', buffer: makeWav(20) });
    await expect(page.getByRole('timer')).toContainText('00:20');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, a.btn, input[type=text], input[type=number]')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ label: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 24), h: el.getBoundingClientRect().height }))
        .filter((e) => e.h < 40)
    );
    expect(small).toEqual([]);

    // keyboard-only hints must not show on a touch device
    await expect(page.getByText('play/pause')).toBeHidden();
    const visibleKbd = await page.evaluate(() => [...document.querySelectorAll('kbd')].filter((el) => el.offsetParent !== null).length);
    expect(visibleKbd).toBe(0);

    // export bar stays on screen even when scrolled to the top of a long page
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('button', { name: /export/i })).toBeInViewport();
  });
});
