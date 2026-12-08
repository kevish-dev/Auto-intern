# Auto Intern

Find and rank Internshala internships by role, preferred skills, and monthly stipend. Preview the results in your terminal, or use GitHub Copilot CLI to draft answers and submit applications through your own Internshala account.

## Clone and preview

You’ll need Git, Node.js 22 or later, and npm. Puppeteer normally installs a compatible Chrome browser when you install the dependencies.

```bash
git clone https://github.com/kevish-is-learning/Auto-intern.git
cd Auto-intern
npm ci
node app.js
```

The preview reads the first page of each configured search, removes duplicate listings, and prints the ranked results with company names, stipends, and listing links. It uses public listings and runs without either account connected.

## Configure your search

Edit [`preferences.json`](preferences.json) before running the preview again.

| Setting | What it controls |
| --- | --- |
| `searches` | Search names from [`links.json`](links.json). The defaults cover six remote and Bangalore searches. |
| `minimumMonthlyStipend` | Minimum monthly stipend in INR. For a range, the script checks the lower amount. Set it to `0` to turn off this local filter. |
| `includeTitleTerms` | A listing title must match at least one term. Use an empty array to accept any title. |
| `excludeTitleTerms` and `excludeCompanies` | Skip roles with matching title terms and companies by name. |
| `preferredTerms` | Rank listings higher when preferred skills or role terms appear in their descriptions, titles, or skill tags. |
| `searchConcurrency` | Number of search pages loaded at once. The default is `3`. |
| `applicationFacts` | Facts Copilot can use, such as your confirmed start date and weekly availability. |
| `maxCandidates` and `maxSubmissionAttempts` | Upper limits for the listings considered and the times the script can click Submit in one apply run. The defaults are `12` and `8`. |

The default minimum monthly stipend is ₹6,000. Saved search URLs can have their own stipend filters. Edit the corresponding URL in `links.json` if you want to widen the search at the source.

## Set up applications

1. Replace `USER_BIO` in [`app.js`](app.js) with your own skills, projects, and experience. Add any confirmed application facts to `preferences.json`. The script sends this information and the listing’s form questions to Copilot for drafting.
2. Install and sign in to GitHub Copilot CLI with an account that has Copilot access. If the CLI is already installed, start at `copilot login`. [GitHub’s Copilot CLI guide](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli)

   ```bash
   npm install -g @github/copilot
   copilot login
   ```

3. Capture your own Internshala session. Sign in to Internshala in the Chrome window that opens and leave it open until the script saves `cookies.json`, about two minutes after the page loads. The file contains your session credentials, so keep it private. Git ignores it by default.

   ```bash
   node extract-cookies.js
   ```

4. Review the ranked listings with `node app.js`. For your first apply run, set `maxCandidates` and `maxSubmissionAttempts` to `1` to limit the run to the top match.

   ```bash
   node app.js --apply
   ```

**`--apply` submits real applications automatically.** It drafts each cover letter and set of screening answers in one Copilot request, skips forms with missing or invalid answers, and reports submissions as confirmed when Internshala shows confirmation. Check your application history on Internshala. The local `unfiltered.json` file contains listings excluded by your filters.

## Troubleshooting

- **Chrome fails to launch.** Install Chrome or set `PUPPETEER_EXECUTABLE_PATH` to the full path of an installed Chrome executable.
- **Internshala shows signed-out results.** Run `node extract-cookies.js` again and sign in before the two-minute window ends.
- **Copilot fails to draft.** Run `copilot --version` to verify it is on your `PATH`, then check your sign-in and available usage.
- **Submission unconfirmed.** Check Internshala’s application history before trying the same listing again.
