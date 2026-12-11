import { apiClient } from '@/api/client';
import type { ApiResponse } from '@/types/api';

export type CreationWork = {
  id: string;
  thread_id: string;
  image_index: number;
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
