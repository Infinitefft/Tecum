import { z } from 'zod';

import type { LoginRequest } from '@/types/auth';

export const loginSchema = z.object({
  phone: z
    .string()
    .refine((value) => /^1[3-9][0-9]{9}$/.test(value.trim()), '请输入有效的中国大陆手机号'),
  code: z.string().regex(/^[0-9]{6}$/, '请输入 6 位数字验证码'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export function normalizeLoginPayload(values: LoginFormValues): LoginRequest {
  return { phone: values.phone.trim(), code: values.code };
}
