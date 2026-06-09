const puppeteer = require("puppeteer-extra");
const fs = require("fs");
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
const { execSync } = require("child_process");

require("dotenv").config();

puppeteer.use(StealthPlugin());
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// Helper: safely type into an element with focus, clear, and fallback
async function safeType(page, selector, text, options = {}) {
  const { timeout = 10000 } = options;
  try {
    await page.waitForSelector(selector, { visible: true, timeout });
    
    // Scroll into view and click to focus
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }, selector);
    await sleep(300);
    
    await page.click(selector);
    await sleep(200);
    
    // Clear existing content
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) {
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, selector);
    
    // Triple click to select all existing text (backup clear)
    await page.click(selector, { clickCount: 3 });
    await sleep(100);
    
    // Type the new text
    await page.type(selector, text, { delay: 10 });
    
    // Dispatch events to ensure the site registers the input
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('blur', { bubbles: true }));
      }
    }, selector);
    
    console.log(`Successfully typed into ${selector}`);
    return true;
  } catch (err) {
    console.warn(`page.type failed for ${selector}: ${err.message}. Trying JS fallback...`);
    
    // Fallback: set value directly via JS
    try {
      await page.evaluate((sel, val) => {
        const el = document.querySelector(sel);
        if (el) {
          el.focus();
          el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new Event('blur', { bubbles: true }));
        }
      }, selector, text);
      console.log(`Successfully set value via JS for ${selector}`);
      return true;
    } catch (fallbackErr) {
      console.error(`Both type and JS fallback failed for ${selector}: ${fallbackErr.message}`);
      return false;
    }
  }
}

const USER_BIO = `
I am Kevish Sewliya, a product-driven full-stack developer focused on building scalable, user-centric applications with strong execution ability.

Links:
- Portfolio: https://kevish.dev
- GitHub: https://github.com/kevish-is-learning
- LeetCode: https://leetcode.com/u/kevish_is_learning
- LinkedIn: https://www.linkedin.com/in/kevish-sewliya

Stack:
- Frontend: React.js, Next.js, Tailwind CSS, Zustand.
- Backend: Node.js, Express.js, REST APIs, JWT, OAuth 2.0.
- Databases: PostgreSQL, MongoDB, MySQL.
- AI/ML: Generative AI, OpenAI API, NumPy, Pandas.
- DevOps & Tools: Docker, AWS, GCP, Firebase, Supabase, Nginx, GitHub Actions.

Projects:
- DCODE (https://dcode.codes): Open-source platform scaled to 800+ developers with PR tracking, streaks, achievements, and 80–85% backend optimization.
- LoveLeetCode (https://loveleetcode.in): DSA platform with 200+ users, Judge0 integration, dashboards, and personalized learning flows.

Experience:
- Full Stack Developer at Kixar: Built coupon system, partial payment workflows, and documented APIs with Swagger.
- General Secretary, Developers Club (NST): Led operations, mentored developers, and managed technical initiatives.

Achievements:
- Open-source contributor with multiple merged PRs.
- Freelance developer with 1.5+ years of real-world experience.

Guardrails:
- Do not add anything which is out of this user bio
- anything related to pervious work exp use Experience section
- don't use the Dear Hiring team at company name, just say Dear hiring team
- avoid (** and **Answer:** ) these just write plan text 
`;

async function askCopilot(prompt) {
  try {
    const escapedPrompt = prompt
      .replace(/"/g, '\\"')
      .replace(/\$/g, "\\$")
      .replace(/`/g, "\\`");
    const command = `copilot -p "${escapedPrompt}" 2>/dev/null | sed '/^Changes/d;/^Requests/d;/^Tokens/d'`;
    const response = execSync(command, { encoding: "utf8", shell: "/bin/zsh" });
    return response.trim();
  } catch (err) {
    console.error("Copilot CLI error:", err.message);
    return "";
  }
}

function getCookieString() {
  if (!fs.existsSync("cookies.json")) return "";
  const cookies = JSON.parse(fs.readFileSync("cookies.json"));
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

(async () => {
  const browser = await puppeteer.launch({
    headless: false, // keep visible for debugging
    defaultViewport: null,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();

  // realistic user agent (don’t skip this)
  await page.setUserAgent(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  );

  // optional: set language + viewport
  // await page.setViewport({ width: 1400, height: 1200 });

  if (fs.existsSync("cookies.json")) {
    const cookiesString = fs.readFileSync("cookies.json");
    const cookies = JSON.parse(cookiesString);
    await page.setCookie(...cookies);
    console.log("Cookies loaded from cookies.json");
  }

  try {
    // Load the first link from links.json
    let targetUrl = "";
    if (fs.existsSync("links.json")) {
      let links = JSON.parse(fs.readFileSync("links.json"));
      links = Object.values(links);
      if (Array.isArray(links) && links.length > 0) {
        targetUrl = links[0];                                             // Change the links here
      } else {
        throw new Error("links.json is empty or not an array");
      }
    } else {
      throw new Error("links.json file not found");
    }
    await page.goto(targetUrl, { waitUntil: "networkidle2", timeout: 60000 });

    console.log("Page loaded");

    await page.waitForSelector("[internshipid]", {
      timeout: 20000,
    });

    const internships = await page.evaluate(() => {
      const cards = document.querySelectorAll("[internshipid]");
      return Array.from(cards).map((card) => {
        const id = card.getAttribute("internshipid");
        const title =
          card.querySelector(".job-internship-name")?.innerText || "";
        return { id, title };
      });
    });

    const techKeywords = [
      "developer",
      "development",
      "software",
      "web",
      "frontend",
      "backend",
      "fullstack",
      "react",
      "node",
      "python",
      "javascript",
      "engineer",
      "full-stack",
      "front-end",
      "back-end",
      "stack",
      "data analytics",
      "data science",
      "machine learning",
      "artificial intelligence",
      "ai",
      "ml",
      "data",
      "analytics",
    ];
    const filteredInternships = internships.filter((item) =>
      techKeywords.some((kw) => item.title.toLowerCase().includes(kw)),
    );

    const unfilteredInternships = internships.filter(
      (item) =>
        !techKeywords.some((kw) => item.title.toLowerCase().includes(kw)),
    );

    fs.writeFileSync(
      "unfiltered.json",
      JSON.stringify(unfilteredInternships, null, 2),
    );

    console.log(
      `Filtered ${filteredInternships.length} tech internships out of ${internships.length}. Saved ${unfilteredInternships.length} unfiltered to unfiltered.json`,
    );

    for (const intern of filteredInternships) {
      console.log(`Processing: ${intern.title} (${intern.id})`);

      try {
        // Scroll and click the internship card to open modal
        await page.evaluate((id) => {
          const el = document.querySelector(`[internshipid="${id}"]`);
          if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, intern.id);
        await sleep(500);

        await page.click(`[internshipid="${intern.id}"]`);
        await sleep(1000);

        // Wait for the modal or the form to appear
        console.log("Waiting for modal...");
        await page
          .waitForSelector("#assessment_questions_container", {
            visible: true,
            timeout: 15000,
          })
          .catch(() => null);
        
        // Extra wait for form elements to fully render
        await sleep(1500);

        // Extract questions from the modal
        const formInfo = await page.evaluate(() => {
          const container = document.querySelector(
            "#assessment_questions_container",
          );
          if (!container) return null;

          const questions = [];
          container
            .querySelectorAll(".questions-container .form-group")
            .forEach((group) => {
              const label = group
                .querySelector(".assessment_question label")
                ?.innerText.trim();
              if (!label) return;

              const textarea = group.querySelector("textarea");
              if (textarea) {
                questions.push({
                  type: "text",
                  label,
                  name: textarea.getAttribute("name"),
                });
                return;
              }

              const numericInput = group.querySelector("input[type='number']");
              if (numericInput) {
                questions.push({
                  type: "numeric",
                  label,
                  name: numericInput.getAttribute("name"),
                  id: numericInput.getAttribute("id"),
                });
                return;
              }

              const rangeSelect = group.querySelector(
                ".custom_question_range_container select",
              );
              if (rangeSelect) {
                const options = Array.from(rangeSelect.querySelectorAll("option"))
                  .filter((opt) => opt.value !== "")
                  .map((opt) => ({
                    value: opt.value,
                    label: opt.innerText.trim(),
                  }));
                questions.push({
                  type: "dropdown",
                  label,
                  name: rangeSelect.getAttribute("name"),
                  id: rangeSelect.getAttribute("id"),
                  options,
                });
                return;
              }

              const mcqContainer = group.querySelector(
                ".custom_question_mcq_container, .check_group, .custom_question_boolean_container",
              );
              if (mcqContainer) {
                const options = Array.from(
                  mcqContainer.querySelectorAll(
                    ".checkbox, .radio, .form-check",
                  ),
                )
                  .map((cb) => {
                    const input = cb.querySelector("input");
                    if (!input) return null;
                    const labelEl = cb.querySelector("label");
                    return {
                      value: input.getAttribute("value"),
                      label:
                        labelEl?.innerText.trim() ||
                        input.getAttribute("value"),
                      id: input.getAttribute("id"),
                    };
                  })
                  .filter((o) => o && o.id);

                if (options.length > 0) {
                  questions.push({
                    type: "mcq",
                    label,
                    options,
                  });
                }
              }
            });

          const coverLetter = !!document.querySelector("#cover_letter_holder");

          const company =
            document.querySelector(".company_name")?.innerText ||
            "Unknown company";
          const description =
            document.querySelector(".job_description")?.innerText || "";

          return {
            questions,
            hasCoverLetter: coverLetter,
            company,
            description,
          };
        });
        // console.log(formInfo);
        if (formInfo) {
          console.log(`Form found for ${intern.id}. Using Copilot...`);

          const context = `
            ${USER_BIO}
            ----------
            INTERNSHIP DETAILS:
            Company: ${formInfo.company}
            Role: ${intern.title}
            Description: ${formInfo.description}
          `;

          // Fill cover letter using Quill API
          const coverLetterHolder = await page.$("#cover_letter_holder");
          if (coverLetterHolder) {
            const prompt = `Write a professional cover letter for the internship using my details. context:${context}. Start directly with the letter and keep it under 150 words.`;
            try {
              let text = await askCopilot(prompt);
              console.log(text);
              
              // Remove prefixes like "Cover Letter:" or "Subject:" if present
              text = text.replace(/^(cover letter|subject|application):\s*/i, '').trim();

              const holderSelector = "#cover_letter_holder";
              await page.waitForSelector(holderSelector, {
                timeout: 15000,
              });

              // Target Quill editor inside the holder
              const editorHandle = await page.evaluateHandle((sel) => {
                return document.querySelector(sel)?.querySelector(".ql-editor");
              }, holderSelector);

              const el = await editorHandle.asElement();
              if (!el) {
                throw new Error(
                  "Could not find Quill editor inside #cover_letter_holder",
                );
              }

              // Ensure it's in view
              await el.evaluate((node) =>
                node.scrollIntoView({ block: "center" }),
              );
              await sleep(1000);

              const box = await el.boundingBox();

              if (box) {
                console.log(`Clicking cover letter field...`);
                await page.mouse.click(
                  box.x + box.width / 2,
                  box.y + box.height / 2,
                );
                await sleep(500);
                await page.keyboard.type(text);
                console.log("Successfully typed cover letter.");
              } else {
                console.error(
                  "Warning: Bounding box is null, attempting direct type.",
                );
                await el.type(text);
              }
              console.log(
                "Successfully set cover letter content via Quill API.",
              );
            } catch (e) {
              console.error("Error setting cover letter:", e.message);
            }
          }

          // Fill custom questions
          for (const q of formInfo.questions) {
            if (q.type === "text") {
              const prompt = `Answer this internship assessment question: "${q.label}". Context: ${context}. Keep it concise and professional.`;
              try {
                let text = await askCopilot(prompt);
                console.log(text);
                // Clean up copilot response
                text = text.replace(/^\*\*Answer:\*\*\s*/i, '').trim();
                
                const selector = `textarea[name="${q.name}"]`;
                await safeType(page, selector, text);
              } catch (e) {
                console.error("Copilot text error:", e.message);
              }
            } else if (q.type === "numeric") {
              const prompt = `Answer this internship assessment question: "${q.label}" with a single numeric value based on my context. Context: ${context}. Only return the number.`;
              try {
                const text = await askCopilot(prompt);
                console.log(text);
                const num = text.replace(/[^\d]/g, "");
                console.log(`Answering numeric: ${num}`);
                
                // Escape the ID for use in a CSS selector (handle special chars)
                const escapedId = q.id.replace(/([^\w-])/g, '\\$1');
                const selector = `input#${escapedId}`;
                await safeType(page, selector, num);
              } catch (e) {
                console.error("Copilot numeric error:", e.message);
              }
            } else if (q.type === "dropdown") {
              const optionsStr = q.options
                .map((o, i) => `${i}: ${o.label}`)
                .join("\n");
              const prompt = `For the question: "${q.label}", pick the most appropriate option index based on my bio.
Options:
${optionsStr}

Bio context: ${context}
Only return the index number.`;
              try {
                const indexStr = await askCopilot(prompt);
                console.log(indexStr);
                const index = parseInt(indexStr.replace(/\D/g, ""));
                if (!isNaN(index) && q.options[index]) {
                  const val = q.options[index].value;
                  console.log(
                    `Picking dropdown option ${val} for question: ${q.label}`,
                  );
                  // Scroll dropdown into view first
                  await page.evaluate((id) => {
                    const el = document.getElementById(id);
                    if (el) el.scrollIntoView({ block: 'center' });
                  }, q.id);
                  await sleep(300);
                  
                  await page.select(`select#${q.id}`, val);
                  await page.evaluate((id) => {
                    const el = document.getElementById(id);
                    if (el) {
                      el.dispatchEvent(new Event("change", { bubbles: true }));
                      el.dispatchEvent(new Event("input", { bubbles: true }));
                    }
                  }, q.id);
                }
              } catch (e) {
                console.error("Copilot dropdown error:", e.message);
              }
            } else if (q.type === "mcq") {
              const optionsStr = q.options
                .map((o, i) => `${i}: ${o.label}`)
                .join("\n");
              const prompt = `For the question: "${q.label}", pick the most appropriate option index based on my bio.
Options:
${optionsStr}

Bio context: ${context}
Only return the index number.`;
              try {
                const indexStr = await askCopilot(prompt);
                const index = parseInt(indexStr.replace(/\D/g, ""));
                if (!isNaN(index) && q.options[index]) {
                  console.log(
                    `Picking option ${index} for question: ${q.label}`,
                  );
                  await page.evaluate((id) => {
                    const el = document.getElementById(id);
                    if (el) {
                      el.scrollIntoView({ block: "center" });
                      el.click();
                    }
                  }, q.options[index].id);
                }
              } catch (e) {
                console.error("Copilot MCQ error:", e.message);
              }
            }
          }

          // Click Submit
          console.log("Submitting...");
          await sleep(1000);
          await page.evaluate(() => {
            const btn = document.querySelector("#submit");
            if (btn) btn.scrollIntoView({ block: 'center' });
          });
          await sleep(500);
          
          // Wait for submit button to be clickable
          await page.waitForSelector("#submit", { visible: true, timeout: 5000 }).catch(() => null);
          await page.click("#submit");

          // Wait for success and close modal (or click a close button)
          await new Promise((r) => setTimeout(r, 4000));
          const closeBtn = await page.$(".close"); // common Internshala close button class
          if (closeBtn) await closeBtn.click();

          console.log(`Finished processing ${intern.title}`);
        } else {
          console.log(`Could not find form for ${intern.id}`);
        }
      } catch (err) {
        console.error(`Error processing ${intern.id}:`, err.message);
      }

      await new Promise((r) => setTimeout(r, 2000));
    }

    // console.log(internships);

    // await page.waitForSelector(".individual_internship", {
    //   timeout: 20000,
    // });

    // const internships = await page.evaluate(() => {
    //   const cards = document.querySelectorAll(".individual_internship");

    //   return Array.from(cards).map((card) => {
    //     const title = card.querySelector(".job-internship-name")?.innerText;
    //     const company = card.querySelector(".company-name")?.innerText;
    //     const location = card.querySelector(".locations")?.innerText;
    //     const stipend = card.querySelector(".stipend")?.innerText;

    //     return { title, company, location, stipend };
    //   });
    // });

    // console.log(internships);

    // await browser.close();
  } catch (err) {
    console.error("Error:", err);
  }
})();
