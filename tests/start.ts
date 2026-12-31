import type { Page } from '@playwright/test';

/** Leaves the main menu that greets every visit. */
export const enter = (page: Page) =>
  page.getByRole('button', { name: /^(Spiel starten|Fortsetzen)$/ }).click();

/** Changes the design where players do, in the main menu, and returns to the game. */
export async function wear(page: Page, design: string) {
  await page.getByTitle('Hauptmenü').click();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.getByRole('button', { name: design, exact: true }).click();
  await page.getByTitle('Menü schließen').click();
}

/** A player who already knows story and introduction. They would cover the controls that other tests use. */
export const experienced = {
  cookies: [],
  origins: [
    {
      origin: 'http://127.0.0.1:3000',
      localStorage: ['rurnova-tour', 'rurnova-intro'].map((name) => ({ name, value: 'seen' })),
    },
  ],
};
