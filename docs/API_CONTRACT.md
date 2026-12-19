# Tandem API Contract

All endpoints return a standardized JSON envelope:
```json
{
  "status": "ok",
  "data": {},
  "meta": { "serverTime": "2026-12-19T18:25:00.000Z" }
}
```

## GET `?action=syncAll&token=<user_token>`
Returns `{ moods: [], habits: [], habitLogs: { "YYYY-MM-DD": { "habit_id": true } } }`.

## POST Actions (`Content-Type: text/plain;charset=utf-8`)
1. `logMood`: `{ date, score, tags, note }`
2. `saveHabitDef`: `{ id, name, emoji, startDate, targetDays, active }`
3. `archiveHabitDef`: `{ id }` (soft delete — sets `active = false`)
4. `toggleHabit`: `{ date, habitId, completed }`
