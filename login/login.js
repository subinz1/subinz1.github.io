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

const unlockForm = document.getElementById("vault-unlock-form");
const unlockStatus = document.querySelector("[data-login-status]");
const unlockBtn = document.getElementById("vault-unlock-btn");

function setStatus(msg, isError = false) {
  if (unlockStatus) {
    unlockStatus.textContent = msg;
    unlockStatus.style.color = isError ? "#f87171" : "var(--subtle)";
  }
}

function getEncryptedPayload() {
  if (vaultConfig.authPayload && vaultConfig.authPayload.ciphertext) {
    return vaultConfig.authPayload;
  }
  const local = localStorage.getItem("subin_vault_v1");
  if (local) {
    try {
      return JSON.parse(local);
    } catch (e) {
      return null;
    }
  }
  return null;
}

unlockForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = document.getElementById("vault-password")?.value || "";
  const code = (document.getElementById("vault-totp")?.value || "").replace(/[\s-]/g, "");

  if (!password) {
    setStatus("Please enter your master password.", true);
    return;
  }
  if (!code || !/^\d{6}$/.test(code)) {
    setStatus("Please enter a valid 6-digit authenticator code.", true);
    return;
  }

  const payload = getEncryptedPayload();
  if (!payload) {
    setStatus("Vault is locked. Initialize credentials locally.", true);
    return;
  }

  unlockBtn.disabled = true;
  setStatus("Verifying master password & 2FA authenticator…");

  try {
    if (!window.VaultCrypto) {
      throw new Error("Cryptographic module loading… please retry in a second.");
    }

    const decrypted = await VaultCrypto.decryptObject(payload, password);

    const isTotpValid = await VaultCrypto.verifyTotpCode(decrypted.totpSecret, code, 1);
    if (!isTotpValid) {
      throw new Error("Invalid or expired 6-digit authenticator code.");
    }

    setStatus("✅ Authenticated! Unlocking private vault…");
    sessionStorage.setItem("subin_vault_session", JSON.stringify({
      active: true,
      repo: decrypted.repo || `${vaultConfig.repoOwner}/${vaultConfig.repoName}`,
      token: decrypted.githubToken,
      folder: vaultConfig.vaultFolder || "vault",
      expiresAt: Date.now() + 15 * 60 * 1000
    }));
    sessionStorage.setItem("subin_vault_key", password);

    setTimeout(() => {
      window.location.assign("../private/");
    }, 400);
  } catch (err) {
    unlockBtn.disabled = false;
    if (err.name === "OperationError" || err.message?.includes("operation")) {
      setStatus("❌ Incorrect master password.", true);
    } else {
      setStatus(`❌ ${err.message || "Failed to unlock vault."}`, true);
    }
  }
});
