package config

import (
	"errors"
	"os"
	"regexp"
	"strings"
)

type SMSConfig struct {
	AccessKeyID, AccessKeySecret string
	SignName, TemplateCode       string
	Phones                       map[string]bool
}

var phonePattern = regexp.MustCompile("^1[3-9][0-9]{9}$")

func ValidPhone(phone string) bool { return phonePattern.MatchString(phone) }

func loadSMS() (SMSConfig, error) {
	cfg := SMSConfig{
		AccessKeyID:     strings.TrimSpace(os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_ID")),
		AccessKeySecret: strings.TrimSpace(os.Getenv("ALIBABA_CLOUD_ACCESS_KEY_SECRET")),
		SignName:        strings.TrimSpace(os.Getenv("ALIYUN_SMS_SIGN_NAME")),
		TemplateCode:    strings.TrimSpace(os.Getenv("ALIYUN_SMS_TEMPLATE_CODE")),
		Phones:          make(map[string]bool),
	}
	if cfg.AccessKeyID == "" || cfg.AccessKeySecret == "" || cfg.SignName == "" || cfg.TemplateCode == "" {
		return SMSConfig{}, errors.New("Alibaba Cloud credentials, ALIYUN_SMS_SIGN_NAME and ALIYUN_SMS_TEMPLATE_CODE are required")
	}
	for _, raw := range strings.Split(os.Getenv("AUTH_PHONE_WHITELIST"), ",") {
		phone := strings.TrimSpace(raw)
		if !ValidPhone(phone) {
			return SMSConfig{}, errors.New("AUTH_PHONE_WHITELIST must contain valid mainland China phone numbers")
		}
		cfg.Phones[phone] = true
	}
	return cfg, nil
}
