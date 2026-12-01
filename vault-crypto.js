/**
 * VaultCrypto - Zero-dependency Web Crypto & TOTP Engine
 * 1. RFC 6238 / RFC 4226 TOTP (Google/Apple Authenticator)
 * 2. PBKDF2 (SHA-256, 100,000 iter) Key Derivation
 * 3. AES-256-GCM Encryption/Decryption
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VaultCrypto = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  function bytesToBase64(bytes) {
    let binary = "";
    const len = bytes.byteLength;
    const chunkSize = 0x8000;
    for (let i = 0; i < len; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function base32Encode(buffer) {
    let bits = 0, value = 0, output = "";
    for (let i = 0; i < buffer.length; i++) {
      value = (value << 8) | buffer[i];
      bits += 8;
      while (bits >= 5) {
        output += BASE32[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
    return output;
  }

  function base32Decode(input) {
    const cleaned = String(input).toUpperCase().replace(/=+$/, "").replace(/[\s-]/g, "");
    let bits = 0, value = 0;
    const bytes = [];
    for (let i = 0; i < cleaned.length; i++) {
      const idx = BASE32.indexOf(cleaned[i]);
      if (idx === -1) throw new Error("Invalid base32 char: " + cleaned[i]);
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        bytes.push((value >>> (bits - 8)) & 255);
        bits -= 8;
      }
    }
    return new Uint8Array(bytes);
  }

  function generateTotpSecret(numBytes = 20) {
    return base32Encode(crypto.getRandomValues(new Uint8Array(numBytes)));
  }

  function getTotpUri(secretBase32, account = "subinz1", issuer = "SubinPortfolio") {
    const s = encodeURIComponent(secretBase32.replace(/[\s-]/g, ""));
    return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${s}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  }

  async function computeTotpCounter(secretBase32, counter) {
    const keyBytes = base32Decode(secretBase32);
    const hmacKey = await crypto.subtle.importKey(
      "raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]
    );
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setUint32(0, Math.floor(counter / 0x100000000), false);
    view.setUint32(4, counter >>> 0, false);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, buffer));
    const offset = sig[sig.length - 1] & 0x0f;
    const codeInt =
      ((sig[offset] & 0x7f) << 24) |
      ((sig[offset + 1] & 0xff) << 16) |
      ((sig[offset + 2] & 0xff) << 8) |
      (sig[offset + 3] & 0xff);
    return (codeInt % 1000000).toString().padStart(6, "0");
  }

  async function generateTotpCode(secretBase32, timeStepSeconds = 30) {
    const counter = Math.floor(Date.now() / 1000 / timeStepSeconds);
    return computeTotpCounter(secretBase32, counter);
  }

  async function verifyTotpCode(secretBase32, candidateCode, window = 1, timeStepSeconds = 30) {
    const cleaned = String(candidateCode || "").replace(/[\s-]/g, "");
    if (!/^\d{6}$/.test(cleaned)) return false;
    const currentCounter = Math.floor(Date.now() / 1000 / timeStepSeconds);
    for (let i = -window; i <= window; i++) {
      const code = await computeTotpCounter(secretBase32, currentCounter + i);
      if (code === cleaned) return true;
    }
    return false;
  }

  async function deriveKey(password, saltBytes, iterations = 100000) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
      keyMaterial, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
    );
  }

  async function encryptBytes(plainBytes, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plainBytes);
    return {
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(ciphertext))
    };
  }

  async function decryptBytes(ciphertextBase64, saltBase64, ivBase64, password) {
    const salt = base64ToBytes(saltBase64);
    const iv = base64ToBytes(ivBase64);
    const ciphertext = base64ToBytes(ciphertextBase64);
    const key = await deriveKey(password, salt);
    const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return new Uint8Array(decrypted);
  }

  async function encryptObject(obj, password) {
    const enc = new TextEncoder();
    return encryptBytes(enc.encode(JSON.stringify(obj)), password);
  }

  async function decryptObject(bundle, password) {
    const bytes = await decryptBytes(bundle.ciphertext, bundle.salt, bundle.iv, password);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  return {
    bytesToBase64, base64ToBytes, base32Encode, base32Decode,
    generateTotpSecret, getTotpUri, generateTotpCode, verifyTotpCode,
    deriveKey, encryptBytes, decryptBytes, encryptObject, decryptObject
  };
});
