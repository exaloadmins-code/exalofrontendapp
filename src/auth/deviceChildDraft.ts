/**
 * Clears a device onboarding draft once, when an authenticated parent has no child.
 * The draft is not uploaded.
 */

let clearDraft: (() => void) | null = null;
let draftGeneration = 0;

export function registerDeviceChildDraftCleaner(cleaner: (() => void) | null): void {
  clearDraft = cleaner;
}

export function deviceDraftGeneration(): number {
  return draftGeneration;
}

export function clearDeviceChildDraft(): void {
  draftGeneration += 1;
  clearDraft?.();
}
