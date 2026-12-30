import type { Page } from '@playwright/test';

/** Leaves the main menu that greets every visit. */
export const enter = (page: Page) =>
  page.getByRole('button', { name: /^(Spiel starten|Fortsetzen)$/ }).click();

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
