/**
 * Code.gs — Tandem API Entry Point & Action Router
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = params.action || "syncAll";
    const userId = resolveUserId(params.token);

    if (action === "syncAll") {
      return okResponse(readAllForUser(userId));
    }
    return errorResponse("UNKNOWN_ACTION", "Unsupported GET action: " + action);
  } catch (err) {
    return errorResponse("SERVER_ERROR", err.message);
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    const action = body.action;
    const userId = resolveUserId(body.token);
    const payload = body.payload || {};

    switch (action) {
      case "logMood":
        return okResponse(upsertMood(userId, payload));
      case "saveHabitDef":
        return okResponse(upsertHabitDef(userId, payload));
      case "archiveHabitDef":
        return okResponse(archiveHabitDef(userId, payload.id));
      case "toggleHabit":
        return okResponse(upsertHabitLog(userId, payload));
      default:
        return errorResponse("UNKNOWN_ACTION", "Unsupported POST action: " + action);
    }
  } catch (err) {
    return errorResponse("SERVER_ERROR", err.message);
  }
}
