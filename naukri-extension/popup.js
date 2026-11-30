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
    if (maxNoticePeriodInput) maxNoticePeriodInput.value = p.maxNoticePeriod !== undefined ? p.maxNoticePeriod : '30';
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
    const isPython = titleTrimmed.toLowerCase().includes('python');

    const newProf = {
      id: 'profile_' + Date.now(),
      name: titleTrimmed,
      jobTitle: titleTrimmed,
      targetLocation: targetLocationInput ? targetLocationInput.value.trim() : 'Bengaluru',
      targetCompany: '',
      mandatorySkills: isPython ? 'Python, Django, FastAPI, PostgreSQL' : '',
      preferredSkills: isPython ? 'Docker, Redis, AWS, Celery' : '',
      maxNoticePeriod: '30',
      jobDescription: isPython 
        ? 'Seeking an experienced Python developer with strong background in REST APIs, PostgreSQL, and scalable backend architecture.' 
        : ('Requirements and skills for ' + titleTrimmed + '.')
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
