package auth

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/config"
	apperrors "github.com/Infinitefft/Eterion/services/api/internal/shared/errors"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type authTestRepository struct {
	tokens    map[string]*RefreshToken
	session   *AuthSession
	user      *User
	findErr   error
	revokeErr error
	revokes   int
}

func (r *authTestRepository) CreateUserAndSession(context.Context, *User, *AuthSession, *RefreshToken) error {
	panic("unexpected session creation")
}

func (r *authTestRepository) CreateSession(context.Context, *AuthSession, *RefreshToken) error {
	panic("unexpected session creation")
}

func (r *authTestRepository) FindUserByPhone(context.Context, string) (*User, error) {
	panic("unexpected phone lookup")
}

func (r *authTestRepository) FindUserByID(_ context.Context, id uuid.UUID) (*User, error) {
	if r.user == nil || r.user.ID != id {
		return nil, ErrNotFound
	}
	return r.user, nil
}

func (r *authTestRepository) FindSessionByID(_ context.Context, id uuid.UUID) (*AuthSession, error) {
	if r.session == nil || r.session.ID != id {
		return nil, ErrNotFound
	}
	return r.session, nil
}

func (r *authTestRepository) FindRefreshToken(_ context.Context, tokenHash string) (*RefreshToken, error) {
	if r.findErr != nil {
		return nil, r.findErr
	}
	token, ok := r.tokens[tokenHash]
	if !ok {
		return nil, ErrNotFound
	}
	return token, nil
}

func (r *authTestRepository) RevokeSessionAndTokens(_ context.Context, sessionID uuid.UUID, revokedAt time.Time) error {
	if r.revokeErr != nil {
		return r.revokeErr
	}
	r.revokes++
	r.session.RevokedAt = &revokedAt
	for _, token := range r.tokens {
		if token.SessionID == sessionID {
			token.RevokedAt = &revokedAt
		}
	}
	return nil
}

func newAuthTestService(t *testing.T) (*Service, *authTestRepository, string, time.Time) {
	t.Helper()
	now := time.Date(2026, time.September, 19, 12, 0, 0, 0, time.UTC)
	rawToken, err := GenerateRefreshToken()
	if err != nil {
		t.Fatal(err)
	}
	userID := uuid.New()
	sessionID := uuid.New()
	repository := &authTestRepository{
		tokens: map[string]*RefreshToken{
			HashRefreshToken(rawToken): {
				ID:        uuid.New(),
				SessionID: sessionID,
				TokenHash: HashRefreshToken(rawToken),
				ExpiresAt: now.Add(24 * time.Hour),
			},
		},
		session: &AuthSession{ID: sessionID, UserID: userID, ExpiresAt: now.Add(24 * time.Hour)},
		user:    &User{ID: userID, Phone: "13800138000", Nickname: "Tester", Status: UserStatusActive},
	}
	service := NewService(repository, NewTokenManager("test-secret-with-at-least-thirty-two-characters", "test", "web", 15*time.Minute), 24*time.Hour, nil, nil)
	service.now = func() time.Time { return now }
	return service, repository, rawToken, now
}

func TestRefreshReusesCurrentTokenConcurrently(t *testing.T) {
	service, repository, rawToken, _ := newAuthTestService(t)
	var results [2]*AuthResult
	var errs [2]error
	var wait sync.WaitGroup
	for i := range results {
		wait.Add(1)
		go func(index int) {
			defer wait.Done()
			results[index], errs[index] = service.Refresh(context.Background(), rawToken)
		}(i)
	}
	wait.Wait()

	for i, err := range errs {
		if err != nil {
			t.Fatalf("refresh %d failed: %v", i, err)
		}
		if results[i].Response.AccessToken == "" || results[i].RefreshToken != rawToken {
			t.Fatalf("refresh %d did not preserve the current refresh token", i)
		}
	}
	if len(repository.tokens) != 1 || repository.tokens[HashRefreshToken(rawToken)].UsedAt != nil || repository.revokes != 0 {
		t.Fatal("refresh changed the refresh token or revoked the session")
	}
}

func TestHistoricalUsedTokenCannotRefreshOrLogoutCurrentSession(t *testing.T) {
	service, repository, oldToken, now := newAuthTestService(t)
	usedAt := now.Add(-time.Minute)
	repository.tokens[HashRefreshToken(oldToken)].UsedAt = &usedAt
	currentToken, err := GenerateRefreshToken()
	if err != nil {
		t.Fatal(err)
	}
	repository.tokens[HashRefreshToken(currentToken)] = &RefreshToken{
		ID: uuid.New(), SessionID: repository.session.ID,
		TokenHash: HashRefreshToken(currentToken), ExpiresAt: repository.session.ExpiresAt,
	}

	_, err = service.Refresh(context.Background(), oldToken)
	var appErr *apperrors.Error
	if !errors.As(err, &appErr) || appErr.Code != "AUTH_REFRESH_REUSED" {
		t.Fatalf("used token should be rejected as reused, got %v", err)
	}
	if err := service.Logout(context.Background(), oldToken); err != nil {
		t.Fatal(err)
	}
	if repository.revokes != 0 {
		t.Fatal("historical used token revoked the current session")
	}
	if _, err := service.Refresh(context.Background(), currentToken); err != nil {
		t.Fatalf("current token stopped working: %v", err)
	}
	if err := service.Logout(context.Background(), currentToken); err != nil {
		t.Fatal(err)
	}
	if err := service.Logout(context.Background(), currentToken); err != nil {
		t.Fatal(err)
	}
	if repository.revokes != 1 {
		t.Fatalf("logout should revoke once, got %d", repository.revokes)
	}
}

func TestRefreshRejectsRevokedExpiredOrDisabledSession(t *testing.T) {
	tests := []struct {
		name   string
		change func(*authTestRepository, string, time.Time)
		code   string
	}{
		{
			name: "revoked token",
			change: func(repository *authTestRepository, rawToken string, now time.Time) {
				repository.tokens[HashRefreshToken(rawToken)].RevokedAt = &now
			},
			code: "AUTH_REFRESH_INVALID",
		},
		{
			name: "expired token",
			change: func(repository *authTestRepository, rawToken string, now time.Time) {
				repository.tokens[HashRefreshToken(rawToken)].ExpiresAt = now
			},
			code: "AUTH_REFRESH_EXPIRED",
		},
		{
			name: "revoked session",
			change: func(repository *authTestRepository, _ string, now time.Time) {
				repository.session.RevokedAt = &now
			},
			code: "AUTH_REFRESH_INVALID",
		},
		{
			name: "expired session",
			change: func(repository *authTestRepository, _ string, now time.Time) {
				repository.session.ExpiresAt = now
			},
			code: "AUTH_REFRESH_EXPIRED",
		},
		{
			name: "disabled user",
			change: func(repository *authTestRepository, _ string, _ time.Time) {
				repository.user.Status = UserStatusDisabled
			},
			code: "AUTH_ACCOUNT_DISABLED",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			service, repository, rawToken, now := newAuthTestService(t)
			test.change(repository, rawToken, now)
			_, err := service.Refresh(context.Background(), rawToken)
			var appErr *apperrors.Error
			if !errors.As(err, &appErr) || appErr.Code != test.code {
				t.Fatalf("want %s, got %v", test.code, err)
			}
			if repository.revokes != 0 {
				t.Fatal("refresh should not change session state")
			}
		})
	}
}

func TestRefreshAndLogoutHTTP(t *testing.T) {
	service, repository, rawToken, _ := newAuthTestService(t)
	handler, err := NewHandler(service, config.Config{
		RefreshCookieName: "eterion_rt",
		AllowedOrigins:    []string{"http://localhost:5173"},
	}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	gin.SetMode(gin.TestMode)
	router := gin.New()
	handler.RegisterRoutes(router.Group("/api"))
	cookie := &http.Cookie{Name: "eterion_rt", Value: rawToken}

	request := httptest.NewRequest(http.MethodPost, "/api/auth/refresh", nil)
	request.Header.Set("Origin", "http://localhost:5173")
	request.AddCookie(cookie)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusOK || response.Header().Get("Set-Cookie") != "" {
		t.Fatalf("refresh should return 200 without Set-Cookie, got %d / %q", response.Code, response.Header().Get("Set-Cookie"))
	}

	request = httptest.NewRequest(http.MethodPost, "/api/auth/refresh", nil)
	response = httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized || response.Header().Get("Set-Cookie") != "" {
		t.Fatalf("failed refresh should not change the cookie, got %d / %q", response.Code, response.Header().Get("Set-Cookie"))
	}

	request = httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
	request.Header.Set("Origin", "http://untrusted.example")
	request.AddCookie(cookie)
	response = httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusForbidden || repository.revokes != 0 {
		t.Fatalf("untrusted origin should not log out, got %d / %d revocations", response.Code, repository.revokes)
	}

	repository.findErr = errors.New("database unavailable")
	request = httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
	request.Header.Set("Origin", "http://localhost:5173")
	request.AddCookie(cookie)
	response = httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusInternalServerError || response.Header().Get("Set-Cookie") != "" {
		t.Fatalf("database failure should remain retryable, got %d / %q", response.Code, response.Header().Get("Set-Cookie"))
	}
	repository.findErr = nil

	request = httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
	request.Header.Set("Origin", "http://localhost:5173")
	request.AddCookie(cookie)
	response = httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent || repository.revokes != 1 || response.Header().Get("Set-Cookie") == "" {
		t.Fatalf("cookie-only logout should revoke and clear cookie, got %d / %d / %q", response.Code, repository.revokes, response.Header().Get("Set-Cookie"))
	}

	request = httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
	response = httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent || response.Header().Get("Set-Cookie") == "" {
		t.Fatalf("missing-cookie logout should be idempotent, got %d / %q", response.Code, response.Header().Get("Set-Cookie"))
	}
}

type loginRepository struct {
	*authTestRepository
	conflict *User
}

func (r *loginRepository) FindUserByPhone(_ context.Context, phone string) (*User, error) {
	if r.user == nil || r.user.Phone != phone {
		return nil, ErrNotFound
	}
	return r.user, nil
}

func (r *loginRepository) CreateUserAndSession(ctx context.Context, u *User, s *AuthSession, rt *RefreshToken) error {
	if r.conflict != nil {
		r.user = r.conflict
		return ErrPhoneExists
	}
	r.user = u
	return r.CreateSession(ctx, s, rt)
}

func (r *loginRepository) CreateSession(_ context.Context, s *AuthSession, rt *RefreshToken) error {
	r.session = s
	r.tokens[rt.TokenHash] = rt
	return nil
}

func TestSMSLoginHTTP(t *testing.T) {
	service, repo, _, _ := newAuthTestService(t)
	original := repo.user
	repo.user = nil
	repo.session = nil
	loginRepo := &loginRepository{authTestRepository: repo}
	service.repository = loginRepo
	service.phones = map[string]bool{original.Phone: true}

	// Exercise the official SDK without sending an SMS.
	calls := make(chan string, 10)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		action := r.Header.Get("X-Acs-Action")
		calls <- action
		if r.FormValue("PhoneNumber") != original.Phone {
			t.Error("unexpected phone")
		}
		switch action {
		case "SendSmsVerifyCode":
			if r.FormValue("Interval") != "60" || r.FormValue("ValidTime") != "300" || r.FormValue("TemplateParam") != `{"code":"##code##","min":"5"}` {
				t.Error("unexpected SMS parameters")
			}
			io.WriteString(w, `{"Code":"OK","Success":true}`)
		case "CheckSmsVerifyCode":
			switch r.FormValue("VerifyCode") {
			case "012345":
				io.WriteString(w, `{"Code":"OK","Success":true,"Model":{"VerifyResult":"PASS"}}`)
			case "111111":
				io.WriteString(w, `{"Code":"OK","Success":true,"Model":{"VerifyResult":"UNKNOWN"}}`)
			case "222222":
				w.WriteHeader(400)
				io.WriteString(w, `{"Code":"FREQUENCY_FAIL","Message":"limit"}`)
			default:
				io.WriteString(w, `{"Code":"OK","Success":true}`)
			}
		default:
			t.Error("unexpected API action")
		}
	}))
	defer server.Close()
	sms, err := NewAliyunSMS(config.SMSConfig{AccessKeyID: "test", AccessKeySecret: "test", SignName: "test", TemplateCode: "test"})
	if err != nil {
		t.Fatal(err)
	}
	protocol, endpoint := "http", server.Listener.Addr().String()
	client := sms.(*aliyunSMS).client
	client.Protocol = &protocol
	client.Endpoint = &endpoint
	service.sms = sms

	h, err := NewHandler(service, config.Config{RefreshCookieName: "rt"}, slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	engine := gin.New()
	h.RegisterRoutes(engine.Group("/api"))
	post := func(path, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		res := httptest.NewRecorder()
		engine.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/api/auth/"+path, strings.NewReader(body)))
		if res.Code != status {
			t.Fatalf("%s expected %d got %d", path, status, res.Code)
		}
		return res
	}
	post("register", "{}", 404)
	post("login", `{"phone":"13800138000","password":"old-password"}`, 400)
	post("sms/send", `{"phone":"13900000000"}`, 403)
	post("login", `{"phone":"13900000000","code":"012345"}`, 403)
	if len(calls) != 0 {
		t.Fatal("blocked request reached provider")
	}
	res := post("sms/send", `{"phone":"13800138000"}`, 200)
	if !strings.Contains(res.Body.String(), `"retry_after":60`) || len(calls) != 1 || <-calls != "SendSmsVerifyCode" {
		t.Fatal("send failed")
	}
	post("login", `{"phone":"13800138000","code":"111111"}`, 401)
	post("login", `{"phone":"13800138000","code":"222222"}`, 429)
	post("login", `{"phone":"13800138000","code":"333333"}`, 503)
	if repo.user != nil || repo.session != nil {
		t.Fatal("unverified login")
	}
	const valid = `{"phone":"13800138000","code":"012345"}`
	res = post("login", valid, 200)
	if repo.user == nil || repo.user.Nickname == "" || repo.session.UserID != repo.user.ID || !strings.Contains(res.Body.String(), "access_token") || !strings.Contains(res.Header().Get("Set-Cookie"), "HttpOnly") {
		t.Fatal("missing user or credentials")
	}
	first, session := repo.user, repo.session
	post("login", valid, 200)
	if repo.user != first || repo.session == session {
		t.Fatal("returning login must reuse user with new session")
	}
	first.Status = UserStatusDisabled
	post("login", valid, 403)
	repo.user = nil
	loginRepo.conflict = original
	post("login", valid, 200)
	if repo.session.UserID != original.ID {
		t.Fatal("concurrent creation must reuse committed user")
	}
}
