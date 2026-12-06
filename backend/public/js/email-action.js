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

  var form = document.getElementById('email-action-form') || tokenInput.form;
  var emailInput = document.getElementById('email');
  var passwordInput = document.getElementById('password');
  var confirmInput = document.getElementById('password_confirmation');
  var mode = form && form.dataset.mode ? form.dataset.mode : 'reset-password';
  var codeLabel = mode === 'activate' ? 'activation code' : 'reset code';
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var touched = {};

  function setError(input, message) {
    if (!input) return false;
    var errEl = document.getElementById(input.id + '-error');
    if (message) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
      if (errEl) {
        errEl.textContent = message;
        errEl.hidden = false;
      }
      return false;
    }
    input.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
    if (errEl) {
      errEl.textContent = '';
      errEl.hidden = true;
    }
    return true;
  }

  function validateEmail() {
    if (!emailInput) return true;
    var val = emailInput.value.trim();
    if (!val) return setError(emailInput, 'Please enter your registered email address.');
    if (val.length > 255) return setError(emailInput, 'Email must not exceed 255 characters.');
    if (!emailRe.test(val)) return setError(emailInput, 'Please enter a valid email address.');
    return setError(emailInput, '');
  }

  function validateToken() {
    var val = tokenInput.value.trim();
    if (!val) {
      if (tokenField) tokenField.hidden = false;
      if (tokenNotice) tokenNotice.hidden = true;
      return setError(tokenInput, 'Please enter the ' + codeLabel + ' from your email.');
    }
    if (!validRe.test(val)) {
      if (tokenField) tokenField.hidden = false;
      if (tokenNotice) tokenNotice.hidden = true;
      return setError(tokenInput, 'The ' + codeLabel + ' must be exactly 64 alphanumeric characters.');
    }
    return setError(tokenInput, '');
  }

  function validatePassword() {
    if (!passwordInput) return true;
    var val = passwordInput.value;
    if (!val) return setError(passwordInput, 'Please enter a new password.');
    if (val.length < 8) return setError(passwordInput, 'Password must be at least 8 characters long.');
    return setError(passwordInput, '');
  }

  function validateConfirm() {
    if (!confirmInput) return true;
    var val = confirmInput.value;
    if (!val) return setError(confirmInput, 'Please confirm your password.');
    if (passwordInput && val !== passwordInput.value) {
      return setError(confirmInput, 'Password confirmation does not match.');
    }
    return setError(confirmInput, '');
  }

  function bindValidation(input, validator, onValidChange) {
    if (!input) return;
    input.addEventListener('blur', function () {
      touched[input.id] = true;
      validator();
    });
    input.addEventListener('input', function () {
      if (touched[input.id] || input.classList.contains('is-invalid')) {
        validator();
      }
      if (onValidChange) onValidChange();
    });
  }

  bindValidation(emailInput, validateEmail);
  bindValidation(tokenInput, validateToken);
  bindValidation(passwordInput, validatePassword, function () {
    if (confirmInput && (touched[confirmInput.id] || confirmInput.value.length > 0 || confirmInput.classList.contains('is-invalid'))) {
      validateConfirm();
    }
  });
  bindValidation(confirmInput, validateConfirm);

  if (form) {
    form.addEventListener('submit', function (event) {
      if (emailInput) emailInput.value = emailInput.value.trim();
      var trimmed = tokenInput.value.trim();
      tokenInput.value = trimmed;
      if (validRe.test(trimmed)) {
        try {
          sessionStorage.setItem(storageKey, trimmed);
        } catch (e) {}
      }

      var okEmail = validateEmail();
      var okToken = validateToken();
      var okPassword = validatePassword();
      var okConfirm = validateConfirm();

      if (!okEmail || !okToken || !okPassword || !okConfirm) {
        event.preventDefault();
        var firstInvalid = [emailInput, tokenInput, passwordInput, confirmInput].find(function (el) {
          return el && el.classList.contains('is-invalid');
        });
        if (firstInvalid) firstInvalid.focus();
      }
    });
  }
})();
