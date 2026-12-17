import { test, expect } from "@playwright/test";
import "dotenv/config";
test("search, sign in, reserve, pay and cancel", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue(
    "New Delhi",
  );
  await page.screenshot({
    path: ".local/home-" + page.viewportSize()!.width + ".png",
  });
  await page.getByText("Search trains").click();
  await page.getByText("Sign in to book").first().click();
  await page.getByLabel("email", { exact: true }).fill("user@railtrack.test");
  await page
    .getByLabel("password", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Book", exact: true }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Demo Rider");
  await page.getByText("Hold seats", { exact: false }).click();
  await page.getByText("Simulate payment", { exact: false }).click();
  await expect(page.getByText("Download PDF")).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Cancel ticket").click();
  await expect(page.getByText(/Full simulated refund/)).toBeVisible();
});
test("layout and tracking", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Search trains")).toBeVisible();
  await page.screenshot({
    path: ".local/layout-" + page.viewportSize()!.width + ".png",
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  await page.goto("/track");
  await expect(page.getByText("Simulation · accelerated")).toBeVisible();
  await expect(page.getByText(/Streaming/)).toBeVisible({ timeout: 10000 });
});
