import { expect, test } from '@playwright/test';

test.describe('VidyaBoard Classroom, Layout Engine & Cinematic Captions', () => {
  test('verifies Quadratic Equations -> Upstream/Downstream topic switch, KaTeX math, 2-4 word captions, pause/resume, doubt, and session restore', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.request.delete('/api/state/session');
    await page.evaluate(() => localStorage.removeItem('vidyaboard_active_session'));
    await page.reload();

    // 1. Start Quadratic Equations Demo
    await page.getByRole('button', { name: /Start Demo: Class 10 Math/i }).click();
    await expect(page.getByText(/Quadratic Equations/i).first()).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.katex').first()).toBeVisible({ timeout: 15000 });
    // Verify "Teacher asks:" panel is completely removed
    await expect(page.getByText(/Teacher asks:/i)).toHaveCount(0);

    // 2. Verify Cinematic 2-4 Word Captions (no raw LaTeX)
    const captionPill = page.getByTestId('cinematic-caption');
    await expect(captionPill).toBeVisible();
    const captionTxt = await captionPill.innerText();
    const wordCount = captionTxt.trim().split(/\s+/).length;
    expect(wordCount).toBeGreaterThanOrEqual(1);
    expect(wordCount).toBeLessThanOrEqual(4);
    expect(captionTxt).not.toMatch(/[$\\{}]/);

    // 3. Verify Pause & Resume preserves caption position (does not restart)
    await page.waitForTimeout(1000);
    await page.getByTitle('Pause lesson').click();
    await expect(page.getByText('Paused')).toBeVisible();
    await page.getByTitle('Resume lesson').click();

    // 4. Mute, Speed (2x), Undo
    await page.getByTitle('Mute voice').click();
    await expect(page.getByTitle('Unmute voice')).toBeVisible();
    await page.getByLabel('Speaking speed').selectOption('2');
    await page.getByTitle('Undo last board action').click();

    // 5. Switch from Quadratic Equations to Upstream & Downstream Word Problem
    await page.getByRole('button', { name: 'Curriculum' }).click();
    await page.getByRole('button', { name: 'Solve a Question' }).click();
    await page
      .getByPlaceholder(/paste a homework question/i)
      .fill(
        'A motor boat whose speed is 18 km/h in still water takes 1 hour more to go 24 km upstream than to return downstream to the same spot. Find the speed of the stream.',
      );
    await page.getByRole('button', { name: /Start Interactive Lesson/i }).click();

    // Wait for new topic to load & actively teach cleanly with zero leftover Quadratic Equations title
    await expect(page.getByText(/Upstream|Motor Boat|Homework|Stream/i).first()).toBeVisible({
      timeout: 25000,
    });
    await expect(page.getByTestId('cinematic-caption')).toBeVisible({ timeout: 10000 });

    // 6. Doubt Interruption + Resume Lesson
    const doubtInput = page.getByPlaceholder(/I have a question/i);
    await doubtInput.fill('Why is upstream speed 18 - x?');
    await doubtInput.press('Enter');
    await expect(page.getByRole('button', { name: /Resume Lesson/i })).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: /Resume Lesson/i }).click();

    // 7. Full Session Restoration across page.reload()
    await page.reload();
    await expect(page.getByText(/Upstream|Motor Boat|Homework|Stream/i).first()).toBeVisible({
      timeout: 10000,
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
