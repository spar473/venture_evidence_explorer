import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { resolve } from "node:path";

const views = [
  { id: "profile", hero: "Peer map", asof: "2021-11-09" },
  { id: "cohort", hero: "36-month outcomes by vintage", asof: "2026-11-23" },
  { id: "scenario", hero: "Qualifying peers by scenario", asof: "2026-11-23" },
  { id: "method", hero: "Competing outcomes", asof: "2026-11-23" },
];
const forbidden =
  /%|\b(probabilit\w*|likely|chance|predict\w*|success rates?|validated|witness\w*|anchor\w*|alignable|Gower|IDF|n_eff|snapshot scope)\b|α/i;

async function seriousViolations(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return result.violations.filter(({ impact }) => impact === "serious" || impact === "critical");
}

for (const { id, hero, asof } of views) {
  test(`${id} first screen, language, chart accessibility and mobile layout`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?view=${id}&asof=${asof}`);
    const first = page.locator("figure").filter({ has: page.getByText(hero, { exact: true }) });
    await expect(first.locator("svg")).toBeVisible();
    const box = (await first.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(900);
    await expect(page.getByText("Provisional preview", { exact: true })).toBeVisible();

    const lint = await page.locator(".vee-app").evaluate((element) => {
      const clone = element.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("dialog, .vee-synthetic").forEach((node) => node.remove());
      const prose = [
        ...element.querySelectorAll(".vee-main p, .vee-main aside, .vee-main .vee-banner"),
      ]
        .filter((node) => node.getClientRects().length && !node.closest("dialog, .vee-synthetic"))
        .map((node) => (node as HTMLElement).innerText.trim())
        .join(" ");
      return { text: clone.textContent ?? "", words: prose.match(/\b[\w’'-]+\b/g)?.length ?? 0 };
    });
    expect(lint.text).not.toMatch(forbidden);
    expect(lint.words).toBeLessThanOrEqual(120);
    test.info().annotations.push({ type: "body-copy words", description: String(lint.words) });
    if (id === "method") {
      await expect(
        page.getByText("Synthetic cohort, no real company", { exact: true }),
      ).toHaveCount(3);
      await expect(page.getByRole("meter")).toHaveCount(3);
      await expect(page.getByText("Locked", { exact: true })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Engine self-check: Brier Skill Score (BSS)" }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Competing-risks C-Index" })).toBeVisible();
    }
    expect(await seriousViolations(page)).toEqual([]);
    const figures = page.locator(".vee-main figure");
    for (const figure of await figures.all()) {
      await figure.scrollIntoViewIfNeeded();
      const svg = figure.locator("svg");
      await expect(svg).toHaveAttribute("aria-label", /\S/);
      const mark = figure.locator('svg [role=button][tabindex="0"]').first();
      await mark.focus();
      await expect(mark).toBeFocused();
      await figure.getByRole("button", { name: "View as table" }).click();
      await expect(figure.getByRole("table")).toBeVisible();
      await figure.getByRole("button", { name: "View as chart" }).click();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.VEE_SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.VEE_SCREENSHOTS, `${id}-1440.png`) });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(first.locator("svg")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect(await seriousViolations(page)).toEqual([]);
    if (process.env.VEE_SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.VEE_SCREENSHOTS, `${id}-390.png`) });
    expect(errors).toEqual([]);
  });
}

test("profile playback reveals each dated event and its source by keyboard", async ({ page }) => {
  await page.goto("/?view=profile&company=public_supie&asof=2021-11-09");
  await expect(page.getByRole("heading", { name: "Supie" })).toBeVisible();
  await expect(page.getByText("No comps clear all checks.", { exact: false })).toBeVisible();
  const curve = page
    .locator("figure")
    .filter({ has: page.getByText("Development curves", { exact: true }) });
  const slider = page.getByRole("slider", { name: "Playback date" });
  const liquidation = curve.getByRole("button", { name: /^Supie · Liquidation/ });
  await expect(liquidation).toHaveCount(0);
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "9 Dec 2021");
  await expect(page).toHaveURL(/asof=2021-12-09/);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(liquidation).toBeVisible();
  await liquidation.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Recorded source")).toBeVisible();
  const source = dialog.getByRole("link");
  await expect(source).toHaveAttribute("href", /companiesoffice\.govt\.nz/);
  const url = (await source.getAttribute("href"))!;
  await page.context().route(url, (route) => route.fulfill({ body: "Source navigation fixture" }));
  const popup = page.waitForEvent("popup");
  await source.focus();
  await page.keyboard.press("Enter");
  const opened = await popup;
  await opened.waitForURL(url);
  await opened.close();
  await page.keyboard.press("Escape");

  await page.getByRole("combobox", { name: "Company", exact: true }).selectOption("public_partly");
  await expect(page.getByText(/No qualifying evidence public by 8 Oct 2020/)).toBeVisible();
  await page
    .getByRole("combobox", { name: "Company", exact: true })
    .selectOption("discovery_halter");
  await expect(page.getByText(/No qualifying evidence public by 1 Dec 2016/)).toBeVisible();
});

test("shared filters travel between views and a vintage segment lists companies", async ({
  page,
}) => {
  await page.goto("/?view=cohort&asof=2026-11-23");
  const chart = page
    .locator("figure")
    .filter({ has: page.getByText("36-month outcomes by vintage", { exact: true }) });
  const mark = chart.locator('svg [role="button"]').first();
  await mark.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").locator("li").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Healthtech", exact: true }).click();
  await page.getByRole("combobox", { name: "First vintage" }).selectOption("2020");
  await page.getByRole("link", { name: "Method", exact: true }).click();
  await page.getByRole("link", { name: "Scenario lab", exact: true }).click();
  await expect(page).toHaveURL(/sector=Healthtech/);
  await expect(page).toHaveURL(/from=2020/);
  await expect(page.getByRole("button", { name: "Healthtech", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("combobox", { name: "First vintage" })).toHaveValue("2020");
  await expect(page.getByLabel("As of date")).toHaveValue("2026-11-23");
});

test("scenario presets, custom rescoring without an API, and explicit ties", async ({ page }) => {
  await page.route("**/api/scenario/**", (route) => route.abort());
  await page.goto("/?view=scenario&company=public_supie");
  const counts = page
    .locator("figure")
    .filter({ has: page.getByText("Qualifying peers by scenario", { exact: true }) });
  for (const [label, value] of [
    ["Recorded", 0],
    ["Business buyer", 4],
    ["Business + subscription", 5],
    ["Software", 3],
    ["Software + business", 7],
    ["Revenue", 0],
  ] as const)
    await expect(
      counts.getByRole("button", { name: `${label} · ${value} · Open details`, exact: true }),
    ).toBeVisible();
  const product = page.getByLabel("Product", { exact: true });
  const buyer = page.getByLabel("Buyer", { exact: true });
  await expect(product.locator("option:checked")).toHaveText("Food and beverage · recorded");
  await expect(product).toHaveAttribute("title", "food_beverage");
  await expect(buyer.locator("option:checked")).toHaveText("Households · recorded");
  await expect(buyer.locator("option:checked")).toHaveAttribute("title", "household");
  await counts.getByRole("button", { name: /Business buyer · 4/ }).click();
  await expect(page.getByText(/Hindsight · 4 qualifying peers/)).toBeVisible();
  await expect(buyer).toHaveValue("business");
  await expect(buyer).toHaveAttribute("title", "business");
  await page.getByLabel("Business model", { exact: true }).selectOption("subscription");
  await expect(counts.getByRole("button", { name: /Custom · 5/ })).toBeVisible();
  await expect(page.getByText(/4 tied at 0\.47 in the recorded ranking/)).toBeVisible();
  await expect(page.getByText("2,000 of 2,000", { exact: true }).first()).toBeVisible();
});

test("legacy links canonicalize in the production router", async ({ page }) => {
  test.skip(
    !process.env.VEE_STATIC && process.env.VEE_LEGACY_ROUTES !== "0",
    "Legacy regression server intentionally preserves old routes",
  );
  await page.goto("/?page=timemachine&company_id=public_supie&as_of=2021-11-09");
  await expect(page).toHaveURL(/view=profile/);
  await expect(page).toHaveURL(/company=public_supie/);
  await expect(page.getByRole("heading", { name: "Supie" })).toBeVisible();
  await page.goto("/?page=precedents");
  await expect(page).toHaveURL(/view=profile/);
  await page.goto("/?page=outcomes");
  await expect(page).toHaveURL(/view=cohort/);
});

test("profile ranks evidence-ready peers and defers the lower chart", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=profile&asof=2021-11-09");
  const nearest = page
    .locator(".vee-kpis > div")
    .filter({ hasText: "Nearest on product and customer" });
  await expect(nearest).toContainText("Social Club");
  await expect(nearest).toContainText("Product 0.018 · overall 0.524");
  await expect(
    page.getByText(
      "Closest product match, not enough evidence yet: Formus Labs, Inhibit Coatings. Research these next.",
      { exact: true },
    ),
  ).toBeVisible();

  const why = page
    .locator("figure")
    .filter({ has: page.getByText("Why no comps", { exact: true }) });
  const map = page.locator("figure").filter({ has: page.getByText("Peer map", { exact: true }) });
  await expect(map.locator("svg")).toBeVisible();
  await expect(why.locator("svg")).toHaveCount(0);
  for (const chart of [map, why]) {
    await chart.getByRole("button", { name: "View as table" }).click();
    const names = await chart.locator("tbody th").allTextContents();
    expect(names).toHaveLength(9);
    expect(names.slice(0, 3)).toEqual(["Social Club", "Parcelport", "First AML"]);
    expect(names).not.toContain("Formus Labs");
    expect(names).not.toContain("Inhibit Coatings Limited");
    await expect(chart.getByText("4 tied at 0.47", { exact: true })).toHaveCount(4);
    await chart.getByRole("button", { name: "View as chart" }).click();
  }
  await expect(why.locator("svg")).toBeVisible();
});

test("development curves label the selected companies and distinguish all three clocks", async ({
  page,
}) => {
  await page.goto("/?view=profile&asof=2021-11-09");
  const curve = page
    .locator("figure")
    .filter({ has: page.getByText("Development curves", { exact: true }) });
  const chart = curve.locator("svg");
  const labels = chart.locator('g[aria-label="text"] text');
  await expect(labels).toHaveCount(4);
  const names = await labels.evaluateAll((elements) =>
    elements.map((el) =>
      [...el.childNodes]
        .filter((node) => node.nodeName !== "title")
        .map((node) => node.textContent)
        .join(""),
    ),
  );
  expect(names).toEqual(["Supie", "Parcelport", "First AML", "Social Club"]);
  const palette = await labels.evaluateAll((elements) =>
    elements.map((el) => el.getAttribute("fill") ?? el.parentElement?.getAttribute("fill")),
  );
  expect(new Set(palette)).toEqual(new Set(["#254891", "#0e766e", "#8e3a78", "#9a4d14"]));

  const known = curve.getByRole("button", { name: /^First AML · Series B.*Known by date/ });
  const late = curve.getByRole("button", {
    name: /^Social Club · Register removal.*Happened before; source found later/,
  });
  const future = curve.getByRole("button", { name: /^Parcelport · Last seen active.*Hindsight/ });
  await expect(known).toHaveAttribute("fill", "#1e3a8a");
  await expect(late).toHaveAttribute("fill", "#fff");
  await expect(future).toBeVisible();
  await expect(chart.locator('g[aria-label="line"][stroke-dasharray="5 4"] path')).toHaveCount(1);
  await expect(chart.locator('g[aria-label="line"]:not([stroke-dasharray]) path')).toHaveCount(3);
  if (process.env.VEE_SCREENSHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await curve.scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve(process.env.VEE_SCREENSHOTS, "profile-curves-390.png") });
  }
  await late.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog").getByText(/Happened before; source found later/),
  ).toBeVisible();
});

test("cohort event strip scrolls all dated companies and preserves outcome sorting", async ({
  page,
}) => {
  await page.goto("/?view=cohort&asof=2026-11-23");
  const region = page.getByRole("region", { name: "Scroll company event timeline" });
  const entries = region.getByRole("button", { name: / · First round · / });
  await expect(entries).toHaveCount(55);
  const firstVintage = await entries.first().getAttribute("aria-label");
  expect(await region.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
    true,
  );
  await region.focus();
  await page.keyboard.press("PageDown");
  await expect.poll(() => region.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.getByLabel("Sort by").selectOption("outcome");
  await expect(entries).toHaveCount(55);
  await expect(entries.first()).not.toHaveAttribute("aria-label", firstVintage!);
  await expect(page.locator(".vee-cohort-table tbody tr")).toHaveCount(55);
  await page.locator(".vee-cohort-table thead th button", { hasText: "Company" }).click();
  await expect(page.locator(".vee-cohort-table thead th", { hasText: "Company" })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await page.locator(".vee-cohort-table thead th button", { hasText: "Company" }).click();
  await expect(page.locator(".vee-cohort-table thead th", { hasText: "Company" })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
});

test("profile reserves mobile plot space before evidence arrives", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let deliver!: () => void;
  const delay = new Promise<void>((resolve) => {
    deliver = resolve;
  });
  await page.route(/\/views\/(profile|overview)\/public_supie(?:\.json)?$/, async (route) => {
    await delay;
    await route.continue();
  });
  await page.goto("/?view=profile&asof=2021-11-09", { waitUntil: "domcontentloaded" });
  const loadingFrames = page
    .getByRole("status", { name: "Loading company evidence" })
    .locator(".vee-plot-frame");
  await expect(loadingFrames).toHaveCount(2);
  const reserved = (await loadingFrames.first().boundingBox())!.height;
  deliver();
  const profileFrames = page.locator(".vee-profile-hero .vee-plot-frame");
  await expect(profileFrames).toHaveCount(2);
  expect((await profileFrames.first().boundingBox())!.height).toBe(reserved);
  await expect(page.locator(".vee-profile-hero figure").first().locator("svg")).toBeVisible();
});

test("portfolio sandbox scouting card is interactive, accessible, and responsive", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=sandbox");

  await expect(page.locator('.vee-sandbox-banner [data-tier="simulated"]')).toContainText(
    "SIMULATED",
  );
  await expect(page.getByRole("heading", { name: "Kora Clinical" })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(5);
  await expect(page.locator(".vee-sb-decision-box")).toContainText("FOLLOW-ON");
  await expect(page.locator(".vee-sb-reason-chips")).toContainText("R1");
  await expect(page.locator(".vee-sb-comp-card")).toHaveCount(3);
  await expect(page.locator(".vee-sb-chip-row").first()).not.toContainText(/full-time|prototype/i);
  await expect(page.locator(".vee-sb-cond-card")).toContainText("Conditional Series A MOIC");
  await expect(page.locator(".vee-sb-trust-card")).toContainText("Parameter recovery");
  await expect(page.locator(".vee-sb-trust-card")).toContainText("Recovery RMSE at n=32");
  await expect(page.locator(".vee-sb-trust-card")).toContainText("90% interval coverage");
  await expect(page.locator(".vee-sb-trust-card")).not.toContainText("Self-check ROC-AUC");
  await expect(page.locator(".vee-sb-trust-card")).not.toContainText("Self-check Brier skill");
  await expect(page.locator(".vee-sb-trust-card")).toContainText(
    "not evidence of predictive skill",
  );
  await expect(page.getByRole("slider", { name: "Trajectory clock month" })).toHaveValue("36");
  if (process.env.VEE_SCREENSHOTS) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: resolve(process.env.VEE_SCREENSHOTS, "sandbox-1440.png") });
  }

  // Switch across HOLD (priced-out + extrapolation) and WATCHLIST (prior-only) pills.
  await page.getByRole("tab", { name: /Takahe Ledger/ }).click();
  await expect(page.getByRole("heading", { name: "Takahe Ledger" })).toBeVisible();
  await expect(page.locator(".vee-sb-decision-box")).toContainText("HOLD");
  await expect(page.locator(".vee-sb-reason-chips")).toContainText("R4");

  await page.getByRole("tab", { name: /Wai Sensors/ }).click();
  await expect(page.getByRole("heading", { name: "Wai Sensors" })).toBeVisible();
  await expect(page.locator(".vee-sb-warning-banner")).toBeVisible();

  await page.getByRole("tab", { name: /Paua Cart/ }).click();
  await expect(page.getByRole("heading", { name: "Paua Cart" })).toBeVisible();
  await expect(page.locator(".vee-sb-decision-box")).toContainText("WATCHLIST");
  const priorNotice = page.locator(".vee-sb-prior-notice");
  await expect(priorNotice).toBeVisible();
  await expect(priorNotice).toContainText("None of the nearest peers reached Series A");
  await expect(priorNotice).not.toContainText("series_a");
  await expect(priorNotice).not.toContainText("closed");

  // Switch back to Kora Clinical, test Comp Card spotlight, Gower drawer, and Fan Chart playback.
  await page.getByRole("tab", { name: /Kora Clinical/ }).click();
  await page.locator(".vee-sb-comp-card.ceiling").click();
  await expect(page.locator(".vee-sb-comp-card.ceiling")).toHaveClass(/highlighted/);
  await page.getByRole("button", { name: "Clear spotlight" }).click();

  await page
    .getByRole("button", { name: "See why this peer matches & its milestones" })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("How this match is scored (5 dimensions)")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /Replay \+16m→\+36m/ }).click();
  await expect
    .poll(async () =>
      Number(await page.getByRole("slider", { name: "Trajectory clock month" }).inputValue()),
    )
    .toBeGreaterThan(16);
  await page.getByRole("button", { name: "Full +36m" }).click();
  await expect(page.getByRole("slider", { name: "Trajectory clock month" })).toHaveValue("36");

  // Expand collapsible What-If drawer and test presets + Scenario Tilt.
  await page.locator(".vee-sb-whatif-summary").click();
  await page.getByRole("button", { name: "Rich Valuation ($35M Post)" }).click();
  await expect(page.locator(".vee-sb-delta-banner")).toBeVisible();
  await expect(page.locator(".vee-sb-delta-banner")).toContainText(/FOLLOW-ON → (HOLD|WATCHLIST)/);
  await page.getByRole("button", { name: "Tight Scenario Tilt" }).click();
  await expect(page.locator(".vee-sb-prob-card")).toContainText("Tight Market Tilt");
  await page.getByRole("button", { name: "Reset to Q4 baseline" }).click();
  await expect(page.locator(".vee-sb-delta-banner")).toHaveCount(0);
  await page.locator(".vee-sb-whatif-summary").click();

  // Accessibility & mobile layout check.
  expect(await seriousViolations(page)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(await seriousViolations(page)).toEqual([]);
  if (process.env.VEE_SCREENSHOTS) {
    await page.screenshot({ path: resolve(process.env.VEE_SCREENSHOTS, "sandbox-390.png") });
  }

  // Main navigation moves between Portfolio (simulated) and Companies (real) and back.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Companies" })
    .click();
  await expect(page).toHaveURL(/view=profile/);
  await expect(page.getByRole("heading", { name: "Supie" })).toBeVisible();
  await page.getByRole("button", { name: "Open Portfolio Sandbox" }).click();
  await expect(page).toHaveURL(/view=sandbox/);
  await expect(page.getByRole("heading", { name: "Kora Clinical" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("fund reserve rollup Monte Carlo, optimizer, sticky stress test, and bubble drilldown", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=rollup");

  await expect(page.getByRole("heading", { name: "Fund Reserve Rollup" })).toBeVisible();
  await expect(page.locator(".vee-sb-fund-kpi")).toHaveCount(5);
  await expect(page.locator(".vee-sb-fund-kpis")).toContainText("P(TVPI < 1.0x)");
  await expect(page.locator(".vee-sb-fund-kpis")).toContainText("CVaR 10%");
  const oosStrip = page.locator('.vee-sb-oos-strip[aria-label="Fresh-draw optimiser check"]');
  await expect(oosStrip).toBeVisible();
  await expect(oosStrip).toContainText("Fresh-draw check");
  await expect(oosStrip).toContainText("higher is better");
  await expect(oosStrip).toContainText("vs. Equal Pro-Rata");
  await expect(oosStrip).toContainText("vs. Naive Top-Odds");
  await expect(page.getByRole("group", { name: /Fund TVPI distribution histogram/ })).toBeVisible();
  await expect(page.locator(".vee-tornado-row")).toHaveCount(5);
  await expect(page.locator(".vee-sb-sensitivity")).toContainText("Copula tail (Student-t ν)");
  await expect(page.getByRole("region", { name: "Time-adjusted return metrics" })).toContainText(
    "Median IRR",
  );
  await expect(page.getByRole("region", { name: "Time-adjusted return metrics" })).toContainText(
    "Expected DPI",
  );
  await page.getByRole("button", { name: "Bridge at landmark L (100% loss on closure)" }).click();
  await expect(page.getByRole("region", { name: "Time-adjusted return metrics" })).toContainText(
    "100% loss on closure",
  );
  await expect(page.locator(".vee-sb-fund-kpis")).toContainText("CVaR 10%: 0.4");
  expect(await seriousViolations(page)).toEqual([]);
  await page.getByRole("button", { name: "Deploy at Series A" }).click();
  const scatter = page.getByRole("group", { name: "Portfolio risk versus return scatter plot" });
  await expect(scatter.locator('circle[role="button"]')).toHaveCount(5);
  await expect(scatter).toContainText("priced out at $29.5M post");
  await expect(page.locator(".vee-sb-trust-card")).toContainText("Parameter recovery");
  await expect(page.locator(".vee-sb-trust-card")).toContainText("Recovery RMSE at n=32");
  await expect(page.locator(".vee-sb-trust-card")).toContainText("90% interval coverage");
  await expect(page.locator(".vee-sb-trust-card")).not.toContainText("Self-check ROC-AUC");
  await expect(page.locator(".vee-sb-trust-card")).not.toContainText("Self-check Brier skill");
  if (process.env.VEE_SCREENSHOTS) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: resolve(process.env.VEE_SCREENSHOTS, "rollup-1440.png") });
  }

  // Switch between Optimised split, Equal Pro-Rata, and Naive Top-Odds.
  const koraSlider = page.getByRole("slider", { name: "Reserve allocation for Kora Clinical" });
  const pauaSlider = page.getByRole("slider", { name: "Reserve allocation for Paua Cart" });
  const takaheSlider = page.getByRole("slider", { name: "Reserve allocation for Takahe Ledger" });
  await expect(koraSlider).toHaveValue("2");
  await expect(pauaSlider).toHaveValue("0");

  await page.getByRole("button", { name: "Equal Pro-Rata ($1M each)" }).click();
  await expect(koraSlider).toHaveValue("1");
  await expect(pauaSlider).toHaveValue("1");

  await page.getByRole("button", { name: "Naive Top-Odds" }).click();
  await expect(takaheSlider).toHaveValue("1");

  await page.getByRole("button", { name: "Auto-optimise reserves" }).click();
  await expect(koraSlider).toHaveValue("2");
  await expect(takaheSlider).toHaveValue("0");

  // Sticky stress test: Tight Market Tilt preserves current allocations until Auto-optimise reserves is clicked.
  const fernSlider = page.getByRole("slider", { name: "Reserve allocation for FernHub Ops" });
  const fernBeforeTight = await fernSlider.inputValue();
  await page.getByRole("button", { name: "Tight Market Tilt" }).click();
  await expect(fernSlider).toHaveValue(fernBeforeTight);
  await page.getByRole("button", { name: "Auto-optimise reserves" }).click();

  // Accessibility & mobile layout check.
  expect(await seriousViolations(page)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(await seriousViolations(page)).toEqual([]);
  if (process.env.VEE_SCREENSHOTS) {
    await page.getByRole("button", { name: "Baseline (1.0x)" }).click();
    await page.getByRole("button", { name: "Auto-optimise reserves" }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: resolve(process.env.VEE_SCREENSHOTS, "rollup-390.png") });
  }

  // Clicking a scatter plot bubble drills down to that startup's Scouting Card.
  await page.getByRole("button", { name: /Open Takahe Ledger Scouting Card/ }).click();
  await expect(page).toHaveURL(/view=sandbox/);
  await expect(page).toHaveURL(/company=sb_takahe_ledger/);
  await expect(page.getByRole("heading", { name: "Takahe Ledger" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("all six analytics views load cleanly with zero 404s or console errors", async ({ page }) => {
  const failedRequests: string[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) {
      failedRequests.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const routes = [
    ...(process.env.VEE_STATIC ? [{ url: "/", heading: "Supie" }] : []),
    { url: "/?view=sandbox", heading: "Kora Clinical" },
    { url: "/?view=rollup", heading: "Fund Reserve Rollup" },
    { url: "/?view=profile&asof=2021-11-09", heading: "Supie" },
    { url: "/?view=cohort&asof=2026-11-23", heading: "Cohort explorer" },
    { url: "/?view=scenario&company=public_supie", heading: "Scenario lab" },
    { url: "/?view=method", heading: "Method lab" },
  ];

  for (const { url, heading } of routes) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  if (process.env.VEE_STATIC) {
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(/script-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
  }
  expect(failedRequests).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("front door has three views and every number and chart carries a data-tier badge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=profile&asof=2021-11-09");
  const main = page.getByRole("navigation", { name: "Main" });
  await expect(main.getByRole("link")).toHaveText(["Companies", "Cohort", "Portfolio"]);
  await expect(main.getByRole("link", { name: "Companies" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Real views: every KPI tile and every figure is labelled REAL · AI-checked.
  for (const url of ["/?view=profile&asof=2021-11-09", "/?view=cohort&asof=2026-11-23"]) {
    await page.goto(url);
    await expect(page.locator(".vee-main figure").first()).toBeVisible();
    const tiles = await page.locator(".vee-kpis > div").count();
    expect(tiles).toBeGreaterThan(0);
    await expect(page.locator(".vee-kpis > div [data-tier]")).toHaveCount(tiles);
    const figures = await page.locator(".vee-main figure").count();
    await expect(page.locator(".vee-main figure .vee-figure-heading [data-tier]")).toHaveCount(
      figures,
    );
    await expect(page.locator(".vee-main [data-tier]:not([data-tier='ai_checked'])")).toHaveCount(
      0,
    );
    await expect(page.locator(".vee-banner [data-tier='ai_checked']")).toContainText(
      "REAL · AI-checked",
    );
  }

  // Portfolio is simulated end to end and has its own second-level tabs.
  await main.getByRole("link", { name: "Portfolio" }).click();
  await expect(page).toHaveURL(/view=sandbox/);
  const portfolioTabs = page.getByRole("navigation", { name: "Portfolio views" });
  await expect(portfolioTabs.getByRole("link")).toHaveText([
    "Scouting card",
    "Fund reserve rollup",
  ]);
  await expect(page.locator(".vee-main [data-tier]:not([data-tier='simulated'])")).toHaveCount(0);
  await portfolioTabs.getByRole("link", { name: "Fund reserve rollup" }).click();
  await expect(page.getByRole("heading", { name: "Fund Reserve Rollup" })).toBeVisible();
  await expect(page.locator(".vee-main [data-tier]:not([data-tier='simulated'])")).toHaveCount(0);

  // Method is secondary: reachable from the header, with Scenario lab beside it.
  await page.getByRole("link", { name: "Method", exact: true }).click();
  const methodTabs = page.getByRole("navigation", { name: "Method views" });
  await expect(methodTabs.getByRole("link")).toHaveText(["Method lab", "Scenario lab"]);
  await expect(page.getByRole("heading", { name: "Method lab" })).toBeVisible();
  await expect(main.locator('a[aria-current="page"]')).toHaveCount(0);

  // Honesty guard: no human has reviewed a showcase source yet, so the "reviewed" tier must not
  // appear. Remove this assertion when the first named human review is logged.
  for (const url of ["/?view=profile", "/?view=cohort", "/?view=method", "/?view=sandbox"]) {
    await page.goto(url);
    await expect(page.locator(".vee-main").first()).toBeVisible();
    await expect(page.locator("[data-tier='reviewed']")).toHaveCount(0);
  }
});

test("all six analytics views pass WCAG 2.2 AA axe checks at desktop and mobile", async ({
  page,
}) => {
  const routes = [
    { url: "/?view=profile&asof=2021-11-09", heading: "Supie" },
    { url: "/?view=cohort&asof=2026-11-23", heading: "Cohort explorer" },
    { url: "/?view=scenario&company=public_supie", heading: "Scenario lab" },
    { url: "/?view=method", heading: "Method lab" },
    { url: "/?view=sandbox", heading: "Kora Clinical" },
    { url: "/?view=rollup", heading: "Fund Reserve Rollup" },
  ];
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const { url, heading } of routes) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      expect(
        await seriousViolations(page),
        `${url} at ${viewport.width}x${viewport.height}`,
      ).toEqual([]);
    }
  }
});

test("cohort empty state guides recovery when filters match zero companies", async ({ page }) => {
  await page.goto("/?view=cohort&asof=2026-11-23");
  await expect(page.getByRole("heading", { name: "Cohort explorer" })).toBeVisible();
  await page.getByLabel("As of date").fill("2012-01-01");
  await expect(page.getByText("No companies match these filters")).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
});

test("showcase dossier renders all 10 companies with sourced timeline, playback and WCAG 2.2 AA", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=profile&asof=2021-11-09");
  await expect(page.getByRole("heading", { name: "Supie" })).toBeVisible();
  // Wait for showcase.json to fill the picker; a one-shot read can run before it loads.
  await expect(
    page.getByRole("combobox", { name: "Company", exact: true }).locator("option"),
  ).toHaveCount(10);
  const supieDossier = page.getByRole("region", {
    name: "Supie sourced timeline and open questions",
  });
  await expect(supieDossier).toBeVisible();
  // No hindsight by default: the 2023 liquidation stays hidden at a 2021 playback date.
  await expect(page.getByText("Verified closure case")).toHaveCount(0);
  await expect(supieDossier.getByText(/ceased trading/)).toHaveCount(0);
  const reveal = supieDossier.getByRole("button", { name: /Reveal what happened next/ });
  await reveal.click();
  await expect(supieDossier.getByText(/ceased trading/)).toBeVisible();
  await expect(page.getByText("Verified closure case")).toBeVisible();
  const correction = supieDossier.getByRole("link", { name: "Request a correction" });
  await expect(correction).toHaveAttribute(
    "href",
    /evidence-correction\.yml&title=%5BEvidence%5D%20Supie/,
  );
  await supieDossier.getByRole("button", { name: /Hide what happened after/ }).click();
  await expect(supieDossier.getByText(/ceased trading/)).toHaveCount(0);
  await page.locator(".vee-source-chip").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Passage locator")).toBeVisible();
  await page.keyboard.press("Escape");

  // Standalone showcase dossier (outside strict cohort snapshot scope).
  await page.getByRole("combobox", { name: "Company", exact: true }).selectOption("alimetry");
  await expect(page.getByRole("heading", { name: "Alimetry" })).toBeVisible();
  await expect(page.getByText("No comparable-peer score yet")).toBeVisible();
  await expect(page.locator("[data-tier='reviewed']")).toHaveCount(0);
  await expect(page.locator(".vee-main [data-tier]:not([data-tier='ai_checked'])")).toHaveCount(0);
  const text = await page.locator(".vee-app").textContent();
  expect(text).not.toMatch(forbidden);
  expect(text).not.toMatch(/\b(FOLLOW-ON|WATCHLIST|HOLD)\b/);
  await page.getByRole("button", { name: "First event", exact: true }).click();
  await expect(
    page.locator(".vee-dossier-buckets > div").filter({ hasText: "After playback" }).locator("dd"),
  ).toHaveText("1");
  await page.getByText("Show method & source record").click();
  await expect(page.locator(".vee-dossier-record-list li").first()).toBeVisible();
  if (process.env.VEE_SCREENSHOTS) {
    await page.screenshot({
      path: resolve(process.env.VEE_SCREENSHOTS, "showcase-alimetry-1440.png"),
    });
  }
  expect(await seriousViolations(page)).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  if (process.env.VEE_SCREENSHOTS) {
    await page.screenshot({
      path: resolve(process.env.VEE_SCREENSHOTS, "showcase-alimetry-390.png"),
    });
  }
  expect(await seriousViolations(page)).toEqual([]);
});

test("scouting card exit tree assumption edits recompute MOIC and reserve signal", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=sandbox");

  const condCard = page.locator(".vee-sb-cond-card");
  const decisionBox = page.locator(".vee-sb-decision-box");
  const exitStatus = page.locator(".vee-sb-exit-tree-status");

  await expect(condCard).toContainText("Assumption (unsourced)");
  await expect(decisionBox).toContainText("FOLLOW-ON");
  await expect(decisionBox).toContainText("3.54x");
  await expect(condCard).toContainText("3.54x");

  const breakoutInput = page.getByLabel("Breakout probability (%)");
  await breakoutInput.fill("10");

  await expect(page.getByLabel("Modest exit probability (%)")).toHaveValue("62");
  await expect(page.getByLabel("Write-off probability (%)")).toHaveValue("28");
  await expect(decisionBox).toContainText("1.89x");
  await expect(condCard).toContainText("1.89x");
  await expect(decisionBox).toContainText("HOLD");
  await expect(exitStatus).toContainText("HOLD");
  await expect(exitStatus).toContainText("was FOLLOW-ON");

  await page.getByRole("button", { name: "Reset exit tree" }).click();
  await expect(breakoutInput).toHaveValue("36");
  await expect(decisionBox).toContainText("3.54x");
  await expect(decisionBox).toContainText("FOLLOW-ON");
  expect(await seriousViolations(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("bring-your-own portfolio CSV runs entirely client-side with zero network calls and WCAG 2.2 AA", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 960 });

  // Preload both lazy Portfolio chunks and sandbox.json before cutting the network.
  await page.goto("/?view=rollup");
  await expect(page.getByRole("heading", { name: "Fund Reserve Rollup" })).toBeVisible();
  await page.getByRole("link", { name: "Scouting card" }).click();
  await expect(page.getByRole("heading", { name: "Kora Clinical" })).toBeVisible();
  await page.getByRole("button", { name: "Upload portfolio CSV" }).click();
  await expect(page.getByRole("region", { name: "Bring your own portfolio CSV" })).toBeVisible();

  const blocked: string[] = [];
  await page.route("**/*", (route) => {
    blocked.push(route.request().url());
    return route.abort("blockedbyclient");
  });

  // Malformed CSV shows a plain-English validation alert with zero network calls.
  await page.getByLabel("Choose portfolio CSV file").setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("company_name,sector\nBroken Co,healthtech\n", "utf-8"),
  });
  await expect(page.getByRole("alert")).toContainText("Missing required CSV column");
  expect(blocked).toEqual([]);

  // Valid 3-company CSV updates Scouting Card and Reserve Rollup entirely in memory.
  const validCsv = [
    "company_name,sector,months_since_seed,arr_m,entry_post_money_m,next_post_money_m,initial_check_m,follow_on_check_m,burn_multiple,yoy_growth,ndr_pct",
    "Aroha Bio,healthtech,16,0.95,4.8,18,0.75,1.5,1.55,140%,116%",
    "Kauri Cloud,enterprise_software,18,1.15,5.5,24,0.8,1.5,1.95,110%,109%",
    "Tui Robotics,agritech,14,0.42,4.2,14,0.6,1.2,2.8,65%,96%",
  ].join("\n");
  await page.getByLabel("Choose portfolio CSV file").setInputFiles({
    name: "my-seed-book.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(validCsv, "utf-8"),
  });

  await expect(page.locator('.vee-sandbox-banner [data-tier="simulated"]')).toContainText(
    "SIMULATED",
  );
  await expect(page.locator(".vee-sandbox-banner")).toContainText(
    "my-seed-book.csv (3 companies · browser-only",
  );
  await expect(page.getByRole("tab")).toHaveCount(3);
  await page.getByRole("tab", { name: /Kauri Cloud/ }).click();
  // Decision 17: an imported company may be real, so no signal or signal wording may appear,
  // including in colours, accessible names and tooltips.
  const expectNoSignals = async () => {
    const surface = page.locator(".vee-sandbox-surface");
    await expect(surface).toBeVisible();
    const html = await surface.innerHTML();
    expect(html).not.toMatch(/FOLLOW-ON|WATCHLIST|\bHOLD\b/);
    expect(html).not.toMatch(
      /posture|follow-on candidate|selective hold|priced.out|vee-sb-(signal|pill-tag|inline-signal)/i,
    );
  };
  for (const name of [/Aroha Bio/, /Tui Robotics/, /Kauri Cloud/]) {
    await page.getByRole("tab", { name }).click();
    await expectNoSignals();
  }
  await expect(page.locator(".vee-sb-decision-box")).toContainText(
    "No reserve signal is shown for imported companies",
  );
  // The URL reaches the host on reload, so it must not carry an imported name.
  expect(page.url()).toContain("company=byo-2");
  expect(page.url().toLowerCase()).not.toContain("kauri");
  await expect(page.getByRole("heading", { name: "Kauri Cloud" })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.getByRole("link", { name: "Fund reserve rollup" }).click();
  await expect(page.getByRole("heading", { name: "Fund Reserve Rollup" })).toBeVisible();
  await expect(
    page.locator('.vee-sb-oos-strip[aria-label="Fresh-draw optimiser check"]'),
  ).toContainText("Fresh-draw check");
  const scatter = page.getByRole("group", { name: "Portfolio risk versus return scatter plot" });
  await expect(scatter.locator('circle[role="button"]')).toHaveCount(3);
  await expectNoSignals();
  expect(await seriousViolations(page)).toEqual([]);

  // A second import with the same filename and row count must replace the first one fully,
  // and unrecognised categories must be reported.
  await page.getByRole("button", { name: "Upload portfolio CSV" }).click();
  await page.getByLabel("Choose portfolio CSV file").setInputFiles({
    name: "my-seed-book.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      validCsv
        .replace("Aroha Bio,healthtech,16,0.95", "Rata Labs,space_magic,16,0.05")
        .replace("140%,116%", "5%,60%"),
      "utf-8",
    ),
  });
  await expect(page.getByRole("status").filter({ hasText: "Imported with notes" })).toContainText(
    'unrecognised sector "space_magic"',
  );
  await expect(scatter.locator('circle[role="button"]')).toHaveCount(3);
  await expect(page.locator(".vee-sandbox-surface")).toContainText("Rata Labs");
  await expect(page.locator(".vee-sb-bench-card").nth(1)).toContainText("($1.7M each)");
  const headline = page.locator(".vee-sb-fund-kpis");
  const beforeOptimise = await headline.innerText();
  await page.getByRole("button", { name: /Auto-optimise/ }).click();
  expect(await headline.innerText()).toBe(beforeOptimise);

  await page.getByRole("button", { name: "Reset to demo portfolio" }).click();
  await expect(scatter.locator('circle[role="button"]')).toHaveCount(5);
  await expect(page.locator(".vee-sb-alloc-list .vee-sb-pill-tag")).toHaveCount(5);

  expect(blocked).toEqual([]);
  expect(errors).toEqual([]);
});
