const MINIAPP_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const SCOPES = ["user_info", "camera"];

if (window.superapp && typeof window.superapp.addListener === "function") {
  window.superapp.addListener("paramsUpdated", function (params) {
    log("Params received: " + JSON.stringify(params));
  });
}

function log(msg, type = "info") {
  const logEl = document.getElementById("debugLog");
  const time = new Date().toLocaleTimeString();
  const prefix = type === "error" ? "❌" : type === "success" ? "✅" : "ℹ️";
  logEl.textContent += `[${time}] ${prefix} ${msg}\n`;
  logEl.scrollTop = logEl.scrollHeight;
  console.log(`[${type}] ${msg}`);
}

function toggleDebug() {
  const logEl = document.getElementById("debugLog");
  const btn = document.getElementById("debugToggle");
  const copyBtn = document.getElementById("copyLogBtn");
  logEl.style.display = logEl.style.display === "none" ? "block" : "none";
  btn.textContent = logEl.style.display === "none" ? "📋 Show Debug Log" : "📋 Hide Debug Log";
  copyBtn.style.display = logEl.style.display === "none" ? "none" : "block";
}

function copyDebugLog() {
  const logEl = document.getElementById("debugLog");
  const text = logEl.textContent;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      const btn = document.getElementById("copyLogBtn");
      btn.textContent = "✅ Copied!";
      setTimeout(() => {
        btn.textContent = "📋 Copy Log";
      }, 2000);
    });
  } else {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    const btn = document.getElementById("copyLogBtn");
    btn.textContent = "✅ Copied!";
    setTimeout(() => {
      btn.textContent = "📋 Copy Log";
    }, 2000);
  }
}

function showLoading(msg) {
  document.getElementById("statusLoading").style.display = "";
  document.getElementById("statusError").style.display = "none";
  document.getElementById("userCard").style.display = "none";
  document.getElementById("scopesCard").style.display = "none";
  document.getElementById("loadingMsg").textContent = msg;
}

function showError(msg, detail) {
  document.getElementById("statusLoading").style.display = "none";
  document.getElementById("statusError").style.display = "";
  document.getElementById("userCard").style.display = "none";
  document.getElementById("errorMsg").textContent = msg;
  document.getElementById("errorDetail").textContent = detail || "";
  document.getElementById("retryBtn").style.display = "block";
}

function showUserInfo(userInfo, approvedScopes) {
  document.getElementById("statusLoading").style.display = "none";
  document.getElementById("statusError").style.display = "none";
  document.getElementById("userCard").style.display = "";
  document.getElementById("scopesCard").style.display = "";

  const avatarEl = document.getElementById("avatarEl");
  if (userInfo.profilePictureUrl) {
    avatarEl.innerHTML =
      '<img src="' + userInfo.profilePictureUrl + '" onerror="this.parentElement.textContent=\'👤\'" />';
  }
  document.getElementById("userName").textContent = userInfo.fullName || userInfo.userName || "Unknown User";

  const fields = [
    ["User ID", userInfo.userId],
    ["Full Name", userInfo.fullName],
    ["Username", userInfo.userName],
    ["Email", userInfo.email],
    [
      "Phone",
      userInfo.phoneCountryCode
        ? "+" + userInfo.phoneCountryCode + " " + userInfo.phoneNumber
        : userInfo.phoneNumber,
    ],
    ["eKYC Status", userInfo.ekycStatus],
    ["eKYC Name", userInfo.ekycFullName],
    ["SSO User", userInfo.isSso ? "Yes" : "No"],
  ].filter((r) => r[1] !== undefined && r[1] !== null && r[1] !== "");

  document.getElementById("userInfoRows").innerHTML = fields
    .map(
      (r) =>
        '<div class="info-row"><span class="info-label">' +
        r[0] +
        '</span><span class="info-value">' +
        r[1] +
        "</span></div>",
    )
    .join("");

  const scopes = approvedScopes || SCOPES;
  document.getElementById("scopesList").innerHTML = scopes
    .map((s) => '<span class="scope-tag">' + s + "</span>")
    .join("");
}

function logApiTrace(data) {
  const trace = data && data._apiTrace;
  if (!Array.isArray(trace)) return;
  trace.forEach(function (t) {
    if (!t) return;
    const req = t.request || {};
    const res = t.response || {};
    log(
      "API " + t.step + ": " + req.method + " " + req.url +
        " | Headers: " + JSON.stringify(req.headers) +
        " | Body: " + JSON.stringify(req.body) +
        " → Status: " + res.statusCode +
        " | Response: " + JSON.stringify(res.body),
    );
  });
}

async function startConsentFlow() {
  if (!window.superapp || typeof window.superapp.call !== "function") {
    showError(
      "Bridge not available",
      "window.superapp bridge failed to load. Ensure miniapp-script/mini-app-bridge.js is included before script.js.",
    );
    return;
  }

  // Identity/auth live in meta (per bridge README); business data stays in params.
  window.superapp.setDefaultMeta({ miniAppId: MINIAPP_ID });
  log("Default metadata set (miniAppId)");

  showLoading("Requesting authorization...");
  try {
    log("=== Starting Consent Flow ===");
    log("Miniapp ID: " + MINIAPP_ID + ", Scopes: " + SCOPES.join(", "));

    const authData = await window.superapp.call("superAppConsent", "requestAuth", { scopes: SCOPES });
    logApiTrace(authData);
    const { authCode, accessToken, approvedScopes } = authData;
    log(
      "Auth: code=" +
        (authCode || "NONE") +
        ", token=" +
        (accessToken ? "YES" : "NO") +
        ", scopes=" +
        JSON.stringify(approvedScopes),
      "success",
    );
    if (!authCode) throw new Error("No authCode from bridge");
    if (!accessToken) throw new Error("No accessToken from bridge");

    window.superapp.setDefaultMeta({ miniAppId: MINIAPP_ID, authorization: "Bearer " + accessToken });
    log("Default metadata updated (miniAppId, authorization)");

    showLoading("Exchanging authorization code...");
    const tokenData = await window.superapp.call("superAppConsent", "exchangeToken", { authCode });
    logApiTrace(tokenData);
    const miniappToken = tokenData.accessToken || tokenData.miniappAccessToken;
    log("Token exchange: " + (miniappToken ? "YES" : "NO"), "success");
    if (!miniappToken) throw new Error("No access token from exchange");

    window.superapp.setDefaultMeta({ miniAppId: MINIAPP_ID, authorization: "Bearer " + miniappToken });

    showLoading("Loading user info...");
    const userData = await window.superapp.call("superAppConsent", "getUserInfo", {});
    logApiTrace(userData);
    log("User info: " + JSON.stringify(userData), "success");
    if (!userData) throw new Error("No user info from bridge");

    log("=== Consent Flow Complete ===", "success");
    showUserInfo(userData, approvedScopes);
  } catch (err) {
    const msg = (typeof err === "string" ? err : err.error || err.message) || "Unknown error";
    const detail = typeof err === "object" ? JSON.stringify(err, null, 2) : String(err);
    log("Flow failed: " + msg, "error");
    showError(msg, detail);
  }
}

log("Test MiniApp loaded");
log("Auto-starting consent flow...");
startConsentFlow();
