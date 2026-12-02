package gateway

import (
	"bytes"
	"compress/gzip"
	"context"
	"fmt"
	"io/fs"
	"mime"
	"path"
	"strings"

	"github.com/cloudwego/hertz/pkg/app"
)

// The web app's Content-Security-Policy. Everything comes from this origin, nothing runs inline,
// and no other site may frame the page (clickjacking).
const webCSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
	"connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

type webFile struct {
	body        []byte
	gzipped     []byte // nil when compressing doesn't help (images, tiny files)
	contentType string
	immutable   bool // a content-hashed build file: its name changes whenever its content does
}

// WebApp serves the built web app (web/dist) on the same origin as the API, so the browser needs no
// CORS. Paths that aren't files get index.html, so client-side routes like /orders/123 work on
// reload; unknown /v1 paths still get a JSON 404. The files are read into memory once at startup:
// the build is well under a megabyte, and serving from a map means no request can reach the disk.
func WebApp(dist fs.FS) (app.HandlerFunc, error) {
	files := map[string]*webFile{}
	err := fs.WalkDir(dist, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		body, err := fs.ReadFile(dist, p)
		if err != nil {
			return err
		}
		f := &webFile{
			body:        body,
			contentType: mime.TypeByExtension(path.Ext(p)),
			immutable:   strings.HasPrefix(p, "assets/"),
		}
		if f.contentType == "" {
			f.contentType = "application/octet-stream"
		}
		f.gzipped = compress(f.contentType, body)
		files["/"+p] = f
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read web app: %w", err)
	}
	index, ok := files["/index.html"]
	if !ok {
		return nil, fmt.Errorf("web app has no index.html")
	}

	return func(ctx context.Context, c *app.RequestContext) {
		p := path.Clean("/" + string(c.Path()))
		method := string(c.Method())
		if p == "/v1" || strings.HasPrefix(p, "/v1/") || (method != "GET" && method != "HEAD") {
			c.JSON(404, map[string]string{"error": "not found"})
			return
		}
		f, ok := files[p]
		if !ok {
			if strings.HasPrefix(p, "/assets/") {
				// A missing build file is a 404, not the HTML page, which would only fail to parse.
				c.JSON(404, map[string]string{"error": "not found"})
				return
			}
			f = index // a client-side route
		}

		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Referrer-Policy", "no-referrer")
		if f == index {
			c.Header("Content-Security-Policy", webCSP)
			// Always revalidate the page, so a deploy's new asset names are picked up at once.
			c.Header("Cache-Control", "no-cache")
		} else if f.immutable {
			c.Header("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			c.Header("Cache-Control", "public, max-age=3600")
		}

		body := f.body
		if f.gzipped != nil {
			c.Header("Vary", "Accept-Encoding")
			if strings.Contains(string(c.GetHeader("Accept-Encoding")), "gzip") {
				c.Header("Content-Encoding", "gzip")
				body = f.gzipped
			}
		}
		c.Data(200, f.contentType, body)
	}, nil
}

// compress gzips text-like files worth compressing, and returns nil for the rest.
func compress(contentType string, body []byte) []byte {
	text := strings.HasPrefix(contentType, "text/") || strings.Contains(contentType, "javascript") ||
		strings.Contains(contentType, "json") || strings.Contains(contentType, "svg")
	if !text || len(body) < 1024 {
		return nil
	}
	var buf bytes.Buffer
	w, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	w.Write(body)
	w.Close()
	return buf.Bytes()
}
