# AGENTS.md

Operating manual for any agent (human or AI) shipping changes to this repo.

---

## 1. Header — rule of the road

**Every change lands on a feature branch and ships via a PR opened with the
GitHub CLI (`gh`). No direct commits to `main`. No exceptions outside the
hotfix carve-out in section 11.**

The loop, end to end:

1. Branch from an up-to-date `main`.
2. Develop in small, focused commits with tests in the same PR.
3. Push the branch.
4. Open a PR with `gh pr create` including a Summary / Changes / Test plan / Risk body.
5. Watch CI go green via `gh pr checks --watch`.
6. Address review feedback with follow-up commits.
7. Merge with `gh pr merge --squash --delete-branch`.
8. Verify the Netlify deploy.

---

## 2. One-time setup

```bash
gh auth status            # must be logged in
gh repo set-default       # pick this repo if prompted
npm install               # installs vitest + playwright dev deps
npx playwright install chromium
```

Confirm the remote is correct:

```bash
git remote -v             # origin should point at the GitHub repo
```

---

## 3. Start work on a feature branch

Never edit `main` directly. Branch from an up-to-date `main`:

```bash
git checkout main
git pull --ff-only
git checkout -b <type>/<short-kebab-summary>
```

**Branch name conventions:**

| Prefix      | Use for                                         | Example                                |
| ----------- | ----------------------------------------------- | -------------------------------------- |
| `feat/`     | New player-visible behavior                     | `feat/spectator-mode`                  |
| `fix/`      | Bug fix                                         | `fix/turn-start-undefined-coords`      |
| `refactor/` | Internal restructure, no behavior change        | `refactor/extract-buff-helpers`        |
| `chore/`    | Tooling, CI, deps, docs                         | `chore/bump-playwright`                |
| `test/`     | Test-only changes                               | `test/cover-archer-dodge-reaction`     |
| `design/`   | UI / design-system changes                      | `design/victory-modal-stamp`           |

One branch per logical unit of work. If scope grows, branch again from `main`.

---

## 4. Develop in small, verifiable steps

While you work:

- Keep commits focused. Group by intent, not by file.
- Match the existing style — vanilla ES modules, no build step, no
  TypeScript, no framework. Tokens come from `css/style.css`, terminology
  from the design system (Relics / Vitae / Mana / Chronicle, etc.).
- Write or update tests in the **same PR** as the code change:
  - Engine logic → `tests/unit/*.test.js` (Vitest)
  - UI / wiring / Three.js → `tests/e2e/*.spec.js` (Playwright)
  - Anything an automated test cannot cheaply verify → add a line to
    `tests/MANUAL_SMOKE.md`.

Run the suite locally as you go:

```bash
npm run test:unit         # fast — run on every save-ish
npm run test:e2e          # before pushing
```

If you touch the renderer or the DOM layout, also run the manual smoke
checklist (`tests/MANUAL_SMOKE.md`) against `npm run serve`.

---

## 5. Commit messages

Imperative mood, ≤72 chars on the subject line, explain **why** in the body
when it is not obvious from the diff.

```
Fix turn_start crash by removing stale floatNumber call

turn_start events have no x/y; floatNumber was reading .x on undefined
and freezing the game loop. Drop the call — turn_start only needs setPhase.
```

Include this trailer on AI-authored commits (per the existing repo
convention):

```
Co-Authored-By: Mastra Code (anthropic/claude-opus-4-7) <noreply@mastra.ai>
```

Never commit secrets, `.env`, `node_modules/`, `playwright-report/`, or
coverage output. See `.gitignore`.

---

## 6. Push and open a PR with `gh`

Push the branch with upstream tracking:

```bash
git push -u origin HEAD
```

Open the PR with the GitHub CLI. **Always include a Summary, Changes, Test
plan, and Risk in the body.** Phrase the title and body so a reviewer who
knows nothing about the work in flight can understand what is shipping.

```bash
gh pr create \
  --base main \
  --title "feat: spectator mode for finished matches" \
  --body "$(cat <<'EOF'
## Summary
Lets a viewer step through a completed match turn-by-turn from the victory
modal. No engine changes — replays the captured event log against the
existing renderer.

## Changes
- New `#spectate` button in the victory modal.
- `playEventAt(idx)` helper in `js/main.js` that replays a single event.
- Step / pause / scrub controls in `ui.js`.

## Test plan
- [x] `npm run test:unit` — 51 passing
- [x] `npm run test:e2e` — boot + full-match + spectate smoke all green
- [x] Manual smoke checklist §6 (Victory modal) run on localhost:8085
- [x] Manual smoke checklist run on https://auto-battler.netlify.app preview deploy

## Risk
Low. Additive; no engine or save-format changes.
EOF
)"
```

Useful flags:

| Flag                          | When                                                    |
| ----------------------------- | ------------------------------------------------------- |
| `--draft`                     | Work in progress; CI runs but reviewers are not pinged. |
| `--assignee @me`              | Take ownership.                                         |
| `--reviewer <user>`           | Request a specific reviewer.                            |
| `--label test,design-system`  | Apply labels.                                           |
| `--web`                       | Open the new PR in a browser tab.                       |

Avoid `gh pr create -f` — it skips the body and starves the reviewer.

---

## 7. Watch CI

```bash
gh pr checks --watch          # tail status until checks settle
gh run view --log-failed      # last failed run logs
```

`.github/workflows/test.yml` runs unit + e2e on every push and PR. If the
e2e job fails, download the Playwright report:

```bash
gh run download <run-id> -n playwright-report
npx playwright show-report playwright-report
```

Push fixes to the same branch — the PR updates automatically.

---

## 8. Iterate on review

- Reply to comments on the PR (use `gh pr comment` or the web UI).
- Push follow-up commits to the branch. Do not force-push during active
  review — let reviewers see the diff of your fixes.
- Once review is settled, you may `git rebase -i` + force-push **only** to
  tidy the history (squash WIP commits, fix typos in messages). Coordinate
  with the reviewer first.

---

## 9. Merge

We merge via GitHub so the merge is recorded and CI is the gate:

```bash
gh pr merge --squash --delete-branch
```

- `--squash` keeps `main` history linear and readable.
- `--delete-branch` removes the remote branch immediately.
- Add `--auto` to queue the merge for the moment checks go green.

After merging:

```bash
git checkout main
git pull --ff-only
git branch -d <your-branch>
```

---

## 10. Production deploy

Netlify auto-deploys from `main`. To verify or force a deploy:

```bash
npx netlify deploy --prod
```

Then re-run the manual smoke checklist against
https://auto-battler.netlify.app. If anything is off, open a `fix/` PR —
**never hot-patch `main`.**

---

## 11. Hotfix exception

For a production-down emergency you may branch directly from `main` as
`fix/hotfix-<thing>`, open the PR with `gh pr create --label hotfix`, get a
one-line approval, and merge with `--squash`. Tests still must pass green.

---

## 12. Quick reference

```bash
# branch
git checkout main && git pull --ff-only
git checkout -b feat/my-change

# develop + test
npm run test:unit
npm run test:e2e

# push + PR
git push -u origin HEAD
gh pr create --base main --title "..." --body "..."

# watch CI
gh pr checks --watch

# merge
gh pr merge --squash --delete-branch

# back to main
git checkout main && git pull --ff-only
```

That is the whole workflow. Anything that does not fit on this page belongs
in its own doc and a link from here.
