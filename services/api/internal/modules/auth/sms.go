package auth

import (
	"context"
	"errors"
	"net/http"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
	apperrors "github.com/Infinitefft/Eterion/services/api/internal/shared/errors"
	openapi "github.com/alibabacloud-go/darabonba-openapi/v2/client"
	pnvs "github.com/alibabacloud-go/dypnsapi-20170525/v4/client"
	"github.com/alibabacloud-go/tea/dara"
	"github.com/alibabacloud-go/tea/tea"
)

const smsInterval = 60

type SMS interface {
	Send(context.Context, string) error
	Verify(context.Context, string, string) error
}

type aliyunSMS struct {
	client         *pnvs.Client
	sign, template string
}

func NewAliyunSMS(cfg config.SMSConfig) (SMS, error) {
	client, err := pnvs.NewClient(&openapi.Config{
		AccessKeyId:     &cfg.AccessKeyID,
		AccessKeySecret: &cfg.AccessKeySecret,
		Endpoint:        dara.String("dypnsapi.aliyuncs.com"),
		ConnectTimeout:  dara.Int(2000),
		ReadTimeout:     dara.Int(5000),
	})
	if err != nil {
		return nil, err
	}
	return &aliyunSMS{client: client, sign: cfg.SignName, template: cfg.TemplateCode}, nil
}

func (s *aliyunSMS) Send(ctx context.Context, phone string) error {
	resp, err := s.client.SendSmsVerifyCodeWithContext(ctx, &pnvs.SendSmsVerifyCodeRequest{
		PhoneNumber:   &phone,
		CountryCode:   dara.String("86"),
		SignName:      &s.sign,
		TemplateCode:  &s.template,
		TemplateParam: dara.String(`{"code":"##code##","min":"5"}`),
		CodeLength:    dara.Int64(6),
		CodeType:      dara.Int64(1),
		ValidTime:     dara.Int64(300),
		Interval:      dara.Int64(smsInterval),
	}, &dara.RuntimeOptions{})
	if err != nil || resp == nil || resp.Body == nil {
		return smsError(err, "")
	}
	if code := dara.StringValue(resp.Body.Code); code != "OK" || !dara.BoolValue(resp.Body.Success) {
		return smsError(nil, code)
	}
	return nil
}

func (s *aliyunSMS) Verify(ctx context.Context, phone, code string) error {
	resp, err := s.client.CheckSmsVerifyCodeWithContext(ctx, &pnvs.CheckSmsVerifyCodeRequest{
		PhoneNumber: &phone,
		CountryCode: dara.String("86"),
		VerifyCode:  &code,
	}, &dara.RuntimeOptions{})
	if err != nil || resp == nil || resp.Body == nil {
		var sdkErr *tea.SDKError
		if errors.As(err, &sdkErr) && dara.StringValue(sdkErr.Code) == "isv.ValidateFail" {
			return invalidSMSCode()
		}
		return smsError(err, "")
	}
	body := resp.Body
	if dara.StringValue(body.Code) == "isv.ValidateFail" {
		return invalidSMSCode()
	}
	if dara.StringValue(body.Code) != "OK" || !dara.BoolValue(body.Success) || body.Model == nil {
		return smsError(nil, dara.StringValue(body.Code))
	}
	switch dara.StringValue(body.Model.VerifyResult) {
	case "PASS":
		return nil
	case "UNKNOWN":
		return invalidSMSCode()
	default:
		return smsError(nil, "")
	}
}

func invalidSMSCode() error {
	return apperrors.New(http.StatusUnauthorized, "AUTH_SMS_CODE_INVALID", "验证码错误或已过期", "CHECK_CODE")
}

// SDK 错误可能包含请求参数，只提取错误码。
func smsError(err error, code string) error {
	var sdkErr *tea.SDKError
	if errors.As(err, &sdkErr) {
		code = dara.StringValue(sdkErr.Code)
	}
	switch code {
	case "FREQUENCY_FAIL", "isv.BUSINESS_LIMIT_CONTROL", "isv.FREQUENCY_FAIL":
		return apperrors.New(http.StatusTooManyRequests, "AUTH_SMS_SEND_LIMITED", "操作过于频繁，请稍后再试", "RETRY_LATER")
	default:
		return apperrors.New(http.StatusServiceUnavailable, "AUTH_SMS_UNAVAILABLE", "短信服务暂时不可用", "RETRY_LATER")
	}
}
