package imageproc

import (
	"bytes"
	"context"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func sample(t testing.TB, w, h int) []byte {
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewNRGBA(image.Rect(0, 0, w, h))); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}
func TestThumbnails(t *testing.T) {
	for _, w := range []int{200, 640, 1280} {
		src := sample(t, w, w/2)
		r, err := Thumbnails(t.Context(), src)
		if err != nil || r.Width != w || r.Height != w/2 || r.MIME != "image/png" {
			t.Fatal(err)
		}
		for _, size := range []int{320, 640, 960} {
			data, ok := r.JPEGs[size]
			if ok != (size < w) {
				t.Fatal("wrong variant", size)
			}
			if !ok {
				continue
			}
			img, err := jpeg.Decode(bytes.NewReader(data))
			if err != nil || img.Bounds().Dx() != size || img.Bounds().Dy() != size/2 {
				t.Fatal("bad jpeg", err)
			}
			red, _, _, _ := img.At(0, 0).RGBA()
			if red < 65000 {
				t.Fatal("transparent pixels must be white")
			}
		}
	}
	for _, bad := range [][]byte{nil, []byte("invalid"), sample(t, 8193, 1)} {
		if _, err := Thumbnails(t.Context(), bad); err != ErrInvalid {
			t.Fatal(err)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := Thumbnails(ctx, sample(t, 128, 128)); err != context.Canceled {
		t.Fatal(err)
	}
}
func BenchmarkThumbnails(b *testing.B) {
	src := sample(b, 2048, 2048)
	b.ReportAllocs()
	b.ResetTimer()
	for b.Loop() {
		if _, err := Thumbnails(b.Context(), src); err != nil {
			b.Fatal(err)
		}
	}
}
