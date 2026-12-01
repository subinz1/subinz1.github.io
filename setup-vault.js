#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { execSync } = require("child_process");
const VaultCrypto = require("./vault-crypto.js");

function ask(question, isPassword = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    if (isPassword && process.stdin.isTTY) {
      process.stdout.write(question);
      let pass = "";
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding("utf8");

      const onData = (ch) => {
        if (ch === "\n" || ch === "\r" || ch === "\u0004") {
          process.stdin.setRawMode(false);
          process.stdin.removeListener("data", onData);
          process.stdout.write("\n");
          rl.close();
          resolve(pass);
        } else if (ch === "\u0003") {
          process.exit(1);
        } else if (ch === "\b" || ch === "\u007f") {
          if (pass.length > 0) {
            pass = pass.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else {
          pass += ch;
          process.stdout.write("*");
        }
      };
      process.stdin.on("data", onData);
    } else {
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    }
  });
}

async function main() {
  console.log("\n=======================================================");
  console.log("   🔒 SUBIN GEORGE - PRIVATE CLOUD VAULT 2FA SETUP");
  console.log("=======================================================\n");

  const secret = VaultCrypto.generateTotpSecret(20);
  const formattedSecret = secret.match(/.{1,4}/g).join(" ");
  const uri = VaultCrypto.getTotpUri(secret, "subinz1", "SubinVault");

  console.log("Step 1: Add this 2FA Secret Key to your Authenticator App");
  console.log("---------------------------------------------------------");
  console.log(`\n👉 Secret Key: \x1b[1m\x1b[32m${formattedSecret}\x1b[0m\n`);
  console.log("In Google Authenticator or Apple Passwords:");
  console.log("  1. Tap '+' -> 'Enter a setup key'");
  console.log("  2. Account Name: Subin Vault");
  console.log(`  3. Key: ${secret}`);
  console.log("  4. Type: Time-based\n");
  console.log(`Or open URI: ${uri}\n`);

  let verified = false;
  while (!verified) {
    const code = await ask("Step 2: Enter the 6-digit code shown in your Authenticator app: ");
    if (!/^[0-9]{6}$/.test(code)) {
      console.log("❌ Please enter exactly 6 numeric digits.\n");
      continue;
    }
    const isValid = await VaultCrypto.verifyTotpCode(secret, code, 1);
    if (isValid) {
      console.log("\n✅ 2FA Authenticator verified successfully!\n");
      verified = true;
    } else {
      console.log("❌ Invalid code. Please check that your phone clock is accurate and try again.\n");
    }
  }

  let githubToken = "";
  try {
    const detected = execSync("gh auth token", { encoding: "utf8" }).trim();
    if (detected) {
      console.log("Detected local GitHub CLI token (" + detected.slice(0, 4) + "...).");
      const useDetected = await ask("Use this GitHub token? [Y/n]: ");
      if (useDetected.toLowerCase() !== "n") {
        githubToken = detected;
      }
    }
  } catch (e) {}

  if (!githubToken) {
    githubToken = await ask("Step 3: Enter your GitHub Personal Access Token (repo scope): ", true);
  }

  console.log("\nStep 4: Create your Master Password");
  console.log("------------------------------------");
  let masterPassword = "";
  while (true) {
    const p1 = await ask("Create Master Password: ", true);
    if (p1.length < 8) {
      console.log("❌ Password must be at least 8 characters long.\n");
      continue;
    }
    const p2 = await ask("Confirm Master Password: ", true);
    if (p1 !== p2) {
      console.log("❌ Passwords do not match. Try again.\n");
      continue;
    }
    masterPassword = p1;
    break;
  }

  console.log("\n🔐 Encrypting credentials with PBKDF2 (100,000 rounds) + AES-256-GCM...");
  const payload = {
    repo: "subinz1/vault-storage",
    githubToken: githubToken,
    totpSecret: secret,
    createdAt: new Date().toISOString()
  };

  const encryptedBundle = await VaultCrypto.encryptObject(payload, masterPassword);

  const configPath = path.join(__dirname, "auth-config.js");
  const configContent = `window.PORTFOLIO_VAULT = Object.freeze({
  repoOwner: "subinz1",
  repoName: "vault-storage",
  vaultFolder: "vault",
  inactivityTimeoutMinutes: 15,
  authPayload: ${JSON.stringify(encryptedBundle, null, 2)}
});

window.PORTFOLIO_AUTH = Object.freeze({
  googleClientId: "677712628451-go2c9o99q55p3mfl4l911gebbsmlp0gn.apps.googleusercontent.com",
  driveFolderId: "1NVnKEEkTxHr0zSBdrNGSidZeOr2y4xAn",
  vault: window.PORTFOLIO_VAULT,
});
`;

  fs.writeFileSync(configPath, configContent, "utf8");
  console.log("✅ Encrypted credentials saved to auth-config.js.");

  const doDeploy = await ask("\nDeploy encrypted lock to GitHub Pages now? [Y/n]: ");
  if (doDeploy.toLowerCase() !== "n") {
    console.log("Pushing to GitHub Pages...");
    try {
      execSync('git add auth-config.js login/ styles.css && git commit -m "feat(vault): lock vault with 2FA authenticator encryption" && git push origin main', {
        cwd: __dirname,
        stdio: "inherit"
      });
      console.log("\n🚀 DEPLOYED SUCCESSFULLY!");
    } catch (err) {
      console.log("Git push notice:", err.message);
    }
  }

  console.log("\n=======================================================");
  console.log("🎉 ALL SET! YOUR PRIVATE VAULT IS SECURED.");
  console.log("👉 Go to: https://subinz1.github.io/login/");
  console.log("👉 Unlock with your Master Password + 6-digit Authenticator code.");
  console.log("=======================================================\n");
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
