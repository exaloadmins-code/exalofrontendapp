/**
 * Stable child avatar identifiers for AUTH-008 and backend validation.
 *
 * These match the existing onboarding portraits (TP-025…TP-030).
 * The value stored as `avatar_id` is the `id`, never a photograph or file path.
 * Unknown identifiers are not part of this catalogue. User-uploaded photographs
 * are not accepted.
 */

export const AVATAR_CATALOGUE = [
  { id: 'a1', assetPath: 'assets/avatars/avatar-1.png' },
  { id: 'a2', assetPath: 'assets/avatars/avatar-2.png' },
  { id: 'a3', assetPath: 'assets/avatars/avatar-3.png' },
  { id: 'a4', assetPath: 'assets/avatars/avatar-4.png' },
  { id: 'a5', assetPath: 'assets/avatars/avatar-5.png' },
  { id: 'a6', assetPath: 'assets/avatars/avatar-6.png' },
] as const;

export type AvatarCatalogueId = (typeof AVATAR_CATALOGUE)[number]['id'];

const AVATAR_IDS = new Set<string>(AVATAR_CATALOGUE.map((item) => item.id));

export function isApprovedAvatarId(value: string | null | undefined): value is AvatarCatalogueId {
  const id = value?.trim();
  return Boolean(id && AVATAR_IDS.has(id));
}
