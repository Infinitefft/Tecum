// 负责创建 Gin 路由，并装配认证、Chat、WebSocket 和 Node Agent 依赖。
package router

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/Infinitefft/Eterion/services/api/internal/agent/remote"
	"github.com/Infinitefft/Eterion/services/api/internal/apidocs"
	"github.com/Infinitefft/Eterion/services/api/internal/config"
	"github.com/Infinitefft/Eterion/services/api/internal/middleware"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/auth"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/chat"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/knowledge"
	"github.com/Infinitefft/Eterion/services/api/internal/modules/templates"
	"github.com/Infinitefft/Eterion/services/api/internal/shared/response"
	"github.com/Infinitefft/Eterion/services/api/internal/storage"
	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Runtime 保存需要在应用退出时主动关闭的长生命周期组件。
type Runtime struct {
	hub  *chat.Hub
	runs *chat.RunManager
}

func (r *Runtime) Close() error {
	r.hub.CloseAll("server shutting down")
	return r.runs.Close()
}

func New(
	appContext context.Context,
	cfg config.Config,
	db *gorm.DB,
	logger *slog.Logger,
) (*gin.Engine, *Runtime, error) {
	if strings.EqualFold(cfg.AppEnv, "production") {
		gin.SetMode(gin.ReleaseMode)
	}

	engine := gin.New()
	if err := engine.SetTrustedProxies(nil); err != nil {
		return nil, nil, fmt.Errorf("configure trusted proxies: %w", err)
	}
	engine.Use(
		middleware.RequestIDMiddleware(),
		middleware.Logging(logger),
		middleware.Recovery(logger),
		cors.New(cors.Config{
			AllowOrigins: cfg.AllowedOrigins,
			AllowMethods: []string{
				http.MethodGet,
				http.MethodPost,
				http.MethodPatch,
				http.MethodDelete,
				http.MethodOptions,
			},
			AllowHeaders:     []string{"Accept", "Authorization", "Content-Type", "Origin"},
			ExposeHeaders:    []string{"X-Request-ID"},
			AllowCredentials: true,
			MaxAge:           12 * time.Hour,
		}),
	)

	sqlDB, err := db.DB()
	if err != nil {
		return nil, nil, fmt.Errorf("get health check connection: %w", err)
	}
	engine.GET("/healthz", func(c *gin.Context) {
		ctx, cancel := contextWithTimeout(c, 2*time.Second)
		defer cancel()
		if err := sqlDB.PingContext(ctx); err != nil {
			logger.Error("database health check failed", "error", err)
			c.JSON(http.StatusServiceUnavailable, gin.H{
				"error": gin.H{
					"code":        "DATABASE_UNAVAILABLE",
					"message":     "数据库暂时不可用",
					"next_action": "RETRY_LATER",
				},
				"request_id": middleware.RequestID(c),
			})
			return
		}
		response.JSON(c, http.StatusOK, gin.H{"status": "ok"})
	})

	tokenManager := auth.NewTokenManager(
		cfg.JWTAccessSecret,
		cfg.JWTIssuer,
		cfg.JWTAudience,
		cfg.AccessTokenTTL,
	)
	sms, err := auth.NewAliyunSMS(cfg.SMS)
	if err != nil {
		return nil, nil, fmt.Errorf("initialize SMS client: %w", err)
	}
	authService := auth.NewService(auth.NewRepository(db), tokenManager, cfg.RefreshTokenTTL, sms, cfg.SMS.Phones)
	authHandler, err := auth.NewHandler(authService, cfg, logger)
	if err != nil {
		return nil, nil, fmt.Errorf("initialize auth handler: %w", err)
	}

	chatRepository := chat.NewRepository(db)
	fileStore, err := storage.New(cfg)
	if err != nil {
		return nil, nil, err
	}
	if local, ok := fileStore.(*storage.Local); ok {
		engine.GET(storage.ReferencePath, gin.WrapF(local.ServeReference))
		engine.HEAD(storage.ReferencePath, gin.WrapF(local.ServeReference))
	}
	chatService := chat.NewService(chatRepository, fileStore)
	hub := chat.NewHub(logger)
	publisher := chat.NewPublisher(hub)
	runner, err := remote.NewRunner(
		appContext,
		remote.Config{
			BaseURL:        cfg.AgentServiceURL,
			ConnectTimeout: cfg.AgentConnectTimeout,
			RunTimeout:     cfg.AgentRunTimeout,
		},
	)
	if err != nil {
		return nil, nil, fmt.Errorf("initialize agent runner: %w", err)
	}
	runManager := chat.NewRunManager(
		appContext,
		chatRepository,
		runner,
		publisher,
		logger,
	)
	commandRouter := chat.NewCommandRouter(
		chatService,
		runManager,
		publisher,
		logger,
		runner,
	)
	chatHandler := chat.NewHandler(
		chatService,
		chat.NewTicketService(cfg.WebSocketTicketTTL),
		hub,
		publisher,
		commandRouter,
		cfg,
		logger,
		runner,
	)

	api := engine.Group("/api")
	templates.RegisterRoutes(api, db, fileStore)
	api.GET("/creation/models", authHandler.RequireAccessToken(), func(c *gin.Context) {
		response.JSON(c, http.StatusOK, runner.CreationModels())
	})
	chat.RegisterHistoryRoute(engine, runManager, chatRepository)
	authHandler.RegisterRoutes(api)
	knowledgeRepository := knowledge.NewRepository(db)
	knowledgeHandler := knowledge.NewHandler(knowledge.NewService(knowledgeRepository), logger)
	knowledgeHandler.RegisterRoutes(api, authHandler.RequireAccessToken())
	chatHandler.RegisterCreationImageRoutes(engine, api, authHandler.RequireAccessToken(), runManager, chatRepository, fileStore)
	knowledge.NewFileHandler(knowledge.NewFileService(knowledgeRepository, fileStore, runner), logger).
		RegisterRoutes(api, authHandler.RequireAccessToken())
	chatHandler.RegisterRoutes(api, authHandler.RequireAccessToken())
	chatHandler.RegisterPolishRoute(api, authHandler.RequireAccessToken(), runner)
	chatHandler.RegisterCompactionRoute(api, authHandler.RequireAccessToken(), chatRepository, runner)
	chatHandler.RegisterContextUsageRoute(api, authHandler.RequireAccessToken(), chatRepository, runner)
	apidocs.RegisterRoutes(engine, cfg.AppEnv)

	return engine, &Runtime{
		hub:  hub,
		runs: runManager,
	}, nil
}

func contextWithTimeout(c *gin.Context, timeout time.Duration) (context.Context, context.CancelFunc) {
	return context.WithTimeout(c.Request.Context(), timeout)
}
