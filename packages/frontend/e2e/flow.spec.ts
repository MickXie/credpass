// Full demo flow through the real UI (HANDOFF 4.3):
// bind -> apply -> admin approve -> attest -> prove & borrow -> repay -> default -> new wallet still sees the default.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { privateKeyToAccount } from "viem/accounts";
import { DEMO_ACCOUNTS } from "../src/demoAccounts";
import { ANVIL_RPC } from "../playwright.config";

const addr = (label: string) => privateKeyToAccount(DEMO_ACCOUNTS.find((a) => a.label === label)!.key).address;

const ADMIN = "管理員（部署者）";
const LANDLORD = "海大租屋房東";
const PLATFORM = "接案平台 Demo";
const MING = "小明（學生）";
const HUA = "阿華（接案者）";
const HUA_NEW = "阿華的新錢包";

const SHOTS = fileURLToPath(new URL("../../../docs/figures/screens/", import.meta.url));
async function shot(page: Page, name: string) {
  if (!process.env.CAPTURE) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true });
}

/** Switch the demo account and wait until the header shows it with the expected binding state. */
async function as(page: Page, label: string, bound?: boolean) {
  await page.getByLabel("選擇帳號").selectOption({ label });
  const a = addr(label);
  const badge = page.locator(`.addr[title="${a}"]`);
  await expect(badge).toBeVisible();
  if (bound !== undefined) await expect(badge).toContainText(bound ? "已綁定 ME ID" : "未綁定");
}

/** Click and wait for a new ✔ entry in the on-chain action log; fail fast on a new ✘ entry. */
async function act(page: Page, target: Locator, label: string | RegExp, timeout = 60_000) {
  const ok = page.locator(".txlog li.ok", { hasText: label });
  const bad = page.locator(".txlog li.bad");
  const [okBefore, badBefore] = [await ok.count(), await bad.count()];
  await target.click();
  await expect
    .poll(
      async () => {
        if ((await bad.count()) > badBefore) throw new Error(`UI reported a failure: ${await bad.first().innerText()}`);
        return ok.count();
      },
      { timeout },
    )
    .toBeGreaterThan(okBefore);
}

async function bind(page: Page) {
  await act(page, page.getByRole("button", { name: "綁定 ME ID" }), "綁定 ME ID");
  await expect(page.locator(".addr")).toContainText("已綁定 ME ID");
}

async function attest(page: Page, holder: string, kind: string, positive = true) {
  await page.getByPlaceholder("0x…").fill(addr(holder));
  await expect(page.getByText(/ME ID 鍵 \d+/)).toBeVisible();
  await page.locator("section", { hasText: "簽發履約紀錄" }).locator("select").selectOption({ label: kind });
  await page.getByLabel(positive ? /正面（履約）/ : /負面（違約）/).check();
  await act(page, page.getByRole("button", { name: "簽發", exact: true }), "加密投遞紀錄明文給持有者");
}

async function rpc(method: string, params: unknown[] = []) {
  const res = await fetch(ANVIL_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
}

test("full CredPass flow: good credit borrows at 50%, a default follows the ME ID to a new wallet", async ({ page }) => {
  await test.step("holders bind their ME ID", async () => {
    await page.goto("/me");
    await as(page, MING, false);
    await shot(page, "01-bind");
    await bind(page);
    await as(page, HUA, false);
    await bind(page);
  });

  await test.step("issuers bind and apply (stake 0.01 MEC)", async () => {
    await page.goto("/issuer");
    for (const issuer of [LANDLORD, PLATFORM]) {
      await as(page, issuer, false);
      await bind(page);
      await act(page, page.getByRole("button", { name: "申請成為簽發方" }), `申請成為簽發方「${issuer}」`);
      await expect(page.getByText("等待管理員核准")).toBeVisible();
    }
  });

  await test.step("admin approves: landlord tier 2, platform tier 3", async () => {
    await as(page, ADMIN, false);
    for (const [issuer, tier] of [[LANDLORD, "2"], [PLATFORM, "3"]] as const) {
      const row = page.locator(".admin tr", { hasText: issuer });
      await row.locator("select").selectOption(tier);
      await act(page, row.getByRole("button", { name: "核准" }), "核准簽發方");
      await expect(row).toContainText(`已啟用（等級 ${tier}）`);
    }
    await shot(page, "02-admin-approve");
  });

  await test.step("issuers attest (only commitments go on chain, plaintext is encrypted to the holder)", async () => {
    await as(page, LANDLORD, true);
    await attest(page, MING, "準時繳租");
    await attest(page, MING, "準時繳租");
    await as(page, PLATFORM, true);
    await attest(page, MING, "準時交件");
    await attest(page, HUA, "準時交件");
    await shot(page, "03-issuer-attest");
  });

  await test.step("小明 sees his passport, score >= 80, computed only in the browser", async () => {
    await page.goto("/me");
    await as(page, MING, true);
    await expect(page.getByRole("heading", { name: /紀錄（3 \/ 32）/ })).toBeVisible();
    await expect(page.locator(".passport")).toContainText("良好信用");
    const score = Number(await page.locator(".score .big").innerText());
    expect(score).toBeGreaterThanOrEqual(80);
    await shot(page, "04-passport");
  });

  await test.step("小明 proves score >= 80 in the browser and borrows 1 MEC with 0.5 MEC collateral", async () => {
    await page.goto("/lend");
    await as(page, MING, true);
    const prove = page.getByRole("button", { name: /^出示證明（分數 ≥ 80）借款/ });
    await act(page, prove, "借款 1 MEC，抵押 0.5 MEC", 120_000);
    await expect(page.locator(".txlog")).toContainText("產生證明「分數 ≥ 80」");
    await shot(page, "05-borrow-with-proof");
    await act(page, page.getByRole("button", { name: "還款" }), /還款 #0/);
  });

  await test.step("阿華 borrows without a proof at 150% and lets the loan go overdue", async () => {
    await as(page, HUA, true);
    await act(page, page.getByRole("button", { name: "直接借款" }), "借款 1 MEC，抵押 1.5 MEC");
    await rpc("evm_increaseTime", [301]);
    await rpc("evm_mine");
    await page.reload();
    await as(page, MING, true); // anyone may mark an overdue loan
    await expect(page.getByText("已逾期")).toBeVisible();
    await act(page, page.getByRole("button", { name: "標記違約" }), /標記 #1 違約/);
    await shot(page, "06-default");
  });

  await test.step("阿華's NEW wallet binds to the same ME ID and inherits the default", async () => {
    await page.goto("/me");
    await as(page, HUA_NEW, false);
    await bind(page);
    const table = page.locator("table");
    await expect(table.locator(".neg", { hasText: "負面" })).toHaveCount(1);
    await expect(table.locator(".pos", { hasText: "正面" })).toHaveCount(1);
    await expect(page.locator(".passport")).toContainText("未達門檻");
    await shot(page, "07-new-wallet-inherits-default");

    await page.goto("/lend");
    await as(page, HUA_NEW, true);
    await expect(page.getByText("目前分數未達 60，只能用 150% 抵押借款。")).toBeVisible();
    await expect(page.getByRole("button", { name: /^出示證明/ })).toHaveCount(0);
  });
});
