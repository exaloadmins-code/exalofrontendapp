/**
 * Practice start. Session question, answer, and result calls stay on the session id.
 */

import { apiRequest } from '@/services/api/http';

export type PracticeStartResponse = {
  session_id: number;
  total_questions: number;
};

export function startPractice(
  childProfileId: number,
  subtopicId: number,
): Promise<PracticeStartResponse> {
  return apiRequest<PracticeStartResponse>('/practice/start', {
    method: 'POST',
    body: JSON.stringify({
      child_profile_id: childProfileId,
      subtopic_id: subtopicId,
    }),
  });
}
