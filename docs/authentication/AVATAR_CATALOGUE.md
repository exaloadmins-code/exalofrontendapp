# Child avatar catalogue

AUTH-007 records the identifiers the app already uses. AUTH-008 sends those ids on child create and update. The API accepts only `a1` through `a6`, and still accepts a missing or null avatar. Unknown ids, photographs, and data URLs are rejected.

Photographs are not part of the catalogue. `avatar_id` stores the id string, not a file path and not image data.

| Id | Asset | Current onboarding control |
| --- | --- | --- |
| `a1` | `assets/avatars/avatar-1.png` | Selectable |
| `a2` | `assets/avatars/avatar-2.png` | Selectable |
| `a3` | `assets/avatars/avatar-3.png` | Selectable |
| `a4` | `assets/avatars/avatar-4.png` | Selectable |
| `a5` | `assets/avatars/avatar-5.png` | Selectable |
| `a6` | `assets/avatars/avatar-6.png` | Selectable |

The source list is `AVATAR_CATALOGUE` in `src/constants/avatarCatalogue.ts`. The onboarding grid still renders those six portraits. The chosen id is sent to `POST /me/children` or `PATCH /me/children/{child_profile_id}` after the parent finishes the form. A local draft is not a child and is not sent to `POST /auth/bootstrap`.

`assets/miscellaneous/avatar.png` is a separate portrait and is not a selectable id.
