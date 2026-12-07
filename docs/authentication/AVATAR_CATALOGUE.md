# Child avatar catalogue

AUTH-007 records the identifiers the app already uses. AUTH-008 and later backend validation should accept only these ids. The backend does not reject an unknown id yet.

Photographs are not part of the catalogue. `avatar_id` stores the id string, not a file path and not image data.

| Id | Asset | Current onboarding control |
| --- | --- | --- |
| `a1` | `assets/avatars/avatar-1.png` | Selectable |
| `a2` | `assets/avatars/avatar-2.png` | Selectable |
| `a3` | `assets/avatars/avatar-3.png` | Selectable |
| `a4` | `assets/avatars/avatar-4.png` | Selectable |
| `a5` | `assets/avatars/avatar-5.png` | Selectable |
| `a6` | `assets/avatars/avatar-6.png` | Selectable |

The source list is `AVATAR_CATALOGUE` in `src/constants/avatarCatalogue.ts`. The onboarding grid still renders those six portraits and still saves the same id into the local profile. That local id is not parent ownership and is not sent to `POST /auth/bootstrap`.

`assets/miscellaneous/avatar.png` is a separate portrait and is not a selectable id.
