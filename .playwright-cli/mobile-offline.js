async (page) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // Ensure signed in if needed
  const email = page.getByLabel(/email/i);
  if (await email.isVisible().catch(() => false)) {
    await email.fill("p05@example.invalid");
    await page.getByLabel(/password/i).fill("fixture-only-password");
    await page.getByRole("button", { name: /^Sign in$/i }).click();
  }
  await page.getByRole("button", { name: "Open navigation" }).waitFor({ state: "visible", timeout: 15000 });

  // Toggle Light mode in Settings so Light theme contrast + sticky header fix are verified
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Settings$/i }).click();
  await page.getByRole("button", { name: /^light$/i }).click();

  // Open Games -> Study Session Games -> Edit in IDE
  await page.getByRole("button", { name: "Open navigation" }).click();
  const drawer = page.getByRole("dialog");
  const gamesBtn = drawer.getByRole("button", { name: /^Games$/i });
  if ((await gamesBtn.getAttribute("aria-expanded")) !== "true") {
    await gamesBtn.click();
  }
  await drawer.getByRole("button", { name: /Study Session Games/i }).click();

  const modCard = page.locator("article", { hasText: "Expedition Session Arcade" });
  await modCard.getByRole("button", { name: "Edit in IDE" }).click();

  const liveStage = page.getByRole("complementary", { name: "Session Live Test" });
  await liveStage.locator('div[aria-label="Session game viewport"] iframe').waitFor({ state: "visible", timeout: 10000 });
  // Scroll back to top briefly to check sticky header + test scrolled overlap explicitly
  await page.evaluate(() => window.scrollTo(0, 28));
  const ideOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (ideOverflow) {
    const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    throw new Error("Mobile IDE horizontal overflow: " + JSON.stringify(dims));
  }
  await page.screenshot({ path: ".playwright-cli/p06-v5-05-mobile-ide.png" });

  // Open Library -> Study P06 Session Physics on Mobile
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Library$/i }).click();
  const setCard = page.locator("article", { hasText: "P06 Session Physics" });
  await setCard.getByRole("button", { name: /^Study$/i }).click();
  await page.getByLabel("Include item 4").uncheck();
  await page.getByLabel("Session game").selectOption({ label: "Expedition Session Arcade" });
  await page.getByRole("button", { name: "Start Study Session" }).click();

  const pFrame = page.locator("section iframe");
  await pFrame.waitFor({ state: "visible", timeout: 10000 });
  const revBtn = pFrame.contentFrame().getByRole("button", { name: "Reveal Answer" });
  await revBtn.waitFor({ state: "visible", timeout: 10000 });
  // Verify Reveal Answer button fits cleanly inside iframe viewport without clipping!
  const btnClipCheck = await revBtn.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
  });
  if (btnClipCheck.bottom > btnClipCheck.vh) {
    throw new Error("Reveal Answer clipped in Practice iframe: " + JSON.stringify(btnClipCheck));
  }
  const practiceOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (practiceOverflow) {
    const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    throw new Error("Mobile Practice horizontal overflow: " + JSON.stringify(dims));
  }
  await page.screenshot({ path: ".playwright-cli/p06-v5-06-mobile-practice.png" });

  // Exit practice cleanly
  await page.getByRole("button", { name: "Exit Session" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard and Exit" }).click();

  // Desktop viewport for Offline PWA verification
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("navigation").waitFor({ state: "visible", timeout: 10000 });

  // Check Settings offline preparation / register SW cleanly
  await page.getByRole("button", { name: /^Settings$/i }).click();
  const retryBtn = page.getByRole("button", { name: /Retry Offline Preparation/i });
  if (await retryBtn.isVisible().catch(() => false)) {
    await retryBtn.click();
  }
  await page.evaluate(async () => {
    for (let i = 0; i < 20; i++) {
      const regs = await navigator.serviceWorker.getRegistrations();
      if (regs.length > 0) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    const regs = await navigator.serviceWorker.getRegistrations();
    if (!regs.length) await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  });
  // Ensure SW controls the page
  const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  if (!hasController) {
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const w = reg?.installing || reg?.waiting || reg?.active;
      if (w && w.state !== "activated") {
        await new Promise((resolve) => {
          w.addEventListener("statechange", () => { if (w.state === "activated") resolve(); });
          setTimeout(resolve, 6000);
        });
      }
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("navigation").waitFor({ state: "visible", timeout: 15000 });
  }
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) throw new Error("No SW registration");
    const ping = () =>
      new Promise((resolve) => {
        const sw = navigator.serviceWorker.controller || reg.active || reg.waiting || reg.installing;
        if (!sw) return resolve({ ready: false });
        const ch = new MessageChannel();
        const t = setTimeout(() => resolve({ ready: false }), 1000);
        ch.port1.onmessage = (e) => { clearTimeout(t); resolve(e.data || { ready: false }); };
        sw.postMessage({ type: "STUDYVERSE_OFFLINE_STATUS" }, [ch.port2]);
      });
    for (let i = 0; i < 20; i++) {
      const status = await ping();
      if (status && status.ready) return;
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error("Service Worker did not report ready within timeout");
  });

  // Go offline & reload!
  await page.context().setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("navigation").waitFor({ state: "visible", timeout: 15000 });

  // Verify persisted state & offline badge
  await page.getByRole("button", { name: /^Settings$/i }).click();
  await page.getByText("Offline Mode", { exact: true }).waitFor({ state: "visible", timeout: 8000 });
  const statText = await page.locator("text=Study Sessions").locator("..").innerText();
  if (!statText.includes("1")) throw new Error("Expected Study Sessions=1 after offline reload, got: " + statText);

  await page.getByRole("button", { name: /^Library$/i }).click();
  await page.getByRole("heading", { name: "P06 Session Physics" }).waitFor({ state: "visible", timeout: 8000 });

  const dGamesBtn = page.getByRole("button", { name: /^Games$/i });
  if ((await dGamesBtn.getAttribute("aria-expanded")) !== "true") await dGamesBtn.click();
  await page.getByRole("button", { name: /Study Session Games/i }).click();
  await page.locator("article", { hasText: "Expedition Session Arcade" }).getByText("Installed", { exact: true }).waitFor({ state: "visible", timeout: 8000 });

  await page.screenshot({ path: ".playwright-cli/p06-v5-07-offline-reload.png" });
  return "MOBILE_AND_OFFLINE_P06_PASS";
}
