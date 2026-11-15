/**
 * Naukri Candidate Matcher - Popup Script
 */

document.addEventListener('DOMContentLoaded', async () => {
  const apiUrlInput = document.getElementById('apiUrl');
  const geminiApiKeyInput = document.getElementById('geminiApiKey');
  const toggleHttpBtn = document.getElementById('toggleHttpBtn');
  const toggleSettingsBtn = document.getElementById('toggleSettingsBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const settingsPanel = document.getElementById('settingsPanel');
  const jobTitleInput = document.getElementById('jobTitle');
  const targetLocationInput = document.getElementById('targetLocation');
  const targetCompanyInput = document.getElementById('targetCompany');
  const mandatorySkillsInput = document.getElementById('mandatorySkills');
  const preferredSkillsInput = document.getElementById('preferredSkills');
  const searchStringsInput = document.getElementById('searchStrings');
  const copyStringBtn = document.getElementById('copyStringBtn');
  const generateStringBtn = document.getElementById('generateStringBtn');
  const regenerateStringBtn = document.getElementById('regenerateStringBtn');
  const maxNoticePeriodInput = document.getElementById('maxNoticePeriod');
  const jobDescriptionInput = document.getElementById('jobDescription');

  const deepAuditBtn = document.getElementById('deepAuditBtn');
  const linkedInAuditBtn = document.getElementById('linkedInAuditBtn');
  const evaluateBtn = document.getElementById('evaluateBtn');

  const statusAlert = document.getElementById('statusAlert');
  const pageStatus = document.getElementById('page-status') || document.getElementById('pageStatus');
  const resumeTick = document.getElementById('resumeTick');
  const resultsPanel = document.getElementById('resultsPanel');
  const countWorth = document.getElementById('countWorth');
  const countMaybe = document.getElementById('countMaybe');
  const countSkip = document.getElementById('countSkip');

  // 1. Settings Drawer Toggle
  if (toggleSettingsBtn && settingsPanel) {
    toggleSettingsBtn.addEventListener('click', () => {
      settingsPanel.classList.toggle('hidden');
    });
  }

  if (closeSettingsBtn && settingsPanel) {
    closeSettingsBtn.addEventListener('click', () => {
      settingsPanel.classList.add('hidden');
    });
  }

  // 2. Boolean Search String Generator (Optimal Recruiter Sourcing Logic)
  function buildOptimalBooleanString(title, mandatorySkillsStr, preferredSkillsStr) {
    const andClauses = [];

    // Parse mandatory skills
    const rawSkills = (mandatorySkillsStr || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    let hasDotNet = false;

    rawSkills.forEach(raw => {
      const upper = raw.toUpperCase();

      if (upper.includes('.NET') || upper.includes('DOTNET') || upper.includes('C#') || upper.includes('CSHARP') || upper.includes('ASP.NET')) {
        if (!hasDotNet) {
          andClauses.push('(".NET" OR "dot net" OR "C#")');
          hasDotNet = true;
        }
        return;
      }

      if (upper === 'DAPPER') {
        andClauses.push('"Dapper"');
        return;
      }

      if (upper.includes('ENTITY FRAMEWORK') || upper === 'EF' || upper === 'EF CORE') {
        andClauses.push('("Entity Framework" OR "EF Core")');
        return;
      }

      if (upper.includes('REACT')) {
        andClauses.push('("React" OR "React.js" OR "Reactjs")');
        return;
      }

      if (upper.includes('ANGULAR')) {
        andClauses.push('("Angular" OR "AngularJS")');
        return;
      }

      if (upper.includes('NODE')) {
        andClauses.push('("Node" OR "Node.js" OR "Nodejs")');
        return;
      }

      if (upper.includes('PYTHON')) {
        andClauses.push('"Python"');
        return;
      }

      if (upper.includes('JAVA') && !upper.includes('JAVASCRIPT')) {
        andClauses.push('("Java" OR "Core Java" OR "Spring Boot")');
        return;
      }

      if (upper.includes('MICROSERVICES') || upper.includes('MICRO SERVICE')) {
        andClauses.push('("Microservices" OR "Microservice")');
        return;
      }

      if (upper.includes('SQL') || upper.includes('POSTGRESQL') || upper.includes('MYSQL')) {
        andClauses.push('("SQL" OR "PostgreSQL" OR "SQL Server")');
        return;
      }

      if (upper.includes('DOCKER')) {
        andClauses.push('("Docker" OR "Containers")');
        return;
      }

      if (upper.includes('KUBERNETES') || upper === 'K8S') {
        andClauses.push('("Kubernetes" OR "K8s")');
        return;
      }

      if (upper.includes('AZURE')) {
        andClauses.push('("Azure" OR "Microsoft Azure")');
        return;
      }

      if (upper.includes('AWS')) {
        andClauses.push('("AWS" OR "Amazon Web Services")');
        return;
      }

      // Default exact phrase
      andClauses.push(`"${raw}"`);
    });

    // Parse role title
    const t = (title || '').toLowerCase();
    if (t.includes('developer') || t.includes('engineer') || t.includes('programmer')) {
      andClauses.push('("developer" OR "engineer" OR "programmer")');
    } else if (t.includes('architect')) {
      andClauses.push('("architect" OR "technical lead" OR "tech lead")');
    } else if (t.includes('lead')) {
      andClauses.push('("lead" OR "team lead" OR "lead engineer")');
    } else if (t.includes('tester') || t.includes('qa') || t.includes('quality')) {
      andClauses.push('("QA" OR "tester" OR "SDET" OR "test engineer")');
    } else if (title && title.trim()) {
      andClauses.push(`"${title.trim()}"`);
    }

    if (andClauses.length === 0) {
      return '(".NET" OR "dot net" OR "C#") AND "Dapper" AND ("developer" OR "engineer" OR "programmer")';
    }

    return andClauses.join(' AND ');
  }

  // 3. Restore stored inputs
  chrome.storage.local.get([
    'naukri_api_url',
    'naukri_gemini_api_key',
    'naukri_job_title',
    'naukri_target_location',
    'naukri_target_company',
    'naukri_mandatory_skills',
    'naukri_preferred_skills',
    'naukri_search_strings',
    'naukri_max_notice',
    'naukri_job_desc'
  ], (res) => {
    if (res.naukri_api_url) apiUrlInput.value = res.naukri_api_url;
    if (res.naukri_gemini_api_key && geminiApiKeyInput) geminiApiKeyInput.value = res.naukri_gemini_api_key;
    if (res.naukri_job_title) jobTitleInput.value = res.naukri_job_title;
    if (res.naukri_target_location && targetLocationInput) targetLocationInput.value = res.naukri_target_location;
    if (res.naukri_target_company && targetCompanyInput) targetCompanyInput.value = res.naukri_target_company;
    if (res.naukri_mandatory_skills) mandatorySkillsInput.value = res.naukri_mandatory_skills;
    if (res.naukri_preferred_skills && preferredSkillsInput) preferredSkillsInput.value = res.naukri_preferred_skills;
    if (res.naukri_max_notice !== undefined) maxNoticePeriodInput.value = res.naukri_max_notice;
    if (res.naukri_job_desc) jobDescriptionInput.value = res.naukri_job_desc;

    if (res.naukri_search_strings && searchStringsInput) {
      searchStringsInput.value = res.naukri_search_strings;
    }
  });

  function saveForm() {
    chrome.storage.local.set({
      naukri_api_url: apiUrlInput.value.trim(),
      naukri_gemini_api_key: geminiApiKeyInput ? geminiApiKeyInput.value.trim() : '',
      naukri_job_title: jobTitleInput.value.trim(),
      naukri_target_location: targetLocationInput ? targetLocationInput.value.trim() : '',
      naukri_target_company: targetCompanyInput ? targetCompanyInput.value.trim() : '',
      naukri_mandatory_skills: mandatorySkillsInput.value.trim(),
      naukri_preferred_skills: preferredSkillsInput ? preferredSkillsInput.value.trim() : '',
      naukri_search_strings: searchStringsInput ? searchStringsInput.value.trim() : '',
      naukri_max_notice: maxNoticePeriodInput.value.trim(),
      naukri_job_desc: jobDescriptionInput.value.trim()
    });
  }

  [apiUrlInput, geminiApiKeyInput, jobTitleInput, targetLocationInput, targetCompanyInput, mandatorySkillsInput, preferredSkillsInput, searchStringsInput, maxNoticePeriodInput, jobDescriptionInput].forEach(el => {
    if (el) {
      el.addEventListener('input', saveForm);
      el.addEventListener('change', saveForm);
    }
  });

  // 4a. Generate String Button — on-demand local boolean string builder (reveals field on click)
  if (generateStringBtn && searchStringsInput) {
    generateStringBtn.addEventListener('click', () => {
      const title = jobTitleInput.value.trim() || 'Software Engineer';
      const generated = buildOptimalBooleanString(title, mandatorySkillsInput.value, preferredSkillsInput ? preferredSkillsInput.value : '');
      searchStringsInput.value = generated;
      saveForm();
      const container = document.getElementById('stringsFieldContainer');
      if (container) {
        container.classList.remove('hidden');
      }
      showAlert('Boolean search string generated.', 'success');
    });
  }

  // 4b. Copy Boolean Search String Button
  if (copyStringBtn && searchStringsInput) {
    copyStringBtn.addEventListener('click', async () => {
      const text = searchStringsInput.value.trim();
      if (!text) {
        showAlert('No search string to copy. Click "Generate String" to create one.', 'warn');
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        const originalText = copyStringBtn.textContent;
        copyStringBtn.textContent = '✓ Copied!';
        copyStringBtn.classList.add('copied');
        setTimeout(() => {
          copyStringBtn.textContent = originalText;
          copyStringBtn.classList.remove('copied');
        }, 1500);
      } catch (err) {
        // Fallback copy
        searchStringsInput.select();
        document.execCommand('copy');
        copyStringBtn.textContent = '✓ Copied!';
        setTimeout(() => { copyStringBtn.textContent = '📋 Copy String'; }, 1500);
      }
    });
  }

  // 5. Regenerate Boolean Search String Button (uses backend API or local generator)
  if (regenerateStringBtn && searchStringsInput) {
    regenerateStringBtn.addEventListener('click', async () => {
      const title = jobTitleInput.value.trim() || 'Software Engineer';
      const mandatorySkills = mandatorySkillsInput.value
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const preferredSkills = preferredSkillsInput ? preferredSkillsInput.value
        .split(',')
        .map(s => s.trim())
        .filter(Boolean) : [];
      const location = targetLocationInput ? targetLocationInput.value.trim() : '';
      const rawText = jobDescriptionInput.value.trim();

      regenerateStringBtn.textContent = 'Generating...';

      try {
        const baseApi = getBaseApiUrl();
        const apiKey = getGeminiApiKey();
        const headers = {};
        if (apiKey) headers['X-Gemini-Api-Key'] = apiKey;

        const res = await callApiViaBackground(`${baseApi}/api/generate-search-string`, {
          title,
          mandatorySkills,
          preferredSkills,
          location,
          rawText,
          maxNoticePeriodDays: parseInt(maxNoticePeriodInput.value, 10) || 30
        }, headers);

        if (res && res.searchString) {
          searchStringsInput.value = res.searchString;
          saveForm();
          const container = document.getElementById('stringsFieldContainer');
          if (container) container.classList.remove('hidden');
          showAlert('Boolean search string regenerated using AI.', 'success');
          return;
        }
      } catch (e) {
        // Fallback to deterministic optimal string generator
      } finally {
        regenerateStringBtn.textContent = '⚡ AI Refine';
      }

      // Local fallback
      const localString = buildOptimalBooleanString(title, mandatorySkillsInput.value, preferredSkillsInput ? preferredSkillsInput.value : '');
      searchStringsInput.value = localString;
      saveForm();
      const container = document.getElementById('stringsFieldContainer');
      if (container) container.classList.remove('hidden');
      showAlert('Boolean search string regenerated.', 'info');
    });
  }

  // 6. Toggle HTTP / HTTPS quick switch
  if (toggleHttpBtn) {
    toggleHttpBtn.addEventListener('click', () => {
      const current = apiUrlInput.value.trim();
      if (current.includes('5001')) {
        apiUrlInput.value = current.replace('https://localhost:5001', 'http://localhost:5000');
        toggleHttpBtn.textContent = 'Use HTTPS (5001)';
      } else {
        apiUrlInput.value = current.replace('http://localhost:5000', 'https://localhost:5001');
        toggleHttpBtn.textContent = 'Use HTTP (5000)';
      }
      saveForm();
    });
  }

  function getBaseApiUrl() {
    const full = apiUrlInput.value.trim() || 'http://localhost:5000';
    return full.replace(/\/api\/(evaluate|analyze-profile|generate-search-string).*/i, '').replace(/\/+$/, '');
  }

  function getGeminiApiKey() {
    return geminiApiKeyInput ? geminiApiKeyInput.value.trim() : '';
  }

  function showAlert(message, type = 'info') {
    statusAlert.className = `alert alert-${type}`;
    statusAlert.textContent = message;
    statusAlert.classList.remove('hidden');
  }

  function hideAlert() {
    statusAlert.classList.add('hidden');
  }

  function promptForApiKey() {
    showAlert('Gemini API key is required. Please paste your key in Settings below.', 'error');
    if (settingsPanel) {
      settingsPanel.classList.remove('hidden');
    }
    if (geminiApiKeyInput) {
      geminiApiKeyInput.focus();
    }
  }

  async function ensureContentScript(tabId) {
    try {
      await chrome.tabs.sendMessage(tabId, { action: 'PING' });
    } catch (err) {
      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ['content.js']
      });
      await chrome.scripting.insertCSS({
        target: { tabId: tabId },
        files: ['content.css']
      });
    }
  }

  // 7. Check active tab status & detect attached resume
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab && activeTab.id) {
    try {
      await ensureContentScript(activeTab.id);
      const response = await chrome.tabs.sendMessage(activeTab.id, { action: 'PING' });
      if (response) {
        if (response.hasResume && resumeTick) {
          resumeTick.classList.remove('hidden');
        } else if (resumeTick) {
          resumeTick.classList.add('hidden');
        }

        if (response.platform === 'linkedin' || (activeTab.url && activeTab.url.includes('linkedin.com'))) {
          pageStatus.textContent = 'LinkedIn Recruiter';
          pageStatus.className = 'status-pill status-ready';
        } else if (response.isProfilePage) {
          pageStatus.textContent = 'Profile Opened';
          pageStatus.className = 'status-pill status-ready';
        } else if (response.cardCount > 0) {
          pageStatus.textContent = `${response.cardCount} Cards`;
          pageStatus.className = 'status-pill status-ready';
        } else {
          pageStatus.textContent = 'Ready';
          pageStatus.className = 'status-pill status-ready';
        }
      }
    } catch (e) {
      pageStatus.textContent = 'Ready';
      pageStatus.className = 'status-pill status-ready';
    }
  }

  // 8. Button: Deep Analyze Opened Profile & Resume
  deepAuditBtn.addEventListener('click', async () => {
    hideAlert();
    saveForm();

    const apiKey = getGeminiApiKey();
    const baseApi = getBaseApiUrl();
    const jobTitle = jobTitleInput.value.trim() || 'Target Role';
    const targetLocation = targetLocationInput ? targetLocationInput.value.trim() : '';
    const targetCompany = targetCompanyInput ? targetCompanyInput.value.trim() : '';
    const rawJobDescription = jobDescriptionInput.value.trim();
    const mandatorySkills = mandatorySkillsInput.value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const preferredSkills = preferredSkillsInput ? preferredSkillsInput.value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean) : [];
    const maxNoticeDays = parseInt(maxNoticePeriodInput.value, 10) || 0;

    if (!rawJobDescription) {
      showAlert('Please enter the Job Description / Requirements first.', 'error');
      return;
    }

    const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!currentTab || !currentTab.id) {
      showAlert('Unable to detect active browser tab.', 'error');
      return;
    }

    deepAuditBtn.disabled = true;
    deepAuditBtn.querySelector('.btn-spinner').classList.remove('hidden');
    deepAuditBtn.querySelector('.btn-text').textContent = 'Analyzing Profile & Resume...';

    try {
      await ensureContentScript(currentTab.id);

      const res = await chrome.tabs.sendMessage(currentTab.id, {
        action: 'START_DEEP_AUDIT',
        apiUrl: baseApi,
        apiKey: apiKey,
        jobDescription: {
          title: jobTitle,
          location: targetLocation,
          targetCompany: targetCompany,
          rawText: rawJobDescription,
          mandatorySkills: mandatorySkills,
          preferredSkills: preferredSkills,
          maxNoticePeriodDays: maxNoticeDays
        }
      });

      if (res && res.started) {
        showAlert('Deep Audit Report opened directly on the candidate page.', 'success');
      } else {
        showAlert('Could not start audit. Make sure an opened candidate profile or resume is active on this tab.', 'error');
      }
    } catch (error) {
      console.error('[Profile Audit Error]', error);
      if (error.message && error.message.toLowerCase().includes('api key')) {
        promptForApiKey();
      } else {
        showAlert(`Error: ${error.message || 'Could not communicate with page.'}`, 'error');
      }
    } finally {
      deepAuditBtn.disabled = false;
      deepAuditBtn.querySelector('.btn-spinner').classList.add('hidden');
      deepAuditBtn.querySelector('.btn-text').textContent = 'Deep Analyze Opened Profile & Resume';
    }
  });

  // 8b. Button: Analyze LinkedIn Recruiter Profile
  if (linkedInAuditBtn) {
    linkedInAuditBtn.addEventListener('click', async () => {
      hideAlert();
      saveForm();

      const apiKey = getGeminiApiKey();
      const baseApi = getBaseApiUrl();
      const jobTitle = jobTitleInput.value.trim() || 'Target Role';
      const targetLocation = targetLocationInput ? targetLocationInput.value.trim() : '';
      const targetCompany = targetCompanyInput ? targetCompanyInput.value.trim() : '';
      const rawJobDescription = jobDescriptionInput.value.trim();
      const mandatorySkills = mandatorySkillsInput.value
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0);
      const preferredSkills = preferredSkillsInput ? preferredSkillsInput.value
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0) : [];
      const maxNotice = parseInt(maxNoticePeriodInput.value, 10) || 30;

      const jobDescription = {
        title: jobTitle,
        location: targetLocation,
        targetCompany: targetCompany,
        rawText: rawJobDescription,
        mandatorySkills: mandatorySkills,
        preferredSkills: preferredSkills,
        maxNoticePeriodDays: maxNotice
      };

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) {
        showAlert('No active browser tab found.', 'error');
        return;
      }

      const isLinkedIn = tab.url && (tab.url.includes('linkedin.com') || tab.url.includes('talent.linkedin.com'));
      if (!isLinkedIn) {
        showAlert('To analyze LinkedIn Recruiter, open a candidate profile or drawer on LinkedIn first.', 'warn');
        return;
      }

      linkedInAuditBtn.disabled = true;
      linkedInAuditBtn.querySelector('.btn-spinner').classList.remove('hidden');
      linkedInAuditBtn.querySelector('.btn-text').textContent = 'Analyzing LinkedIn Profile...';

      try {
        await ensureContentScript(tab.id);
        const response = await chrome.tabs.sendMessage(tab.id, {
          action: 'START_LINKEDIN_AUDIT',
          apiUrl: baseApi,
          jobDescription: jobDescription,
          apiKey: apiKey
        });

        if (response && response.success) {
          showAlert('LinkedIn Recruiter Audit opened on the active tab.', 'success');
        } else {
          showAlert(response?.error || 'Could not audit LinkedIn page. Ensure candidate profile or drawer is open.', 'error');
        }
      } catch (error) {
        console.error('[LinkedIn Audit Error]', error);
        if (error.message && error.message.toLowerCase().includes('api key')) {
          promptForApiKey();
        } else {
          showAlert(`Error: ${error.message || 'Could not communicate with LinkedIn page.'}`, 'error');
        }
      } finally {
        linkedInAuditBtn.disabled = false;
        linkedInAuditBtn.querySelector('.btn-spinner').classList.add('hidden');
        linkedInAuditBtn.querySelector('.btn-text').textContent = 'Analyze LinkedIn Recruiter Profile';
      }
    });
  }

  // 9. Button: Evaluate Search Page Cards
  evaluateBtn.addEventListener('click', async () => {
    hideAlert();
    saveForm();
    resultsPanel.classList.add('hidden');

    const apiKey = getGeminiApiKey();
    const baseApi = getBaseApiUrl();
    const evaluateUrl = `${baseApi}/api/evaluate`;
    const jobTitle = jobTitleInput.value.trim() || 'Role';
    const targetLocation = targetLocationInput ? targetLocationInput.value.trim() : '';
    const targetCompany = targetCompanyInput ? targetCompanyInput.value.trim() : '';
    const rawJobDescription = jobDescriptionInput.value.trim();
    const mandatorySkills = mandatorySkillsInput.value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const preferredSkills = preferredSkillsInput ? preferredSkillsInput.value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean) : [];
    const maxNoticeDays = parseInt(maxNoticePeriodInput.value, 10) || 0;

    if (!rawJobDescription) {
      showAlert('Please enter the Job Description / Requirements first.', 'error');
      return;
    }

    const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!currentTab || !currentTab.id) {
      showAlert('Unable to detect active browser tab.', 'error');
      return;
    }

    evaluateBtn.disabled = true;
    evaluateBtn.querySelector('.btn-spinner').classList.remove('hidden');
    evaluateBtn.querySelector('.btn-text').textContent = 'Evaluating Cards...';

    try {
      await ensureContentScript(currentTab.id);
      const scrapeRes = await chrome.tabs.sendMessage(currentTab.id, { action: 'SCRAPE_CANDIDATES' });

      if (!scrapeRes || !scrapeRes.success || !scrapeRes.candidates || scrapeRes.candidates.length === 0) {
        showAlert('No candidate search cards found on this page. If you opened a candidate profile, click "Deep Analyze Opened Profile & Resume" above.', 'error');
        return;
      }

      showAlert(`Analyzing ${scrapeRes.candidates.length} candidate cards...`, 'info');

      const requestPayload = {
        jobDescription: {
          title: jobTitle,
          location: targetLocation,
          targetCompany: targetCompany,
          rawText: rawJobDescription,
          mandatorySkills: mandatorySkills,
          preferredSkills: preferredSkills,
          maxNoticePeriodDays: maxNoticeDays
        },
        candidates: scrapeRes.candidates
      };

      const headers = {};
      if (apiKey) {
        headers['X-Gemini-Api-Key'] = apiKey;
      }

      const responseData = await callApiViaBackground(evaluateUrl, requestPayload, headers);
      const evaluations = responseData.evaluations || responseData;

      if (!Array.isArray(evaluations)) {
        throw new Error('API returned invalid evaluations format.');
      }

      const injectRes = await chrome.tabs.sendMessage(currentTab.id, {
        action: 'INJECT_EVALUATIONS',
        evaluations: evaluations,
        targetLocation: targetLocation,
        targetCompany: targetCompany
      });

      let worthCount = 0;
      let maybeCount = 0;
      let skipCount = 0;

      evaluations.forEach(ev => {
        const score = parseInt(ev.matchPercentage, 10) || 0;
        const rec = (ev.recommendation || '').toUpperCase();
        const isNeg = rec.includes('SKIP') || rec.includes('REJECT') || rec.includes('NOT') || rec.includes('DO NOT') || score < 50;
        const isPos = (rec.includes('WORTH') || rec.includes('OPEN') || rec.includes('STRONG') || rec.includes('FIT')) && !isNeg && score >= 70;
        if (isPos) worthCount++;
        else if (isNeg) skipCount++;
        else maybeCount++;
      });

      countWorth.textContent = worthCount;
      countMaybe.textContent = maybeCount;
      countSkip.textContent = skipCount;
      resultsPanel.classList.remove('hidden');

      const injected = injectRes?.injectedCount || evaluations.length;
      showAlert(`Evaluated ${injected} candidate cards.`, 'success');
    } catch (error) {
      console.error('[Evaluation Error]', error);
      if (error.message && error.message.toLowerCase().includes('api key')) {
        promptForApiKey();
      } else {
        showAlert(`Evaluation failed: ${error.message}`, 'error');
      }
    } finally {
      evaluateBtn.disabled = false;
      evaluateBtn.querySelector('.btn-spinner').classList.add('hidden');
      evaluateBtn.querySelector('.btn-text').textContent = 'Evaluate Search Page Cards';
    }
  });

  async function callApiViaBackground(url, payload, headers = {}) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        action: 'CALL_API',
        url: url,
        method: 'POST',
        headers: headers,
        body: payload
      }, (response) => {
        if (chrome.runtime.lastError) {
          directFetch(url, payload, headers).then(resolve).catch(reject);
          return;
        }

        if (response && response.success) {
          resolve(response.data);
        } else {
          const err = new Error(response?.error || 'Failed to communicate with API server');
          reject(err);
        }
      });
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
});
