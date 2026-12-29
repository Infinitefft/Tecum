package chat

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestGuestModelAccess(t *testing.T) {
	engine := gin.New()
	handler := &Handler{}
	handler.RegisterRoutes(engine.Group("/api"), func(c *gin.Context) {
		c.AbortWithStatus(http.StatusUnauthorized)
	})

	for _, tc := range []struct {
		method, path string
		want         int
	}{
		{"GET", "/api/chat/models", http.StatusOK},
		{"GET", "/api/chat", http.StatusUnauthorized},
		{"POST", "/api/chat", http.StatusUnauthorized},
		{"POST", "/api/chat/ticket", http.StatusUnauthorized},
	} {
		rec := httptest.NewRecorder()
		engine.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, nil))
		if rec.Code != tc.want {
			t.Errorf("%s %s: got %d, want %d", tc.method, tc.path, rec.Code, tc.want)
		}
	}
}
