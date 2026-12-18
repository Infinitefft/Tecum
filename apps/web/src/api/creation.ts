import { apiClient } from '@/api/client';
import type { ApiResponse } from '@/types/api';

export type CreationTemplate = {
  id: string;
  category: string;
  title: string;
  prompt: string;
  width: number;
  height: number;
  url: string;
};

export async function listTemplateCategories(signal: AbortSignal) {
  const response = await apiClient.get<ApiResponse<string[]>>('/creation/template-categories', { signal });
  return response.data.data;
}

export async function listTemplates(category: string | undefined, signal: AbortSignal) {
  const response = await apiClient.get<ApiResponse<CreationTemplate[]>>('/creation/templates', {
    params: { category }, signal,
  });
  return response.data.data;
}

export type CreationWork = {
  id: string;
  thread_id: string;
  image_index: number;
  width: number | null;
  height: number | null;
  prompt: string;
  created_at: string;
  url: string;
};

export async function listCreationImages(signal?: AbortSignal) {
  const response = await apiClient.get<ApiResponse<CreationWork[]>>('/creation/images', { signal });
  return response.data.data;
}

export async function deleteCreationImage(threadId: string, imageId: string) {
  await apiClient.delete(`/chat/${encodeURIComponent(threadId)}/images/${encodeURIComponent(imageId)}`);
}
