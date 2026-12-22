// Shared auth logic for login.html and signup.html
const API_BASE = "auth";

// ---------- Password show / hide toggle ----------
(function () {
  const toggleBtn = document.getElementById("togglePw");
  if (!toggleBtn) return; // not on this page

  const pwInput  = document.getElementById("password");
  const eyeOpen  = document.getElementById("eyeOpen");
  const eyeOff   = document.getElementById("eyeOff");

  toggleBtn.addEventListener("click", () => {
    const isHidden = pwInput.type === "password";

    // Flip input type
    pwInput.type = isHidden ? "text" : "password";

    // Swap icons
    eyeOpen.style.display = isHidden ? "none"   : "";
    eyeOff.style.display  = isHidden ? ""       : "none";

    // Update accessibility label
    toggleBtn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
    toggleBtn.setAttribute("title",      isHidden ? "Hide password" : "Show password");

    // Keep focus on the input after toggling
    pwInput.focus();
  });
})();

function showMsg(text, isError) {
  const el = document.getElementById("formMsg");
  el.textContent = text;
  el.className = "form-msg " + (isError ? "error" : "ok");
}

async function postJSON(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    data = { success: false, message: "Unexpected server response." };
  }
  return data;
}

function setLoading(btn, loading, label) {
  btn.disabled = loading;
  btn.innerHTML = loading ? `<span class="spinner"></span> Please wait…` : label;
}

const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("submitBtn");
    setLoading(btn, true, "Log In");

    const payload = {
      email: document.getElementById("email").value.trim(),
      password: document.getElementById("password").value,
    };
    const data = await postJSON(`${API_BASE}/login.php`, payload);

    if (data.success) {
      showMsg("Login successful — redirecting…", false);
      window.location.href = "dashboard.html";
    } else {
      showMsg(data.message || "Login failed.", true);
      setLoading(btn, false, "Log In");
    }
  });
}

const signupForm = document.getElementById("signupForm");
if (signupForm) {
  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("submitBtn");
    setLoading(btn, true, "Create Account");

    const payload = {
      name: document.getElementById("name").value.trim(),
      email: document.getElementById("email").value.trim(),
      password: document.getElementById("password").value,
    };
    const data = await postJSON(`${API_BASE}/signup.php`, payload);

    if (data.success) {
      showMsg("Account created — redirecting…", false);
      window.location.href = "dashboard.html";
    } else {
      showMsg(data.message || "Signup failed.", true);
      setLoading(btn, false, "Create Account");
    }
  });
}
