/**
 * cAnbIdate - Popup Script
 * Multi-Profile Manager & Role Requirements Configuration
 */

document.addEventListener('DOMContentLoaded', async () => {
  // Settings elements
  const apiUrlInput = document.getElementById('apiUrl');
  const geminiApiKeyInput = document.getElementById('geminiApiKey');
  const toggleHttpBtn = document.getElementById('toggleHttpBtn');
  const toggleSettingsBtn = document.getElementById('toggleSettingsBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const settingsPanel = document.getElementById('settingsPanel');

  // Profile manager elements
  const profilePillsList = document.getElementById('profilePillsList');
  const profileSelect = document.getElementById('profileSelect');
  const newProfileBtn = document.getElementById('newProfileBtn');
  const deleteProfileBtn = document.getElementById('deleteProfileBtn');
  const newProfileCard = document.getElementById('newProfileCard');
  const newProfileNameInput = document.getElementById('newProfileNameInput');
  const confirmNewProfileBtn = document.getElementById('confirmNewProfileBtn');
  const cancelNewProfileBtn = document.getElementById('cancelNewProfileBtn');
  const dismissNewProfileBtn = document.getElementById('dismissNewProfileBtn');

  // Collapsible profile details container
  const profileDetailsContainer = document.getElementById('profileDetailsContainer');
  const activeProfileHeading = document.getElementById('activeProfileHeading');
  const collapseProfileDetailsBtn = document.getElementById('collapseProfileDetailsBtn');

  // Form inputs
  const jobTitleInput = document.getElementById('jobTitle');
  const maxNoticePeriodInput = document.getElementById('maxNoticePeriod');
  const targetLocationInput = document.getElementById('targetLocation');
  const targetCompanyInput = document.getElementById('targetCompany');
  const mandatorySkillsInput = document.getElementById('mandatorySkills');
  const preferredSkillsInput = document.getElementById('preferredSkills');
  const jobDescriptionInput = document.getElementById('jobDescription');
  const statusAlert = document.getElementById('statusAlert');
  const pageStatus = document.getElementById('page-status') || document.getElementById('pageStatus');

  let profiles = [];
  let activeProfileId = '';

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

  if (toggleHttpBtn && apiUrlInput) {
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

  // 2. Alert helper
  function showAlert(message, type = 'info') {
    if (!statusAlert) return;
    statusAlert.className = 'alert alert-' + type;
    statusAlert.textContent = message;
    statusAlert.classList.remove('hidden');
    clearTimeout(statusAlert._timer);
    statusAlert._timer = setTimeout(() => {
      statusAlert.classList.add('hidden');
    }, 4000);
  }

  // 3. Multi-Profile Management
  function applyProfileToForm(p) {
    if (!p) return;
    if (jobTitleInput) jobTitleInput.value = p.jobTitle || '';
    if (targetLocationInput) targetLocationInput.value = p.targetLocation || '';
    if (targetCompanyInput) targetCompanyInput.value = p.targetCompany || '';
    if (mandatorySkillsInput) mandatorySkillsInput.value = p.mandatorySkills || '';
    if (preferredSkillsInput) preferredSkillsInput.value = p.preferredSkills || '';
    if (maxNoticePeriodInput) maxNoticePeriodInput.value = (p.maxNoticePeriod !== undefined && p.maxNoticePeriod !== null) ? p.maxNoticePeriod : '';
    if (jobDescriptionInput) jobDescriptionInput.value = p.jobDescription || '';
    if (activeProfileHeading) activeProfileHeading.textContent = p.name || p.jobTitle || 'Role Profile';
  }

  function renderProfileUI() {
    // 1. Render interactive segment pills
    if (profilePillsList) {
      profilePillsList.innerHTML = '';
      profiles.forEach(p => {
        const pill = document.createElement('button');
        pill.type = 'button';
        const isActive = p.id === activeProfileId;
        pill.className = 'profile-pill' + (isActive ? ' active' : '');
        pill.textContent = p.name || p.jobTitle || 'Role Profile';
        pill.title = 'Click to edit or switch to ' + p.name;
        
        pill.addEventListener('click', () => {
          if (activeProfileId === p.id) {
            // Toggle details open/close if clicking active pill
            if (profileDetailsContainer) {
              profileDetailsContainer.classList.toggle('hidden');
            }
          } else {
            activeProfileId = p.id;
            const target = profiles.find(item => item.id === activeProfileId);
            applyProfileToForm(target);
            renderProfileUI();
            saveForm();
            // Open details when selecting a profile
            if (profileDetailsContainer) {
              profileDetailsContainer.classList.remove('hidden');
            }
            showAlert('Editing profile: ' + (target ? target.name : 'Selected'), 'info');
          }
        });
        profilePillsList.appendChild(pill);
      });
    }

    // 2. Render dropdown options for sync
    if (profileSelect) {
      profileSelect.innerHTML = '';
      profiles.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name || p.jobTitle || 'Role Profile';
        if (p.id === activeProfileId) opt.selected = true;
        profileSelect.appendChild(opt);
      });
    }

    // 3. Update delete button state
    if (deleteProfileBtn) {
      deleteProfileBtn.disabled = profiles.length <= 1;
      const cur = profiles.find(p => p.id === activeProfileId);
      deleteProfileBtn.title = profiles.length <= 1 
        ? 'Cannot delete the only profile' 
        : ('Delete "' + (cur ? cur.name : 'active') + '" profile');
    }
  }

  if (collapseProfileDetailsBtn && profileDetailsContainer) {
    collapseProfileDetailsBtn.addEventListener('click', () => {
      profileDetailsContainer.classList.add('hidden');
    });
  }

  function saveForm() {
    const active = profiles.find(p => p.id === activeProfileId);
    if (active) {
      active.jobTitle = jobTitleInput ? jobTitleInput.value.trim() : active.jobTitle;
      active.name = jobTitleInput && jobTitleInput.value.trim() ? jobTitleInput.value.trim() : active.name;
      active.targetLocation = targetLocationInput ? targetLocationInput.value.trim() : '';
      active.targetCompany = targetCompanyInput ? targetCompanyInput.value.trim() : '';
      active.mandatorySkills = mandatorySkillsInput ? mandatorySkillsInput.value.trim() : '';
      active.preferredSkills = preferredSkillsInput ? preferredSkillsInput.value.trim() : '';
      active.maxNoticePeriod = maxNoticePeriodInput ? maxNoticePeriodInput.value.trim() : '30';
      active.jobDescription = jobDescriptionInput ? jobDescriptionInput.value.trim() : '';

      if (activeProfileHeading) activeProfileHeading.textContent = active.name;

      // Update active pill text
      if (profilePillsList) {
        const activePill = profilePillsList.querySelector('.profile-pill.active');
        if (activePill) activePill.textContent = active.name;
      }
    }

    chrome.storage.local.set({
      naukri_profiles: profiles,
      naukri_active_profile_id: activeProfileId,
      naukri_api_url: apiUrlInput ? apiUrlInput.value.trim() : 'http://localhost:5000',
      naukri_gemini_api_key: geminiApiKeyInput ? geminiApiKeyInput.value.trim() : '',
      naukri_job_title: (active && active.jobTitle) || '',
      naukri_target_location: (active && active.targetLocation) || '',
      naukri_target_company: (active && active.targetCompany) || '',
      naukri_mandatory_skills: (active && active.mandatorySkills) || '',
      naukri_preferred_skills: (active && active.preferredSkills) || '',
      naukri_max_notice: (active && active.maxNoticePeriod) || '30',
      naukri_job_desc: (active && active.jobDescription) || ''
    });
  }

  // 4. Initial Storage Load
  chrome.storage.local.get([
    'naukri_api_url',
    'naukri_gemini_api_key',
    'naukri_profiles',
    'naukri_active_profile_id',
    'naukri_job_title',
    'naukri_target_location',
    'naukri_target_company',
    'naukri_mandatory_skills',
    'naukri_preferred_skills',
    'naukri_max_notice',
    'naukri_job_desc'
  ], (res) => {
    if (res.naukri_api_url && apiUrlInput) apiUrlInput.value = res.naukri_api_url;
    if (res.naukri_gemini_api_key && geminiApiKeyInput) geminiApiKeyInput.value = res.naukri_gemini_api_key;

    if (res.naukri_profiles && Array.isArray(res.naukri_profiles) && res.naukri_profiles.length > 0) {
      profiles = res.naukri_profiles;
      activeProfileId = res.naukri_active_profile_id || profiles[0].id;
    } else {
      const dotnetProfile = {
        id: 'profile_' + Date.now(),
        name: res.naukri_job_title || 'Senior .NET Full Stack Engineer',
        jobTitle: res.naukri_job_title || 'Senior .NET Full Stack Engineer',
        targetLocation: res.naukri_target_location || 'Bengaluru',
        targetCompany: res.naukri_target_company || '',
        mandatorySkills: res.naukri_mandatory_skills || 'C#, .NET Core, Microservices, SQL, Entity Framework',
        preferredSkills: res.naukri_preferred_skills || 'Docker, Redis, Azure, CI/CD',
        maxNoticePeriod: res.naukri_max_notice !== undefined ? res.naukri_max_notice : '30',
        jobDescription: res.naukri_job_desc || 'We are looking for a Senior .NET Developer with 4+ years of hands-on experience in C#, ASP.NET Core, REST APIs, and microservices architecture. Strong knowledge of PostgreSQL/SQL Server, Docker, and CI/CD pipelines is preferred. Candidates must be available to join within 30 days or less.'
      };

      const pythonProfile = {
        id: 'profile_' + (Date.now() + 1),
        name: 'Python Backend Engineer',
        jobTitle: 'Senior Python Backend Developer',
        targetLocation: 'Bengaluru',
        targetCompany: '',
        mandatorySkills: 'Python, Django, FastAPI, PostgreSQL, REST APIs',
        preferredSkills: 'Docker, Redis, AWS, Celery, Kubernetes',
        maxNoticePeriod: '30',
        jobDescription: 'Seeking an experienced Python developer with strong background in REST APIs, FastAPI/Django, PostgreSQL, and scalable microservices architecture. Experience with cloud environments (AWS) and containers is preferred.'
      };

      profiles = [dotnetProfile, pythonProfile];
      activeProfileId = dotnetProfile.id;
    }

    renderProfileUI();
    const active = profiles.find(p => p.id === activeProfileId) || profiles[0];
    applyProfileToForm(active);
  });

  // 5. New Profile Card UI handlers
  if (newProfileBtn && newProfileCard) {
    newProfileBtn.addEventListener('click', () => {
      newProfileCard.classList.remove('hidden');
      if (newProfileNameInput) {
        newProfileNameInput.value = '';
        newProfileNameInput.focus();
      }
    });
  }

  function closeNewProfileCard() {
    if (newProfileCard) newProfileCard.classList.add('hidden');
    if (newProfileNameInput) newProfileNameInput.value = '';
  }

  if (cancelNewProfileBtn) cancelNewProfileBtn.addEventListener('click', closeNewProfileCard);
  if (dismissNewProfileBtn) dismissNewProfileBtn.addEventListener('click', closeNewProfileCard);

  function handleCreateNewProfile() {
    const entered = newProfileNameInput ? newProfileNameInput.value.trim() : '';
    if (!entered) {
      showAlert('Please enter a role name for the new profile.', 'error');
      newProfileNameInput?.focus();
      return;
    }

    const titleTrimmed = entered.trim();

    const newProf = {
      id: 'profile_' + Date.now(),
      name: titleTrimmed,
      jobTitle: titleTrimmed,
      targetLocation: '',
      targetCompany: '',
      mandatorySkills: '',
      preferredSkills: '',
      maxNoticePeriod: '',
      jobDescription: ''
    };

    profiles.push(newProf);
    activeProfileId = newProf.id;
    closeNewProfileCard();
    renderProfileUI();
    applyProfileToForm(newProf);
    saveForm();

    // Open profile details immediately so the user can configure it
    if (profileDetailsContainer) {
      profileDetailsContainer.classList.remove('hidden');
    }

    showAlert('Profile "' + newProf.name + '" created! You can now adjust requirements below.', 'success');
    if (mandatorySkillsInput) mandatorySkillsInput.focus();
  }

  if (confirmNewProfileBtn) {
    confirmNewProfileBtn.addEventListener('click', handleCreateNewProfile);
  }

  if (newProfileNameInput) {
    newProfileNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleCreateNewProfile();
      } else if (e.key === 'Escape') {
        closeNewProfileCard();
      }
    });
  }


  // 5b. JD Document Upload (PDF / DOCX / TXT)
  const jdFileInput = document.getElementById('jdFileInput');
  const uploadJdBtn = document.getElementById('uploadJdBtn');
  const uploadJdBtnText = document.getElementById('uploadJdBtnText');

  function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  async function extractDocxTextInBrowser(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    // Find End of Central Directory (PK)
    let eocdOffset = -1;
    const minOffset = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Invalid .docx file (ZIP directory not found).');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);
    const decoder = new TextDecoder('utf-8');
    const xmlTexts = [];

    for (let i = 0; i < totalEntries && cdOffset + 46 <= bytes.length; i++) {
      if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
      const compressionMethod = view.getUint16(cdOffset + 10, true);
      const compressedSize = view.getUint32(cdOffset + 20, true);
      const fileNameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localHeaderOffset = view.getUint32(cdOffset + 42, true);

      const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen));
      cdOffset += 46 + fileNameLen + extraLen + commentLen;

      if (fileName === 'word/document.xml' || (fileName.startsWith('word/header') && fileName.endsWith('.xml'))) {
        const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
        const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
        const compressedData = bytes.subarray(dataStart, dataStart + compressedSize);

        let xmlBytes;
        if (compressionMethod === 0) {
          xmlBytes = compressedData;
        } else if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
          const ds = new DecompressionStream('deflate-raw');
          const writer = ds.writable.getWriter();
          writer.write(compressedData);
          writer.close();
          xmlBytes = new Uint8Array(await new Response(ds.readable).arrayBuffer());
        } else {
          continue;
        }

        const xmlStr = decoder.decode(xmlBytes);
        const xmlDoc = new DOMParser().parseFromString(xmlStr, 'application/xml');
        const paragraphs = xmlDoc.getElementsByTagNameNS('*', 'p');
        const lines = [];
        for (let p = 0; p < paragraphs.length; p++) {
          const texts = paragraphs[p].getElementsByTagNameNS('*', 't');
          let line = '';
          for (let t = 0; t < texts.length; t++) {
            line += texts[t].textContent || '';
          }
          if (line.trim()) lines.push(line.trim());
        }
        if (lines.length > 0) xmlTexts.push(lines.join('\n'));
      }
    }

    return xmlTexts.join('\n');
  }

  async function parseJdDirectlyWithGemini(file, arrayBuffer, base64Content, apiKey, profileHint) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const mime = (file.type || '').toLowerCase();
    const isPdf = ext === 'pdf' || mime === 'application/pdf';
    const isDocx = ext === 'docx' || mime.includes('wordprocessingml');
    const isLegacyDoc = ext === 'doc' || mime === 'application/msword';
    const isPlainText = ext === 'txt' || ext === 'md' || mime.startsWith('text/');

    if (isLegacyDoc) {
      throw new Error('Legacy .doc files are not supported directly. Please save as .docx or .pdf.');
    }

    const hintClause = profileHint
      ? 'Target Profile Hint: "' + profileHint + '". If the document contains multiple roles, extract ONLY the job description matching this role.'
      : 'If the document contains multiple roles, extract the primary technical job description.';

    const systemInstruction = [
      'You are an expert Technical Recruitment Data Extractor.',
      'The user has uploaded a document that may contain a Job Description mixed with unrelated content (About Us, benefits/perks, EEO/legal disclaimers, HR metadata, interview logistics, or multiple roles).',
      'Isolate ONLY the relevant Job Description, discard all non-JD noise, and return ONLY strict JSON with these exact keys:',
      '- "jobTitle": string',
      '- "targetLocation": string (city/location if stated, else "")',
      '- "targetCompany": string (company name if stated, else "")',
      '- "maxNoticePeriodDays": integer or null',
      '- "mandatorySkills": string (comma-separated must-have skills)',
      '- "preferredSkills": string (comma-separated preferred/bonus skills)',
      '- "cleanJobDescription": string (concise, noise-free summary of responsibilities & requirements)',
      '- "filteredOutSummary": string (brief 1-line list of ignored non-JD sections, else "")'
    ].join('\n');

    const parts = [];
    if (isPdf) {
      parts.push({ inline_data: { mime_type: 'application/pdf', data: base64Content } });
      parts.push({ text: 'Extract the clean Job Description from this PDF (' + file.name + '). ' + hintClause });
    } else if (isDocx) {
      const text = await extractDocxTextInBrowser(arrayBuffer);
      if (!text.trim()) throw new Error('Could not extract readable text from .docx file.');
      parts.push({ text: 'Extract the clean Job Description from this document (' + file.name + '). ' + hintClause + '\n\nDOCUMENT CONTENT:\n' + text });
    } else if (isPlainText) {
      const text = new TextDecoder('utf-8').decode(arrayBuffer);
      parts.push({ text: 'Extract the clean Job Description from this document (' + file.name + '). ' + hintClause + '\n\nDOCUMENT CONTENT:\n' + text });
    } else {
      throw new Error('Unsupported file format (.' + ext + '). Please upload a .pdf, .docx, or .txt file.');
    }

    const candidateModels = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let gData = null;
    let lastErrorMsg = 'Gemini API request failed.';

    for (const modelName of candidateModels) {
      const geminiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelName + ':generateContent?key=' + encodeURIComponent(apiKey);
      const gResp = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 1024, responseMimeType: 'application/json' }
        })
      });

      const gText = await gResp.text();
      let parsed = null;
      try { parsed = gText ? JSON.parse(gText) : null; } catch (_) {}

      if (gResp.ok && parsed) {
        gData = parsed;
        break;
      }

      lastErrorMsg = (parsed && parsed.error && parsed.error.message) || ('Gemini API error (' + gResp.status + ')');
      // Only try next model if this model is unavailable/deprecated/not found
      if (gResp.status !== 404 && !/no longer available|not found|deprecated/i.test(lastErrorMsg)) {
        throw new Error(lastErrorMsg);
      }
    }

    if (!gData) {
      throw new Error(lastErrorMsg);
    }

    let jsonText = gData && gData.candidates && gData.candidates[0] && gData.candidates[0].content && gData.candidates[0].content.parts && gData.candidates[0].content.parts[0] && gData.candidates[0].content.parts[0].text;
    if (!jsonText) throw new Error('Gemini returned an empty response.');
    jsonText = jsonText.trim().replace(/^\x60\x60\x60json\s*|\s*\x60\x60\x60$/gi, '').trim();
    return JSON.parse(jsonText);
  }

  if (uploadJdBtn && jdFileInput) {
    uploadJdBtn.addEventListener('click', () => {
      jdFileInput.value = '';
      jdFileInput.click();
    });

    jdFileInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      uploadJdBtn.disabled = true;
      if (uploadJdBtnText) uploadJdBtnText.textContent = 'Parsing JD with AI...';

      try {
        const buffer = await file.arrayBuffer();
        const base64Content = arrayBufferToBase64(buffer);
        const apiUrl = ((apiUrlInput && apiUrlInput.value.trim()) || 'http://localhost:5000').replace(/\/+$/, '');
        const apiKey = (geminiApiKeyInput && geminiApiKeyInput.value.trim()) || '';

        const active = profiles.find(p => p.id === activeProfileId);
        const profileHint = (jobTitleInput && jobTitleInput.value.trim()) || (active && active.name) || '';

        let data = null;
        let usedFallback = false;

        try {
          const headers = { 'Content-Type': 'application/json' };
          if (apiKey) headers['X-Gemini-Api-Key'] = apiKey;

          const resp = await fetch(apiUrl + '/api/parse-jd-document', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              fileName: file.name,
              mimeType: file.type || '',
              base64Content,
              profileHint
            })
          });

          const rawText = await resp.text();
          let parsedBody = null;
          if (rawText) {
            try { parsedBody = JSON.parse(rawText); } catch (_) { parsedBody = null; }
          }

          if (resp.ok && parsedBody) {
            data = parsedBody;
          } else if (resp.status === 404 && apiKey) {
            usedFallback = true;
            data = await parseJdDirectlyWithGemini(file, buffer, base64Content, apiKey, profileHint);
          } else {
            const errMsg = (parsedBody && parsedBody.error)
              || (resp.status === 404
                ? 'Backend endpoint not found (404). Restart NaukriMatcher.Api or add your Gemini API Key in Settings (⚙).'
                : ('Server error (' + resp.status + ')' + (rawText ? ': ' + rawText.slice(0, 120) : '')));
            throw new Error(errMsg);
          }
        } catch (networkOrHttpErr) {
          if (!usedFallback && apiKey && (networkOrHttpErr instanceof TypeError || /Failed to fetch/i.test(networkOrHttpErr.message || ''))) {
            data = await parseJdDirectlyWithGemini(file, buffer, base64Content, apiKey, profileHint);
          } else {
            throw networkOrHttpErr;
          }
        }

        if (jobTitleInput && data.jobTitle) jobTitleInput.value = data.jobTitle;
        if (targetLocationInput && data.targetLocation !== undefined) targetLocationInput.value = data.targetLocation || '';
        if (targetCompanyInput && data.targetCompany !== undefined) targetCompanyInput.value = data.targetCompany || '';
        if (maxNoticePeriodInput && data.maxNoticePeriodDays !== null && data.maxNoticePeriodDays !== undefined) {
          maxNoticePeriodInput.value = String(data.maxNoticePeriodDays);
        }
        if (mandatorySkillsInput && data.mandatorySkills !== undefined) mandatorySkillsInput.value = data.mandatorySkills || '';
        if (preferredSkillsInput && data.preferredSkills !== undefined) preferredSkillsInput.value = data.preferredSkills || '';
        if (jobDescriptionInput && data.cleanJobDescription) jobDescriptionInput.value = data.cleanJobDescription;

        saveForm();

        const filteredNote = data.filteredOutSummary ? (' Ignored: ' + data.filteredOutSummary) : '';
        showAlert('JD imported from "' + file.name + '"!' + filteredNote, 'success');
      } catch (err) {
        showAlert('JD import error: ' + (err.message || 'Could not parse file'), 'error');
      } finally {
        uploadJdBtn.disabled = false;
        if (uploadJdBtnText) uploadJdBtnText.textContent = 'Upload JD (PDF / DOCX)';
      }
    });
  }

  // 6. Delete Profile
  if (deleteProfileBtn) {
    deleteProfileBtn.addEventListener('click', () => {
      if (profiles.length <= 1) {
        showAlert('Cannot delete the only remaining profile.', 'error');
        return;
      }
      const cur = profiles.find(p => p.id === activeProfileId);
      if (!confirm('Are you sure you want to delete profile "' + (cur ? cur.name : 'this profile') + '"?')) {
        return;
      }

      profiles = profiles.filter(p => p.id !== activeProfileId);
      activeProfileId = profiles[0].id;
      renderProfileUI();
      applyProfileToForm(profiles[0]);
      saveForm();
      showAlert('Profile deleted successfully.', 'info');
    });
  }

  // 7. Auto-save form changes
  [jobTitleInput, targetLocationInput, targetCompanyInput, mandatorySkillsInput, preferredSkillsInput, maxNoticePeriodInput, jobDescriptionInput, apiUrlInput, geminiApiKeyInput].forEach(el => {
    if (el) {
      el.addEventListener('input', saveForm);
      el.addEventListener('change', saveForm);
    }
  });

  // 8. Tab status detection
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab && activeTab.id) {
    try {
      const response = await chrome.tabs.sendMessage(activeTab.id, { action: 'PING' });
      if (response && pageStatus) {
        if (response.platform === 'linkedin' || (activeTab.url && activeTab.url.includes('linkedin.com'))) {
          pageStatus.textContent = 'LinkedIn Recruiter';
        } else if (response.isProfilePage) {
          pageStatus.textContent = 'Profile Opened';
        } else if (response.cardCount > 0) {
          pageStatus.textContent = response.cardCount + ' Cards';
        } else {
          pageStatus.textContent = 'Ready';
        }
      }
    } catch (e) {
      if (pageStatus) pageStatus.textContent = 'Ready';
    }
  }
});
