/**
 * Child analytics. Archived children remain readable. This does not start learning.
 */

import { apiRequest } from '@/services/api/http';

export type ChildDashboard = {
  child_profile_id: number;
  practice: {
    total_sessions: number;
    average_score_percent: number | null;
  };
  focus: {
    total_sessions: number;
    average_accuracy_percent: number | null;
    average_time_per_question_seconds: number | null;
    weakest_topics: unknown[];
    strongest_topics: unknown[];
  };
  test: {
    total_sessions: number;
    average_score_percent: number | null;
    best_score_percent: number | null;
    recent_tests: {
      session_id: number;
      score_percentage: number;
      total_questions: number;
      completed_at: string;
    }[];
  };
};

export function getChildDashboard(childProfileId: number): Promise<ChildDashboard> {
  return apiRequest<ChildDashboard>(
    `/analytics/dashboard?child_profile_id=${childProfileId}`,
  );
}
