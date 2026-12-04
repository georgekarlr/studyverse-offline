async (page) => {
  const email = page.getByLabel(/email/i);
  if (await email.isVisible().catch(() => false)) {
    await email.fill("p05@example.invalid");
    await page.getByLabel(/password/i).fill("fixture-only-password");
    await page.getByRole("button", { name: /^Sign in$/i }).click();
  }
  await page.getByRole("navigation").waitFor({ state: "visible", timeout: 15000 });

  // Verify inactive integration types remain hidden
  const advCount = await page.getByRole("button", { name: /Study Adventure/i }).count();
  const indCount = await page.getByRole("button", { name: /Independent Games/i }).count();
  if (advCount !== 0 || indCount !== 0) {
    throw new Error(`Unexpected inactive integration nav items: adv=${advCount}, ind=${indCount}`);
  }

  // Import 4-type Study Set in Library
  await page.getByRole("button", { name: /^Library$/i }).click();
  await page.getByRole("button", { name: /Import JSON/i }).first().click();
  await page.getByLabel(/Study Set Title/i).fill("P06 Session Physics");
  const jsonPayload = JSON.stringify({
    studyverse_metadata: { schema_version: 1, title: "P06 Session Physics", subject: "Physics" },
    items: [
      { item_type: "flashcard", content: { front: "Speed of light symbol", back: "c" }, answer_key: { grading_policy: "completion" } },
      { item_type: "multiple_choice", content: { question: "Negative subatomic particle?", options: [{ id: "a", text: "Proton" }, { id: "b", text: "Electron" }] }, answer_key: { grading_policy: "auto", evaluator: { strategy: "single_choice", correct_choice_id: "b" } } },
      { item_type: "short_answer", content: { question: "One-letter symbol for speed of light?" }, answer_key: { grading_policy: "auto", evaluator: { strategy: "exact_text", expected: "c" } } },
      { item_type: "multiple_select", content: { question: "Scalar quantities?", options: [{ id: "a", text: "Speed" }, { id: "b", text: "Velocity" }, { id: "c", text: "Mass" }] }, answer_key: { grading_policy: "auto", evaluator: { strategy: "multiple_select", correct_choice_ids: ["a", "c"] } } }
    ]
  });
  await page.locator("#import-json-text").fill(jsonPayload);
  await page.getByRole("button", { name: /^Import Study Set$/i }).click();
  await page.locator("#import-set-title").waitFor({ state: "hidden", timeout: 10000 });
  await page.locator('input[value="P06 Session Physics"]').waitFor({ state: "visible", timeout: 10000 });

  // Navigate to Games -> Study Session Games (Games defaults to expanded)
  const gamesBtn = page.getByRole("button", { name: /^Games$/i });
  if ((await gamesBtn.getAttribute("aria-expanded")) !== "true") {
    await gamesBtn.click();
  }
  await page.getByRole("button", { name: /Study Session Games/i }).click();
  await page.getByRole("button", { name: /New Game Module/i }).click();

  // Step 1: Select React
  await page.getByRole("button", { name: /React/i }).first().click();
  await page.screenshot({ path: ".playwright-cli/p06-v4-01-ide-wizard.png" });
  await page.getByRole("button", { name: /Next: Select Study Item Support/i }).click();

  // Step 2: Select Flashcard, Multiple Choice, Question and Answer
  const wantTypes = ["Flashcard", "Multiple Choice", "Question and Answer"];
  for (const label of wantTypes) {
    const btn = page.getByRole("button", { name: new RegExp("^" + label) });
    const pressed = await btn.getAttribute("aria-pressed");
    if (pressed !== "true") await btn.click();
  }
  await page.getByRole("button", { name: /Next: Code & Live Test/i }).click();

  // Step 3: Name & Live Test
  await page.getByLabel("Game name").fill("Expedition Session Arcade");
  const stage = page.getByRole("complementary", { name: "Session Live Test" });
  const frameLocator = stage.locator('div[aria-label="Session game viewport"] iframe');
  await frameLocator.waitFor({ state: "visible", timeout: 10000 });
  const guest = frameLocator.contentFrame();
  await guest.getByRole("button", { name: "Reveal Answer" }).waitFor({ state: "visible", timeout: 10000 });
  await guest.getByRole("button", { name: "Reveal Answer" }).click();
  await guest.getByRole("button", { name: "Mark as Reviewed" }).click();
  await stage.locator("p", { hasText: /^Item 1 of 3 · 1 answered/ }).waitFor({ state: "visible", timeout: 8000 });

  // Switch Answer checking to after_answering (tests serialized single-iframe swap!)
  await stage.getByLabel("Answer checking").selectOption("after_answering");
  await page.waitForFunction(() => document.querySelectorAll('div[aria-label="Session game viewport"] iframe').length === 1, null, { timeout: 8000 });
  await guest.getByRole("button", { name: "Reveal Answer" }).waitFor({ state: "visible", timeout: 10000 });

  // Tag iframe DOM node with identity token to assert persistence across Next
  await frameLocator.evaluate((el) => { el.__p06Identity = "persist-live-test"; });

  // Complete item 1 (Flashcard)
  await guest.getByRole("button", { name: "Reveal Answer" }).click();
  await guest.getByRole("button", { name: "Mark as Reviewed" }).click();
  await stage.getByRole("button", { name: "Next" }).click();

  // Item 2 (Multiple Choice: 5 + 3 -> 8)
  await guest.getByRole("button", { name: "8" }).waitFor({ state: "visible", timeout: 8000 });
  await guest.getByRole("button", { name: "8" }).click();
  await stage.locator("p", { hasText: /^Item 2 of 3 · 2 answered/ }).waitFor({ state: "visible", timeout: 8000 });
  await stage.getByRole("button", { name: "Next" }).click();

  // Item 3 (Short Answer: chemical symbol for water -> H2O)
  await guest.locator('input[type="text"]').fill("H2O");
  await guest.getByRole("button", { name: "Submit Answer" }).click();
  await stage.locator("p", { hasText: /^Item 3 of 3 · 3 answered/ }).waitFor({ state: "visible", timeout: 8000 });

  const sameIframe = await frameLocator.evaluate((el) => el.__p06Identity === "persist-live-test");
  if (!sameIframe) throw new Error("SessionLiveTest iframe recreated across items!");

  await stage.getByRole("button", { name: "Finish Preview" }).click();
  await stage.getByRole("button", { name: "Confirm" }).click();
  await stage.getByText(/Preview complete/i).waitFor({ state: "visible", timeout: 8000 });
  await page.screenshot({ path: ".playwright-cli/p06-v4-02-live-test.png" });

  // Save and Install in Library
  await page.getByRole("button", { name: "Save Session Module" }).click();
  await page.getByRole("button", { name: /Installed Modules/i }).click();
  const card = page.locator("article", { hasText: "Expedition Session Arcade" });
  await card.getByRole("button", { name: /Install into Study Session/i }).click();
  await card.getByRole("button", { name: /Uninstall Module/i }).waitFor({ state: "visible", timeout: 8000 });

  // Verify Settings shows 0 Study Sessions initially
  await page.getByRole("button", { name: /^Settings$/i }).click();
  const sessionsStat = page.locator("text=Study Sessions").locator("..");
  const initialCountText = await sessionsStat.innerText();
  if (!initialCountText.includes("0")) throw new Error("Expected 0 Study Sessions initially, got: " + initialCountText);

  // Open Library -> Study "P06 Session Physics"
  await page.getByRole("button", { name: /^Library$/i }).click();
  const setCard = page.locator("article", { hasText: "P06 Session Physics" });
  await setCard.getByRole("button", { name: /^Study$/i }).click();

  // Verify incompatible option disabled with all 4 items checked
  const sessionSelect = page.getByLabel("Session game");
  const incompatibleOpt = sessionSelect.locator("option", { hasText: /Expedition Session Arcade \(incompatible\)/ });
  await incompatibleOpt.waitFor({ state: "attached", timeout: 8000 });
  const optDisabled = await incompatibleOpt.evaluate((el) => el.disabled);
  if (!optDisabled) throw new Error("Expected incompatible session game option to be disabled");
  await page.screenshot({ path: ".playwright-cli/p06-v4-03-setup-incompatible.png" });

  // Uncheck item 4 (Multiple Select) -> select Expedition Session Arcade
  await page.getByLabel("Include item 4").uncheck();
  await sessionSelect.selectOption({ label: "Expedition Session Arcade" });
  // Verify re-checking item 4 displays alert and disables Start Study Session
  await page.getByLabel("Include item 4").check();
  await page.getByRole("alert").filter({ hasText: /Missing: Multiple Select/i }).waitFor({ state: "visible", timeout: 5000 });
  if (!(await page.getByRole("button", { name: "Start Study Session" }).isDisabled())) {
    throw new Error("Expected Start Study Session to be disabled when incompatible item re-checked");
  }
  await page.getByLabel("Include item 4").uncheck();
  await page.getByRole("button", { name: "Start Study Session" }).click();

  // Live Practice inside single persistent iframe
  const practiceFrame = page.locator("section iframe");
  await practiceFrame.waitFor({ state: "visible", timeout: 10000 });
  await practiceFrame.evaluate((el) => { el.__p06PracticeId = "persist-practice"; });
  const pGuest = practiceFrame.contentFrame();

  // Item 1: Flashcard
  await pGuest.getByRole("button", { name: "Reveal Answer" }).waitFor({ state: "visible", timeout: 10000 });
  await pGuest.getByRole("button", { name: "Reveal Answer" }).click();
  await pGuest.getByRole("button", { name: "Mark as Reviewed" }).click();
  await page.getByText("1/3 answered").waitFor({ state: "visible", timeout: 8000 });
  await page.getByRole("button", { name: "Next" }).click();

  // Item 2: MC wrong ("Proton") -> Retry Item -> correct ("Electron")
  await pGuest.getByRole("button", { name: "Proton" }).waitFor({ state: "visible", timeout: 8000 });
  await pGuest.getByRole("button", { name: "Proton" }).click();
  await page.getByRole("button", { name: "Retry Item" }).click();
  await pGuest.getByRole("button", { name: "Electron" }).waitFor({ state: "visible", timeout: 8000 });
  await pGuest.getByRole("button", { name: "Electron" }).click();
  await page.getByText("2/3 answered").waitFor({ state: "visible", timeout: 8000 });
  await page.getByRole("button", { name: "Next" }).click();

  // Item 3: Short Answer ("c")
  await pGuest.locator('input[type="text"]').fill("c");
  await pGuest.getByRole("button", { name: "Submit Answer" }).click();
  await page.getByText("3/3 answered").waitFor({ state: "visible", timeout: 8000 });

  const samePracticeFrame = await practiceFrame.evaluate((el) => el.__p06PracticeId === "persist-practice");
  if (!samePracticeFrame) throw new Error("Practice iframe recreated across items!");

  await page.getByRole("button", { name: /Finish & Review/i }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Finish & Review/i }).click();
  await page.getByRole("heading", { name: "Session Complete" }).waitFor({ state: "visible", timeout: 8000 });
  await page.getByText("Study results saved.").waitFor({ state: "visible", timeout: 8000 });
  await page.screenshot({ path: ".playwright-cli/p06-v2-04-practice-complete.png" });

  await page.getByRole("button", { name: "Back to Library" }).click();
  await page.getByRole("button", { name: /^Settings$/i }).click();
  const afterCountText = await page.locator("text=Study Sessions").locator("..").innerText();
  if (!afterCountText.includes("1")) throw new Error("Expected 1 Study Session after completion, got: " + afterCountText);
  console.log("DESKTOP_P06_PASS");
}
