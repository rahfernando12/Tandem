/**
 * auth.gs — Token resolution & privacy boundaries.
 * Phase 1 defaults to 'primary'. In Phase 2, add USER_TOKENS JSON to Script Properties:
 * Example: {"my-secret-pin": "husband", "wife-secret-pin": "wife"}
 */
function resolveUserId(token) {
  const raw = PropertiesService.getScriptProperties().getProperty("USER_TOKENS");
  if (!raw) {
    return String(token || "primary").trim() || "primary";
  }
  const map = JSON.parse(raw);
  const userId = map[String(token || "").trim()];
  if (!userId) {
    throw new Error("INVALID_TOKEN: Unrecognized user token.");
  }
  return userId;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function okResponse(data) {
  return jsonResponse({
    status: "ok",
    data: data,
    meta: { serverTime: new Date().toISOString() }
  });
}

function errorResponse(code, message) {
  return jsonResponse({
    status: "error",
    code: code,
    message: message,
    meta: { serverTime: new Date().toISOString() }
  });
}
