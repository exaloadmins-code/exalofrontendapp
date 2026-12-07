/**
 * Drops in-memory learning handoff when the selected child changes.
 * Does not complete, submit, or delete the previous server session.
 */

import { advanceLearningEpoch } from '@/auth/learningContext';
import { clearTrainSelection } from '@/services/trainSelection';
import { clearArmedTrainRetry, clearTrainResult } from '@/services/trainResults';

export function releaseChildLearningState(): void {
  advanceLearningEpoch();
  clearTrainSelection();
  clearTrainResult();
  clearArmedTrainRetry();
}
