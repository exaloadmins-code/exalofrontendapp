/**
 * Parent-accessible catalogue reads. Question-blueprint administration stays on
 * the administrator routes and is not used for ordinary learning.
 */

import { apiRequest } from '@/services/api/http';

export function listSubjects(): Promise<unknown[]> {
  return apiRequest<unknown[]>('/subjects');
}

export function listSubjectTopics(subjectId: number): Promise<unknown[]> {
  return apiRequest<unknown[]>(`/subjects/${subjectId}/topics`);
}

export function listTopicSubtopics(topicId: number): Promise<unknown[]> {
  return apiRequest<unknown[]>(`/topics/${topicId}/subtopics`);
}

export function listTestPatterns(): Promise<unknown[]> {
  return apiRequest<unknown[]>('/test-patterns');
}

export function listTestBlueprints(): Promise<unknown[]> {
  return apiRequest<unknown[]>('/test-blueprints');
}
