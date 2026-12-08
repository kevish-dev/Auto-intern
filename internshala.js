const { existsSync } = require("node:fs");
const puppeteer = require("puppeteer-extra");
const StealthPlugin = require("puppeteer-extra-plugin-stealth");

const STATUS_SELECTOR = [
  "[role='status']", "[role='alert']", ".alert", ".toast", ".swal2-title", ".swal2-html-container",
  ".application-status", ".application_status", ".modal-title", ".modal-body p",
].join(", ");
const FORM_SELECTOR = "#assessment_questions_container";
const TIMEOUT = 10000;

puppeteer.use(StealthPlugin());

function launchBrowser({ headless }) {
  const systemChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  let executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (!executablePath && existsSync(systemChrome) && !existsSync(puppeteer.executablePath())) {
    executablePath = systemChrome;
  }
  return puppeteer.launch({ headless, executablePath });
}

async function goToPage(page, url) {
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
  if (response && response.status() >= 400) throw new Error(`Internshala returned HTTP ${response.status()}.`);
  if (new URL(page.url()).origin !== "https://internshala.com") throw new Error("The page redirected away from Internshala.");
}

async function readListings(page, search) {
  await goToPage(page, search.url);
  await page.waitForFunction(() => {
    if (document.querySelector("[internshipid]")) return true;
    return [...document.querySelectorAll("h1, h2, .no-internship, .no_internships")].some((node) =>
      /^(?:0\b|no (?:matching )?internships\b)/i.test(node.textContent.trim()));
  }, { timeout: TIMEOUT });

  const cards = await page.$$eval("[internshipid]", (elements) => elements.flatMap((card) => {
    const getText = (selector) => card.querySelector(selector)?.textContent.trim().replace(/\s+/g, " ") ?? "";
    const id = card.getAttribute("internshipid");
    const title = getText(".job-internship-name, .profile, .profile-title");
    if (!id || !title) return [];
    const link = card.querySelector("a[href*='/internship/detail/']");
    const url = link && new URL(link.href).origin === location.origin ? link.href : "";
    const applied = [...card.querySelectorAll("a, button, .application-status, .application_status")].some((node) =>
      node.getClientRects().length && /^(?:(?:already )?applied|application submitted)$/i.test(node.innerText.trim()));
    return [{
      id,
      title,
      url,
      applied,
      signedOut: card.classList.contains("logged_out_jd_summary"),
      company: getText(".company-name") || getText(".company_name"),
      stipend: getText(".stipend"),
      skills: getText(".job_skills, .skills-container, .skills_container, .skills, .skill-tags"),
      description: getText(".job-description, .job_description, .internship-description, .internship_description"),
    }];
  }));
  return cards.map((card) => ({ ...card, search, page }));
}

// This function is serialized by Puppeteer and runs inside the browser.
function applicationState({ id, formSelector, statusSelector, phase, baseline = [] }) {
  const visible = (node) => Boolean(node?.getClientRects().length && getComputedStyle(node).visibility === "visible");
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  const card = document.querySelector(`[internshipid="${CSS.escape(id)}"]`);
  const onDetail = location.pathname.startsWith("/internship/detail/");
  const source = card || (onDetail ? document : null);
  const status = source && [...source.querySelectorAll("button, a, .application-status, .application_status")]
    .some((node) => visible(node) && /^(?:(?:already )?applied|application submitted|view (?:your )?application)$/i.test(normalize(node.innerText)));
  const notices = [...document.querySelectorAll(statusSelector)]
    .filter(visible)
    .map((node) => normalize(node.innerText));
  if (phase === "baseline") return notices;
  if (status) return phase === "submit" ? "confirmed" : "applied";

  const currentNotices = notices.filter((text) => !baseline.includes(text));
  const alreadyApplied = currentNotices.some((text) => /\byou (?:have )?already applied\b|^already applied[.!]?$/i.test(text));
  const confirmed = currentNotices.some((text) => /\bapplication (?:has been |was )?(?:submitted|sent) successfully\b|\bsuccessfully (?:applied|submitted (?:your |the )?application)\b|^(?:your )?application (?:has been )?(?:successfully )?submitted[.!]?$/i.test(text));
  if (confirmed && phase === "submit") return "confirmed";
  if (alreadyApplied) return "applied";

  const loginDialog = [...document.querySelectorAll(".modal, [role='dialog']")].some((modal) =>
    visible(modal) && [...modal.querySelectorAll("input[type='password']")].some(visible));
  if (loginDialog || /\/(?:login|student\/login)\/?$/.test(location.pathname)) return "login";
  if (phase === "submit") return false;

  const container = document.querySelector(formSelector);
  if (visible(container) && visible(document.querySelector("#submit"))) return "form";
  if (phase === "form") return false;
  const controls = [
    ...document.querySelectorAll("button.apply_now_btn, #apply_button, #apply_now_button"),
    ...document.querySelectorAll("button, a, input[type='submit']"),
  ];
  const applyButton = controls.find((node) =>
    visible(node) && !node.disabled && /^apply now$/i.test(normalize(node.innerText || node.value || "")) &&
    (onDetail || node.closest(".modal, [role='dialog']")));
  return applyButton || false;
}

function stateArgs(id, phase, baseline) {
  return { id, phase, baseline, formSelector: FORM_SELECTOR, statusSelector: STATUS_SELECTOR };
}

async function waitForState(page, id, phase, baseline) {
  return page.waitForFunction(applicationState, { timeout: TIMEOUT }, stateArgs(id, phase, baseline));
}

function loginRequired() {
  return Object.assign(new Error("Internshala asked for sign-in. Refresh cookies with node extract-cookies.js."), { code: "LOGIN_REQUIRED" });
}

async function openApplication(listing) {
  const { page, search, id, url } = listing;
  if (url) await goToPage(page, url);
  else if (page.url() !== search.url) await goToPage(page, search.url);
  const baseline = await page.evaluate(applicationState, stateArgs(id, "baseline"));
  if (!url) {
    const card = await page.waitForFunction((id) => document.querySelector(`[internshipid="${CSS.escape(id)}"]`), { timeout: TIMEOUT }, id);
    try {
      await card.asElement().click();
    } finally {
      await card.dispose();
    }
  }

  let result = await waitForState(page, id, "open", baseline);
  let state;
  try {
    const button = result.asElement();
    if (button) {
      await button.click();
      await result.dispose();
      result = await waitForState(page, id, "form", baseline);
    }
    state = await result.jsonValue();
  } finally {
    await result.dispose();
  }
  if (state === "login") throw loginRequired();
  if (state === "applied") return null;

  return page.$eval(FORM_SELECTOR, (container) => {
    const visible = (node) => Boolean(node?.getClientRects().length && getComputedStyle(node).visibility === "visible");
    const clean = (text) => text.replace(/\s+/g, " ").trim();
    const questions = [];
    const cover = document.querySelector("#cover_letter_holder .ql-editor");
    const fields = "textarea, select, input:not([type='hidden']):not([type='submit']):not([type='button'])";
    const controlVisible = (node) => !node.disabled && (visible(node) || [...(node.labels ?? [])].some(visible));
    const groups = [...container.querySelectorAll(".questions-container .form-group")];
    groups.forEach((group, groupIndex) => {
      const inputs = [...group.querySelectorAll(fields)].filter(controlVisible);
      if (!inputs.length) return;
      const label = clean(group.querySelector(".assessment_question label, .assessment_question, legend, label")?.innerText ?? "");
      if (!label) throw new Error("An application field has no readable question.");
      const input = inputs[0];
      let type;
      let options;
      if (input.matches("input[type='radio'], input[type='checkbox']")) {
        if (inputs.some((option) => option.type !== input.type || !option.id) || new Set(inputs.map((option) => option.name)).size !== 1) {
          throw new Error(`Unsupported choices for ${label}`);
        }
        type = input.type;
        options = inputs.map((option) => ({
          id: option.id,
          label: clean(option.labels?.[0]?.innerText || option.value),
        }));
      } else if (inputs.length === 1 && input.tagName === "SELECT" && !input.multiple) {
        type = "select";
        options = [...input.options].filter((option) => option.value && !option.disabled)
          .map((option) => ({ label: clean(option.textContent), value: option.value }));
      } else if (inputs.length === 1 && input.matches("textarea, input[type='number'], input[type='text']")) {
        type = input.type === "number" ? "numeric" : "text";
      } else {
        throw new Error(`Unsupported application field: ${label}`);
      }
      questions.push({ type, label, groupIndex, options });
    });
    const unsupported = [...container.querySelectorAll(fields)].some((input) =>
      controlVisible(input) && !groups.some((group) => group.contains(input)) && !input.closest("#cover_letter_holder"));
    if (unsupported) throw new Error("The application contains fields outside the supported questions.");
    const dialog = container.closest(".modal, [role='dialog']") ?? document;
    if (document.querySelector("#cover_letter_holder")?.getClientRects().length && !visible(cover)) {
      throw new Error("The cover letter editor could not be read.");
    }
    return {
      questions,
      coverLetter: visible(cover),
      company: dialog.querySelector(".company-name")?.textContent.trim() ?? "",
      description: dialog.querySelector(".job_description, .job-description")?.textContent.trim() ?? "",
    };
  });
}

async function fillApplication(page, form, draft) {
  if (form.coverLetter) {
    const editor = "#cover_letter_holder .ql-editor";
    await page.$eval(editor, (node) => {
      node.focus();
      const selection = window.getSelection();
      selection.selectAllChildren(node);
    });
    await page.keyboard.sendCharacter(draft.coverLetter.trim());
    const inserted = await page.$eval(editor, (node) => node.innerText.trim());
    const plain = (text) => text.replace(/\s+/g, " ").trim();
    if (plain(inserted) !== plain(draft.coverLetter)) throw new Error("The cover letter did not save in the editor.");
  }

  const failure = await page.$eval(FORM_SELECTOR, (container, questions, answers) => {
    const groups = container.querySelectorAll(".questions-container .form-group");
    for (const [index, question] of questions.entries()) {
      const group = groups[question.groupIndex];
      if (!group) return question.label;
      const label = group.querySelector(".assessment_question label, .assessment_question, legend, label")?.innerText;
      if (label?.replace(/\s+/g, " ").trim() !== question.label) return question.label;
      const answer = answers[index];
      if (question.type === "radio" || question.type === "checkbox") {
        const selected = new Set(question.type === "checkbox" ? answer : [answer]);
        for (const [optionIndex, option] of question.options.entries()) {
          const input = document.getElementById(option.id);
          if (!input || !group.contains(input) || input.disabled) return question.label;
          if (input.checked !== selected.has(optionIndex) && (question.type === "checkbox" || selected.has(optionIndex))) input.click();
        }
        if (question.options.some((option, i) => document.getElementById(option.id)?.checked !== selected.has(i))) return question.label;
        continue;
      }
      const selector = { numeric: "input[type='number']", text: "textarea, input[type='text']", select: "select" }[question.type];
      const input = group.querySelector(selector);
      if (!input || input.disabled || input.readOnly) return question.label;
      const value = question.type === "select" ? question.options[answer].value : String(answer).trim();
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      if (input.value !== value || !input.validity.valid || !input.isConnected || (input.maxLength >= 0 && value.length > input.maxLength)) return question.label;
    }
    const submit = document.querySelector("#submit");
    if (!submit || submit.disabled || submit.getAttribute("aria-disabled") === "true" || submit.form?.querySelector(":invalid")) {
      return "The form still has invalid fields or a disabled Submit button.";
    }
    return null;
  }, form.questions, draft.answers);
  if (failure) throw new Error(`The form did not accept ${failure}`);
}

async function submitApplication({ page, id }) {
  const baseline = await page.evaluate(applicationState, stateArgs(id, "baseline"));
  await page.click("#submit");
  let result;
  try {
    result = await waitForState(page, id, "submit", baseline);
  } catch {
    throw new Error("Check the application on Internshala before retrying.");
  }
  try {
    const state = await result.jsonValue();
    if (state === "login") throw loginRequired();
  } finally {
    await result.dispose();
  }
}

async function resetApplication({ page, search, url }) {
  if (url) return;
  if (page.url() === search.url) {
    const closed = await page.evaluate((formSelector) => {
      const container = document.querySelector(formSelector);
      const dialog = container?.closest(".modal, [role='dialog']");
      const activeDialog = dialog?.getClientRects().length ? dialog : [...document.querySelectorAll(".modal, [role='dialog']")]
        .find((node) => node.getClientRects().length && getComputedStyle(node).visibility === "visible");
      if (!activeDialog) return !container?.getClientRects().length;
      const close = activeDialog.querySelector("[data-dismiss='modal'], [data-bs-dismiss='modal'], .close, button[aria-label='Close']");
      if (!close?.getClientRects().length) return false;
      close.click();
      return true;
    }, FORM_SELECTOR);
    if (closed) {
      const settled = await page.waitForFunction((formSelector) => {
        const visible = (node) => Boolean(node?.getClientRects().length && getComputedStyle(node).visibility === "visible");
        return !visible(document.querySelector(formSelector)) && ![...document.querySelectorAll(".modal, [role='dialog']")].some(visible);
      }, { timeout: 1500 }, FORM_SELECTOR).then(async (handle) => { await handle.dispose(); return true; }, () => false);
      if (settled) return;
    }
  }
  await goToPage(page, search.url);
}

module.exports = { launchBrowser, readListings, openApplication, fillApplication, submitApplication, resetApplication };
