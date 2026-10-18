# Hand-off: Thermal Demand Profile Studio — review-comments session

Paste the block below into a new chat to pick up the work.

---

You are continuing work on **Thermal Demand Profile Studio** (repo `patpease/Thermal-Demand-Profile`, local clone at `/home/user/Thermal-Demand-Profile`). It is live at **https://thermaldemand.peasestudio.com** (Cloudflare Worker `thermal-demand-profile`, Workers Builds deploys every push to `main`). This session's focus is **the owner's review comments**.

**Read first, in this order:** `CLAUDE.md` (rules 1–14 and every "things that look right and are not"), `BACKLOG.md` (the **"Review — owner comments"** table, R1–R6, and "Open items — need the owner"), `PLAN.md` (the v1 spec; the owner has since overridden it where CLAUDE.md says so — e.g. five zones, not two). `docs/deploying.md` for the deploy.

**How the owner works**
- Short, quick summaries. Report briefly and stop for a go-ahead at decision points.
- Each review comment is logged as the next **R#** row in BACKLOG's review table: the owner's words, my one-line read (bug / UX / method / question), and status (fix now / needs a decision / later-v2 / done). Confirm the read before building when it is ambiguous; ask focused questions to fill gaps.
- **Never invent a default** (rule 8): a value badged with a standard is cited; if it can't be, ask and record it in BACKLOG.
- Changes are built and checked on a branch, shown, and go to `main` only when the owner says merge. Method changes are tried as an **experiment first** (`scripts/experiments/`, report in `docs/experiments/`) before they reach the app.
- Verify every visible change in the browser (`npm run build`, `npx wrangler dev --port 8791`, Playwright at `/opt/node-tools/node_modules/playwright`) at 1440 px and 390 px, light and dark; stop wrangler by PID. After a push to `main`, wait for the deploy and check the live site.
- Git: develop on the session's designated branch, commit with clear messages, push to that branch; push to `main` only when the owner says so (fast-forward; merge commits, never rewrite shared history).

**Where things stand (18 Oct 2026, engine 0.3.0)**
- Phases 00–08b done; 09 (future weather) moved to v2; 10 (validation/launch) done: live, final mark (option A, "the wave"), PNNL prototype check (`npm run validate:pnnl`, `docs/validation/pnnl.md`).
- Recently shipped from review: **R1** Learn is a header button, a **Stats** tab holds the building's numbers; **R2** commercial DHW defaults from PNNL 90.1-2019 prototypes (`import:dhw`); **R3** 2 h morning warm-up (PNNL-23269 §2.4.5, step to occupied setpoints, outdoor air closed; design days unchanged; Learn only, no rail row); **R4** experiment: coincident peaks above the design day come from Monday recovery after the weekend setback, not weather; **R5** the 8760 is **five zones** (core + a 15 ft perimeter zone per face, mitred corners, equal faces; too small → two-zone model; the peak is the sum of every zone + coil at the one worst hour); **R6** engine version 0.3.0.
- Example office (Boston 2024): design day 2,900 kBtu/h heating / 376 tons cooling; coincident 3,903 kBtu/h / 403 tons; simultaneous 894 h; HRC 14.4 tons.
- Cooling design days run RTS on the transcribed ASHRAE Fundamentals 2021 Ch. 18 tables; the §9.1 worked example is `tests/rtsExample.test.ts`.

**Open items needing the owner** (also in BACKLOG)
- ASHRAE Fundamentals Ch. 15 **Table 10** (angular SHGC, diffuse SHGC) — window solar still uses ISO 13790's F_w = 0.9 (about +11% beam on the example); Ch. 15 Tables 14A–14G only if interior blinds are wanted.
- Residential carpet (default carpet for all types today); Table 1 radiant at low vs high air velocity (low taken).
- PNNL check gaps: whether any should move the model (e.g. an absorptance input), or stay recorded.
- Possible longer Monday warm-up (Guideline 36 allows up to 3 h, adaptive) — not tested yet.
- Envelope defaults by vintage (06c); the degree-day zone threshold check; point-in-county lookup for coordinate/EPW sites; ventilation and mass class by type.
- Deploy: `RUN_TOKEN` secret and Workers Paid (the API's ~250 ms per run exceeds the free plan's CPU; the web tool is unaffected).

**Verify a change:** `npm run typecheck && npm test && npm run build`, then the browser check above. Tests: 349 passing at hand-off.

Start by asking the owner for their first review comment (or reading any they paste), log it as **R7**, and confirm your read.
