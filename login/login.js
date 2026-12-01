const root = document.documentElement;
const storedTheme = localStorage.getItem("theme");
const prefersLight = window.matchMedia("(prefers-color-scheme: light)");
const vaultConfig = window.PORTFOLIO_VAULT || {
  repoOwner: "subinz1",
  repoName: "vault-storage",
  vaultFolder: "vault"
};

function setTheme(theme) {
  root.dataset.theme = theme;
  localStorage.setItem("theme", theme);
}

setTheme(storedTheme || (prefersLight.matches ? "light" : "dark"));
document.querySelector(".theme-toggle")?.addEventListener("click", () => {
  setTheme(root.dataset.theme === "dark" ? "light" : "dark");
});

const unlockPanel = document.getElementById("vault-unlock-panel");
const setupPanel = document.getElementById("vault-setup-panel");
const unlockForm = document.getElementById("vault-unlock-form");
const setupForm = document.getElementById("vault-setup-form");
const showSetupBtn = document.getElementById("show-setup-btn");
const showUnlockBtn = document.getElementById("show-unlock-btn");
const unlockStatus = document.querySelector("[data-login-status]");
const setupStatus = document.getElementById("setup-status");
const totpSecretEl = document.getElementById("setup-totp-secret");
const totpLinkEl = document.getElementById("setup-totp-link");
const copySecretBtn = document.getElementById("copy-secret-btn");

let currentSetupSecret = "";

function setUnlockStatus(msg, isError = false) {
  if (unlockStatus) {
    unlockStatus.textContent = msg;
    unlockStatus.style.color = isError ? "#f87171" : "var(--subtle)";
  }
}

function setSetupStatus(msg, isError = false) {
  if (setupStatus) {
    setupStatus.textContent = msg;
    setupStatus.style.color = isError ? "#f87171" : "var(--accent)";
  }
}

function initSetupSecret() {
  if (!window.VaultCrypto) return;
  currentSetupSecret = VaultCrypto.generateTotpSecret(20);
  if (totpSecretEl) {
    totpSecretEl.textContent = currentSetupSecret.match(/.{1,4}/g)?.join(" ") || currentSetupSecret;
  }
  if (totpLinkEl) {
    totpLinkEl.href = VaultCrypto.getTotpUri(currentSetupSecret, vaultConfig.repoOwner || "subinz1", "SubinVault");
  }
}

function hasConfig() {
  return Boolean(localStorage.getItem("subin_vault_v1"));
}

function switchView(isSetup) {
  if (isSetup) {
    unlockPanel.style.display = "none";
    setupPanel.style.display = "block";
    if (!currentSetupSecret) initSetupSecret();
  } else {
    setupPanel.style.display = "none";
    unlockPanel.style.display = "block";
  }
}

showSetupBtn?.addEventListener("click", () => switchView(true));
showUnlockBtn?.addEventListener("click", () => switchView(false));

copySecretBtn?.addEventListener("click", async () => {
  if (!currentSetupSecret) return;
  try {
    await navigator.clipboard.writeText(currentSetupSecret);
    const orig = copySecretBtn.textContent;
    copySecretBtn.textContent = "Copied!";
    setTimeout(() => { copySecretBtn.textContent = orig; }, 2000);
  } catch (e) {
    setSetupStatus("Select and copy key manually", false);
  }
});

unlockForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = document.getElementById("vault-password")?.value || "";
  const code = (document.getElementById("vault-totp")?.value || "").trim();
  const btn = document.getElementById("vault-unlock-btn");

  if (!password) {
    setUnlockStatus("Please enter your master password.", true);
    return;
  }
  if (!code || !/^\d{6}$/.test(code)) {
    setUnlockStatus("Please enter a valid 6-digit authenticator code.", true);
    return;
  }

  const rawConfig = localStorage.getItem("subin_vault_v1");
  if (!rawConfig) {
    setUnlockStatus("Vault not initialized on this browser. Click Configure below.", true);
    return;
  }

  btn.disabled = true;
  setUnlockStatus("Verifying master password & 2FA authenticator…");

  try {
    const configBundle = JSON.parse(rawConfig);
    const decrypted = await VaultCrypto.decryptObject(configBundle, password);

    const isTotpValid = await VaultCrypto.verifyTotpCode(decrypted.totpSecret, code, 1);
    if (!isTotpValid) {
      throw new Error("Invalid or expired 6-digit authenticator code. Check your phone time.");
    }

    setUnlockStatus("✅ Unlocked! Loading private workspace…");
    sessionStorage.setItem("subin_vault_session", JSON.stringify({
      active: true,
      repo: decrypted.repo || `${vaultConfig.repoOwner}/${vaultConfig.repoName}`,
      token: decrypted.githubToken,
      folder: vaultConfig.vaultFolder || "vault",
      expiresAt: Date.now() + 15 * 60 * 1000
    }));
    sessionStorage.setItem("subin_vault_key", password);
    window.location.assign("../private/");
  } catch (err) {
    btn.disabled = false;
    if (err.name === "OperationError" || err.message?.includes("operation")) {
      setUnlockStatus("❌ Incorrect master password.", true);
    } else {
      setUnlockStatus(`❌ ${err.message || "Failed to unlock vault."}`, true);
    }
  }
});

setupForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const pwd = document.getElementById("setup-password")?.value || "";
  const pwdConfirm = document.getElementById("setup-password-confirm")?.value || "";
  const code = (document.getElementById("setup-totp-verify")?.value || "").trim();
  const token = (document.getElementById("setup-github-token")?.value || "").trim();
  const btn = document.getElementById("setup-submit-btn");

  if (pwd.length < 8) {
    setSetupStatus("Master password must be at least 8 characters.", true);
    return;
  }
  if (pwd !== pwdConfirm) {
    setSetupStatus("Passwords do not match.", true);
    return;
  }
  if (!code || !/^\d{6}$/.test(code)) {
    setSetupStatus("Please enter 6 digits from your authenticator app.", true);
    return;
  }
  if (!token) {
    setSetupStatus("GitHub Personal Access Token is required.", true);
    return;
  }

  btn.disabled = true;
  setSetupStatus("Verifying 2FA code and GitHub token…");

  try {
    const isTotpValid = await VaultCrypto.verifyTotpCode(currentSetupSecret, code, 1);
    if (!isTotpValid) {
      throw new Error("Verification code does not match authenticator key.");
    }

    const testRepo = `${vaultConfig.repoOwner}/${vaultConfig.repoName}`;
    const testResp = await fetch(`https://api.github.com/repos/${testRepo}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json"
      }
    });

    if (testResp.status === 401 || testResp.status === 403) {
      throw new Error("GitHub token is invalid or lacks repository permissions.");
    }
    if (!testResp.ok && testResp.status !== 404) {
      throw new Error(`GitHub check returned status ${testResp.status}.`);
    }

    const payload = {
      repo: testRepo,
      githubToken: token,
      totpSecret: currentSetupSecret,
      createdAt: new Date().toISOString()
    };

    const bundle = await VaultCrypto.encryptObject(payload, pwd);
    localStorage.setItem("subin_vault_v1", JSON.stringify(bundle));

    sessionStorage.setItem("subin_vault_session", JSON.stringify({
      active: true,
      repo: testRepo,
      token: token,
      folder: vaultConfig.vaultFolder || "vault",
      expiresAt: Date.now() + 15 * 60 * 1000
    }));
    sessionStorage.setItem("subin_vault_key", pwd);

    setSetupStatus("✅ Vault initialized & secured! Opening workspace…");
    setTimeout(() => {
      window.location.assign("../private/");
    }, 600);
  } catch (err) {
    btn.disabled = false;
    setSetupStatus(`❌ ${err.message || "Setup failed."}`, true);
  }
});

// Auto-select view
if (hasConfig()) {
  switchView(false);
} else {
  switchView(true);
}
