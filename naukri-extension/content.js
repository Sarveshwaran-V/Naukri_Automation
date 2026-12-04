/**
 * Naukri AI Candidate Matcher - Content Script
 * 1. Search Cards: In-place assessment badges with clean SaaS styling + Location Indication.
 * 2. Detailed Profile: Deep Career Technology & Resume Audit.
 */

(function () {
  // If running inside a child frame (e.g. cv-iframe on Naukri)
  if (window !== window.top) {
    window.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'NAUKRI_AI_REQUEST_CV_TEXT') {
        const text = document.body ? (document.body.innerText || document.body.textContent || '') : '';
        if (event.source && event.source.postMessage) {
          event.source.postMessage({
            type: 'NAUKRI_AI_CV_TEXT_RESPONSE',
            text: text ? text.replace(/\s+/g, ' ').trim() : ''
          }, '*');
        }
      }
    });
    return; // Do not execute top-level UI or message listener in child iframes
  }

  console.log('[Naukri AI Matcher] Content script initialized in top frame.');

  let cachedTargetLocation = '';
  let cachedTargetCompany = '';
  const evaluatedCache = new Map();
  const candidateNameMap = new Map();

  function hashStringDeterministic(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  try {
    chrome.storage.local.get(['naukri_target_location', 'naukri_target_company'], (res) => {
      if (res && res.naukri_target_location) cachedTargetLocation = res.naukri_target_location;
      if (res && res.naukri_target_company) cachedTargetCompany = res.naukri_target_company;
    });
  } catch (e) {}

  // Selectors covering modern Naukri Resdex, SRP, and test mock pages
  const CARD_SELECTORS = [
    '.tuple[data-tuple-id]',
    '.tuple',
    '[data-tuple-id]',
    '.srp-tuple',
    '.resdex-tuple',
    '.tuple-box',
    '.candidate-card',
    'article.jobTuple',
    'div[class*="tuple"]',
    'div[class*="candidate-card"]'
  ];

  function cleanText(text) {
    return text ? text.replace(/\s+/g, ' ').trim() : '';
  }

  function getRawNodeText(el) {
    if (!el) return '';
    const inner = el.innerText;
    if (inner && inner.trim().length > 0) return inner;
    return el.textContent || '';
  }

  function getNodeText(el) {
    return cleanText(getRawNodeText(el));
  }

  function getCandidateCardElements() {
    // If viewing a candidate profile, NEVER treat right-sidebar recommendations as search results!
    if (isCandidateProfilePage()) {
      return [];
    }

    let elements = [];
    for (const selector of CARD_SELECTORS) {
      const found = Array.from(document.querySelectorAll(selector));
      if (found.length > 0) {
        // Exclude elements inside sidebars, nested matches, and unrendered/skeleton virtualized placeholders
        const filtered = found.filter(el => {
          const inSidebar = !!el.closest('.right-sidebar, [class*="similar"], aside, [class*="rail"], [class*="sidebar"]');
          if (inSidebar || found.some(parent => parent !== el && parent.contains(el))) return false;
          const text = getRawNodeText(el).trim();
          if (text.length < 50) return false;
          const hasProfileSignals = /\b\d+(?:\.\d+)?\s*(?:y|yr|yrs|years)\b/i.test(text) ||
            /key\s*skills/i.test(text) ||
            /notice|lacs|lakhs|current|experience/i.test(text) ||
            text.length >= 120;
          return hasProfileSignals;
        });
        if (filtered.length > 0) {
          elements = filtered;
          break;
        }
      }
    }
    return elements;
  }

  function isLinkedInPlatform() {
    return window.location.hostname.includes('linkedin.com');
  }

  function isCandidateProfilePage() {
    if (isLinkedInPlatform()) {
      return !!(
        window.location.pathname.includes('/talent/') ||
        window.location.pathname.includes('/recruiter/') ||
        window.location.pathname.includes('/in/') ||
        document.querySelector('.profile-topcard, .profile-body, [data-live-test-component*="topcard"], [data-live-test-component*="profile"], .artdeco-entity-lockup, #profile-content, .talent-profile-view, .candidate-drawer, .core-rail')
      );
    }

    // 1. Definite profile selectors
    if (document.querySelector('.profile-container, .cand-details, #candidate-details, .resdex-profile, .resume-container, .full-profile-view, [data-page-type="candidate-profile"], #cv-iframe')) {
      return true;
    }

    // 2. Naukri Resdex candidate detail tabs or action buttons
    const hasCandidateTabs = !!document.querySelector(
      '.profile-header, .cand-header, [class*="profile-detail"], [class*="attached-cv"], [class*="profile-tabs"], [data-tab="profileDetail"], [data-tab="attachedCv"], [class*="cand-details"]'
    );
    if (hasCandidateTabs) return true;

    // 3. Candidate action buttons or breadcrumb: "View phone number", "Call candidate", "> 39 profiles found > Candidate"
    const bodyText = document.body ? document.body.innerText : '';
    if ((bodyText.includes('Attached CV') && (bodyText.includes('Profile detail') || bodyText.includes('View phone number') || bodyText.includes('Call candidate')))) {
      return true;
    }

    if (/profiles\s*found\s*>\s*[A-Za-z]/i.test(bodyText) && (bodyText.includes('Attached CV') || bodyText.includes('Profile detail') || bodyText.includes('Call candidate'))) {
      return true;
    }

    // 4. URL path check
    if (/\/resdex\/profile|\/candidate\/|\/preview\/|\/view-profile|\/hiring\/[^/]+\/apply\/[^/]+/i.test(window.location.pathname) || (window.location.search && /cid=|tupleId=|candidateId=/i.test(window.location.search))) {
      return true;
    }

    return false;
  }

  function hasAttachedResumeOnPage() {
    const iframe = document.getElementById('cv-iframe') ||
                   document.querySelector('iframe[title*="Attached CV" i], iframe[id*="cv" i], iframe[src*="resume" i], iframe[src*="preview" i], iframe[title*="resume" i]');
    if (iframe) return true;
    const direct = document.querySelector('.textLayer, .pdfViewer, #viewerContainer, .resume-container, [class*="resume-preview"], [class*="cv-viewer"], [data-live-test-component="resume-viewer"], .resume-viewer');
    if (direct) return true;
    return false;
  }

  // ==========================================
  // SECTION 1: SEARCH PAGE CANDIDATE CARDS (IN-PLACE BADGES + LOCATION)
  // ==========================================

  function getStableCandidateId(card, candidateName, fallbackKey) {
    const attrId =
      card.getAttribute('data-tuple-id') ||
      card.getAttribute('data-cid') ||
      card.getAttribute('data-candidate-id') ||
      card.getAttribute('data-naukri-ai-id') ||
      card.getAttribute('id');
    if (attrId) return attrId;

    const applyLink = card.querySelector('a[href*="/apply/"], a[href*="profile"]');
    if (applyLink && applyLink.getAttribute('href')) {
      const hrefMatch = applyLink.getAttribute('href').match(/\/(?:apply|profile)\/([A-Za-z0-9_-]+)/i);
      if (hrefMatch && hrefMatch[1]) return 'cand_' + hrefMatch[1];
    }

    return 'cand_' + hashStringDeterministic((candidateName || '') + '|' + (fallbackKey || ''));
  }

  function extractCandidateCardData(card, index) {
    // Extract candidate name — prioritize candidate-specific name elements and filter out company/org names
    let candidateName = '';
    const nameEls = Array.from(card.querySelectorAll('.candidate-name, .cand-name, .user-name, [class*="candidate-name"], [class*="candName"], [class*="cand-name"], [class*="applicant-name"], [class*="name" i], .name, h2.title, h3.title, a.title, a[href*="/apply/"]'));
    const validNameEl = nameEls.find(el => {
      const cls = (el.className || '').toLowerCase();
      return !cls.includes('company') && !cls.includes('org') && !cls.includes('institute') && !cls.includes('skill');
    });
    if (validNameEl) {
      candidateName = getNodeText(validNameEl);
    }

    const titleEl = card.querySelector('.title, .designation, [class*="designation"], .subTitle, [class*="title"], h2, h3, a.subTitle');
    const designation = titleEl ? getNodeText(titleEl) : 'Candidate';

    const expPreview = getNodeText(card.querySelector('.exp, [class*="exp"], [title*="Yrs"]')).slice(0, 30);
    const candidateId = getStableCandidateId(card, candidateName || designation, expPreview || getNodeText(card).slice(0, 80));

    card.setAttribute('data-naukri-ai-id', candidateId);

    // Store name on card element & in persistent map for ranking popup even when virtualized off-screen
    const resolvedName = candidateName || designation;
    card.setAttribute('data-candidate-name', resolvedName);
    if (resolvedName && resolvedName !== 'Candidate') {
      candidateNameMap.set(candidateId, resolvedName);
    }

    const expEl = card.querySelector('.exp, [class*="exp"], [title*="Yrs"], li[class*="experience"], span[class*="experience"]');
    let totalExperience = expEl ? getNodeText(expEl) : '';
    if (!totalExperience) {
      const expMatch = getRawNodeText(card).match(/\b\d+(\.\d+)?\s*(?:to\s*\d+(\.\d+)?)?\s*(?:Yrs|Years|yr|yrs)\b/i);
      totalExperience = expMatch ? expMatch[0] : 'Experience not specified';
    }

    // Build a clean clone without our injected badge or action buttons for reliable text/skill scraping
    const cleanCardClone = card.cloneNode(true);
    cleanCardClone.querySelectorAll('.naukri-ai-badge-container, button, .action-btns').forEach(el => el.remove());
    const cleanCardText = getRawNodeText(cleanCardClone).trim();

    const skillElements = cleanCardClone.querySelectorAll('.tags-gt, .tags, [class*="skill"], [class*="tag"], ul.tags li, span.tag, .skill-badge');
    const skillsSet = new Set();
    skillElements.forEach(el => {
      const rawSkillText = getNodeText(el);
      if (!rawSkillText) return;
      // Split BEFORE checking length so full-row skill containers (200+ chars) are not discarded!
      rawSkillText.split(/[,|•\n]/).forEach(s => {
        const trimmed = cleanText(s).replace(/^key\s*skills\s*[:\-–]?\s*/i, '');
        if (trimmed && trimmed.length >= 1 && trimmed.length < 50 && !/^key\s*skills$/i.test(trimmed)) {
          skillsSet.add(trimmed);
        }
      });
    });

    // Fallback: parse "Key skills" row directly from card text (handles Naukri Hot Vacancy / RMS layout)
    if (skillsSet.size === 0 && cleanCardText) {
      const ksMatch = cleanCardText.match(/Key\s*skills\s*[:\t\n]+([\s\S]+?)(?=\n\s*(?:Add comment|Shortlist|Maybe|Reject|Applied on|Contact|Call from app)|$)/i);
      if (ksMatch && ksMatch[1]) {
        ksMatch[1].split(/[,|•\n]/).forEach(s => {
          const trimmed = cleanText(s);
          if (trimmed && trimmed.length >= 1 && trimmed.length < 50) {
            skillsSet.add(trimmed);
          }
        });
      }
    }

    let noticePeriod = 'Not specified';
    const noticeEl = card.querySelector(
      '[class*="notice"], [class*="Notice"], .notice-period, [title*="Notice"], [title*="notice"], [data-notice], [class*="availability"], [title*="Availability"]'
    );
    if (noticeEl) {
      const rawNoticeText = getNodeText(noticeEl);
      const parsedMatch = rawNoticeText.match(/(?:notice\s*period|notice|availability)\s*[:\-–]?\s*(\b\d+\s*(?:days?|months?|mths?)\b|immediate(?:ly)?|serving\s*notice)/i);
      noticePeriod = parsedMatch ? cleanText(parsedMatch[1]) : (rawNoticeText || 'Not specified');
    } else {
      const strictNoticeMatch = getRawNodeText(card).match(/(?:notice\s*period|notice|available\s*(?:to\s*join\s*)?(?:in|within)?|availability)\s*[:\-–]?\s*(\b\d+\s*(?:days?|months?|mths?)\b|immediate(?:ly)?|serving\s*notice)/i);
      if (strictNoticeMatch) {
        noticePeriod = cleanText(strictNoticeMatch[1]);
      } else {
        const explicitServingMatch = getRawNodeText(card).match(/\b(serving\s*notice|immediate\s*joiner|immediate\s*availability)\b/i);
        if (explicitServingMatch) {
          noticePeriod = cleanText(explicitServingMatch[0]);
        } else {
          noticePeriod = 'Not specified';
        }
      }
    }

    // Use cached location if already set — prevents badge re-injection from polluting innerText reads
    const cachedLocAttr = card.getAttribute('data-candidate-location');
    let location = cachedLocAttr || '';
    if (!location) {
      // Exclude the injected badge container from location text scraping
      const badgeContainer = card.querySelector('.naukri-ai-badge-container');
      const cardTextSource = badgeContainer ? card.cloneNode(true) : card;
      if (badgeContainer) {
        const cloneBadge = cardTextSource.querySelector('.naukri-ai-badge-container');
        if (cloneBadge) cloneBadge.remove();
      }
      const locEl = card.querySelector('.loc, [class*="loc"], [title*="Location"], li[class*="location"], span[class*="location"]');
      location = locEl ? getNodeText(locEl) : '';
      if (!location) {
        const rawText = getRawNodeText(cardTextSource);
        const locMatch = rawText.match(/(?:Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Delhi|Noida|Gurgaon|Chennai|Remote|Hybrid)/i);
        location = locMatch ? locMatch[0] : 'Location not specified';
      }
      card.setAttribute('data-candidate-location', location);
    }

    // Use cached company if already set — prevents re-injection pollution
    const cachedCompAttr = card.getAttribute('data-candidate-company');
    let currentCompany = cachedCompAttr || '';
    if (!currentCompany) {
      const companyEl = card.querySelector('.org, .company, [class*="company"], [class*="org"], [title*="Company"], [title*="Current Company"], span.company-name, .company-name');
      if (companyEl) {
        currentCompany = getNodeText(companyEl);
      }
      if (!currentCompany) {
        const subTitleEl = card.querySelector('.subTitle, a.subTitle, .designation');
        const subText = subTitleEl ? getNodeText(subTitleEl) : '';
        // Strip badge container text before regex search
        const badgeContainer2 = card.querySelector('.naukri-ai-badge-container');
        let cardRawText = getRawNodeText(card);
        if (badgeContainer2) {
          const cloneForComp = card.cloneNode(true);
          const clBadge = cloneForComp.querySelector('.naukri-ai-badge-container');
          if (clBadge) clBadge.remove();
          cardRawText = getRawNodeText(cloneForComp);
        }
        const atMatch = (subText + ' ' + cardRawText).match(/(?:at|worked at|current(?:ly)? at|company\s*[:\-–]?)\s*([A-Za-z0-9&.,\- ]+?)(?:\s*(?:\||•|\n|experience|exp|yrs|lac|lakh|\(|$))/i);
        if (atMatch && atMatch[1]) {
          currentCompany = cleanText(atMatch[1]);
        }
      }
      if (!currentCompany) {
        currentCompany = 'Company not specified';
      }
      card.setAttribute('data-candidate-company', currentCompany);
    }

    const salaryEl = card.querySelector('.salary, [class*="salary"], [title*="PA"], [class*="ctc"], span[class*="salary"]');
    let annualSalary = salaryEl ? getNodeText(salaryEl) : '';
    if (!annualSalary) {
      const salaryMatch = getRawNodeText(card).match(/\b\d+(\.\d+)?\s*(?:-\s*\d+(\.\d+)?)?\s*(?:Lakhs?|Lacs?|Cr|PA|INR|₹)\b/i);
      annualSalary = salaryMatch ? salaryMatch[0] : 'Not disclosed';
    }

    const snippetEl = cleanCardClone.querySelector('.snippet, [class*="summary"], [class*="desc"], .job-desc');
    const rawSnippet = snippetEl ? getNodeText(snippetEl) : '';
    const fullCleanSnippet = cleanText(cleanCardText).slice(0, 1200);
    const snippet = (rawSnippet && rawSnippet.length >= 120) ? rawSnippet.slice(0, 1200) : fullCleanSnippet;

    return {
      candidateId,
      designation,
      totalExperience,
      keySkills: Array.from(skillsSet),
      noticePeriod,
      location,
      currentCompany,
      annualSalary,
      snippet
    };
  }

  function scrapeAllCandidateCards() {
    const cardElements = getCandidateCardElements();
    const candidates = cardElements.map((card, idx) => extractCandidateCardData(card, idx));
    return { count: candidates.length, candidates };
  }

  function getLocationIndication(candidateLocation, targetLocation, evaluation) {
    const candLoc = (candidateLocation || '').trim();
    const targetLoc = (targetLocation || '').trim();

    if (!targetLoc) {
      if (!candLoc || candLoc.toLowerCase().includes('not specified')) {
        return {
          pillClass: 'loc-unspecified',
          displayText: 'Location N/A',
          tooltip: 'Candidate location not specified on profile card'
        };
      }
      return {
        pillClass: 'loc-neutral',
        displayText: candLoc,
        tooltip: `Candidate Location: ${candLoc}`
      };
    }

    if (!candLoc || candLoc.toLowerCase().includes('not specified')) {
      return {
        pillClass: 'loc-unspecified',
        displayText: 'Location N/A',
        tooltip: `Target: ${targetLoc} — Candidate location not found on card`
      };
    }

    const metroAliases = {
      'bengaluru': ['bangalore', 'bengaluru', 'blr'],
      'bangalore': ['bangalore', 'bengaluru', 'blr'],
      'mumbai': ['mumbai', 'bombay', 'navi mumbai', 'thane'],
      'delhi': ['delhi', 'new delhi', 'ncr', 'noida', 'greater noida', 'gurgaon', 'gurugram', 'ghaziabad', 'faridabad'],
      'noida': ['delhi', 'new delhi', 'ncr', 'noida', 'greater noida', 'gurgaon', 'gurugram', 'ghaziabad', 'faridabad'],
      'gurgaon': ['delhi', 'new delhi', 'ncr', 'noida', 'greater noida', 'gurgaon', 'gurugram', 'ghaziabad', 'faridabad'],
      'gurugram': ['delhi', 'new delhi', 'ncr', 'noida', 'greater noida', 'gurgaon', 'gurugram', 'ghaziabad', 'faridabad'],
      'ncr': ['delhi', 'new delhi', 'ncr', 'noida', 'greater noida', 'gurgaon', 'gurugram', 'ghaziabad', 'faridabad'],
      'hyderabad': ['hyderabad', 'secunderabad', 'hyd'],
      'kolkata': ['kolkata', 'calcutta'],
      'chennai': ['chennai', 'madras'],
      'pune': ['pune', 'pimpri'],
      'remote': ['remote', 'wfh', 'work from home', 'anywhere']
    };

    const candLower = candLoc.toLowerCase();
    const targetTokens = targetLoc.toLowerCase().split(/[,|/]/).map(t => t.trim()).filter(Boolean);

    let isMatch = false;

    for (const t of targetTokens) {
      if (candLower.includes(t) || t.includes(candLower)) {
        isMatch = true;
        break;
      }
      const aliases = metroAliases[t];
      if (aliases && aliases.some(a => candLower.includes(a))) {
        isMatch = true;
        break;
      }
      if (candLower.includes('remote') || candLower.includes('wfh')) {
        isMatch = true;
        break;
      }
    }

    if (evaluation && evaluation.locationMatch) {
      const lm = evaluation.locationMatch.toUpperCase();
      if (lm === 'MATCH') isMatch = true;
      else if (lm === 'RELOCATION') isMatch = false;
    }

    if (isMatch) {
      return {
        pillClass: 'loc-match',
        displayText: candLoc,
        tooltip: `Location Match — Target: ${targetLoc} · Candidate: ${candLoc}`
      };
    } else {
      return {
        pillClass: 'loc-mismatch',
        displayText: candLoc,
        tooltip: `Relocation required — Target: ${targetLoc} · Candidate: ${candLoc}`
      };
    }
  }

  function injectCardBadge(card, evaluation, targetLocation, targetCompany) {
    const existing = card.querySelector('.naukri-ai-badge-container');
    if (existing) existing.remove();

    const recommendation = (evaluation.recommendation || 'MAYBE').toUpperCase();
    const score = parseInt(evaluation.matchPercentage, 10) || 0;

    let themeClass = 'badge-review';
    let statusLabel = 'Review';

    const isNegCard = recommendation.includes('SKIP') || recommendation.includes('REJECT') || recommendation.includes('NOT') || recommendation.includes('DO NOT') || score < 50;
    const isPosCard = (recommendation.includes('WORTH') || recommendation.includes('OPEN') || recommendation.includes('STRONG') || recommendation.includes('FIT')) && !isNegCard && score >= 70;

    if (isNegCard) {
      themeClass = 'badge-pass';
      statusLabel = 'Not a Fit';
    } else if (isPosCard) {
      themeClass = 'badge-fit';
      statusLabel = 'Strong Fit';
    }

    const candidateLocation = card.getAttribute('data-candidate-location') ||
      cleanText(card.querySelector('.loc, [class*="loc"], [title*="Location"]')?.innerText) ||
      'Location not specified';

    const effectiveTargetLoc = targetLocation || cachedTargetLocation || '';
    const locInfo = getLocationIndication(candidateLocation, effectiveTargetLoc, evaluation);

    // Notice Period Indication Pill (shown if present on candidate card)
    let noticePillHtml = '';
    const rawNotice = card.querySelector('[class*="notice"], [class*="Notice"], .notice-period, [title*="Notice"], [title*="notice"]')?.innerText || '';
    let parsedNotice = cleanText(rawNotice);
    if (!parsedNotice) {
      const match = card.innerText.match(/(?:notice\s*period|notice|availability)\s*[:\-–]?\s*(\b\d+\s*(?:days?|months?|mths?)\b|immediate(?:ly)?|serving\s*notice)/i);
      if (match) parsedNotice = cleanText(match[1]);
    }
    if (!parsedNotice) {
      const immMatch = card.innerText.match(/\b(immediate\s*joiner|serving\s*notice)\b/i);
      if (immMatch) parsedNotice = cleanText(immMatch[0]);
    }

    if (parsedNotice && !parsedNotice.toLowerCase().includes('not specified')) {
      const pLower = parsedNotice.toLowerCase();
      let noticeClass = 'notice-short';
      let noticeDisplay = parsedNotice.replace(/^notice\s*period\s*[:\-–]?\s*/i, '');
      if (pLower.includes('immediate') || pLower.includes('serving')) {
        noticeClass = 'notice-immediate';
        noticeDisplay = pLower.includes('immediate') ? 'Immediate Joiner' : 'Serving Notice';
      } else {
        const daysMatch = pLower.match(/(\d+)\s*days?/);
        if (daysMatch) {
          const days = parseInt(daysMatch[1], 10);
          if (days <= 15) noticeClass = 'notice-immediate';
          else if (days <= 30) noticeClass = 'notice-short';
          else noticeClass = 'notice-long';
        }
      }
      noticePillHtml = `<span class="naukri-ai-notice-pill ${noticeClass}" title="Notice Period from Card: ${parsedNotice}"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> ${noticeDisplay}</span>`;
    }

    // Company & Industry Domain Relevance Pill
    let companyPillHtml = '';
    const candCompany = evaluation.candidateCompany || card.getAttribute('data-candidate-company') || cleanText(card.querySelector('.org, .company, .companyName')?.innerText) || '';
    const isRel = evaluation.isRelevantCompany === true;
    const effectiveTargetComp = targetCompany || cachedTargetCompany || '';

    if (isRel && candCompany && !candCompany.toLowerCase().includes('not specified')) {
      companyPillHtml = `<span class="naukri-ai-company-pill company-relevant" title="${cleanText(evaluation.companyRelevance || 'Relevant company in target industry domain')}">Relevant: ${candCompany}</span>`;
    } else if (effectiveTargetComp && candCompany && !candCompany.toLowerCase().includes('not specified')) {
      companyPillHtml = `<span class="naukri-ai-company-pill company-neutral" title="${cleanText(evaluation.companyRelevance || 'Candidate current company')}">${candCompany}</span>`;
    }

    card.classList.add('naukri-ai-card-highlight');
    card.setAttribute('data-ai-rec', recommendation);
    card.setAttribute('data-ai-theme', themeClass.replace('badge-', ''));

    const badge = document.createElement('div');
    badge.className = `naukri-ai-badge-container ${themeClass}`;

    badge.innerHTML = `
      <div class="naukri-ai-header">
        <div class="naukri-ai-title-wrap">
          <span class="naukri-ai-score-pill">${score}%</span>
          <span class="naukri-ai-tag">${statusLabel}</span>
          <span class="naukri-ai-location-pill ${locInfo.pillClass}" title="${locInfo.tooltip}">
            ${locInfo.displayText}
          </span>
          ${noticePillHtml}
          ${companyPillHtml}
        </div>
        <span class="naukri-ai-branding" style="font-family:-apple-system,BlinkMacSystemFont,'Inter',sans-serif;letter-spacing:-0.03em;font-size:12px;font-weight:800;color:#0a1a31;">c<span style="color:#1c5ce0;font-weight:800;">A</span>nb<span style="color:#1c5ce0;font-weight:800;">I</span>date</span>
      </div>
      <div class="naukri-ai-reasoning">
        ${evaluation.reasoning || 'Evaluated against job requirements.'}
      </div>
    `;

    // Place cleanly inside the card body (at the bottom of the card content, before any trailing footer)
    if (window.getComputedStyle(card).display === 'flex') {
      card.style.flexWrap = 'wrap';
    }
    card.prepend(badge);
  }

  function showRankingPopup(evaluations) {
    // Remove any existing ranking popup
    const existingPopup = document.getElementById('naukriAiRankingPopup');
    if (existingPopup) existingPopup.remove();

    // Sort evaluations by matchPercentage descending
    const ranked = [...evaluations]
      .filter(ev => ev && ev.candidateId)
      .sort((a, b) => (parseInt(b.matchPercentage, 10) || 0) - (parseInt(a.matchPercentage, 10) || 0));

    if (ranked.length === 0) return;

    const popup = document.createElement('div');
    popup.id = 'naukriAiRankingPopup';
    popup.className = 'naukri-ai-ranking-popup';

    let rowsHtml = ranked.map((ev, i) => {
      const score = parseInt(ev.matchPercentage, 10) || 0;
      const card = document.querySelector(`[data-naukri-ai-id="${CSS.escape(ev.candidateId)}"]`);
      const displayName = (card && card.getAttribute('data-candidate-name')) || candidateNameMap.get(ev.candidateId) || ev.candidateId;
      const rec = (ev.recommendation || '').toUpperCase();

      let scoreBg = '#f1f5f9', scoreColor = '#475569';
      if (score >= 75) { scoreBg = '#166534'; scoreColor = '#fff'; }
      else if (score >= 50) { scoreBg = '#854d0e'; scoreColor = '#fff'; }
      else { scoreBg = '#991b1b'; scoreColor = '#fff'; }

      const rankMedal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;

      return `
        <div class="naukri-ai-rank-row" data-candidate-id="${ev.candidateId}" title="Click to scroll to candidate card">
          <span class="naukri-ai-rank-medal">${rankMedal}</span>
          <span class="naukri-ai-rank-name">${displayName}</span>
          <span class="naukri-ai-rank-score" style="background:${scoreBg};color:${scoreColor};">${score}%</span>
        </div>
      `;
    }).join('');

    popup.innerHTML = `
      <div class="naukri-ai-ranking-header">
        <span class="naukri-ai-ranking-title">Candidate Rankings (${ranked.length})</span>
        <div class="naukri-ai-ranking-actions">
          <button type="button" class="naukri-ai-ranking-btn naukri-ai-ranking-minimize" id="minimizeRankingPopupBtn" title="Minimize">−</button>
          <button type="button" class="naukri-ai-ranking-btn naukri-ai-ranking-close" id="closeRankingPopupBtn" title="Close">×</button>
        </div>
      </div>
      <div class="naukri-ai-ranking-subtitle">By match score · Click name to jump to card</div>
      <div class="naukri-ai-ranking-list">${rowsHtml}</div>
    `;

    document.body.appendChild(popup);

    // Minimize toggle
    let isMinimized = false;
    const minBtn = popup.querySelector('#minimizeRankingPopupBtn');
    const subTitle = popup.querySelector('.naukri-ai-ranking-subtitle');
    const list = popup.querySelector('.naukri-ai-ranking-list');

    minBtn.addEventListener('click', () => {
      isMinimized = !isMinimized;
      if (isMinimized) {
        popup.classList.add('is-minimized');
        minBtn.textContent = '+';
        minBtn.title = 'Expand';
        if (subTitle) subTitle.style.display = 'none';
        if (list) list.style.display = 'none';
      } else {
        popup.classList.remove('is-minimized');
        minBtn.textContent = '−';
        minBtn.title = 'Minimize';
        if (subTitle) subTitle.style.display = '';
        if (list) list.style.display = '';
      }
    });

    // Close button
    popup.querySelector('#closeRankingPopupBtn').addEventListener('click', () => popup.remove());

    // Click on row scrolls to that candidate's card
    popup.querySelectorAll('.naukri-ai-rank-row').forEach(row => {
      row.addEventListener('click', () => {
        const cid = row.getAttribute('data-candidate-id');
        const card = document.querySelector(`[data-naukri-ai-id="${CSS.escape(cid)}"]`);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          // Brief highlight flash
          card.style.outline = '2px solid #1c5ce0';
          card.style.outlineOffset = '2px';
          setTimeout(() => {
            card.style.outline = '';
            card.style.outlineOffset = '';
          }, 1800);
        }
      });
    });
  }

  function renderCardEvaluations(evaluations, targetLocation, targetCompany) {
    if (!evaluations || !Array.isArray(evaluations)) return 0;

    evaluations.forEach(ev => {
      if (ev && ev.candidateId) {
        evaluatedCache.set(ev.candidateId, ev);
      }
    });

    const injectedCount = reattachCachedBadges(targetLocation, targetCompany);

    if (evaluatedCache.size > 0) {
      showRankingPopup(Array.from(evaluatedCache.values()));
    }

    return injectedCount;
  }

  function reattachCachedBadges(targetLocation, targetCompany) {
    if (evaluatedCache.size === 0 || isCandidateProfilePage()) return 0;
    const cards = getCandidateCardElements();
    let count = 0;
    cards.forEach((card, idx) => {
      let cid = card.getAttribute('data-naukri-ai-id');
      if (!cid) {
        const scraped = extractCandidateCardData(card, idx);
        cid = scraped.candidateId;
      }
      const ev = evaluatedCache.get(cid);
      if (ev) {
        if (!card.querySelector('.naukri-ai-badge-container')) {
          injectCardBadge(card, ev, targetLocation || cachedTargetLocation, targetCompany || cachedTargetCompany);
        }
        count++;
      }
    });
    return count;
  }

  // ==========================================
  // SECTION 2: ROBUST DEEP PROFILE & RESUME AUDITOR
  // ==========================================

  const EXCLUDED_SIDEBAR_SELECTORS = [
    'aside',
    '.sidebar',
    '[class*="sidebar"]',
    '[class*="Sidebar"]',
    '.right-panel',
    '.right-section',
    '.right-rail',
    '.right-container',
    '.right-col',
    '.right-column',
    '[class*="rightPanel"]',
    '[class*="rightSection"]',
    '[class*="rightRail"]',
    '[class*="rightContainer"]',
    '[class*="right-panel"]',
    '[class*="right-section"]',
    '[class*="right-rail"]',
    '[class*="right-container"]',
    '[class*="similar"]',
    '[class*="Similar"]',
    '[id*="similar"]',
    '[id*="Similar"]',
    '[class*="recommend"]',
    '[class*="Recommend"]',
    '[id*="recommend"]',
    '[class*="suggest"]',
    '[class*="Suggest"]',
    '[class*="other-candidate"]',
    '[class*="otherCandidate"]',
    '[class*="other-cand"]',
    '[class*="related-candidate"]',
    '[class*="related-cand"]',
    '.srp-tuple',
    '.resdex-tuple',
    '.tuple-box',
    '#naukriAiAuditModal',
    '.naukri-ai-modal-overlay'
  ];

  function isInsideExcludedSidebar(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    for (const sel of EXCLUDED_SIDEBAR_SELECTORS) {
      try {
        if (el.matches && el.matches(sel)) return true;
        if (el.closest && el.closest(sel)) return true;
      } catch (e) {}
    }
    return false;
  }

  function getPrimaryCandidateContainer() {
    const candidateContainerSelectors = [
      // LinkedIn Recruiter & Profile Containers
      '[data-live-test-component="profile-body"]',
      '[data-live-test-component="profile-container"]',
      '.profile-body',
      '.profile-topcard',
      '.artdeco-card',
      '#profile-content',
      '.talent-profile-view',
      '.candidate-drawer',
      '.core-rail',
      // Naukri Containers
      '#candidate-details',
      '.cand-details',
      '.resdex-profile',
      '.full-profile-view',
      '.resume-container',
      '[data-page-type="candidate-profile"]',
      '.left-container',
      '.profile-left',
      '[class*="profile-left"]',
      '[class*="profileLeft"]',
      '[class*="cand-details-main"]',
      '[class*="profile-main"]',
      '[class*="profileMain"]',
      '.profile-container',
      'main',
      'article'
    ];

    for (const sel of candidateContainerSelectors) {
      const candidates = Array.from(document.querySelectorAll(sel));
      for (const el of candidates) {
        if (!isInsideExcludedSidebar(el)) {
          return el;
        }
      }
    }
    return document.body;
  }

  /**
   * Extracts text directly from the attached CV viewer or iframe (e.g. cv-iframe on Naukri)
   */
  function extractAttachedCvText() {
    const cvIframe = document.getElementById('cv-iframe') ||
                     document.querySelector('iframe[title*="Attached CV" i], iframe[id*="cv" i], iframe[src*="resume" i], iframe[src*="preview" i]');

    if (cvIframe) {
      try {
        const iframeDoc = cvIframe.contentDocument || cvIframe.contentWindow?.document;
        if (iframeDoc && iframeDoc.body) {
          const spans = Array.from(iframeDoc.querySelectorAll('span, p, div, li'));
          let text = '';
          if (spans.length > 5) {
            text = cleanText(iframeDoc.body.innerText || iframeDoc.body.textContent || '');
          } else {
            text = cleanText(iframeDoc.body.textContent || iframeDoc.body.innerText || '');
          }
          if (text && text.length > 40) {
            console.log(`[Naukri AI Matcher] Extracted ${text.length} chars from attached CV iframe (${cvIframe.id || cvIframe.title}).`);
            return text;
          }
        }
      } catch (err) {
        console.warn('[Naukri AI Matcher] Direct access to cv-iframe was blocked by cross-origin policy:', err);
      }
    }

    const directViewer = document.querySelector('.textLayer, .pdfViewer, #viewerContainer, .resume-container, [class*="resume-preview"], [class*="cv-viewer"], [data-live-test-component="resume-viewer"], .resume-viewer');
    if (directViewer) {
      const text = cleanText(directViewer.innerText || directViewer.textContent || '');
      if (text && text.length > 50) {
        console.log(`[cAnbIdate] Extracted ${text.length} chars from direct resume viewer container.`);
        return text;
      }
    }

    return '';
  }

  function scrapeDetailedCandidateProfile() {
    const primaryContainer = getPrimaryCandidateContainer();

    const candidateId = primaryContainer.querySelector('[data-candidate-id], [data-cid]')?.getAttribute('data-candidate-id') ||
      document.querySelector('[data-candidate-id], [data-cid]')?.getAttribute('data-candidate-id') ||
      primaryContainer.id ||
      `cand_profile_${Date.now()}`;

    // Candidate Name
    const nameCandidateEls = Array.from(primaryContainer.querySelectorAll(
      '.cand-name, .user-name, .name, [class*="candidate-name"], [class*="candName"], .topcard-condensed__title, .artdeco-entity-lockup__title, .profile-topcard-person-details__name, h1.text-heading-xlarge, [data-control-name="topcard_name"], h1, .profile-name'
    )).filter(el => !isInsideExcludedSidebar(el));
    const fullName = cleanText(nameCandidateEls.length > 0 ? nameCandidateEls[0].innerText : 'Candidate');

    // Current Designation
    const desigCandidateEls = Array.from(primaryContainer.querySelectorAll(
      '.designation, [class*="designation"], .current-role, .subTitle, .topcard__headline, .profile-topcard-person-details__headline, .artdeco-entity-lockup__subtitle, .text-body-medium, h2, h3'
    )).filter(el => !isInsideExcludedSidebar(el));
    const currentDesignation = cleanText(desigCandidateEls.length > 0 ? desigCandidateEls[0].innerText : 'Current Role');

    // Total Experience
    const expCandidateEls = Array.from(primaryContainer.querySelectorAll('.exp, [class*="exp"], [class*="experience"], [title*="Yrs"]'))
      .filter(el => !isInsideExcludedSidebar(el));
    let totalExperience = cleanText(expCandidateEls.length > 0 ? expCandidateEls[0].innerText : '');
    if (!totalExperience) {
      const expMatch = primaryContainer.innerText.match(/\b\d+(\.\d+)?\s*(?:to\s*\d+(\.\d+)?)?\s*(?:Yrs|Years|yr|yrs)\b/i);
      totalExperience = expMatch ? expMatch[0] : 'Experience not specified';
    }

    // Clean cloned text to ensure no right-side candidate data leaks into analysis
    const cleanClone = primaryContainer.cloneNode(true);
    EXCLUDED_SIDEBAR_SELECTORS.forEach(sel => {
      try {
        cleanClone.querySelectorAll(sel).forEach(el => el.remove());
      } catch (e) {}
    });
    cleanClone.querySelectorAll('script, style, button, svg, noscript, nav, header, #naukriAiAuditModal').forEach(el => el.remove());

    const attachedCvText = extractAttachedCvText();
    let fullProfileRawText = cleanText(cleanClone.innerText);
    if (attachedCvText) {
      fullProfileRawText += '\n\n=== ATTACHED RESUME / CV TEXT (FROM CV-IFRAME) ===\n' + attachedCvText;
    }
    if (fullProfileRawText.length > 50000) {
      fullProfileRawText = fullProfileRawText.slice(0, 50000);
    }

    // Notice Period
    let noticePeriod = 'Not specified';
    const noticeCandidateEls = Array.from(primaryContainer.querySelectorAll(
      '[class*="notice"], [class*="Notice"], .notice-period, [title*="Notice"], [title*="notice"], [data-notice], [class*="availability"], [title*="Availability"]'
    )).filter(el => !isInsideExcludedSidebar(el));

    if (noticeCandidateEls.length > 0) {
      const rawText = cleanText(noticeCandidateEls[0].innerText);
      const parsedMatch = rawText.match(/(?:notice\s*period|notice|availability)\s*[:\-–]?\s*(\b\d+\s*(?:days?|months?|mths?)\b|immediate(?:ly)?|serving\s*notice)/i);
      noticePeriod = parsedMatch ? cleanText(parsedMatch[1]) : (rawText || 'Not specified');
    } else {
      const strictNoticeMatch = fullProfileRawText.match(/(?:notice\s*period|notice|available\s*(?:to\s*join)?\s*(?:in|within)?|availability)\s*[:\-–]?\s*(\b\d+\s*(?:days?|months?|mths?)\b|immediate(?:ly)?|serving\s*notice)/i);
      if (strictNoticeMatch) {
        noticePeriod = cleanText(strictNoticeMatch[1]);
      } else {
        const servingMatch = fullProfileRawText.match(/\b(serving\s*notice|immediate\s*joiner|immediate\s*availability)\b/i);
        if (servingMatch) {
          noticePeriod = cleanText(servingMatch[0]);
        } else {
          noticePeriod = 'Not specified';
        }
      }
    }

    // Location & Salary
    const locEls = Array.from(primaryContainer.querySelectorAll('.loc, [class*="location"]')).filter(el => !isInsideExcludedSidebar(el));
    const currentLocation = cleanText(locEls.length > 0 ? locEls[0].innerText : 'Location not specified');

    const salEls = Array.from(primaryContainer.querySelectorAll('.salary, [class*="salary"]')).filter(el => !isInsideExcludedSidebar(el));
    const annualSalary = cleanText(salEls.length > 0 ? salEls[0].innerText : 'Not disclosed');

    // Skills
    const skillElements = Array.from(primaryContainer.querySelectorAll('.tags-gt, .tags, [class*="skill"], .skill-tag, .chip, [class*="tag"]'))
      .filter(el => !isInsideExcludedSidebar(el));
    const keySkills = [];
    skillElements.forEach(el => {
      const s = cleanText(el.innerText);
      if (s && s.length < 50 && !keySkills.includes(s)) keySkills.push(s);
    });

    // Work Experiences & Projects
    const expContainers = Array.from(primaryContainer.querySelectorAll(
      '.experience-sec, .work-history-item, .exp-item, .job-detail, .experience-card, [class*="experience-item"], [class*="work-history"], .timeline-item, .project-details, .projects-sec, [class*="project-item"]'
    )).filter(el => !isInsideExcludedSidebar(el));

    const experiences = [];
    if (expContainers.length > 0) {
      expContainers.forEach(container => {
        const compEl = container.querySelector('.company, .org, [class*="company"], h3, h4');
        const roleEl = container.querySelector('.designation, .role, [class*="designation"]');
        const durEl = container.querySelector('.duration, .dates, [class*="duration"], [class*="date"]');
        const descEls = Array.from(container.querySelectorAll('.desc, .description, [class*="description"], ul, p'));
        const desc = descEls.length > 0 ? cleanText(descEls.map(d => d.innerText).join(' ')) : cleanText(container.innerText);

        experiences.push({
          company: cleanText(compEl ? compEl.innerText : 'Company'),
          designation: cleanText(roleEl ? roleEl.innerText : currentDesignation),
          duration: cleanText(durEl ? durEl.innerText : ''),
          description: desc
        });
      });
    }

    if (experiences.length === 0) {
      experiences.push({
        company: 'Career History',
        designation: currentDesignation,
        duration: totalExperience,
        description: fullProfileRawText.slice(0, 10000)
      });
    }

    const headlineCandidateEls = Array.from(primaryContainer.querySelectorAll('.resume-headline, .summary, [class*="headline"]'))
      .filter(el => !isInsideExcludedSidebar(el));
    const resumeHeadline = cleanText(headlineCandidateEls.length > 0 ? headlineCandidateEls[0].innerText : '');

    return {
      candidateId,
      fullName,
      currentDesignation,
      totalExperience,
      noticePeriod,
      currentLocation,
      annualSalary,
      keySkills,
      experiences,
      resumeHeadline,
      fullProfileRawText
    };
  }

  /**
   * Runs the Deep Profile Audit (Supports both Naukri & LinkedIn Recruiter)
   */
  async function runDeepProfileAudit(apiUrl, jobDescription, explicitApiKey = null, platform = 'auto') {
    const isLinkedIn = platform === 'linkedin_recruiter' || (platform === 'auto' && isLinkedInPlatform());

    let modal = document.getElementById('naukriAiAuditModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'naukriAiAuditModal';
      modal.className = 'naukri-ai-modal-overlay';
      document.body.appendChild(modal);
    }
    const floatAuditBtn = document.getElementById('naukriAiFloatAuditBtn');
    if (floatAuditBtn) floatAuditBtn.classList.add('hidden');

    const modalTitle = isLinkedIn ? 'LinkedIn Recruiter Evaluation' : 'Candidate Evaluation';
    const auditSubtitle = isLinkedIn ? 'Auditing LinkedIn Recruiter Profile & Resume' : 'Auditing Career Technology Usage & Resume';

    modal.innerHTML = `
      <div class="naukri-ai-modal-card">
        <div class="naukri-ai-modal-header">
          <div class="naukri-ai-modal-title-wrap">
            <span class="naukri-ai-modal-score">...</span>
            <div class="naukri-ai-modal-info-block">
              <div class="naukri-ai-modal-name">${modalTitle}</div>
              <div class="naukri-ai-modal-tags-row">
                <span class="naukri-ai-modal-rec rec-caution">Analyzing with AI...</span>
              </div>
            </div>
          </div>
          <div class="naukri-ai-modal-header-actions" style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="naukri-ai-modal-minimize" id="minimizeAuditModalBtn" title="Minimize Report">−</button>
            <button type="button" class="naukri-ai-modal-close" id="closeAuditModalBtn" title="Close">&times;</button>
          </div>
        </div>
        <div class="naukri-ai-modal-body" style="padding: 32px; text-align: center; color: #475569;">
          <div style="font-size: 14px; font-weight: 600; color: #0f172a; margin-bottom: 6px;">
            ${auditSubtitle}
          </div>
          <div style="font-size: 12.5px; color: #64748b;">
            Cross-verifying mandatory skills against production experience and attached resume...
          </div>
        </div>
      </div>
    `;

    // Minimize toggle for deep audit modal
    let isAuditMinimized = false;
    const minAuditBtn = modal.querySelector('#minimizeAuditModalBtn');
    const cardEl = modal.querySelector('.naukri-ai-modal-card');
    const modalBody = modal.querySelector('.naukri-ai-modal-body');
    const modalFooter = modal.querySelector('.naukri-ai-modal-footer');

    if (minAuditBtn) {
      minAuditBtn.addEventListener('click', () => {
        isAuditMinimized = !isAuditMinimized;
        if (isAuditMinimized) {
          modal.classList.add('naukri-ai-modal-minimized');
          if (cardEl) cardEl.classList.add('is-minimized');
          minAuditBtn.textContent = '+';
          minAuditBtn.title = 'Expand Report';
          if (modalBody) modalBody.style.display = 'none';
          if (modalFooter) modalFooter.style.display = 'none';
        } else {
          modal.classList.remove('naukri-ai-modal-minimized');
          if (cardEl) cardEl.classList.remove('is-minimized');
          minAuditBtn.textContent = '−';
          minAuditBtn.title = 'Minimize Report';
          if (modalBody) modalBody.style.display = '';
          if (modalFooter) modalFooter.style.display = '';
        }
      });
    }

    modal.querySelector('#closeAuditModalBtn').addEventListener('click', () => {
      modal.remove();
      const floatBtn = document.getElementById('naukriAiFloatAuditBtn');
      if (floatBtn) floatBtn.classList.remove('hidden');
    });

    try {
      let apiKey = explicitApiKey;
      if (!apiKey) {
        const stored = await chrome.storage.local.get(['naukri_gemini_api_key']);
        apiKey = stored.naukri_gemini_api_key || '';
      }

      const candidateProfile = scrapeDetailedCandidateProfile();
      const cleanBase = apiUrl.replace(/\/+$/, '');
      const endpoint = isLinkedIn ?
        `${cleanBase}/api/evaluate/linkedin-recruiter` :
        `${cleanBase}/api/analyze-profile`;

      const requestPayload = {
        jobDescription: {
          title: jobDescription.title || 'Role',
          location: jobDescription.location || cachedTargetLocation || '',
          targetCompany: jobDescription.targetCompany || cachedTargetCompany || '',
          rawText: jobDescription.rawText || '',
          mandatorySkills: jobDescription.mandatorySkills || [],
          preferredSkills: jobDescription.preferredSkills || [],
          maxNoticePeriodDays: jobDescription.maxNoticePeriodDays || 0
        },
        profile: candidateProfile
      };

      const headers = {};
      if (apiKey) {
        headers['X-Gemini-Api-Key'] = apiKey;
      }
      if (isLinkedIn) {
        headers['X-Platform'] = 'linkedin_recruiter';
      }

      let auditResult;
      try {
        auditResult = await callApiThroughExtension(endpoint, requestPayload, headers);
      } catch (endpointErr) {
        if (isLinkedIn && endpointErr.message && (endpointErr.message.includes('404') || endpointErr.message.includes('501'))) {
          console.warn('[cAnbIdate] Falling back from /api/evaluate/linkedin-recruiter to /api/analyze-profile');
          const fallbackEndpoint = `${cleanBase}/api/analyze-profile`;
          auditResult = await callApiThroughExtension(fallbackEndpoint, requestPayload, headers);
        } else {
          throw endpointErr;
        }
      }

      renderAuditSuccess(modal, auditResult, candidateProfile);
    } catch (err) {
      console.error('[Deep Profile Audit Error]', err);
      renderAuditError(modal, err.message, apiUrl, jobDescription, isLinkedIn ? 'linkedin_recruiter' : 'naukri');
    }
  }

  async function callApiThroughExtension(url, payload, headers = {}) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({
          action: 'CALL_API',
          url: url,
          method: 'POST',
          headers: headers,
          body: payload
        }, (response) => {
          if (chrome.runtime.lastError || !response) {
            directFetch(url, payload, headers).then(resolve).catch(reject);
            return;
          }

          if (response.success) {
            resolve(response.data);
          } else {
            reject(new Error(response.error || 'Failed to connect to local API'));
          }
        });
      } catch (err) {
        directFetch(url, payload, headers).then(resolve).catch(reject);
      }
    });
  }

  async function directFetch(url, payload, headers = {}) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...headers
      },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = null; }

    if (!res.ok) {
      throw new Error(json?.error || `API error HTTP ${res.status}: ${text || res.statusText}`);
    }
    return json;
  }

  function renderAuditSuccess(modal, audit, candidateProfile = null) {
    const score = audit.overallSuitabilityScore || 0;
    const rec = (audit.recommendation || 'EVALUATED').toUpperCase();

    let recClass = 'rec-caution';
    let recLabel = 'Review with Caution';

    // Strictly enforce negative keywords and low score protection (< 50% can NEVER be Strong Fit)
    const isNegativeVerdict = rec.includes('DO NOT') || rec.includes('NOT') || rec.includes('REJECT') || rec.includes('SKIP') || rec.includes('PASS') || score < 50;
    const isPositiveVerdict = (rec.includes('WORTH') || rec.includes('PROCEED') || rec.includes('STRONG') || rec.includes('FIT')) && !isNegativeVerdict && score >= 70;

    if (isNegativeVerdict) {
      recClass = 'rec-reject';
      recLabel = 'Not a Fit';
    } else if (isPositiveVerdict) {
      recClass = 'rec-proceed';
      recLabel = 'Strong Fit';
    } else {
      recClass = 'rec-caution';
      recLabel = 'Review with Caution';
    }

    const hasResume = hasAttachedResumeOnPage();
    const resumeBadgeHtml = hasResume 
      ? `<span class="resume-verified-badge"><span class="tick">✓</span> Attached CV Verified</span>`
      : '';

    const candLocPill = candidateProfile && candidateProfile.currentLocation && !candidateProfile.currentLocation.toLowerCase().includes('not specified')
      ? `<span class="canbidate-loc-pill" style="background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;padding:4px 10px;border-radius:6px;font-size:13px;font-weight:600;">${candidateProfile.currentLocation}</span>`
      : '';

    // Technology Career Authenticity & Skill Verification (Single Catchy Breakdown)
    const techList = audit.techAudits || [];
    const verifiedCount = techList.filter(t => t.actuallyUsedInCareer).length;
    const totalCount = techList.length;
    const missingCount = totalCount - verifiedCount;

    let techRowsHtml = '';
    if (techList.length > 0) {
      techList.forEach(tech => {
        const isVerified = !!tech.actuallyUsedInCareer;
        const isMandatory = !!tech.isMandatory;

        const cardClass = isVerified ? 'tech-card-verified' : 'tech-card-missing';
        const statusIcon = isVerified ? '✓' : '✕';
        const iconClass = isVerified ? 'icon-verified' : 'icon-missing';
        const statusBadgeClass = isVerified ? 'tech-badge-verified' : 'tech-badge-missing';
        const statusLabel = isVerified ? 'Verified in Production' : 'Missing / Stuffed';

        const mandatoryBadge = isMandatory 
          ? `<span class="tech-badge-mandatory">Mandatory</span>` 
          : '';

        const depthBadge = tech.depthLevel 
          ? `<span class="tech-badge-depth">${tech.depthLevel}</span>` 
          : '';

        const evidence = tech.careerEvidence || (isVerified 
          ? 'Substantiated in candidate project descriptions and hands-on career experience.' 
          : 'No verified production evidence found in candidate profile projects.');

        techRowsHtml += `
          <div class="naukri-ai-tech-card ${cardClass}">
            <div class="naukri-ai-tech-card-top">
              <div class="naukri-ai-tech-title-group">
                <span class="naukri-ai-tech-icon ${iconClass}">${statusIcon}</span>
                <span class="naukri-ai-tech-title">${tech.technology}</span>
                ${mandatoryBadge}
              </div>
              <div class="naukri-ai-tech-badges-group">
                ${depthBadge}
                <span class="naukri-ai-tech-status-badge ${statusBadgeClass}">${statusLabel}</span>
              </div>
            </div>
            <div class="naukri-ai-tech-evidence-wrap">
              <span class="naukri-ai-evidence-label">Career Evidence:</span>
              <span class="naukri-ai-evidence-text">${evidence}</span>
            </div>
          </div>
        `;
      });
    } else {
      techRowsHtml = '<div class="naukri-ai-tech-empty">No individual technologies mapped for this role.</div>';
    }

    let strengthsHtml = (audit.strengths || []).map(s => `<li>${s}</li>`).join('') || '<li>Standard technical profile.</li>';
    let redFlagsHtml = (audit.redFlags || []).map(r => `<li>${r}</li>`).join('') || '<li>No major concerns identified.</li>';

    // Screening Questions
    let questionsHtml = '';
    const qList = audit.interviewQuestions || [];
    if (qList.length > 0) {
      qList.forEach((item, i) => {
        const isObj = typeof item === 'object' && item !== null;
        const qText = isObj ? (item.question || 'Interview question') : item;
        const diff = (isObj && item.difficulty) ? item.difficulty : (i < 2 ? 'Simple' : 'Advanced');
        const expectedAns = isObj && item.expectedAnswer ? item.expectedAnswer : 'Candidate should explain practical production experience and implementation.';
        const keywords = isObj && Array.isArray(item.expectedKeywords) ? item.expectedKeywords : [];

        const isSimple = diff.toLowerCase() === 'simple';
        const diffBadgeClass = isSimple ? 'diff-badge-simple' : 'diff-badge-advanced';

        let keywordsHtml = '';
        if (keywords.length > 0) {
          keywordsHtml = `
            <div class="naukri-ai-q-keywords-row">
              <span class="naukri-ai-keywords-label">Keywords to listen for:</span>
              <div class="naukri-ai-keywords-chips">
                ${keywords.map(kw => `<span class="naukri-ai-kw-chip">${kw}</span>`).join('')}
              </div>
            </div>
          `;
        }

        questionsHtml += `
          <div class="naukri-ai-hr-q-card">
            <div class="naukri-ai-hr-q-top">
              <div class="naukri-ai-hr-q-title-wrap">
                <span class="naukri-ai-hr-q-num">Q${i + 1}</span>
                <span class="naukri-ai-hr-q-text">${qText}</span>
              </div>
              <span class="naukri-ai-diff-badge ${diffBadgeClass}">${diff}</span>
            </div>
            <div class="naukri-ai-hr-ans-box">
              <div class="naukri-ai-hr-ans-label">Expected Candidate Answer:</div>
              <div class="naukri-ai-hr-ans-text">${expectedAns}</div>
              ${keywordsHtml}
            </div>
          </div>
        `;
      });
    } else {
      questionsHtml = '<div class="naukri-ai-tech-evidence">Ask candidate about recent production architecture and technical decisions.</div>';
    }

    modal.innerHTML = `
      <div class="naukri-ai-modal-card">
        <div class="naukri-ai-modal-header">
          <div class="naukri-ai-modal-title-wrap">
            <span class="naukri-ai-modal-score">${score}%</span>
            <div class="naukri-ai-modal-info-block">
              <div class="naukri-ai-modal-name">
                ${audit.candidateName || 'Candidate Profile'}
                ${resumeBadgeHtml}
              </div>
              <div class="naukri-ai-modal-tags-row" style="display:flex;align-items:center;gap:6px;margin-top:3px;">
                <span class="naukri-ai-modal-rec ${recClass}">${recLabel}</span>
                ${candLocPill}
              </div>
            </div>
          </div>
          <div class="naukri-ai-modal-header-actions" style="display:flex;align-items:center;gap:6px;">
            <img src="${chrome.runtime.getURL('icons/brand-mark.png')}" class="naukri-ai-modal-brand-icon" style="height:20px;width:auto;" alt="cAnbIdate">
            <span class="naukri-ai-modal-brand-label" style="font-size:13px;font-weight:800;color:#0a1a31;letter-spacing:-0.03em;margin-right:4px;">c<span style="color:#1c5ce0;font-weight:800;">A</span>nb<span style="color:#1c5ce0;font-weight:800;">I</span>date</span>
            <button type="button" class="naukri-ai-modal-minimize" id="minimizeAuditResultModalBtn" title="Minimize Report">−</button>
            <button type="button" class="naukri-ai-modal-close" id="closeAuditModalBtn" title="Close">&times;</button>
          </div>
        </div>

        <div class="naukri-ai-modal-body">
          <!-- Executive Assessment (Notice, Relevance, Hands-On, Career Stability, Concise Narrative) -->
          <div>
            <div class="naukri-ai-section-title">Executive Assessment</div>
            <div class="naukri-ai-exec-summary">${audit.executiveSummary || 'Profile evaluated against target job.'}</div>
          </div>

          <!-- Single Catchy Skill Breakdown -->
          <div>
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
              <div class="naukri-ai-section-title" style="margin-bottom: 0;">Technology &amp; Skill Verification</div>
              <div style="display: flex; align-items: center; gap: 6px;">
                <span class="tech-summary-pill-green">✓ ${verifiedCount} Verified</span>
                ${missingCount > 0 ? `<span class="tech-summary-pill-red">✕ ${missingCount} Gaps</span>` : ''}
              </div>
            </div>
            <div class="naukri-ai-tech-grid">${techRowsHtml}</div>
          </div>

          <!-- Strengths & Concerns -->
          <div class="naukri-ai-dual-grid">
            <div class="naukri-ai-pill-box box-strengths">
              <div class="naukri-ai-section-title" style="color: #166534;">Key Strengths</div>
              <ul class="naukri-ai-list">${strengthsHtml}</ul>
            </div>
            <div class="naukri-ai-pill-box box-redflags">
              <div class="naukri-ai-section-title" style="color: #991b1b;">Areas of Concern & Gaps</div>
              <ul class="naukri-ai-list">${redFlagsHtml}</ul>
            </div>
          </div>

          <!-- Recommended Screening Questions (Collapsible Accordion — Collapsed by Default) -->
          <details class="naukri-ai-questions-details" id="screeningQuestionsDetails">
            <summary class="naukri-ai-questions-summary">
              <div style="display: flex; align-items: center; gap: 7px;">
                <span class="naukri-ai-collapse-arrow">▶</span>
                <span class="naukri-ai-section-title" style="margin: 0; font-size: 12px; font-weight: 700; color: #475569;">Recommended Screening Questions (${qList.length})</span>
              </div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 11px; font-weight: normal; color: #64748b;">2 Fundamental · 3 Advanced</span>
                <span class="naukri-ai-collapse-pill">Expand</span>
              </div>
            </summary>
            <div class="naukri-ai-questions-stack" style="margin-top: 10px;">${questionsHtml}</div>
          </details>
        </div>

        <div class="naukri-ai-modal-footer">
          <button type="button" class="naukri-ai-modal-btn naukri-ai-modal-btn-copy" id="copyAuditReportBtn">
            Copy Assessment Report
          </button>
          <button type="button" class="naukri-ai-modal-btn naukri-ai-modal-btn-close" id="dismissAuditModalBtn">
            Close
          </button>
        </div>
      </div>
    `;

    // Minimize toggle for result modal
    let isAuditMinimized = false;
    const minAuditBtn = modal.querySelector('#minimizeAuditResultModalBtn');
    const cardEl = modal.querySelector('.naukri-ai-modal-card');
    const modalBody = modal.querySelector('.naukri-ai-modal-body');
    const modalFooter = modal.querySelector('.naukri-ai-modal-footer');

    if (minAuditBtn) {
      minAuditBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        isAuditMinimized = !isAuditMinimized;
        if (isAuditMinimized) {
          modal.classList.add('naukri-ai-modal-minimized');
          if (cardEl) cardEl.classList.add('is-minimized');
          minAuditBtn.textContent = '+';
          minAuditBtn.title = 'Expand Report';
          if (modalBody) modalBody.style.display = 'none';
          if (modalFooter) modalFooter.style.display = 'none';
        } else {
          modal.classList.remove('naukri-ai-modal-minimized');
          if (cardEl) cardEl.classList.remove('is-minimized');
          minAuditBtn.textContent = '−';
          minAuditBtn.title = 'Minimize Report';
          if (modalBody) modalBody.style.display = '';
          if (modalFooter) modalFooter.style.display = '';
        }
      });
    }

    if (cardEl) {
      cardEl.addEventListener('click', (e) => {
        if (isAuditMinimized && !e.target.closest('#closeAuditModalBtn') && !e.target.closest('.naukri-ai-modal-close')) {
          if (minAuditBtn) minAuditBtn.click();
        }
      });
    }

    function cleanupAuditModal() {
      modal.remove();
      const floatBtn = document.getElementById('naukriAiFloatAuditBtn');
      if (floatBtn) floatBtn.classList.remove('hidden');
    }
    modal.querySelector('#closeAuditModalBtn').addEventListener('click', cleanupAuditModal);
    modal.querySelector('#dismissAuditModalBtn').addEventListener('click', cleanupAuditModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal && !isAuditMinimized) cleanupAuditModal();
    });

    const qDetails = modal.querySelector('#screeningQuestionsDetails');
    if (qDetails) {
      qDetails.addEventListener('toggle', () => {
        const pill = qDetails.querySelector('.naukri-ai-collapse-pill');
        if (pill) {
          pill.textContent = qDetails.open ? 'Collapse' : 'Expand';
        }
      });
    }

    modal.querySelector('#copyAuditReportBtn').addEventListener('click', () => {
      let questionsCopyText = '';
      if (qList.length > 0) {
        questionsCopyText = '\n\nRECOMMENDED SCREENING QUESTIONS & KEYWORDS:\n' + qList.map((item, idx) => {
          const isObj = typeof item === 'object' && item !== null;
          const qText = isObj ? item.question : item;
          const diff = isObj && item.difficulty ? item.difficulty : (idx < 2 ? 'Simple' : 'Advanced');
          const ans = isObj && item.expectedAnswer ? item.expectedAnswer : '';
          const kws = isObj && Array.isArray(item.expectedKeywords) ? item.expectedKeywords.join(', ') : '';
          return `Q${idx + 1} [${diff}]: ${qText}\n  Expected Answer: ${ans}\n  Keywords to Listen For: ${kws}`;
        }).join('\n\n');
      }

      const summaryText = `Candidate: ${audit.candidateName}\nScore: ${score}%\nVerdict: ${recLabel}\n\nSummary:\n${audit.executiveSummary}\n\nKey Strengths:\n${(audit.strengths || []).map(s => `- ${s}`).join('\n')}\n\nAreas of Concern:\n${(audit.redFlags || []).map(r => `- ${r}`).join('\n')}${questionsCopyText}`;
      navigator.clipboard.writeText(summaryText);
      const btn = modal.querySelector('#copyAuditReportBtn');
      btn.textContent = '✓ Copied to Clipboard';
      setTimeout(() => btn.textContent = 'Copy Assessment Report', 2500);
    });
  }

  function renderAuditError(modal, errorMsg, apiUrl, jobDescription) {
    const isApiKeyError = errorMsg && (
      errorMsg.toLowerCase().includes('api key') ||
      errorMsg.toLowerCase().includes('api_key') ||
      errorMsg.toLowerCase().includes('unauthorized') ||
      errorMsg.toLowerCase().includes('401') ||
      errorMsg.toLowerCase().includes('403')
    );

    const apiKeyInjectionHtml = isApiKeyError ? `
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px; margin-top: 14px; text-align: left;">
        <div style="font-weight: 700; color: #0f172a; margin-bottom: 4px; font-size: 13px;">
          Inject Google Gemini API Key:
        </div>
        <div style="font-size: 11.5px; color: #64748b; margin-bottom: 10px;">
          Please enter your Gemini API key below to enable live AI candidate evaluations.
        </div>
        <div style="display: flex; gap: 8px;">
          <input 
            type="password" 
            id="modalApiKeyInput" 
            placeholder="Paste your Gemini API key (AIzaSy...)" 
            style="flex: 1; padding: 7px 10px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px;"
          />
          <button 
            type="button" 
            id="modalSaveApiKeyBtn" 
            style="background: #0f172a; color: #ffffff; padding: 7px 16px; border: none; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;"
          >
            Save & Retry
          </button>
        </div>
        <div style="margin-top: 8px; font-size: 11px;">
          Don't have a key? <a href="https://aistudio.google.com/app/apikey" target="_blank" style="color: #2563eb; text-decoration: underline;">Get a free API key at Google AI Studio ↗</a>
        </div>
      </div>
    ` : '';

    modal.innerHTML = `
      <div class="naukri-ai-modal-card">
        <div class="naukri-ai-modal-header">
          <div class="naukri-ai-modal-title-wrap">
            <span class="naukri-ai-modal-score" style="background: #991b1b;">!</span>
            <div>
              <div class="naukri-ai-modal-name">${isApiKeyError ? 'Gemini API Key Required' : 'Audit Notice'}</div>
              <span class="naukri-ai-modal-rec rec-reject">${isApiKeyError ? 'Configuration Required' : 'Incomplete'}</span>
            </div>
          </div>
          <button type="button" class="naukri-ai-modal-close" id="closeAuditModalBtn">&times;</button>
        </div>

        <div class="naukri-ai-modal-body" style="padding: 24px;">
          <div style="background: #fffafa; border: 1px solid #fecaca; border-radius: 6px; padding: 12px; color: #991b1b; font-size: 12.5px; line-height: 1.5;">
            <strong>${isApiKeyError ? 'Gemini API Key is missing or invalid' : 'Unable to complete evaluation'}:</strong><br/>
            ${errorMsg}
          </div>

          ${apiKeyInjectionHtml}

          <p style="margin-top: 14px; font-size: 11.5px; color: #64748b;">
            Ensure that your .NET 10 API is running at <code>${apiUrl}</code> and that an opened candidate profile or resume is active on this tab.
          </p>
        </div>

        <div class="naukri-ai-modal-footer">
          <button type="button" class="naukri-ai-modal-btn naukri-ai-modal-btn-copy" id="retryAuditBtn">
            Try Again
          </button>
          <button type="button" class="naukri-ai-modal-btn naukri-ai-modal-btn-close" id="dismissAuditModalBtn">
            Close
          </button>
        </div>
      </div>
    `;

    modal.querySelector('#closeAuditModalBtn').addEventListener('click', () => modal.remove());
    modal.querySelector('#dismissAuditModalBtn').addEventListener('click', () => modal.remove());
    modal.querySelector('#retryAuditBtn').addEventListener('click', () => {
      runDeepProfileAudit(apiUrl, jobDescription);
    });

    const saveKeyBtn = modal.querySelector('#modalSaveApiKeyBtn');
    if (saveKeyBtn) {
      saveKeyBtn.addEventListener('click', async () => {
        const inputKey = modal.querySelector('#modalApiKeyInput')?.value.trim();
        if (!inputKey) {
          alert('Please enter a valid Gemini API key.');
          return;
        }
        await chrome.storage.local.set({ naukri_gemini_api_key: inputKey });
        runDeepProfileAudit(apiUrl, jobDescription, inputKey);
      });
    }
  }

  const SVG_DRAG_GRIP = '<svg class="canbidate-drag-grip" width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true"><circle cx="2.5" cy="2.5" r="1.2"/><circle cx="7.5" cy="2.5" r="1.2"/><circle cx="2.5" cy="7" r="1.2"/><circle cx="7.5" cy="7" r="1.2"/><circle cx="2.5" cy="11.5" r="1.2"/><circle cx="7.5" cy="11.5" r="1.2"/></svg>';

  function updatePickerDirectionForBar(barEl) {
    if (!barEl) return;
    const picker = barEl.querySelector('.canbidate-picker');
    if (!picker) return;
    const rect = barEl.getBoundingClientRect();
    const openDown = rect.top < window.innerHeight * 0.45;
    picker.classList.toggle('canbidate-picker--down', openDown);
    picker.classList.toggle('canbidate-picker--up', !openDown);
  }

  function clampFloatingBarPosition(barEl, left, top) {
    const rect = barEl.getBoundingClientRect();
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    return {
      left: Math.min(Math.max(margin, left), maxLeft),
      top: Math.min(Math.max(margin, top), maxTop)
    };
  }

  function makeFloatingBarDraggable(barEl) {
    if (!barEl || barEl.dataset.dragBound === '1') return;
    barEl.dataset.dragBound = '1';

    // Restore saved position
    try {
      chrome.storage.local.get(['naukri_float_bar_pos'], (res) => {
        const pos = res && res.naukri_float_bar_pos;
        if (pos && typeof pos.left === 'number' && typeof pos.top === 'number') {
          const clamped = clampFloatingBarPosition(barEl, pos.left, pos.top);
          barEl.style.left = clamped.left + 'px';
          barEl.style.top = clamped.top + 'px';
          barEl.style.right = 'auto';
          barEl.style.bottom = 'auto';
          updatePickerDirectionForBar(barEl);
        }
      });
    } catch (e) {}

    let isPointerDown = false;
    let hasDragged = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    barEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      // Do not initiate drag from inside open dropdown menu items
      if (e.target.closest('.canbidate-picker-menu')) return;

      isPointerDown = true;
      hasDragged = false;
      startX = e.clientX;
      startY = e.clientY;
      const rect = barEl.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
    });

    window.addEventListener('pointermove', (e) => {
      if (!isPointerDown) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!hasDragged && Math.hypot(dx, dy) > 5) {
        hasDragged = true;
        closeAllCustomPickers();
        barEl.classList.add('is-dragging');
        barEl.style.right = 'auto';
        barEl.style.bottom = 'auto';
      }

      if (hasDragged) {
        const clamped = clampFloatingBarPosition(barEl, startLeft + dx, startTop + dy);
        barEl.style.left = clamped.left + 'px';
        barEl.style.top = clamped.top + 'px';
        updatePickerDirectionForBar(barEl);
      }
    });

    window.addEventListener('pointerup', () => {
      if (!isPointerDown) return;
      isPointerDown = false;
      if (hasDragged) {
        barEl.classList.remove('is-dragging');
        barEl.dataset.justDragged = '1';
        setTimeout(() => { delete barEl.dataset.justDragged; }, 60);
        const rect = barEl.getBoundingClientRect();
        try {
          chrome.storage.local.set({
            naukri_float_bar_pos: { left: Math.round(rect.left), top: Math.round(rect.top) }
          });
        } catch (e) {}
      }
    });

    // Suppress accidental click on buttons/picker immediately after a drag
    barEl.addEventListener('click', (e) => {
      if (barEl.dataset.justDragged === '1') {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    window.addEventListener('resize', () => {
      if (barEl.style.left && barEl.style.top) {
        const clamped = clampFloatingBarPosition(barEl, parseFloat(barEl.style.left), parseFloat(barEl.style.top));
        barEl.style.left = clamped.left + 'px';
        barEl.style.top = clamped.top + 'px';
        updatePickerDirectionForBar(barEl);
      }
    });
  }

  // SVG Icons for crisp, pleasant floating bar UI
  const SVG_BRIEFCASE = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>';
  const SVG_CHEVRON = '<svg class="canbidate-picker-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
  const SVG_CHECK = '<svg class="canbidate-picker-check" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const SVG_SPARKLE = '<svg class="canbidate-btn-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>';

  function escapePickerHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatProfileMeta(profile) {
    const parts = [];
    if (profile.targetLocation) parts.push(profile.targetLocation);
    if (profile.maxNoticePeriod) parts.push(`${profile.maxNoticePeriod}d notice`);
    if (profile.mandatorySkills) {
      const skills = profile.mandatorySkills.split(',').map(s => s.trim()).filter(Boolean).slice(0, 2);
      if (skills.length > 0) parts.push(skills.join(', '));
    }
    return parts.join(' · ') || 'Target role profile';
  }

  function closeAllCustomPickers(exceptPicker = null) {
    document.querySelectorAll('.canbidate-picker.is-open').forEach(p => {
      if (p !== exceptPicker) {
        p.classList.remove('is-open');
        const trig = p.querySelector('.canbidate-picker-trigger');
        if (trig) trig.setAttribute('aria-expanded', 'false');
      }
    });
  }

  if (!window.__canbidatePickerGlobalBound) {
    window.__canbidatePickerGlobalBound = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.canbidate-picker')) {
        closeAllCustomPickers();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllCustomPickers();
      }
    });
  }

  /**
   * Renders & binds a custom, non-janky profile switcher popover
   * @param {HTMLElement} mountEl - Container element with id (e.g. #cAnbIdatePageProfileSelect)
   * @param {Object} opts - { direction: 'up'|'down', onSelect: (profile) => void }
   */
  function initCustomProfilePicker(mountEl, opts = {}) {
    if (!mountEl) return;
    const direction = opts.direction || 'up';
    mountEl.className = `canbidate-picker canbidate-picker--${direction}`;
    mountEl.innerHTML = `
      <button type="button" class="canbidate-picker-trigger" aria-haspopup="listbox" aria-expanded="false" title="Switch target role profile">
        <span class="canbidate-picker-icon">${SVG_BRIEFCASE}</span>
        <span class="canbidate-picker-label">Loading...</span>
        ${SVG_CHEVRON}
      </button>
      <div class="canbidate-picker-menu" role="listbox">
        <div class="canbidate-picker-menu-header">Target Role Profile</div>
        <div class="canbidate-picker-list"></div>
      </div>
    `;

    const trigger = mountEl.querySelector('.canbidate-picker-trigger');
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !mountEl.classList.contains('is-open');
      closeAllCustomPickers(mountEl);
      mountEl.classList.toggle('is-open', willOpen);
      trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });

    mountEl._onProfileSelect = opts.onSelect || null;
  }

  function populatePageProfileDropdown(pickerEl, profiles, activeProfileId) {
    if (!pickerEl) return;
    const labelEl = pickerEl.querySelector('.canbidate-picker-label');
    const listEl = pickerEl.querySelector('.canbidate-picker-list');
    if (!labelEl || !listEl) return;

    listEl.innerHTML = '';

    if (!profiles || profiles.length === 0) {
      pickerEl.dataset.value = 'default';
      labelEl.textContent = 'Default Profile';
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'canbidate-picker-item is-selected';
      item.innerHTML = `
        <div class="canbidate-picker-item-text">
          <div class="canbidate-picker-item-name">Default Profile</div>
          <div class="canbidate-picker-item-meta">Configure profiles in extension</div>
        </div>
        ${SVG_CHECK}
      `;
      listEl.appendChild(item);
      return;
    }

    const activeProfile = profiles.find(p => p.id === activeProfileId) || profiles[0];
    pickerEl.dataset.value = activeProfile.id;
    labelEl.textContent = activeProfile.name || 'Untitled Profile';

    profiles.forEach(p => {
      const isSelected = p.id === activeProfile.id;
      const item = document.createElement('button');
      item.type = 'button';
      item.role = 'option';
      item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      item.className = `canbidate-picker-item ${isSelected ? 'is-selected' : ''}`;
      item.innerHTML = `
        <div class="canbidate-picker-item-text">
          <div class="canbidate-picker-item-name">${escapePickerHtml(p.name || 'Untitled Profile')}</div>
          <div class="canbidate-picker-item-meta">${escapePickerHtml(formatProfileMeta(p))}</div>
        </div>
        ${isSelected ? SVG_CHECK : ''}
      `;
      item.addEventListener('click', async (e) => {
        e.stopPropagation();
        closeAllCustomPickers();
        if (p.id === pickerEl.dataset.value) return;

        pickerEl.dataset.value = p.id;
        labelEl.textContent = p.name || 'Untitled Profile';
        populatePageProfileDropdown(pickerEl, profiles, p.id);

        await chrome.storage.local.set({
          naukri_active_profile_id: p.id,
          naukri_job_title: p.jobTitle || '',
          naukri_target_location: p.targetLocation || '',
          naukri_target_company: p.targetCompany || '',
          naukri_mandatory_skills: p.mandatorySkills || '',
          naukri_preferred_skills: p.preferredSkills || '',
          naukri_search_strings: p.searchStrings || '',
          naukri_max_notice: p.maxNoticePeriod || '',
          naukri_job_desc: p.jobDescription || ''
        });
        cachedTargetLocation = p.targetLocation || '';
        cachedTargetCompany = p.targetCompany || '';
        evaluatedCache.clear();
        candidateNameMap.clear();
        document.querySelectorAll('[data-ai-rec]').forEach(el => el.removeAttribute('data-ai-rec'));
        document.querySelectorAll('.naukri-ai-badge-container').forEach(el => el.remove());

        if (typeof pickerEl._onProfileSelect === 'function') {
          pickerEl._onProfileSelect(p);
        } else {
          showToastNotification(`Switched profile to: ${p.name}`, 'info');
        }
      });
      listEl.appendChild(item);
    });
  }

  // Floating Action Bar on Candidate Profile Pages (with Custom Profile Switcher)
  function injectProfilePageFloatingButton() {
    if (!isCandidateProfilePage() || document.getElementById('naukriAiFloatAuditBtn')) return;

    const hasResume = hasAttachedResumeOnPage();
    const isLinkedIn = isLinkedInPlatform();
    const btnLabel = isLinkedIn ? 'Deep Analyze · LinkedIn' : 'Deep Analyze';
    const brandIconUrl = chrome.runtime.getURL('icons/brand-mark.png');

    const floatBar = document.createElement('div');
    floatBar.id = 'naukriAiFloatAuditBtn';
    floatBar.className = 'canbidate-page-bar canbidate-profile-float-bar';
    floatBar.innerHTML = `
      <div class="canbidate-page-bar-brand" title="Drag to move anywhere · cAnbIdate">
        ${SVG_DRAG_GRIP}
        <img src="${brandIconUrl}" class="canbidate-page-bar-logo" alt="cAnbIdate" />
        <span class="canbidate-page-bar-title">c<span class="brand-hi">Anb</span>Idate</span>
      </div>
      <div id="cAnbIdateFloatProfileSelect"></div>
      ${hasResume ? '<span class="float-resume-pill" title="Attached resume detected"><span class="float-resume-tick">✓</span> Resume</span>' : ''}
      <button id="cAnbIdateFloatAuditTriggerBtn" class="canbidate-page-eval-btn" type="button" title="Run deep AI analysis on this candidate and attached resume">
        <span class="canbidate-page-spinner hidden"></span>
        ${SVG_SPARKLE}
        <span class="float-btn-label">${btnLabel}</span>
      </button>
    `;

    const pickerEl = floatBar.querySelector('#cAnbIdateFloatProfileSelect');
    const auditBtn = floatBar.querySelector('#cAnbIdateFloatAuditTriggerBtn');

    initCustomProfilePicker(pickerEl, {
      direction: 'up',
      onSelect: (found) => {
        showToastNotification(`Switched audit target to: ${found.name}`, 'info');
      }
    });

    chrome.storage.local.get(['naukri_profiles', 'naukri_active_profile_id'], (res) => {
      populatePageProfileDropdown(pickerEl, res.naukri_profiles || [], res.naukri_active_profile_id || '');
    });

    auditBtn.addEventListener('click', async () => {
      const spinner = auditBtn.querySelector('.canbidate-page-spinner');
      const iconEl = auditBtn.querySelector('.canbidate-btn-icon');
      const textSpan = auditBtn.querySelector('.float-btn-label');
      auditBtn.disabled = true;
      if (spinner) spinner.classList.remove('hidden');
      if (iconEl) iconEl.classList.add('hidden');
      if (textSpan) textSpan.textContent = 'Auditing...';

      try {
        const storageData = await new Promise(r => chrome.storage.local.get([
          'naukri_profiles',
          'naukri_active_profile_id',
          'naukri_api_url',
          'naukri_gemini_api_key',
          'naukri_job_title',
          'naukri_target_location',
          'naukri_target_company',
          'naukri_mandatory_skills',
          'naukri_preferred_skills',
          'naukri_max_notice',
          'naukri_job_desc'
        ], r));

        const profiles = storageData.naukri_profiles || [];
        const activeProfileId = pickerEl.dataset.value || storageData.naukri_active_profile_id;
        let activeProfile = profiles.find(p => p.id === activeProfileId);
        if (!activeProfile) {
          activeProfile = {
            jobTitle: storageData.naukri_job_title || 'Target Role',
            targetLocation: storageData.naukri_target_location || '',
            targetCompany: storageData.naukri_target_company || '',
            mandatorySkills: storageData.naukri_mandatory_skills || '',
            preferredSkills: storageData.naukri_preferred_skills || '',
            maxNoticePeriod: storageData.naukri_max_notice || 30,
            jobDescription: storageData.naukri_job_desc || 'Software Engineer'
          };
        }

        const apiUrl = storageData.naukri_api_url || 'http://localhost:5000';
        const apiKey = storageData.naukri_gemini_api_key || '';
        const jobDescription = {
          title: activeProfile.jobTitle || 'Target Role',
          location: activeProfile.targetLocation || '',
          targetCompany: activeProfile.targetCompany || '',
          rawText: activeProfile.jobDescription || 'Software Engineer',
          mandatorySkills: (activeProfile.mandatorySkills || '').split(',').map(s => s.trim()).filter(Boolean),
          preferredSkills: (activeProfile.preferredSkills || '').split(',').map(s => s.trim()).filter(Boolean),
          maxNoticePeriodDays: parseInt(activeProfile.maxNoticePeriod, 10) || 30
        };

        runDeepProfileAudit(apiUrl, jobDescription, apiKey, isLinkedIn ? 'linkedin_recruiter' : 'naukri');
      } finally {
        auditBtn.disabled = false;
        if (spinner) spinner.classList.add('hidden');
        if (iconEl) iconEl.classList.remove('hidden');
        if (textSpan) textSpan.textContent = btnLabel;
      }
    });

    document.body.appendChild(floatBar);
    makeFloatingBarDraggable(floatBar);
  }

  // Toast notification for in-page status messages
  function showToastNotification(message, type = 'info') {
    let toast = document.getElementById('canbidatePageToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'canbidatePageToast';
      toast.className = 'canbidate-page-toast';
      document.body.appendChild(toast);
    }
    toast.className = `canbidate-page-toast show toast-${type}`;
    toast.textContent = message;
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
      toast.className = 'canbidate-page-toast';
    }, 3800);
  }

  async function loadActiveProfileAndSettings() {
    const pickerEl = document.getElementById('cAnbIdatePageProfileSelect');
    const storageData = await new Promise(r => chrome.storage.local.get([
      'naukri_profiles',
      'naukri_active_profile_id',
      'naukri_api_url',
      'naukri_gemini_api_key',
      'naukri_job_title',
      'naukri_target_location',
      'naukri_target_company',
      'naukri_mandatory_skills',
      'naukri_preferred_skills',
      'naukri_max_notice',
      'naukri_job_desc'
    ], r));

    const profiles = storageData.naukri_profiles || [];
    const activeProfileId = (pickerEl && pickerEl.dataset.value) || storageData.naukri_active_profile_id;
    let activeProfile = profiles.find(p => p.id === activeProfileId);

    if (!activeProfile) {
      activeProfile = {
        name: 'Default',
        jobTitle: storageData.naukri_job_title || 'Target Role',
        targetLocation: storageData.naukri_target_location || '',
        targetCompany: storageData.naukri_target_company || '',
        mandatorySkills: storageData.naukri_mandatory_skills || '',
        preferredSkills: storageData.naukri_preferred_skills || '',
        maxNoticePeriod: storageData.naukri_max_notice || 0,
        jobDescription: storageData.naukri_job_desc || ''
      };
    }

    const rawJd = (activeProfile.jobDescription || '').trim();
    if (!rawJd) {
      throw new Error('Please configure Requirements in the cAnbIdate extension first.');
    }

    const mandatorySkills = (typeof activeProfile.mandatorySkills === 'string'
      ? activeProfile.mandatorySkills.split(',')
      : (activeProfile.mandatorySkills || [])).map(s => s.trim()).filter(Boolean);

    const preferredSkills = (typeof activeProfile.preferredSkills === 'string'
      ? activeProfile.preferredSkills.split(',')
      : (activeProfile.preferredSkills || [])).map(s => s.trim()).filter(Boolean);

    const apiUrl = (storageData.naukri_api_url || 'http://localhost:5000').replace(/\/+$/, '');
    const apiKey = storageData.naukri_gemini_api_key || '';
    const headers = {};
    if (apiKey) headers['X-Gemini-Api-Key'] = apiKey;

    const jdPayload = {
      title: activeProfile.jobTitle || 'Role',
      location: activeProfile.targetLocation || '',
      targetCompany: activeProfile.targetCompany || '',
      rawText: activeProfile.jobDescription,
      mandatorySkills,
      preferredSkills,
      maxNoticePeriodDays: parseInt(activeProfile.maxNoticePeriod, 10) || 0
    };

    return { activeProfile, apiUrl, headers, jdPayload };
  }

  function setBarProgress(state, percent = 0) {
    const track = document.getElementById('cAnbIdateBarProgressTrack');
    const fill = document.getElementById('cAnbIdateBarProgressFill');
    if (!track || !fill) return;

    clearTimeout(track._hideTimer);
    track.classList.remove('is-done', 'is-error');

    if (state === 'idle') {
      track.classList.remove('is-active');
      fill.style.width = '0%';
      return;
    }

    track.classList.add('is-active');
    if (state === 'loading') {
      fill.style.width = Math.max(6, Math.min(100, percent)) + '%';
    } else if (state === 'done') {
      track.classList.add('is-done');
      fill.style.width = '100%';
      track._hideTimer = setTimeout(() => {
        track.classList.remove('is-active', 'is-done');
        fill.style.width = '0%';
      }, 900);
    } else if (state === 'error') {
      track.classList.add('is-error');
      // Freeze at current width and hide shortly after
      track._hideTimer = setTimeout(() => {
        track.classList.remove('is-active', 'is-error');
        fill.style.width = '0%';
      }, 1800);
    }
  }

  async function runParallelCandidateBatches(candidates, jdPayload, headers, apiUrl, onBatchComplete) {
    const BATCH_SIZE = 15;
    const MAX_CONCURRENCY = 3;
    const chunks = [];
    for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
      chunks.push(candidates.slice(i, i + BATCH_SIZE));
    }

    const allEvals = [];
    let nextIdx = 0;
    let completed = 0;
    let aborted = false;
    let firstError = null;

    async function worker() {
      while (!aborted && nextIdx < chunks.length) {
        const myIdx = nextIdx++;
        const chunk = chunks[myIdx];
        try {
          const responseData = await callApiThroughExtension(`${apiUrl}/api/evaluate`, {
            jobDescription: jdPayload,
            candidates: chunk
          }, headers);
          if (aborted) return;
          const chunkEvals = responseData.evaluations || responseData;
          if (!Array.isArray(chunkEvals)) {
            throw new Error('API returned invalid evaluations format.');
          }
          allEvals.push(...chunkEvals);
          completed++;
          if (onBatchComplete) onBatchComplete(completed, chunks.length, allEvals.length);
        } catch (err) {
          if (!aborted) {
            aborted = true;
            firstError = err;
          }
          return;
        }
      }
    }

    const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, chunks.length) }, () => worker());
    await Promise.all(workers);

    if (firstError) {
      firstError.partialEvaluations = allEvals;
      throw firstError;
    }

    return allEvals;
  }

  async function runSearchPageEvaluation() {
    const evalBtn = document.getElementById('cAnbIdatePageEvalBtn');
    const cardElements = getCandidateCardElements();
    if (cardElements.length === 0) {
      showToastNotification('No candidate cards found on this page.', 'warn');
      return;
    }

    let config;
    try {
      config = await loadActiveProfileAndSettings();
    } catch (cfgErr) {
      showToastNotification(cfgErr.message, 'warn');
      return;
    }
    const { activeProfile, apiUrl, headers, jdPayload } = config;

    if (evalBtn) {
      evalBtn.disabled = true;
      const spinner = evalBtn.querySelector('.canbidate-page-spinner');
      const iconEl = evalBtn.querySelector('.canbidate-btn-icon');
      if (spinner) spinner.classList.remove('hidden');
      if (iconEl) iconEl.classList.add('hidden');
      const label = evalBtn.querySelector('.canbidate-page-btn-text');
      if (label) label.textContent = 'Evaluating...';
    }

    setBarProgress('loading', 8);

    try {
      const scrapeRes = scrapeAllCandidateCards();
      if (!scrapeRes.candidates || scrapeRes.candidates.length === 0) {
        setBarProgress('idle');
        showToastNotification('No candidate cards found to evaluate.', 'warn');
        return;
      }

      const unEvaluated = scrapeRes.candidates.filter(c => !evaluatedCache.has(c.candidateId));
      const targetCandidates = (unEvaluated.length > 0 && unEvaluated.length < scrapeRes.candidates.length)
        ? unEvaluated
        : scrapeRes.candidates;

      const evaluations = await runParallelCandidateBatches(
        targetCandidates,
        jdPayload,
        headers,
        apiUrl,
        (done, total) => {
          const pct = Math.round((done / total) * 100);
          setBarProgress('loading', pct);
        }
      );

      cachedTargetLocation = activeProfile.targetLocation || '';
      cachedTargetCompany = activeProfile.targetCompany || '';

      renderCardEvaluations(evaluations, activeProfile.targetLocation, activeProfile.targetCompany);
      setBarProgress('done', 100);
      showToastNotification(`Evaluated ${evaluations.length} cards (${evaluatedCache.size} total ranked)!`, 'success');

      if (evalBtn) {
        const label = evalBtn.querySelector('.canbidate-page-btn-text');
        if (label) label.textContent = `✓ Evaluated (${evaluatedCache.size})`;
        setTimeout(() => {
          if (label) label.textContent = 'Evaluate';
        }, 3500);
      }
    } catch (err) {
      console.error('[cAnbIdate Search Page Evaluation Error]', err);
      setBarProgress('error');

      // If some batches completed before the error, still render those partial results cleanly
      if (err && Array.isArray(err.partialEvaluations) && err.partialEvaluations.length > 0) {
        cachedTargetLocation = activeProfile.targetLocation || '';
        cachedTargetCompany = activeProfile.targetCompany || '';
        renderCardEvaluations(err.partialEvaluations, activeProfile.targetLocation, activeProfile.targetCompany);
      }

      const msg = (err && err.message) || 'API request failed';
      const isHighDemand = /429|503|high demand|overload|rate|quota|resource_exhausted/i.test(msg);
      showToastNotification(
        isHighDemand
          ? 'High demand / rate limit reached — stopped evaluation. Please try again shortly.'
          : `Evaluation stopped: ${msg}`,
        'error'
      );
    } finally {
      if (evalBtn) {
        evalBtn.disabled = false;
        const spinner = evalBtn.querySelector('.canbidate-page-spinner');
        const iconEl = evalBtn.querySelector('.canbidate-btn-icon');
        if (spinner) spinner.classList.add('hidden');
        if (iconEl) iconEl.classList.remove('hidden');
        const label = evalBtn.querySelector('.canbidate-page-btn-text');
        if (label && label.textContent === 'Evaluating...') {
          label.textContent = 'Evaluate';
        }
      }
    }
  }

  function injectSearchPageControlBar() {
    if (isCandidateProfilePage()) return;
    const cards = getCandidateCardElements();
    if (cards.length === 0) return;

    let bar = document.getElementById('cAnbIdatePageBar');
    if (bar) {
      const countEl = document.getElementById('cAnbIdatePageCardCount');
      if (countEl) countEl.textContent = `${cards.length} cards`;
      return;
    }

    const brandIconUrl = chrome.runtime.getURL('icons/brand-mark.png');

    bar = document.createElement('div');
    bar.id = 'cAnbIdatePageBar';
    bar.className = 'canbidate-page-bar';
    bar.innerHTML = `
      <div class="canbidate-page-bar-brand" title="Drag to move anywhere · cAnbIdate">
        ${SVG_DRAG_GRIP}
        <img src="${brandIconUrl}" class="canbidate-page-bar-logo" alt="cAnbIdate" />
        <span class="canbidate-page-bar-title">c<span class="brand-hi">Anb</span>Idate</span>
      </div>
      <div id="cAnbIdatePageProfileSelect"></div>
      <span id="cAnbIdatePageCardCount" class="canbidate-page-count-pill" title="Candidate cards detected on this page">${cards.length} cards</span>
      <button id="cAnbIdatePageEvalBtn" class="canbidate-page-eval-btn" type="button" title="Evaluate currently visible cards">
        <span class="canbidate-page-spinner hidden"></span>
        ${SVG_SPARKLE}
        <span class="canbidate-page-btn-text">Evaluate</span>
      </button>
    `;

    document.body.appendChild(bar);
    makeFloatingBarDraggable(bar);

    const pickerEl = bar.querySelector('#cAnbIdatePageProfileSelect');
    const evalBtn = bar.querySelector('#cAnbIdatePageEvalBtn');

    initCustomProfilePicker(pickerEl, {
      direction: 'up',
      onSelect: (found) => {
        showToastNotification(`Profile switched to: ${found.name}`, 'info');
      }
    });

    chrome.storage.local.get(['naukri_profiles', 'naukri_active_profile_id'], (res) => {
      populatePageProfileDropdown(pickerEl, res.naukri_profiles || [], res.naukri_active_profile_id || '');
    });

    evalBtn.addEventListener('click', () => {
      runSearchPageEvaluation();
    });
  }

  // Deep Audit section bar injected directly on candidate profile pages
  function injectProfilePageDeepAuditSection() {
    if (!isCandidateProfilePage() || document.getElementById('cAnbIdateSectionAuditBar')) return;

    const container = document.querySelector(
      '.profile-header, #candidate-details, .cand-details, .profile-container, .resdex-profile, .full-profile-view, [data-page-type="candidate-profile"], .profile-topcard, #profile-content, .talent-profile-view, .candidate-drawer'
    );
    if (!container) return;

    const brandIconUrl = chrome.runtime.getURL('icons/brand-mark.png');
    const hasResume = hasAttachedResumeOnPage();
    const isLinkedIn = isLinkedInPlatform();

    const auditBar = document.createElement('div');
    auditBar.id = 'cAnbIdateSectionAuditBar';
    auditBar.className = 'canbidate-section-audit-bar';
    auditBar.innerHTML = `
      <div class="section-audit-left">
        <div class="section-audit-brand">
          <img src="${brandIconUrl}" class="section-audit-logo" alt="cAnbIdate" />
          <div class="section-audit-text-wrap">
            <div class="section-audit-title">c<span class="brand-hi">Anb</span>Idate Deep Audit</div>
            <div class="section-audit-sub">AI Match &amp; Resume Intelligence</div>
          </div>
        </div>
      </div>
      <div class="section-audit-right">
        <div id="cAnbIdateSectionProfileSelect"></div>
        ${hasResume ? '<span class="section-resume-pill"><span class="float-resume-tick">✓</span> Resume detected</span>' : ''}
        <button id="cAnbIdateSectionAuditBtn" class="canbidate-section-audit-btn" type="button">
          <span class="canbidate-page-spinner hidden"></span>
          ${SVG_SPARKLE}
          <span class="section-audit-btn-text">${isLinkedIn ? 'Deep Analyze · LinkedIn' : 'Deep Analyze Candidate & Resume'}</span>
        </button>
      </div>
    `;

    if (container.classList.contains('profile-header')) {
      container.parentNode.insertBefore(auditBar, container);
    } else {
      container.insertBefore(auditBar, container.firstChild);
    }

    const pickerEl = auditBar.querySelector('#cAnbIdateSectionProfileSelect');
    const auditBtn = auditBar.querySelector('#cAnbIdateSectionAuditBtn');

    initCustomProfilePicker(pickerEl, {
      direction: 'down',
      onSelect: (found) => {
        showToastNotification(`Switched audit target to: ${found.name}`, 'info');
      }
    });

    chrome.storage.local.get(['naukri_profiles', 'naukri_active_profile_id'], (res) => {
      populatePageProfileDropdown(pickerEl, res.naukri_profiles || [], res.naukri_active_profile_id || '');
    });

    auditBtn.addEventListener('click', async () => {
      const spinner = auditBtn.querySelector('.canbidate-page-spinner');
      const iconEl = auditBtn.querySelector('.canbidate-btn-icon');
      const textSpan = auditBtn.querySelector('.section-audit-btn-text');
      auditBtn.disabled = true;
      if (spinner) spinner.classList.remove('hidden');
      if (iconEl) iconEl.classList.add('hidden');
      if (textSpan) textSpan.textContent = 'Auditing Candidate...';

      try {
        const storageData = await new Promise(r => chrome.storage.local.get([
          'naukri_profiles',
          'naukri_active_profile_id',
          'naukri_api_url',
          'naukri_gemini_api_key',
          'naukri_job_title',
          'naukri_target_location',
          'naukri_target_company',
          'naukri_mandatory_skills',
          'naukri_preferred_skills',
          'naukri_max_notice',
          'naukri_job_desc'
        ], r));

        const profiles = storageData.naukri_profiles || [];
        const activeProfileId = pickerEl.dataset.value || storageData.naukri_active_profile_id;
        let activeProfile = profiles.find(p => p.id === activeProfileId);
        if (!activeProfile) {
          activeProfile = {
            jobTitle: storageData.naukri_job_title || 'Target Role',
            targetLocation: storageData.naukri_target_location || '',
            targetCompany: storageData.naukri_target_company || '',
            mandatorySkills: storageData.naukri_mandatory_skills || '',
            preferredSkills: storageData.naukri_preferred_skills || '',
            maxNoticePeriod: storageData.naukri_max_notice || 30,
            jobDescription: storageData.naukri_job_desc || 'Software Engineer'
          };
        }

        const apiUrl = storageData.naukri_api_url || 'http://localhost:5000';
        const apiKey = storageData.naukri_gemini_api_key || '';
        const jobDescription = {
          title: activeProfile.jobTitle || 'Target Role',
          location: activeProfile.targetLocation || '',
          targetCompany: activeProfile.targetCompany || '',
          rawText: activeProfile.jobDescription || 'Software Engineer',
          mandatorySkills: (activeProfile.mandatorySkills || '').split(',').map(s => s.trim()).filter(Boolean),
          preferredSkills: (activeProfile.preferredSkills || '').split(',').map(s => s.trim()).filter(Boolean),
          maxNoticePeriodDays: parseInt(activeProfile.maxNoticePeriod, 10) || 30
        };

        runDeepProfileAudit(apiUrl, jobDescription, apiKey, isLinkedIn ? 'linkedin_recruiter' : 'naukri');
      } finally {
        auditBtn.disabled = false;
        if (spinner) spinner.classList.add('hidden');
        if (iconEl) iconEl.classList.remove('hidden');
        if (textSpan) textSpan.textContent = isLinkedIn ? 'Deep Analyze · LinkedIn' : 'Deep Analyze Candidate & Resume';
      }
    });
  }

  // Listen for storage changes to sync all custom profile pickers in real-time
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (changes.naukri_profiles || changes.naukri_active_profile_id)) {
        chrome.storage.local.get(['naukri_profiles', 'naukri_active_profile_id'], (res) => {
          const profiles = res.naukri_profiles || [];
          const activeId = res.naukri_active_profile_id || '';
          ['cAnbIdatePageProfileSelect', 'cAnbIdateSectionProfileSelect', 'cAnbIdateFloatProfileSelect'].forEach(id => {
            const el = document.getElementById(id);
            if (el) populatePageProfileDropdown(el, profiles, activeId);
          });
        });
      }
    });
  } catch (e) {}

  function checkAndInjectPageControls() {
    if (isCandidateProfilePage()) {
      const existingBar = document.getElementById('cAnbIdatePageBar');
      if (existingBar) existingBar.remove();
      injectProfilePageDeepAuditSection();
      injectProfilePageFloatingButton();
    } else {
      const existingAuditBar = document.getElementById('cAnbIdateSectionAuditBar');
      if (existingAuditBar) existingAuditBar.remove();
      const existingFloat = document.getElementById('naukriAiFloatAuditBtn');
      if (existingFloat) existingFloat.remove();
      const cards = getCandidateCardElements();
      if (cards.length > 0) {
        injectSearchPageControlBar();
        reattachCachedBadges();
      } else {
        const existingBar = document.getElementById('cAnbIdatePageBar');
        if (existingBar) existingBar.remove();
      }
    }
  }

  // Initial injection check
  checkAndInjectPageControls();

  // Throttled observer for dynamic page changes
  let mutationThrottleTimer = null;
  const pageObserver = new MutationObserver(() => {
    if (mutationThrottleTimer) clearTimeout(mutationThrottleTimer);
    mutationThrottleTimer = setTimeout(checkAndInjectPageControls, 500);
  });
  if (document.body) {
    pageObserver.observe(document.body, { childList: true, subtree: true });
  }

  // ==========================================
  // SECTION 3: EXTENSION MESSAGE LISTENER
  // ==========================================
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'PING') {
      const cards = getCandidateCardElements();
      const isProf = isCandidateProfilePage();
      const hasResume = hasAttachedResumeOnPage();
      const isLinkedIn = isLinkedInPlatform();
      sendResponse({
        status: 'ready',
        cardCount: cards.length,
        isProfilePage: isProf,
        hasResume: hasResume,
        platform: isLinkedIn ? 'linkedin' : 'naukri'
      });
      return;
    }

    if (request.action === 'SCRAPE_CANDIDATES') {
      const result = scrapeAllCandidateCards();
      sendResponse({ success: true, count: result.count, candidates: result.candidates });
      return;
    }

    if (request.action === 'INJECT_EVALUATIONS') {
      if (request.targetLocation) cachedTargetLocation = request.targetLocation;
      if (request.targetCompany) cachedTargetCompany = request.targetCompany;
      const count = renderCardEvaluations(
        request.evaluations,
        request.targetLocation || cachedTargetLocation,
        request.targetCompany || cachedTargetCompany
      );
      sendResponse({ success: true, injectedCount: count });
      return;
    }

    if (request.action === 'START_DEEP_AUDIT' || request.action === 'START_LINKEDIN_AUDIT') {
      const isLinkedInAction = request.action === 'START_LINKEDIN_AUDIT' || isLinkedInPlatform();
      runDeepProfileAudit(
        request.apiUrl || 'http://localhost:5000',
        request.jobDescription,
        request.apiKey,
        isLinkedInAction ? 'linkedin_recruiter' : 'naukri'
      );
      sendResponse({ started: true, success: true });
      return;
    }
  });
})();
