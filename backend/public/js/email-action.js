(function () {
  var storageKey = 'portal_email_token:' + location.pathname;
  var tokenInput = document.getElementById('token');
  var tokenField = document.getElementById('token-field');
  var tokenNotice = document.getElementById('token-loaded-notice');

  if (!tokenInput) {
    try {
      sessionStorage.removeItem(storageKey);
    } catch (e) {}
    return;
  }

  var validRe = /^[A-Za-z0-9]{64}$/;
  var code = location.hash.slice(1);

  if (validRe.test(code)) {
    tokenInput.value = code;
    try {
      sessionStorage.setItem(storageKey, code);
    } catch (e) {}
  } else {
    try {
      var saved = sessionStorage.getItem(storageKey);
      if (saved && validRe.test(saved) && !tokenInput.value) {
        tokenInput.value = saved;
      }
    } catch (e) {}
  }

  if (location.hash) {
    history.replaceState(null, '', location.pathname);
  }

  var forceShowTokenField = tokenField && tokenField.dataset.showTokenField === '1';
  if (validRe.test(tokenInput.value) && !forceShowTokenField) {
    if (tokenField) tokenField.hidden = true;
    if (tokenNotice) tokenNotice.hidden = false;
  }

  if (tokenInput.form) {
    tokenInput.form.addEventListener('submit', function () {
      var trimmed = tokenInput.value.trim();
      tokenInput.value = trimmed;
      if (validRe.test(trimmed)) {
        try {
          sessionStorage.setItem(storageKey, trimmed);
        } catch (e) {}
      }
    });
  }
})();
