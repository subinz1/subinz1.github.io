const root = document.documentElement;
const storedTheme = localStorage.getItem("theme");
const prefersLight = window.matchMedia("(prefers-color-scheme: light)");

function setTheme(theme) {
  root.dataset.theme = theme;
  localStorage.setItem("theme", theme);
}

setTheme(storedTheme || (prefersLight.matches ? "light" : "dark"));
document.querySelector(".theme-toggle")?.addEventListener("click", () => {
  setTheme(root.dataset.theme === "dark" ? "light" : "dark");
});

// Authentication check
const sessionStr = sessionStorage.getItem("subin_vault_session");
const masterKey = sessionStorage.getItem("subin_vault_key");

if (!sessionStr || !masterKey) {
  signOut();
}

let session = {};
try {
  session = JSON.parse(sessionStr);
  if (!session.active || !session.token || !session.repo) {
    signOut();
  }
} catch (e) {
  signOut();
}

function signOut() {
  sessionStorage.removeItem("subin_vault_session");
  sessionStorage.removeItem("subin_vault_key");
  window.location.assign("../login/");
}

document.querySelector("[data-logout]")?.addEventListener("click", signOut);

// Inactivity Auto-Lock Timer (15 minutes)
let lastActivity = Date.now();
const inactivityLimitMs = 15 * 60 * 1000;
const timerEl = document.getElementById("vault-timer");

function resetInactivity() {
  lastActivity = Date.now();
}

["mousemove", "mousedown", "keydown", "touchstart", "scroll"].forEach((evt) => {
  window.addEventListener(evt, resetInactivity, { passive: true });
});

setInterval(() => {
  const elapsed = Date.now() - lastActivity;
  const remainingMs = Math.max(0, inactivityLimitMs - elapsed);
  if (remainingMs <= 0) {
    signOut();
    return;
  }
  const totalSec = Math.floor(remainingMs / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (timerEl) {
    timerEl.textContent = `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }
}, 1000);

// UI Elements
const fileList = document.querySelector("[data-private-files]");
const fileStatus = document.querySelector("[data-file-status]");
const fileCount = document.querySelector("[data-file-count]");
const statCount = document.getElementById("stat-file-count");
const statSize = document.getElementById("stat-storage-size");
const statSync = document.getElementById("stat-sync-status");
const dropzone = document.getElementById("vault-dropzone");
const fileInput = document.getElementById("vault-file-input");
const uploadProgress = document.getElementById("vault-upload-progress");
const searchInput = document.getElementById("vault-search");
const refreshBtn = document.getElementById("vault-refresh-btn");

// Modal Elements
const modal = document.getElementById("vault-modal");
const modalTitle = document.getElementById("modal-file-title");
const modalMeta = document.getElementById("modal-file-meta");
const modalBody = document.getElementById("modal-body");
const modalClose = document.getElementById("modal-close-btn");
const modalDownload = document.getElementById("modal-download-btn");

let loadedFiles = [];
let currentPreviewBlobUrl = null;
let currentPreviewFile = null;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(isoStr) {
  if (!isoStr) return "Unknown";
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(isoStr));
  } catch (e) {
    return isoStr;
  }
}

function getFileIcon(mime, name) {
  if (mime?.startsWith("image/")) return "🖼️";
  if (mime === "application/pdf" || name?.endsWith(".pdf")) return "📄";
  if (mime?.startsWith("text/") || name?.match(/\.(txt|md|js|ts|py|json|html|css|yaml|yml|sh|c|cpp)$/i)) return "💻";
  if (mime?.startsWith("audio/")) return "🎵";
  if (mime?.startsWith("video/")) return "🎬";
  if (mime?.includes("zip") || mime?.includes("tar") || mime?.includes("compressed") || name?.match(/\.(zip|tar|gz|7z)$/i)) return "📦";
  return "📁";
}

function setProgress(msg) {
  if (!uploadProgress) return;
  if (!msg) {
    uploadProgress.style.display = "none";
    uploadProgress.textContent = "";
  } else {
    uploadProgress.style.display = "block";
    uploadProgress.textContent = msg;
  }
}

async function githubApi(endpoint, options = {}) {
  const headers = {
    Authorization: `Bearer ${session.token}`,
    Accept: "application/vnd.github.v3+json",
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint.slice(1) : endpoint;
  const response = await fetch(`https://api.github.com/repos/${session.repo}/${cleanEndpoint}`, {
    ...options,
    headers
  });
  if (response.status === 401 || response.status === 403) {
    signOut();
    throw new Error("GitHub authorization expired or token revoked.");
  }
  return response;
}

async function listVault() {
  fileStatus.textContent = "Loading encrypted vault from GitHub…";
  fileStatus.style.display = "block";
  statSync.textContent = "Syncing…";

  try {
    const folder = session.folder || "vault";
    const resp = await githubApi(`contents/${folder}`);

    if (resp.status === 404) {
      loadedFiles = [];
      renderFiles([]);
      fileStatus.textContent = "Vault is empty. Upload your first private file!";
      statSync.textContent = "Synced";
      return;
    }

    if (!resp.ok) {
      throw new Error(`Failed to load vault folder (${resp.status})`);
    }

    const items = await resp.json();
    const encFiles = items.filter((f) => f.name.endsWith(".enc.json") && f.type === "file");

    const fileRecords = (await Promise.all(
      encFiles.map(async (f) => {
        try {
          const blobResp = await githubApi(`git/blobs/${f.sha}`);
          if (!blobResp.ok) return null;
          const blobData = await blobResp.json();
          const cleanB64 = (blobData.content || "").replace(/\s+/g, "");
          const decodedBytes = VaultCrypto.base64ToBytes(cleanB64);
          const rawText = new TextDecoder().decode(decodedBytes);
          const encRecord = JSON.parse(rawText);
          return {
            ...encRecord,
            sha: f.sha,
            path: f.path
          };
        } catch (err) {
          console.warn("Could not read file record:", f.name, err);
          return null;
        }
      })
    )).filter(Boolean);

    loadedFiles = fileRecords.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    renderFiles(loadedFiles);
    statSync.textContent = "Synced";
  } catch (err) {
    fileStatus.textContent = `❌ ${err.message || "Failed to load files"}`;
    statSync.textContent = "Error";
  }
}

function renderFiles(files) {
  fileList.replaceChildren();
  const query = (searchInput?.value || "").toLowerCase().trim();
  const filtered = query ? files.filter((f) => f.name.toLowerCase().includes(query)) : files;

  const countStr = String(files.length);
  fileCount.textContent = countStr;
  statCount.textContent = countStr;

  const totalBytes = files.reduce((acc, f) => acc + (f.size || 0), 0);
  statSize.textContent = formatBytes(totalBytes);

  if (files.length === 0) {
    fileStatus.textContent = "Your vault is empty. Drag and drop or browse files to store them securely.";
    fileStatus.style.display = "block";
    return;
  }

  if (filtered.length === 0) {
    fileStatus.textContent = `No files matching "${query}".`;
    fileStatus.style.display = "block";
    return;
  }

  fileStatus.style.display = "none";

  filtered.forEach((file) => {
    const li = document.createElement("li");
    const icon = getFileIcon(file.mimeType, file.name);

    const infoDiv = document.createElement("div");
    infoDiv.style.display = "flex";
    infoDiv.style.alignItems = "center";
    infoDiv.style.gap = "0.75rem";
    infoDiv.style.minWidth = "0";

    const iconSpan = document.createElement("span");
    iconSpan.style.fontSize = "1.5rem";
    iconSpan.textContent = icon;

    const textDiv = document.createElement("div");
    textDiv.style.minWidth = "0";

    const nameStrong = document.createElement("strong");
    nameStrong.textContent = file.name;
    nameStrong.style.wordBreak = "break-all";

    const metaSmall = document.createElement("small");
    metaSmall.textContent = `${formatBytes(file.size)} · ${formatDate(file.updatedAt)} · `;
    const badge = document.createElement("span");
    badge.className = "vault-file-badge";
    badge.textContent = "AES-256";
    metaSmall.append(badge);

    textDiv.append(nameStrong, metaSmall);
    infoDiv.append(iconSpan, textDiv);

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "private-file-actions";

    const isPreviewable = file.mimeType === "application/pdf" ||
      file.mimeType?.startsWith("image/") ||
      file.mimeType?.startsWith("text/") ||
      file.name?.match(/\.(txt|md|js|ts|py|json|html|css|yaml|yml|sh|c|cpp|svg)$/i);

    if (isPreviewable) {
      const previewBtn = document.createElement("button");
      previewBtn.className = "button button-quiet";
      previewBtn.type = "button";
      previewBtn.textContent = "Preview";
      previewBtn.addEventListener("click", () => previewVaultFile(file, previewBtn));
      actionsDiv.append(previewBtn);
    }

    const downloadBtn = document.createElement("button");
    downloadBtn.className = "button button-quiet";
    downloadBtn.type = "button";
    downloadBtn.textContent = "Download ↘";
    downloadBtn.addEventListener("click", () => downloadVaultFile(file, downloadBtn));
    actionsDiv.append(downloadBtn);

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "button button-quiet";
    deleteBtn.type = "button";
    deleteBtn.style.color = "#f87171";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => deleteVaultFile(file, deleteBtn));
    actionsDiv.append(deleteBtn);

    li.append(infoDiv, actionsDiv);
    fileList.append(li);
  });
}

searchInput?.addEventListener("input", () => renderFiles(loadedFiles));
refreshBtn?.addEventListener("click", () => listVault());

// Decryption Helper
async function decryptFilePayload(fileRecord) {
  if (!window.VaultCrypto) throw new Error("Cryptographic engine not loaded.");
  const plainBytes = await VaultCrypto.decryptBytes(
    fileRecord.ciphertext,
    fileRecord.salt,
    fileRecord.iv,
    masterKey
  );
  return new Blob([plainBytes], { type: fileRecord.mimeType || "application/octet-stream" });
}

// Download File
async function downloadVaultFile(file, btn) {
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Decrypting…";

  try {
    const blob = await decryptFilePayload(file);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    alert(`Decryption failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

// Preview File
async function previewVaultFile(file, btn) {
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Decrypting…";

  try {
    if (currentPreviewBlobUrl) {
      URL.revokeObjectURL(currentPreviewBlobUrl);
      currentPreviewBlobUrl = null;
    }

    const blob = await decryptFilePayload(file);
    currentPreviewBlobUrl = URL.createObjectURL(blob);
    currentPreviewFile = file;

    modalTitle.textContent = file.name;
    modalMeta.textContent = `${formatBytes(file.size)} · ${file.mimeType}`;
    modalBody.replaceChildren();

    if (file.mimeType === "application/pdf" || file.name.endsWith(".pdf")) {
      const iframe = document.createElement("iframe");
      iframe.src = currentPreviewBlobUrl;
      modalBody.append(iframe);
    } else if (file.mimeType?.startsWith("image/")) {
      const img = document.createElement("img");
      img.src = currentPreviewBlobUrl;
      img.alt = file.name;
      modalBody.append(img);
    } else {
      const text = await blob.text();
      const pre = document.createElement("pre");
      pre.textContent = text;
      modalBody.append(pre);
    }

    modal.classList.add("is-open");
  } catch (err) {
    alert(`Could not preview file: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function closeModal() {
  modal.classList.remove("is-open");
  if (currentPreviewBlobUrl) {
    URL.revokeObjectURL(currentPreviewBlobUrl);
    currentPreviewBlobUrl = null;
  }
  currentPreviewFile = null;
  modalBody?.replaceChildren();
}

modalClose?.addEventListener("click", closeModal);
modal?.addEventListener("click", (e) => {
  if (e.target === modal) closeModal();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modal.classList.contains("is-open")) closeModal();
});

modalDownload?.addEventListener("click", () => {
  if (!currentPreviewFile || !currentPreviewBlobUrl) return;
  const a = document.createElement("a");
  a.href = currentPreviewBlobUrl;
  a.download = currentPreviewFile.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
});

// Delete File
async function deleteVaultFile(file, btn) {
  if (!confirm(`Permanently delete \"${file.name}\" from your private cloud vault?`)) {
    return;
  }

  btn.disabled = true;
  btn.textContent = "Deleting…";

  try {
    const endpoint = file.path.startsWith("contents/") ? file.path : `contents/${file.path}`;
    const resp = await githubApi(endpoint, {
      method: "DELETE",
      body: JSON.stringify({
        message: `vault: delete encrypted ${file.name}`,
        sha: file.sha
      })
    });

    if (!resp.ok) {
      throw new Error(`GitHub delete failed (${resp.status})`);
    }

    loadedFiles = loadedFiles.filter((f) => f.id !== file.id);
    renderFiles(loadedFiles);
  } catch (err) {
    alert(`Delete failed: ${err.message}`);
    btn.disabled = false;
    btn.textContent = "Delete";
  }
}

// Upload Handling
async function uploadSingleFile(file) {
  if (file.size > 25 * 1024 * 1024) {
    throw new Error(`File "${file.name}" exceeds the 25 MB limit for direct cloud sync.`);
  }
  setProgress(`Encrypting ${file.name} with AES-256-GCM…`);
  const buffer = await file.arrayBuffer();
  const plainBytes = new Uint8Array(buffer);

  const encrypted = await VaultCrypto.encryptBytes(plainBytes, masterKey);
  const fileId = "f_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);

  const record = {
    id: fileId,
    name: file.name,
    size: file.size,
    mimeType: file.type || "application/octet-stream",
    updatedAt: new Date().toISOString(),
    salt: encrypted.salt,
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext
  };

  setProgress(`Pushing encrypted file to subinz1/vault-storage…`);
  const recordJson = JSON.stringify(record);
  const recordBase64 = VaultCrypto.bytesToBase64(new TextEncoder().encode(recordJson));

  const folder = session.folder || "vault";
  const path = `${folder}/${fileId}.enc.json`;

  const resp = await githubApi(`contents/${path}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `vault: store encrypted file ${file.name}`,
      content: recordBase64
    })
  });

  if (!resp.ok) {
    const errorData = await resp.json().catch(() => ({}));
    throw new Error(errorData.message || `Upload failed with status ${resp.status}`);
  }
}

async function handleFilesUpload(filesList) {
  if (!filesList || filesList.length === 0) return;
  const files = Array.from(filesList);

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    try {
      await uploadSingleFile(file);
    } catch (err) {
      alert(`Failed to upload ${file.name}: ${err.message}`);
    }
  }

  setProgress("All files encrypted and synced to GitHub!");
  setTimeout(() => setProgress(""), 3000);
  await listVault();
}

// Dropzone interactions
dropzone?.addEventListener("click", () => fileInput?.click());
fileInput?.addEventListener("change", (e) => {
  handleFilesUpload(e.target.files);
  fileInput.value = "";
});

["dragenter", "dragover"].forEach((evt) => {
  dropzone?.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add("is-dragover");
  });
});

["dragleave", "drop"].forEach((evt) => {
  dropzone?.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove("is-dragover");
  });
});

dropzone?.addEventListener("drop", (e) => {
  e.preventDefault();
  handleFilesUpload(e.dataTransfer.files);
});

// Initial load
listVault();
