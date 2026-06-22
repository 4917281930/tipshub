document.addEventListener('DOMContentLoaded', async () => {
  const loginTitle = document.getElementById('login-title');
  const loginSubtitle = document.getElementById('login-subtitle');
  const totpForm = document.getElementById('totp-form');
  const totpInput = document.getElementById('totp-input');
  const totpSubmitBtn = document.getElementById('totp-submit-btn');

  const loginForm = document.getElementById('login-form');
  const passwordInput = document.getElementById('password-input');
  const submitBtn = document.getElementById('submit-btn');

  const errorMsg = document.getElementById('login-error-msg');
  const errorText = document.getElementById('error-text');

  // Utility to show/hide error
  function showError(msg) {
    if (msg) {
      errorText.textContent = msg;
      errorMsg.style.display = 'flex';
    } else {
      errorMsg.style.display = 'none';
    }
  }

  // Switch to Password screen (Step 2)
  function showPasswordForm() {
    loginTitle.textContent = 'Đăng nhập';
    loginSubtitle.textContent = 'Nhập mật khẩu quản trị để tiếp tục.';
    totpForm.style.display = 'none';
    loginForm.style.display = 'block';
    passwordInput.value = '';
    passwordInput.focus();
  }

  // Switch to TOTP screen (Step 1)
  function showTotpForm() {
    loginTitle.textContent = 'Xác thực bảo mật';
    loginSubtitle.textContent = 'Nhập mã xác thực 6 số từ Google Authenticator.';
    totpForm.style.display = 'block';
    loginForm.style.display = 'none';
    totpInput.value = '';
    totpInput.focus();
  }

  // Initial check: is TOTP already verified in this session?
  try {
    const response = await fetch('/api/totp-status');
    const data = await response.json();
    if (data.verified) {
      showPasswordForm();
    } else {
      showTotpForm();
    }
  } catch (err) {
    // Default to TOTP form in case of errors
    showTotpForm();
  }

  // Handle TOTP submission
  totpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = totpInput.value;
    if (!code) return;

    showError(null);
    totpSubmitBtn.textContent = 'Đang xác thực...';
    totpSubmitBtn.disabled = true;

    try {
      const response = await fetch('/api/verify-totp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ code })
      });

      const data = await response.json();
      if (response.ok && data.success) {
        showPasswordForm();
      } else {
        throw new Error(data.error || 'Mã xác thực không chính xác.');
      }
    } catch (err) {
      showError(err.message);
      totpInput.value = '';
      totpInput.focus();
    } finally {
      totpSubmitBtn.textContent = 'Xác nhận';
      totpSubmitBtn.disabled = false;
    }
  });

  // Handle Password submission
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = passwordInput.value;
    if (!password) return;

    showError(null);
    submitBtn.textContent = 'Đang xử lý...';
    submitBtn.disabled = true;

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ password })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        window.location.href = '/admin';
      } else {
        // If TOTP is missing or expired, redirect back to TOTP step
        if (data.requireTotp) {
          showTotpForm();
          throw new Error(data.error || 'Vui lòng xác thực TOTP trước.');
        }
        throw new Error(data.error || 'Mật khẩu sai, vui lòng thử lại.');
      }
    } catch (err) {
      showError(err.message);
      passwordInput.value = '';
      passwordInput.focus();
    } finally {
      submitBtn.textContent = 'Đăng nhập';
      submitBtn.disabled = false;
    }
  });
});
