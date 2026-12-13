import { apiClient, publicApiClient } from '@/api/client';
import { useAuthStore } from '@/store/auth-store';
import type { ApiResponse } from '@/types/api';
import type {
  AuthSession,
  AuthUser,
  LoginRequest,
  SendSMSRequest,
  SendSMSResponse,
} from '@/types/auth';

/** 发送登录验证码；倒计时以服务端返回的秒数为准。 */
export async function sendSMS(payload: SendSMSRequest) {
  const response = await publicApiClient.post<ApiResponse<SendSMSResponse>>(
    '/auth/sms/send',
    payload,
  );
  return response.data.data;
}

/** 验证手机号与验证码，首次成功时后端自动注册。 */
export async function login(payload: LoginRequest) {
  const response = await publicApiClient.post<ApiResponse<AuthSession>>('/auth/login', payload);
  return response.data.data;
}

/** 使用当前 Access Token 获取后端确认过的用户信息。 */
export async function getCurrentUser() {
  const response = await apiClient.get<ApiResponse<AuthUser>>('/auth/me');
  return response.data.data;
}

/** 撤销当前后端会话，并由后端清除 Refresh Token Cookie。 */
export async function logout() {
  const { sessionVersion } = useAuthStore.getState();
  await publicApiClient.post('/auth/logout');
  const current = useAuthStore.getState();
  if (current.sessionVersion === sessionVersion) {
    current.clearSession();
  }
}
