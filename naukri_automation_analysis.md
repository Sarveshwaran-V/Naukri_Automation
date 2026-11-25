# Naukri AI Candidate Matcher — Complete Analysis & Workflow

## 🏗️ Architecture Overview

This is a **two-component system** that automates candidate screening on Naukri.com using AI:

| Component | Technology | Purpose |
|---|---|---|
| **Backend API** | .NET 10 Minimal API + Google Gemini AI | Receives candidate data, evaluates against JD using AI, returns structured JSON |
| **Chrome Extension** | Manifest V3 (JS/CSS/HTML) | Scrapes Naukri pages, sends data to backend, renders results on-page |

```mermaid
graph LR
    A["Naukri.com Page<br/>(Chrome Browser)"] -->|"Content Script<br/>scrapes DOM"| B["Chrome Extension<br/>(content.js)"]
    B -->|"chrome.runtime<br/>.sendMessage"| C["Background Worker<br/>(background.js)"]
    C -->|"HTTP POST<br/>(fetch)"| D[".NET 10 API<br/>(localhost:5000)"]
    D -->|"Gemini API<br/>prompt + JSON"| E["Google Gemini AI"]
    E -->|"Structured JSON<br/>evaluations"| D
    D -->|"JSON response"| C
    C -->|"sendResponse"| B
    B -->|"Injects badges<br/>& modals"| A
```

> [!IMPORTANT]
> The background service worker acts as a **proxy** to bypass Mixed Content (HTTPS → HTTP) and CORS blocks that would occur if the content script called `localhost` directly from `naukri.com`.

---

## ✨ All Features

### Feature 1: In-Page Candidate Card Screening (Batch Evaluation)

**What it does:** Evaluates all candidate cards on a Naukri recruiter search / applicant listing page and overlays AI-generated match badges directly onto each card.

**Evaluation criteria (sent to Gemini):**
- **Mandatory Skills match** — checks if skills/designation/snippet contain required skills
- **Notice Period knockout** — flags candidates whose notice period exceeds the max allowed
- **Experience alignment** — whether years of experience match the role's seniority
- **Location & salary** — extracted and sent as context

**Recommendation categories:**
| Verdict | Score | Badge Color |
|---|---|---|
| `WORTH OPENING` | ≥ 75% | ✓ Green |
| `MAYBE` | 50–74% | ⚡ Amber |
| `SKIP` | < 50% | ✕ Red |

Each card gets a visual badge injected with the score, verdict, and 1-2 sentence AI reasoning.

---

### Feature 2: Deep Profile & Career Technology Audit

**What it does:** Performs a comprehensive, resume-level analysis on an **opened candidate profile page**. This goes far beyond a simple skill match — it audits whether the candidate actually **used** claimed technologies in real projects.

**Audit dimensions:**
1. **Technology Authenticity** — For each mandatory skill and candidate-claimed tech, Gemini checks employment history to determine:
   - `Primary / Production` — core tool used in actual projects
   - `Secondary / Ancillary` — used occasionally / secondary tool
   - `Keyword Stuffed / Not Evident` — listed in tags but no project evidence
2. **Notice Period Categorization** — Extracted into Naukri standard categories:
   - `Immediate Joiner` (0 days)
   - `Serving Notice Period` (calculates exact remaining days: LWD − Today)
   - `15 Days`, `1 Month`, `2 Months`, `3 Months`, `3 Months and More`, or `Notice Not Specified`
3. **Company & Domain Relevance** — Calculates domain peer alignment percentage (0–100%) against `TargetCompany` with strategic rationale.
4. **Current Role Hands-On Tech** — Identifies active daily production technologies at current employer.
5. **Career Stability & Switch Count** — Analyzes total company transitions (`High Stability` for ≤ 2 switches, `Caution` for ≥ 5).
6. **Executive Assessment Narrative** — 2–3 concise lines with verified skills highlighted in green (`#dcfce7`) and missing/unsubstantiated skills highlighted in red (`#fee2e2`).
7. **Strengths & Red Flags** — Dual-grid bullet points for quick recruiter triage.
8. **Targeted HR Interview Questions** — Exactly 5 tailored interview questions (2 Fundamental, 3 Advanced) with plain-English expected answers and buzzword chips for non-technical screeners.

**Verdict & Score Gating Categories:**
| Verdict | Frontend Label | Score Threshold | Meaning |
|---|---|---|---|
| `WORTH GOING FORWARD` | **Strong Fit** (Green badge) | **≥ 70%** | Authentic hands-on usage of mandatory skills, within notice limits, high relevance |
| `BORDERLINE / INTERVIEW WITH CAUTION` | **Review with Caution** (Amber badge) | **50–69%** | Partial hands-on depth, 1 mandatory skill gap, or borderline notice period |
| `DO NOT PROCEED` | **Not a Fit** (Red badge) | **< 50%** (or knockout) | Mandatory tech is keyword-stuffed, knockout violation, or score below 50% |

> [!IMPORTANT]
> **Strict Score Gating:** A candidate with a low score (e.g., 42%) is strictly locked to **"Not a Fit"** (`DO NOT PROCEED`). Negative keywords (`DO NOT`, `REJECT`, `SKIP`, `NOT`, `PASS`) are evaluated first to prevent false-positive "Strong Fit" badges.

Results are presented in a **full-page modal overlay** with sections for:
- Header: Suitability Score %, Candidate Name, Location, Attached CV Verified badge, and Verdict badge
- Executive Assessment: Notice card, Company Domain card, Current Hands-on card, Career Stability card, and Overall Narrative
- Technology & Skill Verification: Single catchy dashboard with live counters, emerald/rose left borders, mandatory tags, and project quotes
- Strengths & Areas of Concern (Dual Grid)
- Recommended Screening Questions (Collapsible accordion)

---

### Feature 3: Floating Action Button (FAB)

When the content script detects a **candidate profile page** (vs. a search listing), it automatically injects a floating `⚡ AI Deep Audit Profile` button on the page. Clicking it triggers the Deep Profile Audit directly without needing the popup.

---

### Feature 4: Popup UI with Settings

The extension popup ([popup.html](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/popup.html)) provides:
- **Page status indicator** — shows whether cards or a profile page is detected
- **Job configuration form:**
  - Target Job Title
  - Mandatory Skills (comma-separated)
  - Max Notice Period (days)
  - Full Job Description textarea
- **Two action buttons:**
  - 🔍 **Deep Analyze Opened Profile & Resume** — triggers Feature 2
  - ⚡ **Evaluate Search Page Cards** — triggers Feature 1
- **Collapsible settings drawer** — to configure the backend API URL with HTTP/HTTPS toggle
- **Results summary panel** — shows counts of Worth Opening / Maybe / Skip after card evaluation
- All inputs are **auto-persisted** to `chrome.storage.local`

---

### Feature 5: Intelligent Fallback (Rule-Based Local Evaluation)

When the Gemini API key is missing, a placeholder, or the API call fails, the backend **does not break**. Instead it falls back to a local rule-based evaluator:

**Card evaluation fallback logic ([GeminiService.cs:243–338](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/NaukriMatcher.Api/Services/GeminiService.cs#L243-L338)):**
- Starts at score 50
- +up to 35 points for mandatory skill matches (proportional)
- +15 for quick availability (≤15 days notice)
- −35 for notice period knockout
- Clamped to 10–98 range

**Profile audit fallback logic ([GeminiService.cs:525–627](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/NaukriMatcher.Api/Services/GeminiService.cs#L525-L627)):**
- Checks each mandatory skill against work history text vs. just skills tags
- Marks skills found only in tags as "Keyword Stuffed / Not Evident"
- Generates 3 default probing interview questions

---

### Feature 6: HTTP/HTTPS Quick Toggle & API Proxy

- The popup includes a one-click **HTTP ↔ HTTPS toggle** button to switch between `http://localhost:5000` and `https://localhost:5001`
- All API calls from both popup and content script go through the **background service worker** proxy ([background.js](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/background.js))
- If the background proxy fails, there's a **direct fetch fallback** as a safety net

---

### Feature 7: Local Test Pages

Two HTML mock pages are included for testing without a live Naukri recruiter account:
- [test-naukri-page.html](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/test-naukri-page.html) — simulates a search results page with candidate cards
- [test-candidate-profile.html](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/test-candidate-profile.html) — simulates an opened candidate profile

---

### Feature 8: Notice Period Categorization & Serving Days Left Analysis

**What it does:** Automatically standardizes candidate availability into Naukri's exact corporate notice buckets, eliminating manual date math:
1. **Immediate Joiner (0 Days):** Highlighted with a green badge (`#16a34a`); flags candidates ready to join immediately without notice.
2. **Serving Notice Period (Days Left Calculated):** If the candidate has resigned, calculates the exact days remaining until their Last Working Day (`LWD − Today`) and renders an explicit pill (e.g., `Serving Notice (18 Days Left)`).
3. **Naukri Standard Buckets:** `15 Days Notice Period`, `1 Month Notice Period` (30 days), `2 Months Notice Period` (60 days), `3 Months Notice Period` (90 days), and `3 Months or More Notice Period` (> 90 days).
4. **Recruiter Impact Rationale:** Accompanies each bucket with clear recruiter guidance (e.g., buyout necessity, fast turnaround, or offer-drop risk).

---

### Feature 9: Strict Verdict Consistency & Score Gating (42% Score Bug Fix)

**What it does:** Enforces rigid bidirectional alignment between the candidate's numeric suitability score and the rendered verdict:
- **Root Cause Resolved:** Previously, `"DO NOT PROCEED"` contained the substring `"PROCEED"`, which was evaluated first and caused low-scoring candidates (e.g., 42%) to display false-positive `"Strong Fit"` badges.
- **Negative-First Keyword Check:** Checks `DO NOT`, `REJECT`, `SKIP`, `NOT`, and `PASS` before any positive keyword.
- **Hard Score Floor:** Any candidate with a score `< 50%` is strictly clamped to **"Not a Fit"** (`rec-reject` / `DO NOT PROCEED`).
- **High Score Gating:** Only candidates scoring `≥ 70%` with clean positive recommendations can receive the **"Strong Fit"** badge.
- **Dual Enforcement:** Enforced both in the .NET backend (`GeminiService.cs`) and client-side (`content.js` and `popup.js`).

---

### Feature 10: Single Unified Catchy Skill Verification Dashboard

**What it does:** Replaces redundant, cluttering skill displays with a single, high-impact **Technology & Skill Verification Dashboard**:
1. **Deduplicated Executive Summary:** Removed the old duplicate Card 5 from inside the Executive Summary HTML. The Executive Assessment now stays focused on Notice, Company Domain Relevance, Current Hands-On Tech, Stability, and the concise narrative with inline green (`#dcfce7`) and red (`#fee2e2`) highlighted skill pills.
2. **Modern Skill Dashboard:**
   - **Header Live Counters:** Displays live status badges: `<span class="tech-summary-pill-green">✓ X Verified</span>` and `<span class="tech-summary-pill-red">✕ Y Gaps</span>`.
   - **Card Accents:** Emerald green left border (`4px solid #10b981`) for verified skills; rose red left border (`4px solid #ef4444`) for missing or keyword-stuffed skills.
   - **Mandatory Skill Tagging:** Mandatory skills are tagged with a purple `MANDATORY` badge (`#ede9fe`) and automatically prioritized at the top of the list.
   - **Depth Badges:** Displays skill depth: `Primary / Production`, `Secondary / Ancillary`, or `Not Evident`.
   - **Career Evidence Quotes:** Displays extracted project proof from the candidate's actual employment descriptions.

---

### Feature 11: Non-Technical HR Screening Questions (Accordion)

**What it does:** Generates exactly 5 targeted interview questions tailored to the candidate's real project claims:
- **Collapsed by Default:** Stored in a collapsible `<details>` accordion so the deep audit modal remains clean.
- **Difficulty Balance:** Strictly 2 Fundamental (Simple) and 3 Advanced questions.
- **Non-Technical Language:** Expected answers are written in clear, plain English (2–3 sentences) so HR screeners without an engineering background can easily evaluate answers.
- **Expected Keyword Chips:** Provides 3–5 specific buzzwords to listen for during the call.

---

### Feature 12: Viewport-Independent Resume Extraction & Attached CV Verification

**What it does:** Allows the content script to extract complete resume information even if detailed sections, lazy-loaded accordions, or PDF viewers are currently offscreen or hidden in scrollable side panels. Detects attached PDF/DOCX resumes and stamps a prominent `✓ Attached CV Verified` badge in the modal header.

---

### Feature 13: `cAnbIdate` Brand Decoupling & Multi-Platform Support

**What it does:** Completely decouples the product from Naukri trademark infringement risks by branding as **`cAnbIdate`**. Includes architectural plumbing (`/api/evaluate/linkedin-recruiter`) to support candidate evaluations across LinkedIn Recruiter, Indeed, and corporate ATS platforms.

---

## 🔄 Complete Workflow — Step by Step

### Workflow A: Search Page Card Evaluation

```mermaid
sequenceDiagram
    participant R as Recruiter
    participant P as Popup (popup.js)
    participant C as Content Script (content.js)
    participant B as Background (background.js)
    participant API as .NET 10 API
    participant G as Gemini AI

    R->>P: 1. Opens popup, fills JD & settings
    P->>P: 2. Auto-saves all inputs to chrome.storage.local
    R->>P: 3. Clicks "Evaluate Search Page Cards"
    P->>C: 4. PING → checks page status
    P->>C: 5. SCRAPE_CANDIDATES message
    C->>C: 6. DOM scraping:<br/>- Finds cards via CSS selectors<br/>- Extracts: name, skills, exp,<br/>  notice, location, salary, snippet
    C-->>P: 7. Returns candidate array
    P->>B: 8. CALL_API with payload to /api/evaluate
    B->>API: 9. HTTP POST fetch
    API->>API: 10. Constructs Gemini prompt<br/>(system instruction + JD + candidates)
    API->>G: 11. POST to Gemini generateContent
    G-->>API: 12. JSON evaluations
    API->>API: 13. Parse & align results with candidates
    API-->>B: 14. EvaluationResponse JSON
    B-->>P: 15. Forward response
    P->>C: 16. INJECT_EVALUATIONS message
    C->>C: 17. Injects badge onto each card:<br/>score, verdict, reasoning
    P->>P: 18. Shows results summary panel<br/>(Worth/Maybe/Skip counts)
```

### Workflow B: Deep Profile Audit

```mermaid
sequenceDiagram
    participant R as Recruiter
    participant P as Popup / FAB
    participant C as Content Script (content.js)
    participant B as Background (background.js)
    participant API as .NET 10 API
    participant G as Gemini AI

    R->>P: 1. Opens profile page, clicks<br/>"Deep Analyze" or FAB button
    P->>C: 2. START_DEEP_AUDIT message
    C->>C: 3. Creates loading modal overlay
    C->>C: 4. Scrapes full profile:<br/>- Name, designation, experience<br/>- Notice period, location, salary<br/>- All skills<br/>- Work history (company, role,<br/>  duration, descriptions)<br/>- Resume headline<br/>- Raw text (up to 5000 chars)
    C->>B: 5. CALL_API → /api/analyze-profile
    B->>API: 6. HTTP POST fetch
    API->>API: 7. Constructs deep audit prompt<br/>(Principal Recruiter persona)
    API->>G: 8. POST to Gemini generateContent
    G-->>API: 9. Full audit JSON
    API->>API: 10. Parse ProfileAnalysisResult
    API-->>B: 11. Audit response
    B-->>C: 12. Forward response
    C->>C: 13. Renders rich modal:<br/>- Score % & strict verdict header<br/>- Executive assessment (Notice, Domain<br/>  Relevance, Hands-on, Stability, Narrative)<br/>- Single catchy Tech & Skill verification<br/>  dashboard (emerald/rose borders, mandatory<br/>  tags, live counters, project quotes)<br/>- Strengths & red flags dual-grid<br/>- Collapsible HR screening questions (5 Qs)<br/>- Copy to clipboard button
```

---

## 📁 Key Files Reference

| File | Role |
|---|---|
| [Program.cs](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/NaukriMatcher.Api/Program.cs) | API entry point — 3 endpoints: health (`/`), evaluate (`/api/evaluate`), profile audit (`/api/analyze-profile`) |
| [GeminiService.cs](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/NaukriMatcher.Api/Services/GeminiService.cs) | Core AI service — prompt engineering, Gemini API calls, JSON parsing, local fallback logic |
| [EvaluationDtos.cs](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/NaukriMatcher.Api/Models/EvaluationDtos.cs) | All DTOs — request/response records for both card evaluation and profile audit |
| [content.js](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/content.js) | Content script — DOM scraping (cards + profiles), badge injection, modal rendering, FAB injection |
| [popup.js](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/popup.js) | Popup logic — form management, chrome.storage, triggers evaluation/audit workflows |
| [background.js](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/background.js) | Service worker proxy — routes HTTP calls from extension to local API |
| [manifest.json](file:///c:/Users/HP/Downloads/Naukri_Automation-main/Naukri_Automation-main/naukri-extension/manifest.json) | MV3 config — permissions, content script injection rules, host permissions |

---

## 🧠 AI Prompt Engineering Details

The system uses **two distinct Gemini prompts** with carefully crafted system instructions:

### Card Evaluation Prompt
- **Persona:** Expert Technical Recruitment Assistant
- **Temperature:** 0.2 (deterministic)
- **Output format:** `application/json` (enforced via `responseMimeType`)
- **Knockout rules baked into the prompt:** mandatory skills, notice period, experience alignment

### Deep Career Audit Prompt
- **Persona:** Principal Technical Recruiter and Engineering Architect
- **Primary objective:** Determine if required technologies were **actually used in production** vs. keyword-stuffed
- **Assigns depth levels** per technology: Primary / Production, Secondary / Ancillary, Keyword Stuffed
- **Generates probing interview questions** targeting identified weak spots

> [!TIP]
> Both prompts enforce strict JSON output with no markdown wrapping, and the backend includes a `CleanJsonString()` method that strips any ```` ```json ```` wrappers just in case.
