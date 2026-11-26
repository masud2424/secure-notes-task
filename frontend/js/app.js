
(() => {
  'use strict';

  // Render Backend API URL
  const API_BASE_URL = 'https://secure-notes-task.onrender.com';

  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  const initials = (name) => String(name || 'U').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const splitList = (value) => String(value || '').split(',').map((v) => v.trim()).filter(Boolean);
  const dateLabel = (value) => value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
  const relativeDate = (value) => {
    if (!value) return 'Recently';
    const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    return dateLabel(value);
  };

  let token = localStorage.getItem('token');
  let me = null;

  const state = {
    page: 'overview',
    notePage: 1, postPage: 1, userPage: 1, groupPage: 1,
    notes: [], posts: [], users: [], groups: [],
    notePagination: null, postPagination: null, userPagination: null, groupPagination: null,
    authMode: 'login',
  };

  function toast(message, type = 'success') {
    const node = document.createElement('div');
    node.className = `toast ${type === 'error' ? 'error' : ''}`;
    node.textContent = message;
    $('toast-region').appendChild(node);
    window.setTimeout(() => node.remove(), 3400);
  }

  // All API requests now go to the Render backend.
  async function api(path, method = 'GET', body) {
    const response = await fetch(`${API_BASE_URL}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (response.status === 204) return null;

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message = data.error || `Request failed (${response.status})`;
      if (response.status === 401 && token) signOut();
      throw new Error(message);
    }

    return data;
  }

  function showAuth(mode = 'login') {
    state.authMode = mode;
    $('auth-screen').hidden = false;
    $('workspace').hidden = true;
    $('auth-error').textContent = '';

    const registering = mode === 'register';

    $('auth-eyebrow').textContent = registering ? 'GET STARTED' : 'WELCOME BACK';
    $('auth-title').textContent = registering ? 'Create your account' : 'Sign in to your workspace';
    $('auth-subtitle').textContent = registering
      ? 'Set up your account and start organizing your ideas.'
      : 'Enter your details to access your notes and updates.';
    $('auth-name-wrap').hidden = !registering;
    $('auth-interests-wrap').hidden = !registering;
    $('auth-submit').innerHTML = registering ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
    $('auth-switch-copy').textContent = registering ? 'Already have an account?' : 'New to Secure Notes?';
    $('auth-switch').textContent = registering ? 'Sign in' : 'Create an account';
    $('auth-password').autocomplete = registering ? 'new-password' : 'current-password';
  }

  $('auth-switch').addEventListener('click', () => showAuth(state.authMode === 'login' ? 'register' : 'login'));

  $('auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('auth-error').textContent = '';

    const registering = state.authMode === 'register';

    const payload = {
      email: $('auth-email').value.trim(),
      password: $('auth-password').value,
    };

    if (registering) {
      payload.name = $('auth-name').value.trim();
      payload.interests = splitList($('auth-interests').value);
    }

    const button = $('auth-submit');
    button.disabled = true;
    button.textContent = registering ? 'Creating account…' : 'Signing in…';

    try {
      const result = await api(`/auth/${registering ? 'register' : 'login'}`, 'POST', payload);

      token = result.token;
      localStorage.setItem('token', token);

      await boot();
      toast(registering ? 'Your account is ready.' : 'Welcome back.');
    } catch (error) {
      $('auth-error').textContent = error.message;
    } finally {
      button.disabled = false;
      button.innerHTML = registering ? 'Create account <span>→</span>' : 'Sign in <span>→</span>';
    }
  });

  function signOut(reloadAuth = true) {
    localStorage.removeItem('token');
    token = null;
    me = null;
    if (reloadAuth) showAuth('login');
  }

  function setAvatar(id, name) {
    $(id).textContent = initials(name);
  }

  function updateIdentity() {
    const name = me.name || me.email;

    $('sidebar-name').textContent = name;
    $('sidebar-role').textContent = me.role === 'admin' ? 'Administrator' : 'Member';
    $('top-user-name').textContent = name.split(' ')[0];
    $('overview-name').textContent = name;
    $('overview-email').textContent = me.email;
    $('overview-role').textContent = me.role === 'admin' ? 'Administrator' : 'Member';
    $('overview-interests').textContent = me.interests?.length ? me.interests.join(', ') : 'Not added yet';
    $('settings-name').textContent = name;
    $('settings-email').textContent = me.email;
    $('settings-role').textContent = me.role === 'admin' ? 'Administrator' : 'Member';
    $('settings-created').textContent = dateLabel(me.createdAt);
    $('profile-name').value = me.name || '';
    $('profile-interests').value = (me.interests || []).join(', ');
    $('profile-password').value = '';

    ['sidebar-avatar', 'top-avatar', 'overview-avatar', 'settings-avatar', 'compose-avatar'].forEach((id) => setAvatar(id, name));

    $('stat-role').textContent = me.role === 'admin' ? 'Admin' : 'Member';
    $('stat-users-card').hidden = me.role !== 'admin';
    $('admin-nav-label').hidden = me.role !== 'admin';

    document.querySelectorAll('.admin-nav').forEach((el) => {
      el.hidden = me.role !== 'admin';
    });
  }

  function navigate(page) {
    if (['users', 'interests'].includes(page) && me?.role !== 'admin') {
      page = 'overview';
    }

    state.page = page;

    document.querySelectorAll('.page-view').forEach((view) => {
      view.classList.toggle('active', view.id === `page-${page}`);
    });

    document.querySelectorAll('.nav-link').forEach((link) => {
      link.classList.toggle('active', link.dataset.page === page);
    });

    const labels = {
      overview: 'Overview',
      notes: 'My notes',
      posts: 'Community posts',
      users: 'User management',
      interests: 'Interest insights',
      profile: 'My profile',
    };

    $('page-crumb').textContent = labels[page] || 'Overview';
    $('sidebar').classList.remove('open');

    if (page === 'notes') loadNotes(1);
    if (page === 'posts') loadPosts(1);
    if (page === 'users') loadUsers(state.userPage);
    if (page === 'interests') loadGroups(state.groupPage);
  }

  document.addEventListener('click', (event) => {
    const pageLink = event.target.closest('[data-page]');

    if (pageLink) {
      event.preventDefault();
      navigate(pageLink.dataset.page);
    }
  });

  $('mobile-menu').addEventListener('click', () => $('sidebar').classList.toggle('open'));
  $('profile-shortcut').addEventListener('click', () => navigate('profile'));
  $('profile-top').addEventListener('click', () => navigate('profile'));
  $('top-user').addEventListener('click', () => navigate('profile'));
  $('edit-profile-shortcut').addEventListener('click', () => navigate('profile'));
  $('edit-profile-button').addEventListener('click', () => navigate('profile'));
  $('logout-button').addEventListener('click', () => {
    signOut();
    toast('You have signed out.');
  });
  $('quick-add-note').addEventListener('click', () => openNote());
  $('notes-new-button').addEventListener('click', () => openNote());

  function renderPager(containerId, pagination, callbackName) {
    const el = $(containerId);

    if (!pagination || pagination.totalPages <= 1) {
      el.innerHTML = '';
      return;
    }

    const { page, totalPages, total } = pagination;

    el.innerHTML = `
      <button data-pager="${callbackName}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>← Previous</button>
      <span>Page ${page} of ${totalPages} · ${total} total</span>
      <button data-pager="${callbackName}" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Next →</button>
    `;
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-pager]');
    if (!button || button.disabled) return;

    const page = Number(button.dataset.page);
    const action = button.dataset.pager;

    if (action === 'notes') loadNotes(page);
    if (action === 'posts') loadPosts(page);
    if (action === 'users') loadUsers(page);
    if (action === 'groups') loadGroups(page);
  });

  async function loadOverview() {
    try {
      const [notes, posts] = await Promise.all([
        api('/notes?page=1&limit=5'),
        api('/posts?page=1&limit=4'),
      ]);

      state.notes = notes.data;
      state.notePagination = notes.pagination;
      state.posts = posts.data;
      state.postPagination = posts.pagination;

      $('stat-notes').textContent = notes.pagination.total;
      $('stat-posts').textContent = posts.pagination.total;
      $('nav-notes-count').textContent = notes.pagination.total;

      renderRecentNotes(notes.data);
      renderPostPreviews(posts.data);

      if (me.role === 'admin') {
        const users = await api('/users?page=1&limit=1');
        $('stat-users').textContent = users.pagination.total;
      }
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderRecentNotes(notes) {
    $('recent-notes').innerHTML = notes.length
      ? notes.slice(0, 4).map((note) => `
        <div class="recent-item">
          <span class="note-symbol">▤</span>
          <div class="recent-item-copy">
            <strong>${esc(note.title)}</strong>
            <small>${esc((note.content || '').slice(0, 74) || 'No additional details')}</small>
          </div>
          <span>${relativeDate(note.updatedAt || note.createdAt)}</span>
        </div>
      `).join('')
      : '<div class="empty-state compact">No notes yet. Create your first note to get started.</div>';
  }

  function renderPostPreviews(posts) {
    $('recent-posts').innerHTML = posts.length
      ? posts.slice(0, 2).map((post) => `
        <article class="post-preview">
          <h3>${esc(post.title)}</h3>
          <p>${esc(post.content || 'A new community post.')}</p>
          <small>By ${esc(post.author?.name || 'Member')} · ${relativeDate(post.createdAt)}</small>
        </article>
      `).join('')
      : '<div class="empty-state compact">No community posts yet.</div>';
  }

  async function loadNotes(page = state.notePage) {
    state.notePage = page;

    try {
      const result = await api(`/notes?page=${page}&limit=9`);

      state.notes = result.data;
      state.notePagination = result.pagination;

      $('nav-notes-count').textContent = result.pagination.total;
      $('notes-meta').textContent = `${result.pagination.total} notes`;

      renderNotes();
      renderPager('notes-pagination', result.pagination, 'notes');
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderNotes() {
    const search = $('notes-search').value.trim().toLowerCase();

    const items = state.notes.filter((note) =>
      `${note.title} ${note.content}`.toLowerCase().includes(search)
    );

    $('notes-list').innerHTML = items.length
      ? items.map((note) => {
          const own = String(note.owner?._id || note.owner) === String(me._id);

          return `
            <article class="note-card">
              <div class="note-card-top">
                <span class="note-symbol">▤</span>
                ${own ? `
                  <div class="card-actions">
                    <button class="mini-action" data-edit-note="${note._id}">Edit</button>
                    <button class="mini-action" data-delete-note="${note._id}">Delete</button>
                  </div>
                ` : ''}
              </div>
              <h3>${esc(note.title)}</h3>
              <p>${esc(note.content || 'No additional details.')}</p>
              <div class="note-card-footer">
                <span>${me.role === 'admin' && note.owner?.name ? `By ${esc(note.owner.name)}` : 'Personal note'}</span>
                <span>${relativeDate(note.updatedAt || note.createdAt)}</span>
              </div>
            </article>
          `;
        }).join('')
      : '<div class="empty-state" style="grid-column:1/-1">No notes match your search.</div>';
  }

  $('notes-search').addEventListener('input', renderNotes);

  const noteDialog = $('note-dialog');

  function openNote(note = null) {
    $('note-id').value = note?._id || '';
    $('note-title').value = note?.title || '';
    $('note-content').value = note?.content || '';
    $('note-dialog-title').textContent = note ? 'Edit note' : 'Create a note';
    noteDialog.showModal();
  }

  function closeNote() {
    noteDialog.close();
  }

  $('note-dialog-close').addEventListener('click', closeNote);
  $('note-cancel').addEventListener('click', closeNote);

  $('notes-list').addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit-note]');
    const del = event.target.closest('[data-delete-note]');

    if (edit) {
      try {
        openNote(await api(`/notes/${edit.dataset.editNote}`));
      } catch (error) {
        toast(error.message, 'error');
      }
    }

    if (del && window.confirm('Delete this note? This cannot be undone.')) {
      try {
        await api(`/notes/${del.dataset.deleteNote}`, 'DELETE');
        toast('Note deleted.');
        await Promise.all([loadNotes(state.notePage), loadOverview()]);
      } catch (error) {
        toast(error.message, 'error');
      }
    }
  });

  $('note-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const id = $('note-id').value;
    const payload = {
      title: $('note-title').value.trim(),
      content: $('note-content').value,
    };

    try {
      await api(id ? `/notes/${id}` : '/notes', id ? 'PATCH' : 'POST', payload);
      closeNote();
      toast(id ? 'Note updated.' : 'Note created.');
      await Promise.all([loadNotes(id ? state.notePage : 1), loadOverview()]);
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  async function loadPosts(page = state.postPage) {
    state.postPage = page;

    try {
      const memberId = $('post-user-id').value.trim();

      const endpoint = memberId
        ? `/posts/user/${encodeURIComponent(memberId)}?page=${page}&limit=8`
        : `/posts?page=${page}&limit=8`;

      const result = await api(endpoint);

      state.posts = result.data;
      state.postPagination = result.pagination;

      renderPosts();
      renderPager('posts-pagination', result.pagination, 'posts');
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderPosts() {
    const search = $('posts-search').value.trim().toLowerCase();

    const posts = state.posts.filter((post) =>
      `${post.title} ${post.content} ${post.author?.name || ''}`.toLowerCase().includes(search)
    );

    $('posts-list').innerHTML = posts.length
      ? posts.map((post) => {
          const own = String(post.author?._id || post.author) === String(me._id);

          return `
            <article class="feed-card">
              <div class="feed-author">
                <span class="avatar">${esc(initials(post.author?.name || 'Member'))}</span>
                <div class="feed-author-copy">
                  <strong>${esc(post.author?.name || 'Community member')}</strong>
                  <small>${relativeDate(post.createdAt)}</small>
                </div>
              </div>
              <h3>${esc(post.title)}</h3>
              <p>${esc(post.content || '')}</p>
              ${own ? `
                <div class="feed-actions">
                  <button class="mini-action" data-delete-post="${post._id}">Delete post</button>
                </div>
              ` : ''}
            </article>
          `;
        }).join('')
      : '<div class="empty-state">No posts found. Be the first to share an idea.</div>';
  }

  $('posts-search').addEventListener('input', renderPosts);
  $('post-user-filter').addEventListener('click', () => loadPosts(1));
  $('post-user-id').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') loadPosts(1);
  });
  $('post-user-clear').addEventListener('click', () => {
    $('post-user-id').value = '';
    loadPosts(1);
  });

  $('post-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const title = $('post-title').value.trim();
    const content = $('post-content').value.trim();

    if (!title) return;

    try {
      await api('/posts', 'POST', { title, content });
      $('post-form').reset();
      toast('Your post has been published.');
      await Promise.all([loadPosts(1), loadOverview()]);
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  $('posts-list').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-delete-post]');

    if (!button || !window.confirm('Delete this post?')) return;

    try {
      await api(`/posts/${button.dataset.deletePost}`, 'DELETE');
      toast('Post deleted.');
      await Promise.all([loadPosts(state.postPage), loadOverview()]);
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  $('profile-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      name: $('profile-name').value.trim(),
      interests: splitList($('profile-interests').value),
    };

    if ($('profile-password').value) {
      payload.password = $('profile-password').value;
    }

    try {
      me = await api('/auth/me', 'PATCH', payload);
      updateIdentity();
      toast('Profile updated successfully.');
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  async function loadUsers(page = state.userPage) {
    if (me?.role !== 'admin') return;

    state.userPage = page;

    try {
      const result = await api(`/users?page=${page}&limit=10`);

      state.users = result.data;
      state.userPagination = result.pagination;

      $('users-meta').textContent = `${result.pagination.total} registered members`;

      renderUsers();
      renderPager('users-pagination', result.pagination, 'users');
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderUsers() {
    const search = $('users-search').value.trim().toLowerCase();

    const users = state.users.filter((user) =>
      `${user.name} ${user.email} ${user.role} ${(user.interests || []).join(' ')}`
        .toLowerCase().includes(search)
    );

    $('users-table').innerHTML = users.length
      ? users.map((user) => `
          <tr>
            <td>
              <div class="member-cell">
                <span class="avatar">${esc(initials(user.name))}</span>
                <div>
                  <strong>${esc(user.name)}</strong>
                  <small>${esc(user.email)}</small>
                </div>
              </div>
            </td>
            <td><span class="role-pill ${user.role}">${user.role === 'admin' ? 'Administrator' : 'User'}</span></td>
            <td>${esc((user.interests || []).join(', ') || '—')}</td>
            <td>${dateLabel(user.createdAt)}</td>
            <td class="align-right">
              <button class="mini-action" data-edit-user="${user._id}">Edit</button>
              ${String(user._id) !== String(me._id)
                ? `<button class="mini-action" data-delete-user="${user._id}">Delete</button>`
                : '<span class="field-hint">You</span>'}
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="5"><div class="empty-state">No members match your search.</div></td></tr>';
  }

  $('users-search').addEventListener('input', renderUsers);

  $('add-user-toggle').addEventListener('click', () => {
    $('user-create-panel').hidden = false;
    $('new-user-name').focus();
  });

  function closeUserForm() {
    $('user-create-panel').hidden = true;
    $('user-form').reset();
  }

  $('close-user-form').addEventListener('click', closeUserForm);
  $('cancel-user-form').addEventListener('click', closeUserForm);

  $('user-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      name: $('new-user-name').value.trim(),
      email: $('new-user-email').value.trim(),
      password: $('new-user-password').value,
      role: $('new-user-role').value,
      interests: splitList($('new-user-interests').value),
    };

    try {
      await api('/users', 'POST', payload);
      closeUserForm();
      toast('Member account created.');
      await loadUsers(1);
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  const userDialog = $('user-dialog');

  function openUserDialog(user) {
    $('edit-user-id').value = user._id;
    $('edit-user-name').value = user.name;
    $('edit-user-email').value = user.email;
    $('edit-user-role').value = user.role;
    $('edit-user-interests').value = (user.interests || []).join(', ');
    $('edit-user-password').value = '';
    userDialog.showModal();
  }

  function closeUserDialog() {
    userDialog.close();
  }

  $('user-dialog-close').addEventListener('click', closeUserDialog);
  $('edit-user-cancel').addEventListener('click', closeUserDialog);

  $('users-table').addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit-user]');
    const del = event.target.closest('[data-delete-user]');

    if (edit) {
      try {
        openUserDialog(await api(`/users/${edit.dataset.editUser}`));
      } catch (error) {
        toast(error.message, 'error');
      }
    }

    if (del && window.confirm('Delete this member and all of their notes and posts?')) {
      try {
        await api(`/users/${del.dataset.deleteUser}`, 'DELETE');
        toast('Member and their content deleted.');
        await Promise.all([loadUsers(state.userPage), loadOverview()]);
      } catch (error) {
        toast(error.message, 'error');
      }
    }
  });

  $('edit-user-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      name: $('edit-user-name').value.trim(),
      email: $('edit-user-email').value.trim(),
      role: $('edit-user-role').value,
      interests: splitList($('edit-user-interests').value),
    };

    if ($('edit-user-password').value) {
      payload.password = $('edit-user-password').value;
    }

    try {
      await api(`/users/${$('edit-user-id').value}`, 'PATCH', payload);
      closeUserDialog();
      toast('Member updated.');
      await loadUsers(state.userPage);
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  async function loadGroups(page = state.groupPage) {
    if (me?.role !== 'admin') return;

    state.groupPage = page;

    const interest = $('interest-filter').value.trim();

    try {
      const result = await api(
        `/users/by-interests?page=${page}&limit=12${interest ? `&interest=${encodeURIComponent(interest)}` : ''}`
      );

      state.groups = result.data;
      state.groupPagination = result.pagination;

      $('interest-groups').innerHTML = result.data.length
        ? result.data.map((group) => `
            <article class="interest-card">
              <div class="interest-card-top">
                <h3>${esc(group.interest)}</h3>
                <span class="interest-count">${group.count} ${group.count === 1 ? 'member' : 'members'}</span>
              </div>
              <p>${group.users.map((user) => esc(user.name)).join(' · ')}</p>
            </article>
          `).join('')
        : '<div class="empty-state" style="grid-column:1/-1">No interest groups found.</div>';

      renderPager('groups-pagination', result.pagination, 'groups');
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  let groupSearchTimer;

  $('interest-filter').addEventListener('input', () => {
    window.clearTimeout(groupSearchTimer);
    groupSearchTimer = window.setTimeout(() => loadGroups(1), 300);
  });

  async function boot() {
    if (!token) {
      showAuth('login');
      return;
    }

    try {
      me = await api('/auth/me');

      $('auth-screen').hidden = true;
      $('workspace').hidden = false;

      $('auth-year').textContent = new Date().getFullYear();
      $('today-label').textContent = new Date().toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });

      updateIdentity();

      const firstName = (me.name || 'there').split(' ')[0];

      $('welcome-title').textContent = `Good to see you, ${firstName}.`;
      $('welcome-eyebrow').textContent = me.role === 'admin' ? 'ADMIN WORKSPACE' : 'YOUR PERSONAL SPACE';

      await loadOverview();
      navigate('overview');
    } catch (error) {
      signOut();
      showAuth('login');
    }
  }

  $('auth-year').textContent = new Date().getFullYear();

  boot();
})();
