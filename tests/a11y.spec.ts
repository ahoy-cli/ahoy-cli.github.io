import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { builtPages } from "./pages";

type Violation = Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number];

// Expressive Code gives wide code blocks role="region" with no name, so
// several of them on one page share the same role and name:
// https://github.com/expressive-code/expressive-code/issues/476
// Only skip the rule when every element it flags is one of those blocks.
function isNotKnownUpstreamIssue(violation: Violation): boolean {
  const codeBlocksOnly = violation.nodes.every(
    (node) => node.html.startsWith("<pre") && node.html.includes('role="region"'),
  );
  return !(violation.id === "landmark-unique" && codeBlocksOnly);
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`accessibility (${theme} theme)`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((value) => {
        localStorage.setItem("starlight-theme", value);
      }, theme);
    });

    for (const path of builtPages()) {
      test(path, async ({ page }) => {
        await page.goto(path);
        // Expressive Code makes wide code blocks keyboard-focusable after a
        // short delay, so wait for it before checking.
        await page.waitForFunction(() =>
          [...document.querySelectorAll<HTMLElement>(".expressive-code pre")]
            .filter((pre) => pre.scrollWidth > pre.clientWidth)
            .every((pre) => pre.hasAttribute("tabindex")),
        );
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
          // Starlight's search button is named "Search" and shows the Ctrl+K
          // hint as extra text. Starlight treats this as intended:
          // https://github.com/withastro/starlight/issues/4260
          .disableRules(["label-content-name-mismatch"])
          .analyze();
        const summary = results.violations.filter(isNotKnownUpstreamIssue).map((violation) => ({
          rule: violation.id,
          impact: violation.impact,
          help: violation.help,
          targets: violation.nodes.map((node) => node.target.join(" ")),
        }));
        expect(summary).toEqual([]);
      });
    }
  });
}
