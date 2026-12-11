'use strict';
// FILE: app.js. Public configuration only. No privileged keys.
const ADMIN_EMAIL = 'shaunhancock86@proton.me'.toLowerCase();

let base = '', publicKey = '', token = '', userId = '', userEmail = '', salonId = '', activeRole = '';
let memberships = [];
let selectedDogId = null;
let selectedDogName = '';
const $ = id => document.getElementById(id);
function status(text) { if ($('status')) $('status').textContent = text; }
function on(id, event, handler) {
  const el = $(id);
  if (el) el.addEventListener(event, handler);
}

function formatNoteTimestamp(createdAt) {
  if (!createdAt) return '';
  const dt = new Date(createdAt);
  if (Number.isNaN(dt.getTime())) return String(createdAt);
  return dt.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

function getNoteAuthorLabel(authorId) {
  return authorId && userId && String(authorId) === String(userId) ? 'You' : 'Member';
}

function clearDogSelection() {
  selectedDogId = null;
  selectedDogName = '';
  if ($('addNoteForm')) $('addNoteForm').reset();
  if ($('notesList')) $('notesList').replaceChildren();
  if ($('notesPlaceholder')) $('notesPlaceholder').hidden = false;
  syncDogSelectionUI();
}

function setSelectedDog(dog) {
  if (!dog || !dog.id) {
    clearDogSelection();
    return;
  }
  selectedDogId = String(dog.id);
  selectedDogName = String(dog.name || '');
  syncDogSelectionUI();
}

function syncDogSelectionUI() {
  const titleEl = $('selectedDogTitle');
  const panelEl = $('notesPanel');
  const listEl = $('dogsList');
  const noteFormEl = $('addNoteForm');
  const hasSelection = Boolean(selectedDogId && selectedDogName);

  if (titleEl) {
    titleEl.textContent = hasSelection ? `Selected dog: ${selectedDogName}` : '';
  }

  if (panelEl) {
    panelEl.hidden = !hasSelection;
  }

  if (noteFormEl) {
    noteFormEl.querySelectorAll('textarea, button').forEach(el => {
      el.disabled = !hasSelection;
    });
  }

  if (listEl) {
    const buttons = listEl.querySelectorAll('button.dog-item');
    buttons.forEach(btn => {
      const isMatch = hasSelection && btn.dataset.dogId === selectedDogId;
      btn.classList.toggle('selected', isMatch);
    });
  }
}

function isAdminUser() {
  return Boolean(ADMIN_EMAIL && ADMIN_EMAIL !== 'your_admin_email@example.com' && userEmail === ADMIN_EMAIL);
}

function updateSalonCreatorVisibility() {
  const canCreateSalon = isAdminUser();
  const box = $('adminCreateSalon');
  const form = $('createSalonForm') || $('salonForm');
  if (box) box.hidden = !canCreateSalon;
  if (form) form.hidden = !canCreateSalon;
}

async function request(path, options = {}) {
  const headers = {
    apikey: publicKey,
    Authorization: 'Bearer ' + (token || publicKey),
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  const response = await fetch(base + path, { ...options, headers });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; }
  catch { throw Error('Unexpected server response. Check the project URL.'); }
  if (!response.ok) {
    if (response.status === 401 && token) clearSession();
    throw Error(data?.message || data?.error_description || data?.msg ||
      ('Request failed: ' + response.status));
  }
  return data;
}

function clearSession() {
  token = ''; userId = ''; userEmail = ''; salonId = ''; activeRole = '';
  memberships = [];
  clearDogSelection();
  updateSalonCreatorVisibility();
  if ($('workspace')) $('workspace').hidden = true;
  if ($('auth')) $('auth').hidden = false;
  if ($('dogsList')) $('dogsList').replaceChildren();
  if ($('membersList')) $('membersList').replaceChildren();
  if ($('memberList')) $('memberList').replaceChildren();
  if ($('invitesList')) $('invitesList').replaceChildren();
  if ($('sentInvites')) $('sentInvites').replaceChildren();
  if ($('myInvites')) $('myInvites').replaceChildren();
  if ($('invitesForMeBox')) $('invitesForMeBox').hidden = true;
  if ($('teamPanel')) $('teamPanel').hidden = true;
  if ($('salonSelect')) $('salonSelect').replaceChildren(new Option('No salon yet', ''));
  if ($('dogForm')) $('dogForm').reset();
  if ($('createSalonForm')) $('createSalonForm').reset();
  if ($('salonForm')) $('salonForm').reset();
  if ($('inviteForm')) $('inviteForm').reset();
}

async function task(fn) {
  const buttons = [...document.querySelectorAll('button')];
  buttons.forEach(b => b.disabled = true);
  try { await fn(); }
  catch (e) { status(e.message || 'An error occurred.'); }
  finally {
    buttons.forEach(b => b.disabled = false);
    syncDogSelectionUI();
  }
}

on('connectForm', 'submit', e => {
  e.preventDefault();
  task(async () => {
    const u = new URL($('url').value.trim());
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.supabase.co') ||
      u.pathname !== '/' || u.search || u.hash || u.username || u.password) {
      throw Error('Use the HTTPS project URL ending .supabase.co, without a path.');
    }
    const k = $('key').value.trim();
    if (k.startsWith('sb_secret_')) {
      throw Error('STOP: use a publishable key, never a Supabase secret key.');
    }
    if (k.split('.').length === 3) {
      try {
        const encoded = k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const claims = JSON.parse(atob(encoded));
        if (claims.role === 'service_role') throw Error('SERVICE_ROLE');
      } catch (err) {
        if (err.message === 'SERVICE_ROLE') {
          throw Error('STOP: use an anon/publishable key, never service_role.');
        }
      }
    }
    base = u.origin;
    publicKey = k;
    await request('/auth/v1/settings');
    $('key').value = '';
    if ($('auth')) $('auth').hidden = false;
    if ($('config')) $('config').hidden = true;
    status('Connected. Sign in with your test user.');
  });
});

on('loginForm', 'submit', e => {
  e.preventDefault();
  task(async () => {
    const data = await request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({
        email: $('email').value.trim(),
        password: $('password').value
      })
    });
    token = data.access_token;
    userId = data.user.id;
    userEmail = (data.user.email || $('email').value.trim()).toLowerCase();
    $('password').value = '';
    updateSalonCreatorVisibility();
    if ($('auth')) $('auth').hidden = true;
    if ($('workspace')) $('workspace').hidden = false;
    try { await loadWorkspace(); }
    catch (err) { clearSession(); throw err; }
    status('Signed in as ' + userEmail + '.');
  });
});

async function loadWorkspace() {
  updateSalonCreatorVisibility();
  const rows = await request(
    '/rest/v1/salon_members?select=salon_id,role,salons(id,name)&user_id=eq.' +
    encodeURIComponent(userId)
  );
  memberships = (rows || []).filter(r => r.salons);
  const previousSalonId = salonId;
  if ($('salonSelect')) $('salonSelect').replaceChildren();

  if (!memberships.length) {
    if ($('salonSelect')) $('salonSelect').add(new Option('No salon yet', ''));
    salonId = '';
    activeRole = '';
    clearDogSelection();
    if ($('salonTitle')) $('salonTitle').textContent = 'No salon membership yet';
    if ($('roleBadge')) {
      $('roleBadge').textContent = isAdminUser()
        ? `Signed in as ${userEmail} — Create a test salon or accept a pending invite below.`
        : `Signed in as ${userEmail} — Accept a pending groomer invite below or contact admin.`;
    }
    if ($('salonContent')) $('salonContent').hidden = true;
    if ($('teamPanel')) $('teamPanel').hidden = true;
    if ($('dogsList')) $('dogsList').replaceChildren();
    await loadMyInvites();
    return;
  }

  memberships.forEach(m => {
    if ($('salonSelect')) $('salonSelect').add(new Option(`${m.salons.name} (${m.role})`, m.salon_id));
  });

  const chosen = memberships.find(m => m.salon_id === previousSalonId) || memberships[0];
  salonId = chosen.salon_id;
  activeRole = chosen.role;
  if ($('salonSelect')) $('salonSelect').value = salonId;
  if ($('salonTitle')) $('salonTitle').textContent = chosen.salons.name;
  if ($('roleBadge')) $('roleBadge').textContent = `Signed in as ${userEmail} — Role: ${activeRole}`;
  if ($('salonContent')) $('salonContent').hidden = false;
  if ($('teamPanel')) $('teamPanel').hidden = activeRole !== 'owner';

  await loadMyInvites();
  if (activeRole === 'owner') {
    await loadTeamAndInvites();
  }
  await loadDogs();
}

async function loadMyInvites() {
  const invites = await request(
    '/rest/v1/salon_invitations?select=id,salon_id,role,status,salons(name)&invited_email=eq.' +
    encodeURIComponent(userEmail) + '&status=eq.pending'
  );
  if ($('myInvites')) $('myInvites').replaceChildren();
  if ($('invitesForMeBox')) $('invitesForMeBox').hidden = !invites.length;
  invites.forEach(inv => {
    const li = document.createElement('li');
    li.textContent = `Invited as ${inv.role} to ${inv.salons?.name || inv.salon_id}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'small-btn';
    btn.textContent = 'Accept invite';
    btn.addEventListener('click', () => task(async () => {
      const accepted = await request('/rest/v1/rpc/accept_salon_invitation', {
        method: 'POST',
        body: JSON.stringify({ p_invitation_id: inv.id })
      });
      const row = Array.isArray(accepted) ? accepted[0] : accepted;
      salonId = row?.out_salon_id || inv.salon_id;
      await loadWorkspace();
      status('Invitation accepted.');
    }));
    li.append(btn);
    if ($('myInvites')) $('myInvites').append(li);
  });
}

async function loadTeamAndInvites() {
  const members = await request(
    '/rest/v1/salon_members?select=id,user_id,role,created_at&salon_id=eq.' +
    encodeURIComponent(salonId) + '&order=created_at.asc'
  );
  const memberTarget = $('membersList') || $('memberList');
  if (memberTarget) memberTarget.replaceChildren();
  members.forEach(m => {
    const li = document.createElement('li');
    const isSelf = m.user_id === userId;
    li.textContent = `User ${m.user_id} — ${m.role}${isSelf ? ' (you)' : ''}`;
    if (!isSelf && m.role === 'groomer') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'small-btn';
      btn.textContent = 'Remove groomer';
      btn.addEventListener('click', () => task(async () => {
        await request('/rest/v1/salon_members?id=eq.' + encodeURIComponent(m.id), {
          method: 'DELETE'
        });
        await loadTeamAndInvites();
        status('Groomer removed from salon.');
      }));
      li.append(btn);
    }
    if (memberTarget) memberTarget.append(li);
  });

  const sent = await request(
    '/rest/v1/salon_invitations?select=id,invited_email,role,status&salon_id=eq.' +
    encodeURIComponent(salonId) + '&order=created_at.desc'
  );
  const inviteTarget = $('invitesList') || $('sentInvites');
  if (inviteTarget) inviteTarget.replaceChildren();
  if (!sent.length) {
    const li = document.createElement('li');
    li.textContent = 'No invitations sent yet.';
    if (inviteTarget) inviteTarget.append(li);
  }
  sent.forEach(inv => {
    const li = document.createElement('li');
    li.textContent = `${inv.invited_email} — ${inv.role} (${inv.status})`;
    if (inv.status === 'pending') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'small-btn';
      btn.textContent = 'Revoke';
      btn.addEventListener('click', () => task(async () => {
        const rows = await request('/rest/v1/salon_invitations?id=eq.' + encodeURIComponent(inv.id), {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ status: 'revoked' })
        });
        const updated = Array.isArray(rows) ? rows : [];
        if (!updated.length || updated[0]?.status !== 'revoked') {
          status('Invitation cannot be revoked.');
          return;
        }
        await loadTeamAndInvites();
        status('Invitation revoked.');
      }));
      li.append(btn);
    }
    if (inviteTarget) inviteTarget.append(li);
  });
}

function renderDogNotes(notes) {
  const listEl = $('notesList');
  const placeholderEl = $('notesPlaceholder');
  if (!listEl) return;

  listEl.replaceChildren();
  const rows = Array.isArray(notes) ? notes : [];

  if (!rows.length) {
    if (placeholderEl) {
      placeholderEl.textContent = 'No grooming notes yet for this dog.';
      placeholderEl.hidden = false;
    }
    return;
  }

  if (placeholderEl) {
    placeholderEl.hidden = true;
  }

  rows.forEach(note => {
    const li = document.createElement('li');
    li.className = 'note-item';

    const meta = document.createElement('div');
    meta.className = 'note-meta';
    const authorText = getNoteAuthorLabel(note.author_id);
    const timeText = formatNoteTimestamp(note.created_at);
    meta.textContent = timeText ? `${authorText} · ${timeText}` : authorText;

    const body = document.createElement('p');
    body.className = 'note-body';
    body.textContent = String(note.body ?? '');

    li.append(meta, body);
    listEl.append(li);
  });
}

async function loadDogNotes(dogId) {
  if (!dogId) return;
  const targetDogId = String(dogId);
  const rows = await request(
    '/rest/v1/grooming_notes?select=id,dog_id,author_id,body,created_at&dog_id=eq.' +
    encodeURIComponent(targetDogId) + '&order=created_at.desc'
  );
  if (selectedDogId !== targetDogId) return;
  renderDogNotes(rows);
}

function renderDogsList(dogs) {
  const list = $('dogsList');
  if (!list) return;
  const safeDogs = Array.isArray(dogs) ? dogs : [];

  if (selectedDogId && !safeDogs.some(d => String(d.id) === selectedDogId)) {
    selectedDogId = null;
    selectedDogName = '';
  }

  list.replaceChildren();
  if (!safeDogs.length) {
    const li = document.createElement('li');
    li.textContent = 'No dogs added yet.';
    list.append(li);
    syncDogSelectionUI();
    return;
  }

  safeDogs.forEach(d => {
    const li = document.createElement('li');
    li.className = 'dog-list-row';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dog-item';
    btn.dataset.dogId = String(d.id);
    btn.textContent = String(d.name ?? '');
    btn.addEventListener('click', () => {
      setSelectedDog(d);
      if (selectedDogId) {
        task(() => loadDogNotes(selectedDogId));
      }
    });
    li.append(btn);
    list.append(li);
  });

  syncDogSelectionUI();
}

async function loadDogs() {
  const dogs = await request(
    '/rest/v1/dogs?select=id,name&salon_id=eq.' +
    encodeURIComponent(salonId) + '&order=created_at.asc'
  );
  renderDogsList(dogs);
}

on('salonSelect', 'change', () => task(async () => {
  clearDogSelection();
  salonId = $('salonSelect').value;
  const chosen = memberships.find(m => m.salon_id === salonId);
  activeRole = chosen ? chosen.role : '';
  if ($('salonTitle')) $('salonTitle').textContent = chosen ? chosen.salons.name : 'No salon yet';
  if ($('roleBadge')) $('roleBadge').textContent = chosen
    ? `Signed in as ${userEmail} — Role: ${activeRole}`
    : `Signed in as ${userEmail}`;
  if ($('salonContent')) $('salonContent').hidden = !chosen;
  if ($('teamPanel')) $('teamPanel').hidden = activeRole !== 'owner';
  if (chosen) {
    if (activeRole === 'owner') await loadTeamAndInvites();
    await loadDogs();
  } else if ($('dogsList')) {
    $('dogsList').replaceChildren();
  }
}));

function handleCreateSalonSubmit(e) {
  e.preventDefault();
  task(async () => {
    const name = $('salonName').value.trim();
    if (!name) return;
    if (!isAdminUser()) {
      throw Error('Only the designated admin account can create a salon.');
    }
    const created = await request('/rest/v1/rpc/create_salon_for_owner', {
      method: 'POST',
      body: JSON.stringify({ p_name: name })
    });
    const row = Array.isArray(created) ? created[0] : created;
    salonId = row?.id || row?.salon_id || salonId;
    if ($('createSalonForm')) $('createSalonForm').reset();
    if ($('salonForm')) $('salonForm').reset();
    await loadWorkspace();
    status('Salon created.');
  });
}

on('createSalonForm', 'submit', handleCreateSalonSubmit);
on('salonForm', 'submit', handleCreateSalonSubmit);

on('inviteForm', 'submit', e => {
  e.preventDefault();
  task(async () => {
    const email = $('inviteEmail').value.trim().toLowerCase();
    const role = $('inviteRole')?.value || 'groomer';
    if (!email || !salonId) return;
    await request('/rest/v1/salon_invitations', {
      method: 'POST',
      body: JSON.stringify({
        salon_id: salonId,
        invited_email: email,
        role
      })
    });
    $('inviteForm').reset();
    await loadTeamAndInvites();
    status('Invitation sent.');
  });
});

on('dogForm', 'submit', e => {
  e.preventDefault();
  task(async () => {
    const name = $('dogName').value.trim();
    if (!name || !salonId) return;
    await request('/rest/v1/dogs', {
      method: 'POST',
      body: JSON.stringify({
        salon_id: salonId,
        name
      })
    });
    $('dogForm').reset();
    await loadDogs();
    status('Dog added.');
  });
});

on('addNoteForm', 'submit', e => {
  e.preventDefault();
  task(async () => {
    if (!selectedDogId) {
      throw Error('Select a dog before adding a note.');
    }
    const body = ($('noteBody')?.value || '').trim();
    if (!body) {
      throw Error('Please enter a grooming note.');
    }
    const targetDogId = selectedDogId;
    await request('/rest/v1/grooming_notes', {
      method: 'POST',
      body: JSON.stringify({
        dog_id: targetDogId,
        body
      })
    });
    if ($('addNoteForm')) $('addNoteForm').reset();
    if (selectedDogId === targetDogId) {
      await loadDogNotes(targetDogId);
    }
    status('Grooming note added.');
  });
});

function handleLogout() {
  task(async () => {
    clearSession();
    status('Signed out.');
  });
}

on('logout', 'click', handleLogout);
on('logoutBtn', 'click', handleLogout);

updateSalonCreatorVisibility();