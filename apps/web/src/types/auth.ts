/** 认证成功后前端允许使用的当前用户信息。 */
export type AuthUser = {
  /** 用户的全局唯一标识。 */
  id: string;
  /** 用户登录手机号。 */
  phone: string;
  /** 工作区和账户菜单中展示的昵称。 */
  nickname: string;
};

/**
 * 验证码登录或刷新成功后的认证结果。
 * Refresh Token 不属于该类型，它始终由后端写入 HttpOnly Cookie。
 */
export type AuthSession = {
  /** 调用受保护接口时放入 Authorization 请求头的短期令牌。 */
  access_token: string;
  /** 当前后端只支持 Bearer 认证。 */
  token_type: 'Bearer';
  /** Access Token 剩余有效时间，单位为秒。 */
  expires_in: number;
  user: AuthUser;
};

/** 短信验证码发送请求。 */
export type SendSMSRequest = {
  phone: string;
};

export type SendSMSResponse = {
  /** 距离允许再次发送的时间，单位为秒。 */
  retry_after: number;
};

/** 验证码保留字符串形式，避免丢失开头的零。 */
export type LoginRequest = SendSMSRequest & {
  code: string;
};
