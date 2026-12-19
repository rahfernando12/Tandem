# Tandem Google Sheets Database Schema (Phase 1)

All tabs are created automatically on your first sync. Every row includes `user_id` so Phase 2 (Partner Sharing) requires zero migration.

| Sheet Tab | Columns | Composite Key |
| :--- | :--- | :--- |
| `MoodLogs` | `user_id`, `date`, `score`, `tags_json`, `note`, `updated_at` | `user_id + date` |
| `HabitDefs` | `user_id`, `habit_id`, `name`, `emoji`, `start_date`, `target_days`, `active`, `updated_at` | `user_id + habit_id` |
| `HabitLogs` | `user_id`, `date`, `habit_id`, `completed`, `updated_at` | `user_id + date + habit_id` |
