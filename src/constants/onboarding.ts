/**
 * Lovable onboarding catalogue — keep in lockstep with
 * C:\projects\exalo\src\pages\Onboarding.tsx
 */
import { AvatarAssets } from './assets';
import { AVATAR_CATALOGUE, type AvatarCatalogueId } from './avatarCatalogue';

export const ONBOARDING_TOTAL_STEPS = 5 as const;

export const ONBOARDING_YEARS = ['Year 4', 'Year 5', 'Year 6'] as const;
export type OnboardingYearOption = (typeof ONBOARDING_YEARS)[number];

export const ONBOARDING_SCHOOLS = [
  'King Edward VI Grammar School',
  "St Olave's Grammar School",
  'North London Collegiate School',
  'Westminster School',
  'Eton College',
  'Harrow School',
  'Tiffin School',
  "Tiffin Girls' School",
  'Henrietta Barnett School',
  "Queen Elizabeth's School, Barnet",
  "Wilson's School",
  'Sutton Grammar School',
  'Reading School',
  'Kendrick School',
  'Manchester Grammar School',
  'Latymer School',
  'City of London School',
  'Dulwich College',
  "St Paul's School",
] as const;

const AVATAR_SOURCES: Record<AvatarCatalogueId, number> = {
  a1: AvatarAssets.avatar1,
  a2: AvatarAssets.avatar2,
  a3: AvatarAssets.avatar3,
  a4: AvatarAssets.avatar4,
  a5: AvatarAssets.avatar5,
  a6: AvatarAssets.avatar6,
};

/** Same portraits and ids as `AVATAR_CATALOGUE`. The selection UI is unchanged. */
export const ONBOARDING_AVATARS = AVATAR_CATALOGUE.map((item) => ({
  id: item.id,
  source: AVATAR_SOURCES[item.id],
}));

export type OnboardingAvatarId = AvatarCatalogueId;

/**
 * Maps persisted `avatarId` (onboarding / profile) to an approved AvatarAssets source.
 * Returns null when missing or unknown — callers may show the intentional letter fallback.
 */
export function resolveAvatarSource(avatarId: string | null | undefined) {
  const id = avatarId?.trim();
  if (!id) {
    return null;
  }
  const match = ONBOARDING_AVATARS.find((item) => item.id === id);
  return match?.source ?? null;
}
