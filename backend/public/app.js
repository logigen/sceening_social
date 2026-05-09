var ALLOWED_TYPES = ['video/mp4', 'video/quicktime', 'video/x-msvideo'];
var ALLOWED_EXT = ['.mp4', '.mov', '.avi'];
var MAX_BYTES = 500 * 1024 * 1024;

var state = {
  browseSort: 'date',
  browseView: 'grid',
  watchVideo: null,
  editingVideoId: null,
  deletingCommentId: null,
  telegramLoginRequestId: null,
  telegramLoginPollTimer: null,
  uploadInProgress: false,
};

document.addEventListener('DOMContentLoaded', async function () {
  ensureTelegramAuthUi();
  await Auth.verify();
  updateNavAuth();
  updateStatusBar();
  updateUploadAccess();

  var page = getPageName();

  if (page === 'index.html' || page === '' || page === '/') await renderHomeGrid();
  if (page === 'browse.html') await renderBrowse();
  if (page === 'watch.html') await initWatchPage();
  if (page === 'profile.html') await initProfilePage();
  if (page === 'search.html') await initSearchPage();
  if (page === 'admin.html') await initAdminPage();
});

function getPageName() {
  return location.pathname.split('/').pop() || 'index.html';
}

function updateNavAuth() {
  var area = document.getElementById('nav-auth-area');
  if (!area) return;

  var user = Auth.getCurrentUser();
  if (user) {
    area.innerHTML =
      '<a href="profile.html" class="nav-username">' + escHtml(user.name) + '</a>' +
      '<button class="btn-outline" onclick="doLogout()">Выйти</button>';
  } else {
    area.innerHTML =
      '<button class="btn-outline" onclick="openModal(\'login\')">Войти</button>' +
      '<button class="btn-green" onclick="openModal(\'register\')">Регистрация</button>';
  }
}

function updateStatusBar() {
  var txt = document.getElementById('status-text');
  var btn = document.getElementById('status-btn');
  if (!txt) return;

  if (Auth.isLoggedIn()) {
    txt.textContent = 'Вы вошли как ' + Auth.getCurrentUser().name;
    if (btn) {
      btn.textContent = 'Выйти';
      btn.className = 'btn-outline';
      btn.onclick = doLogout;
    }
  } else {
    txt.textContent = 'Вы не вошли в аккаунт.';
    if (btn) {
      btn.textContent = 'Войти';
      btn.className = 'btn-green';
      btn.onclick = function () {
        openModal('login');
      };
    }
  }
}

function updateUploadAccess() {
  var locked = document.getElementById('upload-locked');
  var form = document.getElementById('upload-form');
  if (!locked || !form) return;

  if (Auth.isLoggedIn()) {
    locked.style.display = 'none';
    form.style.display = '';
  } else {
    locked.style.display = '';
    form.style.display = 'none';
  }
}

function navSearch(e) {
  if (e && e.key && e.key !== 'Enter') return;
  var input = document.getElementById('nav-search-input');
  var q = input ? input.value.trim() : '';
  if (!q) return;
  location.href = 'search.html?q=' + encodeURIComponent(q);
}

async function doLogin() {
  var email = valueOf('login-email');
  var password = valueOf('login-pass');
  var err = document.getElementById('login-error');
  if (err) err.textContent = '';

  var res = await Auth.login(email.trim(), password);
  if (!res.ok) {
    if (err) err.textContent = res.msg || 'Ошибка входа';
    return;
  }

  closeModal('login');
  updateNavAuth();
  updateStatusBar();
  updateUploadAccess();
  showToast('Вы вошли в аккаунт');
  await rerenderCurrentPage();
}

async function openTelegramLogin() {
  closeModal('login');
  openModal('telegram-login');
  await startTelegramLoginFlow();
}

async function openTelegramRegister() {
  closeModal('register');
  openModal('telegram-login');
  await startTelegramLoginFlow('register');
}

async function doRegister() {
  var name = valueOf('reg-name');
  var email = valueOf('reg-email');
  var password = valueOf('reg-pass');
  var err = document.getElementById('reg-error');
  if (err) err.textContent = '';

  var res = await Auth.register(name.trim(), email.trim(), password);
  if (!res.ok) {
    if (err) err.textContent = res.msg || 'Ошибка регистрации';
    return;
  }

  closeModal('register');
  updateNavAuth();
  updateStatusBar();
  updateUploadAccess();
  showToast('Аккаунт создан');
  await rerenderCurrentPage();
}

async function doLogout() {
  await Auth.logout();
  updateNavAuth();
  updateStatusBar();
  updateUploadAccess();
  showToast('Вы вышли из аккаунта');

  if (getPageName() === 'profile.html') {
    location.href = 'index.html';
    return;
  }

  await rerenderCurrentPage();
}

async function rerenderCurrentPage() {
  var page = getPageName();
  if (page === 'index.html' || page === '' || page === '/') return renderHomeGrid();
  if (page === 'browse.html') return renderBrowse();
  if (page === 'watch.html') return initWatchPage();
  if (page === 'profile.html') return initProfilePage();
  if (page === 'search.html') return initSearchPage();
  if (page === 'admin.html') return initAdminPage();
}

function openModal(name) {
  var el = document.getElementById('modal-' + name);
  if (el) el.classList.add('open');
}

function closeModal(name) {
  if (name === 'telegram-login') {
    stopTelegramLoginPolling();
  }
  var el = document.getElementById('modal-' + name);
  if (el) el.classList.remove('open');
}

function ensureTelegramAuthUi() {
  var loginModal = document.getElementById('modal-login');
  if (loginModal && !document.getElementById('login-telegram-entry')) {
    var actions = loginModal.querySelector('.modal-actions');
    if (actions) {
      actions.insertAdjacentHTML(
        'beforebegin',
        '<div class="telegram-login-entry" id="login-telegram-entry">' +
          '<button class="btn-outline telegram-login-btn" onclick="openTelegramLogin()">Войти через Telegram</button>' +
        '</div>'
      );
    }
  }

  var registerModal = document.getElementById('modal-register');
  if (registerModal && !document.getElementById('register-telegram-entry')) {
    var registerActions = registerModal.querySelector('.modal-actions');
    if (registerActions) {
      registerActions.insertAdjacentHTML(
        'beforebegin',
        '<div class="telegram-login-entry" id="register-telegram-entry">' +
          '<button class="btn-outline telegram-login-btn" onclick="openTelegramRegister()">Регистрация через Telegram</button>' +
          '<div class="telegram-register-note">Если аккаунта ещё нет, он создастся автоматически после подтверждения в боте.</div>' +
        '</div>'
      );
    }
  }

  if (!document.getElementById('modal-telegram-login')) {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div class="modal-overlay" id="modal-telegram-login">' +
        '<div class="modal-box telegram-modal-box">' +
          '<div class="modal-title">— Telegram вход —</div>' +
          '<div class="telegram-login-body">' +
            '<div class="telegram-login-text" id="telegram-login-text">Подготавливаем код входа...</div>' +
            '<div class="telegram-login-code" id="telegram-login-code">...</div>' +
            '<a class="btn-green telegram-login-link" id="telegram-login-link" href="#" target="_blank" rel="noopener" style="display:none;">Открыть бота</a>' +
            '<div class="telegram-login-help" id="telegram-login-help"></div>' +
          '</div>' +
          '<div class="modal-error" id="telegram-login-error"></div>' +
          '<div class="modal-actions">' +
            '<button class="btn-outline" onclick="closeModal(\'telegram-login\')">Закрыть</button>' +
            '<button class="btn-green" onclick="startTelegramLoginFlow()">Обновить код</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }
}

function stopTelegramLoginPolling() {
  if (state.telegramLoginPollTimer) {
    clearInterval(state.telegramLoginPollTimer);
    state.telegramLoginPollTimer = null;
  }
  state.telegramLoginRequestId = null;
}

function setTelegramLoginView(data) {
  textContent('telegram-login-text', data.text || '');
  textContent('telegram-login-code', data.code || '...');
  textContent('telegram-login-help', data.help || '');
  textContent('telegram-login-error', data.error || '');

  var link = document.getElementById('telegram-login-link');
  if (link) {
    if (data.link) {
      link.href = data.link;
      link.style.display = '';
    } else {
      link.style.display = 'none';
    }
  }
}

async function startTelegramLoginFlow() {
  var mode = arguments[0] || 'login';
  stopTelegramLoginPolling();
  setTelegramLoginView({
    text: 'Подготавливаем код входа...',
    code: '...',
    help: '',
    error: ''
  });

  var res = await Auth.startTelegramLogin();
  if (!res.ok) {
    setTelegramLoginView({
      text: 'Не удалось начать вход через Telegram',
      code: 'ERR',
      help: 'Проверьте настройки бота и повторите попытку.',
      error: res.msg || 'Ошибка сервера'
    });
    return;
  }

  state.telegramLoginRequestId = res.requestId;
  setTelegramLoginView({
    text: mode === 'register'
      ? 'Откройте Telegram-бота и подтвердите регистрацию. Если аккаунта ещё нет, мы создадим его автоматически.'
      : 'Откройте Telegram-бота и отправьте ему команду `/start` с этим кодом.',
    code: res.code,
    link: res.botLink || null,
    help: res.botLink
      ? 'Можно просто нажать кнопку "Открыть бота" и подтвердить вход.'
      : ('Или вручную откройте @' + (res.botUsername || 'your_bot') + ' и отправьте: /start login_' + res.code),
    error: ''
  });

  state.telegramLoginPollTimer = setInterval(function () {
    pollTelegramLoginFlow();
  }, 3000);
}

async function pollTelegramLoginFlow() {
  if (!state.telegramLoginRequestId) return;

  var res = await Auth.checkTelegramLogin(state.telegramLoginRequestId);
  if (!res.ok) {
    stopTelegramLoginPolling();
    setTelegramLoginView({
      text: 'Не удалось проверить вход',
      code: 'ERR',
      help: 'Попробуйте создать новый код.',
      error: res.msg || 'Ошибка сервера'
    });
    return;
  }

  if (res.authStatus === 'pending') {
    return;
  }

  if (res.authStatus === 'expired') {
    stopTelegramLoginPolling();
    setTelegramLoginView({
      text: 'Код входа истёк.',
      code: 'EXPIRED',
      help: 'Нажмите "Обновить код", чтобы получить новый.',
      error: ''
    });
    return;
  }

  if (res.authStatus === 'completed' && res.token && res.user) {
    API.setToken(res.token);
    localStorage.setItem('scr_user', JSON.stringify(res.user));
    stopTelegramLoginPolling();
    closeModal('telegram-login');
    updateNavAuth();
    updateStatusBar();
    updateUploadAccess();
    showToast('Вход через Telegram выполнен');
    await rerenderCurrentPage();
  }
}

var toastTimer = null;
function showToast(text, type) {
  var toast = document.getElementById('toast');
  if (!toast) return;

  toast.textContent = text;
  toast.className = 'toast show' + (type === 'error' ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toast.className = 'toast';
  }, 2200);
}

function valueOf(id) {
  var el = document.getElementById(id);
  return el ? el.value || '' : '';
}

function setUploadBusy(isBusy, label) {
  state.uploadInProgress = !!isBusy;

  var btn = document.getElementById('upload-btn');
  if (btn) {
    btn.disabled = !!isBusy;
    btn.textContent = isBusy ? (label || 'Загрузка...') : '▲ Загрузить';
  }

  var fileInput = document.getElementById('vid-file');
  var titleInput = document.getElementById('vid-title');
  var descInput = document.getElementById('vid-desc');
  if (fileInput) fileInput.disabled = !!isBusy;
  if (titleInput) titleInput.disabled = !!isBusy;
  if (descInput) descInput.disabled = !!isBusy;
}

function setUploadProgress(percent, statusText, isError) {
  var area = document.getElementById('upload-progress');
  var fill = document.getElementById('progress-fill');
  var pct = document.getElementById('progress-pct');
  var status = document.getElementById('progress-status');
  var fileName = document.getElementById('progress-filename');
  var fileInput = document.getElementById('vid-file');
  var file = fileInput && fileInput.files ? fileInput.files[0] : null;

  if (area) area.style.display = '';
  if (fileName) fileName.textContent = file ? file.name : 'Видео';
  if (fill) fill.style.width = Math.max(0, Math.min(100, percent || 0)) + '%';
  if (pct) pct.textContent = Math.round(percent || 0) + '%';
  if (status) {
    status.textContent = statusText || '';
    status.className = 'progress-status' + (isError ? ' error' : '');
  }
}

function resetUploadProgress() {
  var area = document.getElementById('upload-progress');
  var fill = document.getElementById('progress-fill');
  var pct = document.getElementById('progress-pct');
  var status = document.getElementById('progress-status');
  var fileName = document.getElementById('progress-filename');

  if (area) area.style.display = 'none';
  if (fill) fill.style.width = '0%';
  if (pct) pct.textContent = '0%';
  if (status) {
    status.textContent = 'Подготовка...';
    status.className = 'progress-status';
  }
  if (fileName) fileName.textContent = '';
}

function getQuery(name) {
  return new URLSearchParams(location.search).get(name) || '';
}

function renderPreviewMarkup(video, options) {
  options = options || {};
  var fallbackClass = escHtml(video.thumb_class || pickThumb(video.title));
  var styleAttr = options.style ? ' style="' + escHtml(options.style) + '"' : '';

  if (!video.preview_url) {
    return '<div class="thumb ' + fallbackClass + '"' + styleAttr + '></div>';
  }

  return (
    '<img src="' + escHtml(video.preview_url) + '" alt=""' +
    (options.className ? ' class="' + escHtml(options.className) + '"' : '') +
    styleAttr +
    ' onerror="replaceBrokenPreview(this, \'' + escJs(fallbackClass) + '\')"/>'
  );
}

function replaceBrokenPreview(img, fallbackClass) {
  if (!img || img.dataset.previewFailed === '1') return;
  img.dataset.previewFailed = '1';

  var fallback = document.createElement('div');
  fallback.className = 'thumb ' + (fallbackClass || 'thumb-dark');

  if (img.className) fallback.className += ' ' + img.className;
  if (img.getAttribute('style')) fallback.setAttribute('style', img.getAttribute('style'));

  img.replaceWith(fallback);
}

function createVideoCard(video, options) {
  options = options || {};
  var preview = renderPreviewMarkup(video, { className: 'card-thumb-img' });

  var controls = '';
  if (options.editable) {
    controls =
      '<div class="card-admin-actions">' +
      '<button class="btn-tiny" onclick="openEditVideo(\'' + video.id + '\', \'' + escJs(video.title) + '\', \'' + escJs(video.description || '') + '\')">Изменить</button>' +
      '<button class="btn-tiny" onclick="openChangePreview(\'' + video.id + '\')">Превью</button>' +
      '<button class="btn-tiny" onclick="deleteVideo(\'' + video.id + '\')">Удалить</button>' +
      '</div>';
  }

  return (
    '<div class="card">' +
      '<a href="watch.html?id=' + video.id + '" class="card-thumb-link">' + preview + '</a>' +
      '<div class="card-body">' +
        '<a href="watch.html?id=' + video.id + '" class="card-title">' + escHtml(video.title) + '</a>' +
        '<div class="card-meta">' +
          '<span>' + escHtml(video.author_name || 'Без автора') + '</span>' +
          '<span>' + fmtViews(video.views_count) + ' просмотров</span>' +
        '</div>' +
        '<div class="card-meta">' +
          '<span>' + fmtDate(video.created_at) + '</span>' +
          '<span>' + fmtDuration(video.duration_seconds) + '</span>' +
        '</div>' +
        controls +
      '</div>' +
    '</div>'
  );
}

async function renderHomeGrid() {
  var grid = document.getElementById('card-grid');
  if (!grid) return;

  grid.innerHTML = '<div class="empty-state">Загрузка...</div>';
  var footer = document.getElementById('grid-footer');
  if (footer) footer.textContent = '';

  var res = await API.req('GET', '/videos?limit=12&sort=date');
  if (!res.ok) {
    grid.innerHTML = '<div class="empty-state">Не удалось загрузить видео</div>';
    return;
  }

  if (!res.videos.length) {
    grid.innerHTML = '<div class="empty-state">Видео пока нет</div>';
    return;
  }

  grid.innerHTML = res.videos.map(function (video) {
    return createVideoCard(video);
  }).join('');

  if (footer) footer.textContent = 'Всего видео: ' + res.total;
}

async function renderBrowse() {
  var res = await API.req('GET', '/videos?limit=50&sort=' + encodeURIComponent(state.browseSort));
  var grid = document.getElementById('browse-grid');
  var listBody = document.getElementById('browse-list-body');
  var count = document.getElementById('browse-count');

  if (!grid || !listBody) return;

  if (!res.ok) {
    grid.innerHTML = '<div class="empty-state">Не удалось загрузить список</div>';
    listBody.innerHTML = '';
    return;
  }

  var videos = res.videos.slice();
  var text = valueOf('search-input').trim().toLowerCase();
  if (text) {
    videos = videos.filter(function (video) {
      return (video.title || '').toLowerCase().indexOf(text) !== -1;
    });
  }

  if (count) count.textContent = videos.length + ' всего';

  grid.innerHTML = videos.length
    ? videos.map(function (video) { return createVideoCard(video); }).join('')
    : '<div class="empty-state">Ничего не найдено</div>';

  listBody.innerHTML = videos.map(function (video) {
    var preview = renderPreviewMarkup(video, {
      style: 'width:120px;height:68px;object-fit:cover;'
    });

    return (
      '<tr>' +
        '<td>' + preview + '</td>' +
        '<td>' + escHtml(video.title) + '<div class="table-muted">' + escHtml(video.author_name || '') + '</div></td>' +
        '<td>' + fmtDuration(video.duration_seconds) + '</td>' +
        '<td>' + fmtViews(video.views_count) + '</td>' +
        '<td>' + fmtDate(video.created_at) + '</td>' +
        '<td><a class="btn-tiny" href="watch.html?id=' + video.id + '">Открыть</a></td>' +
      '</tr>'
    );
  }).join('');
}

function filterVideos() {
  renderBrowse();
}

function sortVideos(value) {
  state.browseSort = value || 'date';
  renderBrowse();
}

function setView(view) {
  state.browseView = view;
  var grid = document.getElementById('view-grid');
  var list = document.getElementById('view-list');
  var gridBtn = document.getElementById('btn-grid');
  var listBtn = document.getElementById('btn-list');

  if (grid) grid.style.display = view === 'grid' ? '' : 'none';
  if (list) list.style.display = view === 'list' ? '' : 'none';
  if (gridBtn) gridBtn.classList.toggle('active', view === 'grid');
  if (listBtn) listBtn.classList.toggle('active', view === 'list');
}

async function initSearchPage() {
  var q = getQuery('q');
  var area = document.getElementById('search-grid');
  if (!area) return;

  textContent('search-query-label', q || '—');
  setValue('search-page-input', q);

  area.innerHTML = '<div class="empty-state">Поиск...</div>';
  var res = await API.req('GET', '/videos?q=' + encodeURIComponent(q) + '&limit=30');
  if (!res.ok) {
    area.innerHTML = '<div class="empty-state">Ошибка поиска</div>';
    textContent('search-count', '');
    return;
  }

  textContent('search-count', res.videos.length + ' найдено');
  area.innerHTML = res.videos.length
    ? res.videos.map(function (video) { return createVideoCard(video); }).join('')
    : '<div class="empty-state">Ничего не найдено</div>';
}

function doSearchPage() {
  var q = valueOf('search-page-input').trim();
  if (!q) return;
  location.href = 'search.html?q=' + encodeURIComponent(q);
}

async function initProfilePage() {
  if (!Auth.isLoggedIn()) {
    location.href = 'index.html';
    return;
  }

  var me = Auth.getCurrentUser();
  var name = document.getElementById('profile-name');
  var email = document.getElementById('profile-email');
  var avatar = document.getElementById('profile-avatar');

  if (name) name.textContent = me.name;
  if (email) email.textContent = me.email;
  if (avatar) avatar.textContent = (me.name || '?').charAt(0).toUpperCase();

  var videosRes = await API.req('GET', '/videos?limit=100');
  var grid = document.getElementById('profile-grid');

  if (grid) {
    if (!videosRes.ok) {
      grid.innerHTML = '<div class="empty-state">Не удалось загрузить видео</div>';
    } else {
      var myVideos = videosRes.videos.filter(function (video) {
        return video.author_id === me.id;
      });

      var totalViews = myVideos.reduce(function (sum, video) {
        return sum + (parseInt(video.views_count, 10) || 0);
      }, 0);

      textContent('profile-video-count', myVideos.length);
      textContent('profile-total-views', totalViews);

      grid.innerHTML = myVideos.length
        ? myVideos.map(function (video) {
            return createVideoCard(video, { editable: true });
          }).join('')
        : '<div class="empty-state">Вы ещё не загрузили видео</div>';
    }
  }

  await loadNotifications();
}

async function initAdminPage() {
  if (!Auth.isLoggedIn() || !Auth.getCurrentUser().is_admin) {
    location.href = 'index.html';
    return;
  }

  showAdminTab('videos');
  await Promise.all([
    loadAdminVideos(),
    loadAdminUsers(),
    loadAdminReports(),
    loadAdminStats(),
  ]);
}

function showAdminTab(tab) {
  var buttons = document.querySelectorAll('.admin-tab');
  var sections = document.querySelectorAll('.admin-section');

  buttons.forEach(function (button) {
    button.classList.toggle('active', button.getAttribute('data-tab') === tab);
  });

  sections.forEach(function (section) {
    section.classList.toggle('active', section.id === 'admin-' + tab);
  });
}

async function loadAdminVideos() {
  var body = document.getElementById('admin-videos-body');
  if (!body) return;

  var res = await API.req('GET', '/videos?limit=200&sort=date');
  if (!res.ok) {
    body.innerHTML = '<tr><td colspan="6">Не удалось загрузить видео</td></tr>';
    return;
  }

  var filter = valueOf('admin-search-videos').trim().toLowerCase();
  var videos = res.videos.filter(function (video) {
    if (!filter) return true;
    return (video.title || '').toLowerCase().indexOf(filter) !== -1;
  });

  textContent('admin-videos-count', String(videos.length));

  body.innerHTML = videos.map(function (video) {
    var preview = video.preview_url
      ? '<img src="' + escHtml(video.preview_url) + '" alt="" style="width:120px;height:68px;object-fit:cover;">'
      : '<div class="thumb ' + escHtml(video.thumb_class || pickThumb(video.title)) + '" style="width:120px;height:68px;"></div>';

    return (
      '<tr>' +
        '<td>' + preview + '</td>' +
        '<td>' + escHtml(video.title) + '</td>' +
        '<td>' + escHtml(video.author_name || '—') + '</td>' +
        '<td>' + fmtViews(video.views_count) + '</td>' +
        '<td>' + fmtDate(video.created_at) + '</td>' +
        '<td class="admin-actions-cell">' +
          '<button class="btn-tiny" onclick="openEditVideo(\'' + video.id + '\', \'' + escJs(video.title) + '\', \'' + escJs(video.description || '') + '\')">Изменить</button>' +
          '<button class="btn-tiny" onclick="openChangePreview(\'' + video.id + '\')">Превью</button>' +
          '<button class="btn-tiny" onclick="deleteVideo(\'' + video.id + '\')">Удалить</button>' +
        '</td>' +
      '</tr>'
    );
  }).join('');

  if (!videos.length) {
    body.innerHTML = '<tr><td colspan="6">Видео не найдены</td></tr>';
  }
}

async function loadAdminUsers() {
  var body = document.getElementById('admin-users-body');
  if (!body) return;

  var res = await API.req('GET', '/admin/users');
  if (!res.ok) {
    body.innerHTML = '<tr><td colspan="6">Не удалось загрузить пользователей</td></tr>';
    return;
  }

  body.innerHTML = res.users.map(function (user) {
    var actions = '';
    if (Auth.getCurrentUser() && Auth.getCurrentUser().id !== user.id) {
      actions =
        '<button class="btn-tiny" onclick="renameUser(\'' + user.id + '\', \'' + escJs(user.name) + '\')">Переименовать</button>' +
        '<button class="btn-tiny danger" onclick="deleteUserAccount(\'' + user.id + '\', \'' + escJs(user.name) + '\')">Удалить</button>';
    }

    return (
      '<tr>' +
        '<td>' + escHtml(user.name) + '</td>' +
        '<td>' + escHtml(user.email) + '</td>' +
        '<td>' + fmtDate(user.created_at) + '</td>' +
        '<td>' + (parseInt(user.video_count, 10) || 0) + '</td>' +
        '<td>' + (user.is_admin ? 'Админ' : 'Пользователь') + '</td>' +
        '<td class="admin-actions-cell">' + actions + '</td>' +
      '</tr>'
    );
  }).join('');
}

async function renameUser(userId, currentName) {
  var nextName = window.prompt('Новое имя пользователя:', currentName || '');
  if (nextName === null) return;

  nextName = nextName.trim();
  if (!nextName) {
    showToast('Имя не может быть пустым', 'error');
    return;
  }

  var res = await API.req('PATCH', '/admin/users/' + userId + '/name', { name: nextName });
  if (!res.ok) {
    showToast(res.msg || 'Не удалось переименовать пользователя', 'error');
    return;
  }

  showToast('Имя пользователя обновлено');
  await loadAdminUsers();
}

async function deleteUserAccount(userId, userName) {
  var ok = window.confirm('Удалить пользователя "' + (userName || 'без имени') + '"?');
  if (!ok) return;

  var res = await API.req('DELETE', '/admin/users/' + userId);
  if (!res.ok) {
    showToast(res.msg || 'Не удалось удалить пользователя', 'error');
    return;
  }

  showToast('Пользователь удалён');
  await loadAdminUsers();
}

async function loadAdminReports() {
  var body = document.getElementById('admin-reports-body');
  if (!body) return;

  var res = await API.req('GET', '/admin/reports');
  if (!res.ok) {
    body.innerHTML = '<tr><td colspan="7">Не удалось загрузить жалобы</td></tr>';
    return;
  }

  textContent('admin-reports-count', String(res.reports.length));

  body.innerHTML = res.reports.map(function (report) {
    return (
      '<tr>' +
        '<td><a href="watch.html?id=' + report.video_id + '">' + escHtml(report.video_title) + '</a></td>' +
        '<td>' + escHtml(report.reporter_name) + '</td>' +
        '<td>' + escHtml(report.reason) + '</td>' +
        '<td>' + escHtml(report.comment || '—') + '</td>' +
        '<td>' + fmtDate(report.created_at) + '</td>' +
        '<td>' + escHtml(report.status) + '</td>' +
        '<td class="admin-actions-cell">' +
          '<button class="btn-tiny" onclick="updateReportStatus(\'' + report.id + '\', \'reviewed\')">Проверено</button>' +
          '<button class="btn-tiny" onclick="updateReportStatus(\'' + report.id + '\', \'dismissed\')">Отклонить</button>' +
        '</td>' +
      '</tr>'
    );
  }).join('');

  if (!res.reports.length) {
    body.innerHTML = '<tr><td colspan="7">Жалоб нет</td></tr>';
  }
}

async function updateReportStatus(reportId, status) {
  var res = await API.req('PATCH', '/admin/reports/' + reportId, { status: status });
  if (!res.ok) {
    showToast(res.msg || 'Не удалось обновить жалобу', 'error');
    return;
  }

  showToast('Статус жалобы обновлён');
  await loadAdminReports();
}

async function loadAdminStats() {
  var res = await API.req('GET', '/admin/stats');
  if (!res.ok) return;

  textContent('stat-users', res.stats.total_users);
  textContent('stat-videos', res.stats.total_videos);
  textContent('stat-views', res.stats.total_views);
  textContent('stat-likes', res.stats.total_likes);

  var body = document.getElementById('admin-topvideos-body');
  if (!body) return;

  body.innerHTML = res.stats.top_videos.map(function (video, index) {
    return (
      '<tr>' +
        '<td>' + (index + 1) + '</td>' +
        '<td><a href="watch.html?id=' + video.id + '">' + escHtml(video.title) + '</a></td>' +
        '<td>' + escHtml(video.author_name || '—') + '</td>' +
        '<td>' + fmtViews(video.views_count) + '</td>' +
      '</tr>'
    );
  }).join('');
}

async function loadNotifications() {
  var wrap = document.getElementById('notifications-list');
  if (!wrap || !Auth.isLoggedIn()) return;

  var res = await API.req('GET', '/social/notifications');
  if (!res.ok) {
    wrap.innerHTML = '<div class="empty-state">Не удалось загрузить уведомления</div>';
    return;
  }

  if (!res.notifications.length) {
    wrap.innerHTML = '<div class="empty-state">Уведомлений пока нет</div>';
    return;
  }

  wrap.innerHTML =
    '<div style="display:flex;justify-content:flex-end;margin-bottom:8px;">' +
    '<button class="btn-outline" onclick="readAllNotifications()">Отметить прочитанным</button>' +
    '</div>' +
    '<div class="notifications-list">' +
    res.notifications.map(function (item) {
      return (
        '<div class="notification-item ' + (item.is_read ? '' : 'unread') + '">' +
          '<div class="notification-text">' + escHtml(item.text) + '</div>' +
          '<div class="notification-date">' + fmtDate(item.created_at) + '</div>' +
        '</div>'
      );
    }).join('') +
    '</div>';
}

async function readAllNotifications() {
  var res = await API.req('POST', '/social/notifications/read-all', {});
  if (!res.ok) {
    showToast(res.msg || 'Не удалось отметить уведомления', 'error');
    return;
  }

  await loadNotifications();
}

async function initWatchPage() {
  var id = getQuery('id');
  if (!id) return;

  var res = await API.req('GET', '/videos/' + id);
  if (!res.ok) {
    textContent('info-title', 'Видео не найдено');
    return;
  }

  state.watchVideo = res.video;

  textContent('info-title', res.video.title);
  textContent('info-desc', res.video.description || 'Описание не добавлено');
  textContent('info-author', 'Автор: ' + (res.video.author_name || '—'));

  var meta = document.getElementById('info-meta');
  if (meta) {
    meta.innerHTML =
      '<span>' + fmtViews(res.video.views_count) + ' просмотров</span>' +
      '<span>' + (parseInt(res.video.likes_count, 10) || 0) + ' лайков</span>' +
      '<span>' + fmtDate(res.video.created_at) + '</span>';
  }

  setupVideoPlayer(res.video);
  renderWatchActions(res.video);
  await loadRelatedVideos(id);
  await loadComments(id);
  await sendView(id);
}

function setupVideoPlayer(video) {
  var el = document.getElementById('video');
  var nofile = document.getElementById('player-nophoto');
  var total = document.getElementById('time-total');
  if (!el) return;

  el.src = '/api/videos/file/' + encodeURIComponent(video.filename);
  el.load();
  el.onloadedmetadata = function () {
    textContent('time-total', fmtTime(el.duration));
    if (nofile) nofile.style.display = 'none';
  };
  el.onerror = function () {
    if (nofile) nofile.style.display = '';
  };
  el.ontimeupdate = function () {
    textContent('time-cur', fmtTime(el.currentTime));
    var line = document.getElementById('timeline');
    if (line && el.duration) {
      line.value = Math.floor((el.currentTime / el.duration) * 100);
    }
  };
  if (total) total.textContent = fmtDuration(video.duration_seconds);
}

function renderWatchActions(video) {
  var wrap = document.getElementById('info-actions');
  if (!wrap) return;

  var myId = Auth.isLoggedIn() ? Auth.getCurrentUser().id : null;
  var isMine = myId && myId === video.author_id;

  var likeText = video.isLiked ? 'Убрать лайк' : 'Лайк';
  var html =
    '<button class="btn-green" onclick="toggleLike(\'' + video.id + '\')">' + likeText + '</button>' +
    '<button class="btn-outline" onclick="openModal(\'report\')">Пожаловаться</button>';

  if (Auth.isLoggedIn() && !isMine) {
    html += '<button class="btn-outline follow-btn" id="follow-btn" onclick="toggleFollow(\'' + video.author_id + '\')">Подписаться</button>';
  }

  if (Auth.isLoggedIn() && isMine) {
    html += '<button class="btn-outline" onclick="openEditVideo(\'' + video.id + '\', \'' + escJs(video.title) + '\', \'' + escJs(video.description || '') + '\')">Редактировать</button>';
    html += '<button class="btn-outline" onclick="openChangePreview(\'' + video.id + '\')">Сменить превью</button>';
  }

  wrap.innerHTML = html;

  if (Auth.isLoggedIn() && !isMine) {
    loadFollowStatus(video.author_id);
  }
}

async function loadFollowStatus(authorId) {
  var btn = document.getElementById('follow-btn');
  if (!btn) return;

  var res = await API.req('GET', '/social/subscriptions/' + authorId + '/status');
  if (!res.ok) return;

  btn.textContent = res.subscribed ? 'Отписаться' : 'Подписаться';
}

async function toggleFollow(authorId) {
  if (!Auth.isLoggedIn()) {
    showToast('Сначала войдите в аккаунт', 'error');
    openModal('login');
    return;
  }

  var res = await API.req('POST', '/social/subscriptions/' + authorId + '/toggle', {});
  if (!res.ok) {
    showToast(res.msg || 'Не удалось изменить подписку', 'error');
    return;
  }

  var btn = document.getElementById('follow-btn');
  if (btn) btn.textContent = res.subscribed ? 'Отписаться' : 'Подписаться';
  showToast(res.subscribed ? 'Подписка оформлена' : 'Подписка отменена');
}

async function toggleLike(videoId) {
  if (!Auth.isLoggedIn()) {
    showToast('Сначала войдите в аккаунт', 'error');
    openModal('login');
    return;
  }

  var res = await API.req('POST', '/likes/' + videoId, {});
  if (!res.ok) {
    showToast(res.msg || 'Не удалось поставить лайк', 'error');
    return;
  }

  if (state.watchVideo) {
    state.watchVideo.isLiked = res.liked;
    state.watchVideo.likes_count = res.likesCount;
    renderWatchActions(state.watchVideo);
    var meta = document.getElementById('info-meta');
    if (meta) {
      meta.innerHTML =
        '<span>' + fmtViews(state.watchVideo.views_count) + ' просмотров</span>' +
        '<span>' + res.likesCount + ' лайков</span>' +
        '<span>' + fmtDate(state.watchVideo.created_at) + '</span>';
    }
  }
}

async function sendView(videoId) {
  await API.req('POST', '/videos/' + videoId + '/view', {});
}

async function loadRelatedVideos(videoId) {
  var list = document.getElementById('related-list');
  if (!list) return;

  var res = await API.req('GET', '/videos/' + videoId + '/related');
  if (!res.ok || !res.videos.length) {
    list.innerHTML = '<div class="empty-state">Пока пусто</div>';
    return;
  }

  list.innerHTML = res.videos.map(function (video) {
    var preview = renderPreviewMarkup(video, {
      style: 'width:100%;height:120px;object-fit:cover;margin-bottom:8px;'
    });

    return (
      '<a href="watch.html?id=' + video.id + '" class="card" style="display:block;margin-bottom:10px;">' +
        preview +
        '<div class="card-body">' +
          '<div class="card-title">' + escHtml(video.title) + '</div>' +
          '<div class="card-meta"><span>' + escHtml(video.author_name || '') + '</span></div>' +
        '</div>' +
      '</a>'
    );
  }).join('');
}

async function loadComments(videoId) {
  var list = document.getElementById('comments-list');
  if (!list) return;

  var wrap = document.getElementById('comment-form-wrap');
  if (wrap) wrap.style.display = Auth.isLoggedIn() ? '' : 'none';

  var res = await API.req('GET', '/social/comments/' + videoId);
  if (!res.ok) {
    list.innerHTML = '<div class="empty-state">Не удалось загрузить комментарии</div>';
    return;
  }

  if (!res.comments.length) {
    list.innerHTML = '<div class="empty-state">Комментариев пока нет</div>';
    return;
  }

  list.innerHTML = res.comments.map(function (comment) {
    var actions = comment.canDelete
      ? '<div class="comment-actions"><button class="btn-tiny" onclick="deleteComment(\'' + comment.id + '\')">Удалить</button></div>'
      : '';

    return (
      '<div class="comment-item">' +
        '<div class="comment-head">' +
          '<span class="comment-author">' + escHtml(comment.user_name) + '</span>' +
          '<span class="comment-date">' + fmtDate(comment.created_at) + '</span>' +
        '</div>' +
        '<div class="comment-body">' + escHtml(comment.body) + '</div>' +
        actions +
      '</div>'
    );
  }).join('');
}

async function submitComment() {
  if (!Auth.isLoggedIn()) {
    showToast('Сначала войдите в аккаунт', 'error');
    openModal('login');
    return;
  }

  var body = valueOf('comment-body').trim();
  if (!body) {
    showToast('Введите текст комментария', 'error');
    return;
  }

  var id = getQuery('id');
  var res = await API.req('POST', '/social/comments/' + id, { body: body });
  if (!res.ok) {
    showToast(res.msg || 'Не удалось отправить комментарий', 'error');
    return;
  }

  var field = document.getElementById('comment-body');
  if (field) field.value = '';
  showToast('Комментарий добавлен');
  await loadComments(id);
}

async function deleteComment(commentId) {
  var res = await API.req('DELETE', '/social/comments/item/' + commentId);
  if (!res.ok) {
    showToast(res.msg || 'Не удалось удалить комментарий', 'error');
    return;
  }

  showToast('Комментарий удалён');
  await loadComments(getQuery('id'));
}

async function submitReport() {
  if (!Auth.isLoggedIn()) {
    showToast('Сначала войдите в аккаунт', 'error');
    openModal('login');
    return;
  }

  var reason = valueOf('report-reason') || 'other';
  var id = getQuery('id');
  var res = await API.req('POST', '/reports/' + id, { reason_code: reason });
  if (!res.ok) {
    showToast(res.msg || 'Не удалось отправить жалобу', 'error');
    return;
  }

  closeModal('report');
  showToast('Жалоба отправлена');
}

function openEditVideo(videoId, title, description) {
  state.editingVideoId = videoId;
  setValue('edit-title', title || '');
  setValue('edit-desc', description || '');
  openModal('edit');
}

async function saveEdit() {
  if (!state.editingVideoId) return;

  var res = await API.req('PATCH', '/videos/' + state.editingVideoId, {
    title: valueOf('edit-title').trim(),
    description: valueOf('edit-desc').trim(),
  });

  if (!res.ok) {
    showToast(res.msg || 'Не удалось сохранить', 'error');
    return;
  }

  closeModal('edit');
  showToast('Изменения сохранены');
  await rerenderCurrentPage();
}

async function deleteVideo(videoId) {
  var ok = window.confirm('Удалить видео?');
  if (!ok) return;

  var res = await API.req('DELETE', '/videos/' + videoId);
  if (!res.ok) {
    showToast(res.msg || 'Не удалось удалить видео', 'error');
    return;
  }

  showToast('Видео удалено');
  if (getPageName() === 'watch.html') {
    location.href = 'index.html';
    return;
  }
  await rerenderCurrentPage();
}

var _previewDataUrl = null;
var _changePreviewVideoId = null;

async function onFileChange(input) {
  var file = input && input.files ? input.files[0] : null;
  var box = document.getElementById('preview-box');
  var info = document.getElementById('preview-info');
  _previewDataUrl = null;

  if (!file) {
    if (box) box.innerHTML = '<div class="preview-placeholder">Превью появится здесь</div>';
    if (info) info.innerHTML = '';
    return;
  }

  var ext = '.' + file.name.split('.').pop().toLowerCase();
  var typeOk = ALLOWED_TYPES.indexOf(file.type) !== -1 || ALLOWED_EXT.indexOf(ext) !== -1;
  var sizeOk = file.size <= MAX_BYTES;

  if (typeOk && sizeOk) {
    var result = await captureVideoFrame(file);
    if (result) {
      _previewDataUrl = result.dataUrl;
      if (box) {
        box.innerHTML = '<img src="' + result.dataUrl + '" alt="" style="width:100%;height:100%;object-fit:cover;">';
      }
    }
  }

  if (info) {
    info.innerHTML =
      '<strong>' + escHtml(file.name) + '</strong>' +
      '<span>' + (file.size / 1024 / 1024).toFixed(1) + ' МБ</span>';
  }
}

async function handleUpload() {
  if (state.uploadInProgress) {
    showToast('Загрузка уже идёт, дождитесь завершения', 'error');
    return;
  }

  if (!Auth.isLoggedIn()) {
    showToast('Сначала войдите в аккаунт', 'error');
    openModal('login');
    return;
  }

  var title = valueOf('vid-title').trim();
  var description = valueOf('vid-desc').trim();
  var fileInput = document.getElementById('vid-file');
  var file = fileInput && fileInput.files ? fileInput.files[0] : null;

  if (!title || !file) {
    showToast('Нужно указать название и выбрать файл', 'error');
    return;
  }

  var data = new FormData();
  data.append('title', title);
  data.append('description', description);
  data.append('file', file);
  if (_previewDataUrl) data.append('preview', _previewDataUrl);

  setUploadBusy(true, 'Отправка...');
  setUploadProgress(0, 'Начинаем загрузку файла...');

  try {
    var res = await API.upload('/videos', data, {
      onProgress: function (loaded, total) {
        var percent = total > 0 ? (loaded / total) * 100 : 0;
        var loadedMb = (loaded / 1024 / 1024).toFixed(1);
        var totalMb = (total / 1024 / 1024).toFixed(1);
        setUploadProgress(percent, 'Отправлено ' + loadedMb + ' МБ из ' + totalMb + ' МБ');

        if (percent >= 100) {
          setUploadBusy(true, 'Обработка...');
          setUploadProgress(100, 'Файл загружен, сервер обрабатывает видео...');
        }
      }
    });

    if (!res.ok) {
      setUploadProgress(100, res.msg || 'Ошибка загрузки', true);
      showToast(res.msg || 'Ошибка загрузки', 'error');
      return;
    }

    setUploadProgress(100, 'Видео обработано и опубликовано');
    setValue('vid-title', '');
    setValue('vid-desc', '');
    if (fileInput) fileInput.value = '';
    _previewDataUrl = null;
    showToast('Видео загружено');
    await renderHomeGrid();
    setTimeout(function () {
      resetUploadProgress();
    }, 1600);
  } finally {
    setUploadBusy(false);
  }
}

function openChangePreview(videoId) {
  _changePreviewVideoId = videoId;
  var img = document.getElementById('change-preview-img');
  if (img && state.watchVideo && state.watchVideo.preview_url) {
    img.src = state.watchVideo.preview_url;
    img.style.display = '';
  }
  openModal('change-preview');
}

function selectPreviewFile() {
  var input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,video/mp4,video/quicktime,video/x-msvideo,.mp4,.mov,.avi';
  input.onchange = async function () {
    var file = input.files[0];
    if (!file) return;

    if (file.type.indexOf('image/') === 0) {
      var reader = new FileReader();
      reader.onload = function () {
        _previewDataUrl = reader.result;
        var img = document.getElementById('change-preview-img');
        if (img) {
          img.src = reader.result;
          img.style.display = '';
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    var result = await captureVideoFrame(file);
    if (!result) return;
    _previewDataUrl = result.dataUrl;
    var img = document.getElementById('change-preview-img');
    if (img) {
      img.src = result.dataUrl;
      img.style.display = '';
    }
  };
  input.click();
}

async function saveChangePreview() {
  if (!_changePreviewVideoId || !_previewDataUrl) {
    showToast('Сначала выберите файл', 'error');
    return;
  }

  var res = await API.req('PATCH', '/videos/' + _changePreviewVideoId + '/preview', {
    preview: _previewDataUrl,
  });

  if (!res.ok) {
    showToast(res.msg || 'Не удалось обновить превью', 'error');
    return;
  }

  closeModal('change-preview');
  showToast('Превью обновлено');
  _previewDataUrl = null;
  await rerenderCurrentPage();
}

function togglePlay() {
  var video = document.getElementById('video');
  var btn = document.getElementById('play-btn');
  if (!video) return;

  if (video.paused) {
    video.play();
    if (btn) btn.textContent = '⏸ Пауза';
  } else {
    video.pause();
    if (btn) btn.textContent = '▶ Играть';
  }
}

function scrub(value) {
  var video = document.getElementById('video');
  if (!video || !video.duration) return;
  video.currentTime = (parseInt(value, 10) / 100) * video.duration;
}

function setVol(value) {
  var video = document.getElementById('video');
  if (!video) return;
  video.volume = parseFloat(value);
}

function setValue(id, value) {
  var el = document.getElementById(id);
  if (el) el.value = value;
}

function textContent(id, value) {
  var el = document.getElementById(id);
  if (el) el.textContent = value;
}

function escJs(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '');
}
