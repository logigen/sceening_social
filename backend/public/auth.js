
var API = (function () {
  var base = (location.protocol === 'file:')
    ? 'http://localhost:3000/api'
    : '/api';

  function getToken() { return localStorage.getItem('scr_token') || null; }
  function setToken(t) { t ? localStorage.setItem('scr_token', t) : localStorage.removeItem('scr_token'); }

  function parseResponsePayload(xhr) {
    var text = xhr.responseText || '';
    var data = {};

    if (text) {
      try {
        data = JSON.parse(text);
      } catch (e) {
        return {
          ok: false,
          status: xhr.status || 0,
          msg: xhr.status >= 200 && xhr.status < 300
            ? 'Сервер вернул неожиданный ответ'
            : 'Ошибка сервера (' + (xhr.status || 0) + ')',
        };
      }
    }

    if (typeof data.ok === 'undefined') data.ok = xhr.status >= 200 && xhr.status < 300;
    if (!data.ok && !data.msg) data.msg = 'Ошибка сервера (' + (xhr.status || 0) + ')';
    data.status = xhr.status || 0;
    return data;
  }

  async function req(method, url, body, isFormData) {
    var opts = { method: method, headers: {} };
    var token = getToken();
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;
    if (body && !isFormData) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    } else if (isFormData) {
      opts.body = body;
    }
    try {
      var res = await fetch(base + url, opts);
      var text = await res.text();
      return parseResponsePayload({
        status: res.status,
        responseText: text,
      });
    } catch (e) {
      return { ok: false, msg: 'Нет соединения с сервером' };
    }
  }

  function upload(url, formData, handlers) {
    handlers = handlers || {};

    return new Promise(function (resolve) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', base + url, true);

      var token = getToken();
      if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);

      xhr.upload.onprogress = function (event) {
        if (!event.lengthComputable) return;
        if (handlers.onProgress) handlers.onProgress(event.loaded, event.total);
      };

      xhr.onload = function () {
        resolve(parseResponsePayload(xhr));
      };

      xhr.onerror = function () {
        resolve({ ok: false, status: xhr.status || 0, msg: 'Нет соединения с сервером' });
      };

      xhr.onabort = function () {
        resolve({ ok: false, status: 0, msg: 'Загрузка была прервана' });
      };

      xhr.send(formData);
    });
  }

  return { req, upload, getToken, setToken, base };
})();

var Auth = (function () {
  function getCurrentUser() {
    try { return JSON.parse(localStorage.getItem('scr_user') || 'null'); } catch(e) { return null; }
  }
  function setCurrentUser(u) {
    u ? localStorage.setItem('scr_user', JSON.stringify(u)) : localStorage.removeItem('scr_user');
  }

  async function register(name, email, password) {
    if (!name || !email || !password) return { ok: false, msg: 'Заполните все поля' };
    var res = await API.req('POST', '/auth/register', { name, email, password });
    if (res.ok) { API.setToken(res.token); setCurrentUser(res.user); }
    return res;
  }

  async function login(email, password) {
    if (!email || !password) return { ok: false, msg: 'Введите email и пароль' };
    var res = await API.req('POST', '/auth/login', { email, password });
    if (res.ok) { API.setToken(res.token); setCurrentUser(res.user); }
    return res;
  }

  async function logout() {
    await API.req('POST', '/auth/logout');
    API.setToken(null);
    setCurrentUser(null);
  }

  async function startTelegramLogin() {
    return API.req('POST', '/auth/telegram/start', {});
  }

  async function checkTelegramLogin(requestId) {
    return API.req('GET', '/auth/telegram/status/' + encodeURIComponent(requestId));
  }

  function isLoggedIn() { return !!(getCurrentUser() && API.getToken()); }
  function isAdmin()    { var u = getCurrentUser(); return u && u.is_admin; }

  async function verify() {
    if (!API.getToken()) return;
    var res = await API.req('GET', '/auth/me');
    if (!res.ok) { API.setToken(null); setCurrentUser(null); }
    else setCurrentUser(res.user);
  }

  return {
    register,
    login,
    logout,
    startTelegramLogin,
    checkTelegramLogin,
    isLoggedIn,
    isAdmin,
    getCurrentUser,
    verify
  };
})();

function fmtTime(sec) {
  if (!sec || isNaN(sec)) return '0:00';
  var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ':' + (s < 10 ? '0' : '') + s;
}

function fmtDate(ts) {
  if (!ts) return '—';
  var diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60)     return 'только что';
  if (diff < 3600)   return Math.floor(diff/60) + ' мин. назад';
  if (diff < 86400)  return Math.floor(diff/3600) + ' ч. назад';
  if (diff < 172800) return 'вчера';
  return new Date(ts).toLocaleDateString('ru-RU');
}

function escHtml(str) {
  return String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function fmtViews(n) {
  n = parseInt(n)||0;
  if (n >= 1000000) return (n/1000000).toFixed(1).replace('.0','') + ' млн';
  if (n >= 1000)    return (n/1000).toFixed(1).replace('.0','') + ' тыс';
  return String(n);
}

function fmtDuration(sec) { return sec ? fmtTime(sec) : '—'; }

var THUMB_CLASSES = ['thumb-purple','thumb-green','thumb-blue','thumb-teal','thumb-red','thumb-dark'];
function pickThumb(str) {
  var h = 0;
  for (var i = 0; i < (str||'').length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return THUMB_CLASSES[Math.abs(h) % THUMB_CLASSES.length];
}

function captureVideoFrame(file, timeSec) {
  return new Promise(function(resolve) {
    var url = URL.createObjectURL(file);
    var vid = document.createElement('video');
    vid.preload = 'metadata';
    vid.muted   = true;
    vid.src     = url;
    vid.addEventListener('loadedmetadata', function() {
      var t = timeSec !== undefined ? timeSec : Math.min(vid.duration * 0.15, 5);
      vid.currentTime = t;
    });
    vid.addEventListener('seeked', function() {
      var canvas = document.createElement('canvas');
      canvas.width  = 320;
      canvas.height = 180;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(vid, 0, 0, 320, 180);
      URL.revokeObjectURL(url);
      resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.8), duration: vid.duration });
    });
    vid.addEventListener('error', function() { URL.revokeObjectURL(url); resolve(null); });
  });
}
