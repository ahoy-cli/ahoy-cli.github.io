import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { builtPages } from "./pages";

const distDir = join(import.meta.dirname, "..", "dist");

test.describe("every page", () => {
  for (const path of builtPages()) {
    test(path, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });

      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page).toHaveTitle(/\| Ahoy$|^Ahoy/);

      // Internal links must point at a page or file that exists in the build.
      const hrefs = await page
        .locator("a[href^='/']")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
      const broken = [...new Set(hrefs)].filter((href) => {
        const target = decodeURI(href.split("#")[0]);
        const file = target.endsWith("/") ? join(target, "index.html") : target;
        return !existsSync(join(distDir, file));
      });
      expect(broken).toEqual([]);

      expect(errors).toEqual([]);
    });
  }
});

test("in-page anchor links point at a real heading", async ({ page }) => {
  for (const path of builtPages()) {
    await page.goto(path);
    const missing = await page
      .locator("main a[href^='#']")
      .evaluateAll((links) =>
        links
          .map((link) => decodeURIComponent(link.getAttribute("href")!.slice(1)))
          .filter((id) => id && !document.getElementById(id)),
      );
    expect(missing, path).toEqual([]);
  }
});

test("theme picker switches between light and dark", async ({ page }) => {
  await page.goto("/");
  const select = page.locator("starlight-theme-select select").first();
  // On mobile the picker lives inside the menu.
  if (!(await select.isVisible())) {
    await page.getByRole("button", { name: "Menu" }).click();
  }
  const visible = page.locator("starlight-theme-select select:visible");
  await visible.selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await visible.selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("search finds a page", async ({ page }) => {
  await page.goto("/");
  await page.locator("site-search button[data-open-modal]").click();
  const dialog = page.locator("dialog[open]");
  // Pagefind renders its search input once the dialog opens.
  await dialog.locator("input").fill("autocompletion");
  await expect(dialog.locator("a[href*='shell-autocompletion']").first()).toBeVisible();
});

test("sidebar lists and links every section", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) {
    await page.getByRole("button", { name: "Menu" }).click();
  }
  const sidebar = page.locator("nav[aria-label='Main']");
  for (const label of ["Installation & setup", "Writing commands", "YAML schema"]) {
    await expect(sidebar.getByRole("link", { name: label })).toBeVisible();
  }
  await sidebar.getByRole("link", { name: "YAML schema" }).click();
  await expect(page).toHaveURL(/\/reference\/yaml-schema\/$/);
});

test("tabs switch panels", async ({ page }) => {
  const pagesWithTabs: string[] = [];
  for (const path of builtPages()) {
    await page.goto(path);
    if ((await page.locator("starlight-tabs").count()) > 0) pagesWithTabs.push(path);
  }
  expect(pagesWithTabs.length).toBeGreaterThan(0);

  for (const path of pagesWithTabs) {
    await page.goto(path);
    const tabs = page.locator("starlight-tabs").first();
    const tabList = tabs.getByRole("tab");
    const second = tabList.nth(1);
    await second.click();
    await expect(second).toHaveAttribute("aria-selected", "true");
    const panel = tabs.locator((await second.getAttribute("href"))!);
    await expect(panel).toBeVisible();
    await expect(tabs.locator(`[role=tabpanel]:visible`)).toHaveCount(1);
  }
});

test("code blocks have a working copy button", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Clipboard permissions are Chromium-only.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/guides/getting-started/");
  const block = page.locator(".expressive-code").first();
  await block.hover();
  await block.getByRole("button", { name: "Copy to clipboard" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.length).toBeGreaterThan(0);
});
