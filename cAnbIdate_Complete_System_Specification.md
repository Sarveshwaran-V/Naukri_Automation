# cAnbIdate: Complete System Specification & Implementation Blueprint
**Document Version:** 2.0.0  
**Target Platform:** Google Chrome (Manifest V3 Extension) + ASP.NET Core Web API (.NET 10) + Google Gemini AI  
**Author/Origin:** cAnbIdate Engineering & Product Architecture

---

## 1. Executive Overview & System Purpose

`cAnbIdate` is an enterprise-grade AI Talent Intelligence and Recruitment Copilot designed to operate seamlessly on top of **Naukri Resdex** (with extensible architecture for **LinkedIn Recruiter**, **Indeed**, and **Applicant Tracking Systems**).

### Core Problem Solved
Recruiters spend 70% of their day manually reading 2–3 page resumes, trying to identify:
1. Whether candidate skills are **genuinely used in hands-on production projects** or merely **keyword-stuffed in skill tags**.
2. Exact notice period status (Immediate Joiner, serving notice with days left, 15 days, 1 month, 2 months, 3+ months).
3. Company and domain relevance against the target hiring company.
4. Total switches and career stability.
5. Non-technical screening questions for preliminary HR phone rounds.

### Solution Architecture
`cAnbIdate` decouples cognitive intelligence from browser execution:
- **Client-Side (Chrome Extension MV3):** Injects non-intrusively into the recruiter's active, authenticated Resdex session. Parses visible DOM cards, extracts full candidate resumes, manages the UI overlay, and executes autonomous navigation.
- **Backend Service (ASP.NET Core .NET 10 Web API):** Performs data normalization, orchestrates LLM calls to Google Gemini, validates strict score/verdict gating, structures executive assessment HTML, and returns sanitized JSON.
- **AI Engine (Google Gemini 2.5 Flash / Flash Lite):** Executes structured JSON extraction, project evidence auditing, domain peer matching, and interview question generation.

```
┌────────────────────────────────────────────────────────┐
│  Recruiter's Chrome Browser (Resdex Session)           │
│  ┌──────────────────────────────────────────────────┐  │
│  │ cAnbIdate Chrome Extension (Manifest V3)         │  │
│  │ - Content Script (DOM Parser, Modal Injection)   │  │
│  │ - Popup UI (JD Input, Search Assistant)          │  │
│  │ - Autonomous Navigation State Machine (Pure JS)  │  │
│  └────────────────────────┬─────────────────────────┘  │
└───────────────────────────┼────────────────────────────┘
                            │ HTTP JSON (Port 5000)
                            ▼
┌────────────────────────────────────────────────────────┐
│  cAnbIdate Backend API (ASP.NET Core .NET 10)          │
│  - Endpoint: /api/evaluate (Search Card Batch)         │
│  - Endpoint: /api/analyze-profile (Deep Audit)         │
│  - Endpoint: /api/generate-search-string (Boolean Gen) │
│  - Score Normalizer & Strict Verdict Gater             │
│  - Notice Period & Switch Calculator                   │
│  - Executive HTML Formatter & Skill Colorizer          │
└───────────────────────────┬────────────────────────────┘
                            │ REST JSON (gemini-2.5-flash)
                            ▼
┌────────────────────────────────────────────────────────┐
│  Google Gemini API (Generative AI)                     │
│  - JSON Schema Enforcement (response_mime_type: json)  │
│  - Career Authenticity & Evidence Extraction           │
│  - Targeted HR Interview Q&A Generation                │
└────────────────────────────────────────────────────────┘
```

---

## 2. Solution Structure & Directory Layout

```
Naukri_Automation/
├── NaukriMatcher.Api/                      # ASP.NET Core 10.0 Web API
│   ├── Controllers/                        # (Optional) Minimal APIs in Program.cs
│   ├── Models/
│   │   └── EvaluationDtos.cs               # Universal DTOs & Records
│   ├── Services/
│   │   ├── IGeminiService.cs               # Service Contract
│   │   └── GeminiService.cs                # Gemini AI Implementation & Post-Processor
│   ├── appsettings.json                    # API Keys, Model Config, Logging
│   ├── appsettings.Development.json
│   ├── NaukriMatcher.Api.csproj            # .NET 10 Web SDK Project File
│   └── Program.cs                          # Minimal API Routes, CORS, Dependency Injection
│
├── naukri-extension/                       # Chrome Extension (Manifest V3)
│   ├── manifest.json                       # Extension Manifest V3 Declaration
│   ├── background.js                       # Service Worker (Install/Context Menus)
│   ├── content.js                          # Content Script (DOM Parsing, UI Injection, Auto-Nav)
│   ├── content.css                         # Sleek Executive Styling (Modals, Cards, Badges)
│   ├── popup.html                          # Recruiter Control Panel UI
│   ├── popup.js                            # Popup Event Handlers & API Relay
│   └── icons/                              # Brand Assets (cAnbIdate logo)
│       ├── icon16.png
│       ├── icon48.png
│       ├── icon128.png
│       └── brand-mark.png
```

---

## 3. Data Contracts & Domain Models (`EvaluationDtos.cs`)

Every model is defined as an immutable C# record with PascalCase in .NET, serialized to `camelCase` for JavaScript.

```csharp
namespace NaukriMatcher.Api.Models;

// 1. Search Card Batch Evaluation Models
public record EvaluationRequest(
    JobDescriptionDto JobDescription,
    List<CandidateCardDto> Candidates
);

public record JobDescriptionDto(
    string Title,
    string RawText,
    List<string> MandatorySkills,
    List<string>? PreferredSkills,
    int MaxNoticePeriodDays,
    string? Location = null,
    string? TargetCompany = null
);

public record CandidateCardDto(
    string CandidateId,
    string Designation,
    string TotalExperience,
    List<string> KeySkills,
    string NoticePeriod,
    string Location,
    string AnnualSalary,
    string Snippet,
    string? CurrentCompany = null
);

public record EvaluationResult(
    string CandidateId,
    int MatchPercentage,
    string Recommendation, // "WORTH OPENING", "MAYBE", "SKIP"
    string Reasoning,
    string? LocationMatch = null,
    bool? IsRelevantCompany = null,
    string? CompanyRelevance = null,
    string? CandidateCompany = null
);

public record EvaluationResponse(
    List<EvaluationResult> Evaluations
);

// 2. Full Profile & Resume Deep Audit Models
public record ProfileAnalysisRequest(
    JobDescriptionDto JobDescription,
    DetailedCandidateProfileDto Profile
);

public record DetailedCandidateProfileDto(
    string CandidateId,
    string FullName,
    string CurrentDesignation,
    string TotalExperience,
    string NoticePeriod,
    string CurrentLocation,
    string AnnualSalary,
    List<string> KeySkills,
    List<WorkExperienceDto> Experiences,
    string ResumeHeadline,
    string FullProfileRawText
);

public record WorkExperienceDto(
    string Company,
    string Designation,
    string Duration,
    string Description
);

public record ProfileAnalysisResult(
    string CandidateId,
    string CandidateName,
    int OverallSuitabilityScore,
    string Recommendation, // "WORTH GOING FORWARD", "BORDERLINE / INTERVIEW WITH CAUTION", "DO NOT PROCEED"
    string ExecutiveSummary,
    List<TechUsageAudit> TechAudits,
    List<string> Strengths,
    List<string> RedFlags,
    List<InterviewQuestionDto> InterviewQuestions,
    string? NoticePeriodCategory = null,      // "Immediate Joiner" | "Serving Notice Period" | "15 Days Notice Period" | ...
    string? RelievedDate = null,               // Exact LWD / Relieved Date
    int?    TotalSwitches = null,              // Company switches count
    string? CurrentCompanyHandsOn = null,      // Tech stack at current firm
    int?    CompanyRelevancePercentage = null, // 0-100% Domain Match
    string? CompanyRelevanceReason = null,     // Rationale for domain alignment
    string? TargetCompanyDomain = null,        // e.g. "Semiconductor Equipment"
    int?    ServingNoticeDaysLeft = null       // Days left if serving notice
);

public record InterviewQuestionDto(
    string Question,
    string Difficulty, // "Simple" or "Advanced"
    string ExpectedAnswer,
    List<string> ExpectedKeywords
);

public record TechUsageAudit(
    string Technology,
    bool ActuallyUsedInCareer,
    string CareerEvidence,
    string DepthLevel, // "Primary / Production", "Secondary / Ancillary", "Keyword Stuffed / Not Evident"
    bool IsMandatory = false
);
```

---

## 4. Backend Minimal API (`Program.cs`)

### Configuration & Dependency Setup
```csharp
using System.Text.Json;
using System.Text.Json.Serialization;
using NaukriMatcher.Api.Models;
using NaukriMatcher.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// Configure camelCase JSON formatting
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
});

// Configure CORS for Chrome Extension origins
builder.Services.AddCors(options =>
{
    options.AddPolicy("ExtensionAndLocalhostPolicy", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddHttpContextAccessor();
builder.Services.AddHttpClient<IGeminiService, GeminiService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(90);
});

var app = builder.Build();
app.UseCors("ExtensionAndLocalhostPolicy");

// Health Check Endpoints
app.MapGet("/", () => Results.Ok(new { Service = "cAnbIdate API", Status = "Healthy", Timestamp = DateTime.UtcNow }));
app.MapGet("/health", () => Results.Ok(new { Status = "Healthy", Timestamp = DateTime.UtcNow }));

// 1. Batch Search Cards Evaluation
app.MapPost("/api/evaluate", async (EvaluationRequest request, IGeminiService geminiService, CancellationToken ct) =>
{
    if (request == null || request.Candidates == null || request.Candidates.Count == 0)
        return Results.BadRequest(new { error = "Request must contain JobDescription and Candidates." });
    
    var results = await geminiService.EvaluateCandidatesAsync(request.JobDescription, request.Candidates, ct);
    return Results.Ok(new EvaluationResponse(results));
});

// 2. Boolean Query Generator
app.MapPost("/api/generate-search-string", async (JobDescriptionDto jobDescription, IGeminiService geminiService, CancellationToken ct) =>
{
    if (jobDescription == null) return Results.BadRequest(new { error = "Job description required." });
    var searchString = await geminiService.GenerateSearchStringsAsync(jobDescription, ct);
    return Results.Ok(new { searchString });
});

// 3. Deep Profile & Resume Audit
app.MapPost("/api/analyze-profile", async (ProfileAnalysisRequest request, IGeminiService geminiService, CancellationToken ct) =>
{
    if (request == null || request.Profile == null)
        return Results.BadRequest(new { error = "Request must contain JobDescription and Profile." });
    
    var result = await geminiService.AnalyzeDetailedProfileAsync(request.JobDescription, request.Profile, ct);
    return Results.Ok(result);
});

app.Run();
```

---

## 5. Gemini Service & Intelligence Engine (`GeminiService.cs`)

### 5.1 Strict Verdict & Recommendation Guardrails
To prevent inconsistent AI judgments (such as candidate scoring 42% but receiving "Strong Fit"), the service enforces strict bidirectional gating:

```csharp
// ENFORCED IN BACKEND & FRONTEND
if (score < 50 || rec.Contains("DO NOT", StringComparison.OrdinalIgnoreCase) || rec.Contains("REJECT", StringComparison.OrdinalIgnoreCase))
{
    rec = "DO NOT PROCEED";
}
else if (score >= 70 && !rec.Contains("BORDERLINE", StringComparison.OrdinalIgnoreCase) && !rec.Contains("CAUTION", StringComparison.OrdinalIgnoreCase))
{
    rec = "WORTH GOING FORWARD";
}
else
{
    rec = "BORDERLINE / INTERVIEW WITH CAUTION";
}
```

### 5.2 Mandatory Skills Mapping & Ordering
Every skill in `jobDescription.MandatorySkills` is verified against the candidate's career history:
1. Mark `IsMandatory = true`.
2. If the LLM omitted any mandatory skill from `techAudits`, synthesize an entry with:
   - `ActuallyUsedInCareer = false`
   - `CareerEvidence = "Mandatory skill not substantiated in candidate projects or profile experience."`
   - `DepthLevel = "Not Evident"`
3. Sort `techAudits`: Mandatory skills first, then verified skills, then alphabetical.

### 5.3 Notice Period Calculation Engine
Naukri categorizes notice periods into standard corporate buckets. The engine analyzes raw text, explicit labels, and dates:

```csharp
// Categories Handled:
// 1. "Immediate Joiner" (0 Days) -> Status: Ready to join right away
// 2. "Serving Notice Period" -> Days Left Calculated: (LWD - Today)
// 3. "15 Days Notice Period"
// 4. "1 Month Notice Period" (30 Days)
// 5. "2 Months Notice Period" (60 Days)
// 6. "3 Months Notice Period" (90 Days)
// 7. "3 Months and More Notice Period" (> 90 Days)
// 8. "Notice Not Specified"
```

### 5.4 Executive Summary HTML Structure (`FormatExecutiveSummaryHtml`)
The executive summary returned by the backend is styled HTML with 5 dedicated, high-impact cards:
- **Card 1: Notice & Relieved Status:** Pill badge with exact days left or availability impact.
- **Card 2: Company & Industry Domain Relevance:** Compares candidate's past companies with `jobDescription.TargetCompany` (e.g. 90% Domain Peer).
- **Card 3: Current Role Hands-On Tech:** Active tech stack candidate actually touches daily at their current employer.
- **Card 4: Career Stability & Switches:** Total company switches with stability pill (`Preferred: High Stability` for <= 2 switches, `Caution: Frequent Switches` for >= 5).
- **Card 5: Overall Assessment Narrative:** 2–3 concise sentences summarizing fit, with skill names automatically highlighted:
  - Green pill (`#dcfce7`) for verified hands-on skills.
  - Red pill (`#fee2e2`) for missing or keyword-stuffed skills.

> **CRITICAL ARCHITECTURAL DECISION:** The "Mandatory Skills Breakdown" was intentionally removed from inside the Executive Summary card to avoid duplicate skill displays. A single, dedicated **Technology & Skill Verification Dashboard** is rendered in the modal.

---

## 6. Chrome Extension Architecture (`naukri-extension/`)

### 6.1 `manifest.json`
```json
{
  "manifest_version": 3,
  "name": "cAnbIdate",
  "version": "1.0.0",
  "description": "AI Recruitment Intelligence Copilot for Resdex & Job Platforms",
  "permissions": ["activeTab", "scripting", "storage"],
  "host_permissions": [
    "https://*.naukri.com/*",
    "https://*.linkedin.com/*",
    "http://localhost/*",
    "https://localhost/*"
  ],
  "background": { "service_worker": "background.js" },
  "action": {
    "default_popup": "popup.html",
    "default_icon": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" }
  },
  "content_scripts": [
    {
      "matches": ["https://*.naukri.com/*", "https://*.linkedin.com/*", "http://localhost/*"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["icons/*"],
      "matches": ["https://*.naukri.com/*", "https://*.linkedin.com/*", "http://localhost/*"]
    }
  ]
}
```

### 6.2 Viewport-Independent Profile & Resume Extraction (`content.js`)
In Resdex, candidate resumes and detailed history sections are often rendered in lazy-loaded containers, tab panels, or scrollable side drawers that are offscreen.
- The extractor targets the full profile root element (`.profile-details`, `.resdex-profile`, `.preview-container`).
- Extracts `.work-exp-container`, `.experience-tuple`, `.education`, `.it-skills`, `.key-skills`.
- Detects attached CV: Looks for `.resume-preview`, `embed[type="application/pdf"]`, or `.cv-download` indicators to stamp the `Attached CV Verified` badge.

### 6.3 Unified Catchy Technology & Skill Verification UI
In `renderAuditSuccess` inside `content.js`:
- **Counter Summary Pills:** Header displays live stats: `<span class="tech-summary-pill-green">✓ 4 Verified</span> <span class="tech-summary-pill-red">✕ 1 Gaps</span>`.
- **Card Design:**
  - Emerald left border (`4px solid #10b981`) and white background for verified skills.
  - Rose left border (`4px solid #ef4444`) and soft red background (`#fffafa`) for missing skills.
  - Status Icons: Round green `✓` or red `✕`.
  - Badges: `MANDATORY` purple badge (`#ede9fe`), `Primary / Production` depth pill, and status badge (`Verified in Production` vs. `Missing / Stuffed`).
  - Evidence Block: `<span class="naukri-ai-evidence-label">Career Evidence:</span>` followed by project quotes.

### 6.4 Non-Technical HR Screening Questions (Accordion)
Generates exactly 5 questions tailored to the candidate's exact resume claims:
- **Collapsible by Default:** Keeps the modal clean; recruiter expands when ready to conduct the screening call.
- **Difficulty Badges:** 2 Fundamental (`diff-badge-simple`) and 3 Advanced (`diff-badge-advanced`).
- **Plain English Expected Answers:** Written for non-technical HR screeners.
- **Keywords to Listen For:** Interactive keyword chips (e.g. `Kafka`, `Idempotency`, `DLQ`, `Partition Key`).

---

## 7. Autonomous Navigation Engine Specification (Pure JS, No AI)

The autonomous navigation workflow runs **purely on the client-side** using a Finite State Machine. Zero AI tokens are spent on clicking or navigating.

### 7.1 React-Compatible Event Dispatcher
Standard `element.value = ...` does not notify React's Virtual DOM. Use the native prototype setter:
```javascript
function fillReactInput(inputElement, text) {
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 
    'value'
  ).set;
  inputElement.focus();
  nativeInputValueSetter.call(inputElement, text);
  inputElement.dispatchEvent(new Event('input', { bubbles: true }));
  inputElement.dispatchEvent(new Event('change', { bubbles: true }));
}
```

### 7.2 Humanized Pagination & Jitter
```javascript
async function humanizedNextPage() {
  // 1. Natural incremental scroll
  for (let i = 1; i <= 4; i++) {
    window.scrollTo({ top: (document.body.scrollHeight / 4) * i, behavior: 'smooth' });
    await new Promise(r => setTimeout(r, 200 + Math.random() * 300));
  }

  // 2. Randomized pause (2.5s - 4.5s)
  await new Promise(r => setTimeout(r, 2500 + Math.random() * 2000));

  // 3. Locate Next button
  const nextBtn = document.querySelector('a.next-page, button.next, [title="Next"], .pagination-next');
  if (!nextBtn || nextBtn.classList.contains('disabled')) return false;

  nextBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await new Promise(r => setTimeout(r, 300));
  nextBtn.click();
  return true;
}
```

### 7.3 SPA Page Change Detector
```javascript
async function waitForPageUpdate(oldCandidateIds, timeoutMs = 12000) {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const interval = setInterval(() => {
      const currentCards = Array.from(document.querySelectorAll('.tuple, [data-candidate-id]'));
      const currentIds = currentCards.map(c => c.getAttribute('data-candidate-id') || c.innerText.slice(0, 30));
      const isNewPage = currentIds.length > 0 && !oldCandidateIds.includes(currentIds[0]);

      if (isNewPage) {
        clearInterval(interval);
        resolve(true);
      } else if (Date.now() - startTime > timeoutMs) {
        clearInterval(interval);
        reject(new Error("Page update timed out"));
      }
    }, 400);
  });
}
```

### 7.4 Safety Limits & Circuit Breakers
1. **Max Pages Cap:** Defaults to 3 pages (60 candidates) per run.
2. **Target Fit Cap:** Auto-stops when 10 "Strong Fit" candidates are found.
3. **Credit Protection:** Never clicks "View Phone/Email" or "Download CV".
4. **CAPTCHA Circuit Breaker:** Immediately aborts if `.g-recaptcha`, `#captcha`, or security challenge banners are detected.

---

## 8. Master System Prompt for Gemini (`GeminiService.cs`)

When calling Google Gemini `generateContent`, the system prompt must be structured as follows:

```
You are an expert technical talent intelligence auditor evaluating candidate resumes against a strict Job Description.

Target Job Details:
- Title: {Title}
- Mandatory Skills: {MandatorySkillsList}
- Preferred Skills: {PreferredSkillsList}
- Max Notice Period Days: {MaxNoticePeriodDays}
- Target Company / Domain: {TargetCompany}

Rules & Instructions:
1. Career Authenticity Verification:
   - For every technology in the mandatory list and candidate's claimed skills, determine if it was ACTUALLY USED in production project descriptions or only mentioned in keyword tags/summaries.
   - Set actuallyUsedInCareer: true ONLY if project descriptions show hands-on delivery.
   - Depth level must be one of: "Primary / Production", "Secondary / Ancillary", "Keyword Stuffed / Not Evident".

2. Notice Period & Availability:
   - Categorize notice period: "Immediate Joiner", "Serving Notice Period", "15 Days Notice Period", "1 Month Notice Period", "2 Months Notice Period", "3 Months Notice Period", "3 Months and More Notice Period", or "Notice Not Specified".
   - If serving notice, extract exact remaining days and Relieved Date / LWD.

3. Company Domain & Industry Relevance:
   - Evaluate candidate's employer history against target company {TargetCompany}.
   - Output companyRelevancePercentage (0-100%) and companyRelevanceReason.

4. Career Stability & Switch Count:
   - Count distinct employer transitions.

5. Scoring & Strict Recommendation Thresholds:
   - overallSuitabilityScore: 0 to 100 integer.
   - "WORTH GOING FORWARD": Strong evidence of authentic hands-on usage of all mandatory skills, within notice limits, score MUST be >= 70%.
   - "BORDERLINE / INTERVIEW WITH CAUTION": Partial hands-on depth, 1 mandatory skill gap, or borderline notice. Score typically 50-69%.
   - "DO NOT PROCEED": Core mandatory tech is keyword stuffed, knockout violation, or score is below 50%. Score MUST be < 50%.

6. Non-Technical HR Screening Questions:
   - Generate EXACTLY 5 tailored interview questions based on candidate's actual projects.
   - 2 Fundamental (Simple), 3 Advanced.
   - Provide plain English expectedAnswer (2-3 sentences) and 3-5 expectedKeywords for non-technical screeners.

Strict JSON Output Schema:
{
  "candidateId": "string",
  "candidateName": "string",
  "overallSuitabilityScore": 85,
  "recommendation": "WORTH GOING FORWARD",
  "companyRelevancePercentage": 90,
  "companyRelevanceReason": "string",
  "targetCompanyDomain": "string",
  "noticePeriodCategory": "Immediate Joiner",
  "servingNoticeDaysLeft": 0,
  "relievedDate": "string",
  "totalSwitches": 2,
  "currentCompanyHandsOn": "string",
  "executiveSummary": "string",
  "techAudits": [
    {
      "technology": "C#",
      "actuallyUsedInCareer": true,
      "careerEvidence": "string",
      "depthLevel": "Primary / Production"
    }
  ],
  "strengths": ["string"],
  "redFlags": ["string"],
  "interviewQuestions": [
    {
      "question": "string",
      "difficulty": "Simple",
      "expectedAnswer": "string",
      "expectedKeywords": ["string"]
    }
  ]
}
```

---

## 9. AI Re-Generation Meta-Prompt

If you want to feed this into an AI coding assistant (like Claude, Gemini, or ChatGPT) to regenerate or expand the exact project, use this prompt:

```text
Act as a Principal Full-Stack Engineer and build the complete 'cAnbIdate' recruitment intelligence solution following this exact specification:

1. Backend: ASP.NET Core (.NET 10) Minimal Web API:
   - Models/EvaluationDtos.cs implementing all records from Section 3 of the specification.
   - Services/IGeminiService.cs and Services/GeminiService.cs implementing Gemini REST API calls with strict score consistency gating (<50% strictly maps to 'DO NOT PROCEED'), notice period categorizer (Immediate, Serving with days left, 15d, 1m, 2m, 3m, 3m+), company domain relevance scoring, mandatory skill tracking, and FormatExecutiveSummaryHtml (with 5 cards and highlighted green/red skills).
   - Program.cs exposing /api/evaluate, /api/analyze-profile, /api/generate-search-string, and /health with CORS enabled for Chrome extensions.

2. Chrome Extension (Manifest V3):
   - manifest.json with permissions for activeTab, scripting, storage, and host permissions for naukri.com and localhost:5000.
   - content.js injecting search card badges (Strong Fit, Review, Not a Fit), a floating ranking drawer, and a detailed deep audit modal.
   - Deep Audit Modal must feature:
     * Header with score %, candidate name, CV Verified badge, and strict verdict pill.
     * Executive Assessment (Notice, Domain Relevance, Current Hands-on, Stability, Overall Narrative).
     * Unified Catchy Technology & Skill Verification section with counter pills (X Verified, Y Gaps), emerald/rose border cards, purple 'MANDATORY' badges, depth level badges, and project evidence quotes.
     * Strengths & Gaps dual-grid.
     * Collapsible non-technical HR screening questions (5 tailored questions, difficulty badges, plain English expected answers, keyword chips).
   - content.css providing clean, modern UI styling matching the design tokens in Section 6.
   - popup.html & popup.js allowing recruiters to paste JDs, configure API endpoints, and view candidate leaderboard stats.
   - Autonomous Navigation module in content.js implementing the React-compatible event dispatcher, humanized smooth scrolling, jittered delays, and SPA page mutation watcher described in Section 7.
```
