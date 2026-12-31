# Development, Git & Project Hygiene Rules

## 1. Planning & Clarifying Questions (Before Writing Code)
Before scaffolding a new project, feature, or major refactor, STOP and ask me brief, concrete clarifying questions covering:
1. **Scope & MVP:** Which 1–2 core workflows should be built first, and what is explicitly out of scope?
2. **Stack & Versions:** Confirm the exact frontend framework, backend framework (Node with TypeScript, Java Spring Boot, or .NET), and database (PostgreSQL, MongoDB, or SQLite).
3. **Source of Truth & Data:** Should initial domain data come from a static JSON/SQL seed file, a public dataset, or user input?
4. **UI & Styling Preferences:** Confirm layout style, responsive/mobile expectations, and any theme/animation rules (e.g., reduced-motion support). For client websites, the Figma prototype is the design stage; build the coded version only after the client agrees.
5. **Local Setup:** Confirm ports, Docker Compose usage, and environment variable structure (`.env.example`).

Do not generate boilerplate across dozens of files until I confirm the plan.

---

## 2. Git Author & Commit Rules (STRICT)
- **Never commit automatically:** Never run `git commit` or `git push` unless I explicitly ask you to.
- **No Co-Author Trailers:** NEVER add `Co-authored-by:` lines (no Claude, AI, or any other person's name/email) to commit messages.
- **Verify Git Identity:** Before creating any commit when requested, check `git config user.name` and `git config user.email` to ensure they match my own GitHub identity, and warn me if they do not.
- **Clean Commit Messages:** Use concise, imperative commit messages (e.g., `feat: add zone 6b frost date calculator`, `fix: handle zero-width kerf input`).
- **Stage Selectively:** Never run `git add .` blindly. Review `git status` and `git diff` first so temporary, build, or secret files are never staged.

---

## 3. `.gitignore` & Repository Cleanliness
Create a comprehensive `.gitignore` as the **very first file** when initializing any project, before installing dependencies or generating code. Always exclude:
- **OS & Editor Files:** `.DS_Store`, `Thumbs.db`, `.vscode/`, `.idea/`, `*.swp`, `*.swo`
- **Environment & Secrets:** `.env`, `.env.*` (except `.env.example`), `*.pem`, `*.key`, `appsettings.Development.json` (if containing local secrets)
- **JavaScript / Node:** `node_modules/`, `.next/`, `.nuxt/`, `.svelte-kit/`, `.astro/`, `dist/`, `build/`, `coverage/`, `.vite/`, `*.tsbuildinfo`
- **Java / Maven / Gradle:** `target/`, `.gradle/`, `build/`, `*.jar`, `*.war`, `*.class`, `.mvn/` (keep wrapper if intentional, ignore local caches)
- **.NET / C#:** `bin/`, `obj/`, `.vs/`, `*.user`, `*.suo`, `TestResults/`
- **Databases & Local Artifacts:** `*.sqlite`, `*.sqlite3`, `*.db`, `pgdata/`, `docker-data/`
- **Logs & Temp Files:** `*.log`, `npm-debug.log*`, `yarn-error.log*`, `tmp/`, `temp/`

Always include a `.env.example` with placeholder keys and zero real credentials.

---

## 4. Code Quality & Architecture Standards
- **Free & Open-Source Only (Personal Projects):** Only use free, open-source libraries, fonts, icons, and datasets. Never introduce paid APIs or proprietary SDKs.
- **Client Projects:** Paid services are allowed only after I approve the service and its monthly cost.
- **Separation of Concerns:** Keep domain math, business rules, and validation in dedicated backend services/modules—never buried inside UI components.
- **Input Validation & Error Handling:** Validate all API payloads and query parameters cleanly and return clear HTTP status codes and error messages.
- **Tests for Core Logic:** Write unit tests (JUnit for Java, xUnit for .NET, Vitest/Jest for JS/TS) covering core domain calculations and edge cases.
- **Documentation:** Maintain a clean `README.md` with:
  1. Problem solved & architecture overview
  2. Tech stack & source of truth for domain data
  3. One-command local startup (`docker compose up` or clear run steps)

---

## 5. Incremental Build & Checkpoint Workflow (STRICT)
Never generate an entire application or multi-feature changeset in a single pass. Build in **small, verifiable slices** and stop at explicit checkpoints:

1. **Propose a Milestone Roadmap First:**
   - Before writing code, break the feature into **small, sequential checkpoints** (each taking roughly 1–3 files or one focused responsibility).
   - Example progression:
     - *Checkpoint 1:* Repo setup + `.gitignore` + skeleton config
     - *Checkpoint 2:* Core domain data model & seed/reference data
     - *Checkpoint 3:* Single backend calculation/rule endpoint + unit tests
     - *Checkpoint 4:* Basic UI shell wired to mock/real data
     - *Checkpoint 5:* Interactive controls & edge-case polish
   - Wait for my approval on the checkpoint list before starting Checkpoint 1.

2. **One Checkpoint at a Time:**
   - Implement **only the current checkpoint**. Do not jump ahead to future checkpoints or refactor unrelated files.
   - Keep each diff small enough to review easily (ideally under ~150–250 lines of new/changed code per step).

3. **Mandatory Stop & Verification at Every Checkpoint:**
   - At the end of each checkpoint, **STOP** and provide:
     1. **What changed:** A 2–4 bullet summary of files created or modified.
     2. **How to verify:** Exact command(s) to build, run tests, or visually check this slice locally.
     3. **Suggested commit:** A clean commit message (with zero `Co-authored-by:` lines) ready for me to review and commit.
   - Do **not** proceed to the next checkpoint until I confirm it works and tell you to continue.
