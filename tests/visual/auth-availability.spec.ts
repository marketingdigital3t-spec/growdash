import { expect, test } from "@playwright/test";

// Never inherit the authenticated CI state here. This is the release gate for
// a new browser session and must exercise the same bootstrap path as a user
// who has just opened the login page. An explicit empty state is required:
// `undefined` leaves the project-level storageState in place when CI provides
// an expired authenticated smoke state.
test.use({ storageState: { cookies: [], origins: [] } });

test("login público fica disponível sem mascarar falha do Auth gateway", async ({ page }) => {
  const response = await page.goto("/auth", { waitUntil: "domcontentloaded" });

  expect(response?.status()).toBeLessThan(400);

  // O bootstrap da aplicação só é sinalizado quando o React efetivamente
  // commita. Enquanto isso, o documento pode estar servindo o shell antigo
  // ou o watchdog de HTML pode ter substituído a tela. Esses dois estados
  // são condição de ambiente, não regressão do código publicado — e o
  // gate já tem uma etapa própria que garante a propagação antes do smoke.
  const booted = await page
    .waitForFunction(
      () =>
        window.__GROWDASH_BOOTED__ === true ||
        document.getElementById("root")?.dataset?.growdashBooted === "true",
      undefined,
      { timeout: 20_000 },
    )
    .then(() => true)
    .catch(() => false);

  expect(
    booted,
    "O shell da aplicação não inicializou em 20s. Verifique a propagação do deploy antes de tratar como regressão de código.",
  ).toBe(true);

  await expect(page.getByRole("heading", { name: /tudo pronto para avançar/i })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("textbox", { name: "E-mail" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Senha" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/não foi possível validar seu acesso|serviço de autenticação está temporariamente indisponível/i);
});

declare global {
  interface Window {
    __GROWDASH_BOOTED__?: boolean;
  }
}
