package imageproc

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png"
	"strconv"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	Small  = 320
	Medium = 640
	Large  = 960
	// 限制解码前的像素预算，兼顾 4K 和超宽画幅。
	maxPixels = 16 << 20
	maxSide   = 8192
)

type Result struct {
	Width, Height   int
	MIME, Extension string
	JPEGs           map[int][]byte
}

var ErrInvalid = errors.New("invalid or oversized image")

func Thumbnails(ctx context.Context, data []byte) (Result, error) {
	return MissingThumbnails(ctx, data, nil)
}

// MissingThumbnails 跳过已存储的规格，避免回填时重复缩放和编码。
func MissingThumbnails(ctx context.Context, data []byte, existing map[string]string) (Result, error) {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	ext := map[string]string{"png": ".png", "jpeg": ".jpg", "webp": ".webp"}[format]
	if err != nil || ext == "" || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > maxSide || cfg.Height > maxSide || cfg.Width > maxPixels/cfg.Height {
		return Result{}, ErrInvalid
	}
	if err := ctx.Err(); err != nil {
		return Result{}, err
	}
	src, actual, err := image.Decode(bytes.NewReader(data))
	if err != nil || actual != format || src.Bounds().Dx() != cfg.Width || src.Bounds().Dy() != cfg.Height {
		return Result{}, ErrInvalid
	}
	result := Result{cfg.Width, cfg.Height, "image/" + format, ext, make(map[int][]byte)}
	for _, width := range []int{Small, Medium, Large} {
		if width >= cfg.Width {
			break
		}
		if existing[strconv.Itoa(width)] != "" {
			continue
		}
		if err := ctx.Err(); err != nil {
			return Result{}, err
		}
		height := max(1, (cfg.Height*width+cfg.Width/2)/cfg.Width)
		dst := image.NewRGBA(image.Rect(0, 0, width, height))
		// JPEG 不支持透明通道，透明区域合成到白底。
		draw.Draw(dst, dst.Bounds(), image.NewUniform(color.White), image.Point{}, draw.Src)
		draw.ApproxBiLinear.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Over, nil)
		var out bytes.Buffer
		if err := jpeg.Encode(&out, dst, &jpeg.Options{Quality: 80}); err != nil {
			return result, err
		}
		result.JPEGs[width] = out.Bytes()
	}
	return result, nil
}
