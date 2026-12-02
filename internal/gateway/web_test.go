package gateway

import (
	"bytes"
	"compress/gzip"
	"context"
	"io"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/cloudwego/hertz/pkg/app"
	"github.com/cloudwego/hertz/pkg/common/config"
	"github.com/cloudwego/hertz/pkg/common/ut"
	"github.com/cloudwego/hertz/pkg/protocol"
	"github.com/cloudwego/hertz/pkg/route"
)

var bigJS = strings.Repeat("console.log('vault');\n", 200)

func webEngine(t *testing.T) *route.Engine {
	t.Helper()
	serve, err := WebApp(fstest.MapFS{
		"index.html":         {Data: []byte("<!doctype html><title>Vault</title>")},
		"favicon.svg":        {Data: []byte("<svg/>")},
		"assets/index-ab.js": {Data: []byte(bigJS)},
	})
	if err != nil {
		t.Fatal(err)
	}
	// The same shape as cmd/gateway: API routes, with the web app as the fallback for everything else.
	e := route.NewEngine(config.NewOptions(nil))
	e.GET("/healthz", func(ctx context.Context, c *app.RequestContext) { c.String(200, "ok") })
	e.GET("/v1/orders", func(ctx context.Context, c *app.RequestContext) { c.JSON(200, map[string]any{}) })
	e.NoRoute(serve)
	return e
}

func get(e *route.Engine, path string, headers ...ut.Header) *protocol.Response {
	return ut.PerformRequest(e, "GET", path, nil, headers...).Result()
}

func TestWebAppServesIndexWithSecurityHeaders(t *testing.T) {
	e := webEngine(t)
	for _, p := range []string{"/", "/index.html"} {
		r := get(e, p)
		if r.StatusCode() != 200 || !strings.Contains(string(r.Body()), "<title>Vault") {
			t.Fatalf("%s: %d %q", p, r.StatusCode(), r.Body())
		}
		if csp := r.Header.Get("Content-Security-Policy"); !strings.Contains(csp, "script-src 'self'") ||
			!strings.Contains(csp, "frame-ancestors 'none'") {
			t.Errorf("%s: CSP = %q", p, csp)
		}
		if got := r.Header.Get("Cache-Control"); got != "no-cache" {
			t.Errorf("%s: index.html must not be cached, Cache-Control = %q", p, got)
		}
		if got := r.Header.Get("X-Content-Type-Options"); got != "nosniff" {
			t.Errorf("%s: X-Content-Type-Options = %q", p, got)
		}
	}
}

func TestWebAppFallsBackToIndexForClientRoutes(t *testing.T) {
	e := webEngine(t)
	for _, p := range []string{"/orders", "/orders/8f14e45f-ceea-467a-a8a3-4a3c0e2b1d7c", "/profile", "/no/such/page"} {
		r := get(e, p)
		if r.StatusCode() != 200 || !strings.Contains(string(r.Body()), "<title>Vault") {
			t.Errorf("%s: want index.html, got %d %q", p, r.StatusCode(), r.Body())
		}
	}
}

func TestWebAppLeavesTheAPIAlone(t *testing.T) {
	e := webEngine(t)
	if r := get(e, "/v1/orders"); r.StatusCode() != 200 || string(r.Body()) != "{}" {
		t.Errorf("API route: %d %q", r.StatusCode(), r.Body())
	}
	if r := get(e, "/healthz"); string(r.Body()) != "ok" {
		t.Errorf("healthz: %q", r.Body())
	}
	// An unknown API path is a JSON 404, never the HTML page.
	for _, p := range []string{"/v1/nope", "/v1"} {
		r := get(e, p)
		if r.StatusCode() != 404 || !strings.Contains(string(r.Body()), `"error"`) {
			t.Errorf("%s: %d %q", p, r.StatusCode(), r.Body())
		}
	}
	if r := ut.PerformRequest(e, "POST", "/orders", nil).Result(); r.StatusCode() != 404 {
		t.Errorf("POST to a page: %d", r.StatusCode())
	}
}

func TestWebAppAssets(t *testing.T) {
	e := webEngine(t)
	r := get(e, "/assets/index-ab.js")
	if r.StatusCode() != 200 || string(r.Body()) != bigJS {
		t.Fatalf("asset: %d", r.StatusCode())
	}
	if ct := r.Header.Get("Content-Type"); !strings.Contains(ct, "javascript") {
		t.Errorf("Content-Type = %q", ct)
	}
	if cc := r.Header.Get("Cache-Control"); !strings.Contains(cc, "immutable") {
		t.Errorf("hashed asset should be cached for good, Cache-Control = %q", cc)
	}
	if r.Header.Get("Content-Security-Policy") != "" {
		t.Error("CSP belongs on the page, not on assets")
	}

	// A missing build file is a 404, not index.html served as JavaScript.
	if r := get(e, "/assets/gone-123.js"); r.StatusCode() != 404 {
		t.Errorf("missing asset: %d", r.StatusCode())
	}
}

func TestWebAppGzipsWhenTheClientAccepts(t *testing.T) {
	e := webEngine(t)
	r := get(e, "/assets/index-ab.js", ut.Header{Key: "Accept-Encoding", Value: "gzip, br"})
	if r.Header.Get("Content-Encoding") != "gzip" {
		t.Fatalf("Content-Encoding = %q", r.Header.Get("Content-Encoding"))
	}
	zr, err := gzip.NewReader(bytes.NewReader(r.Body()))
	if err != nil {
		t.Fatal(err)
	}
	plain, _ := io.ReadAll(zr)
	if string(plain) != bigJS || len(r.Body()) >= len(bigJS) {
		t.Errorf("gzipped body: %d bytes for %d", len(r.Body()), len(bigJS))
	}
	// A client that doesn't accept gzip gets plain bytes; tiny files are never compressed.
	if r := get(e, "/assets/index-ab.js"); r.Header.Get("Content-Encoding") != "" {
		t.Error("gzip sent to a client that didn't ask for it")
	}
	if r := get(e, "/favicon.svg", ut.Header{Key: "Accept-Encoding", Value: "gzip"}); r.Header.Get("Content-Encoding") != "" {
		t.Error("tiny file compressed")
	}
}

func TestWebAppNeedsIndex(t *testing.T) {
	if _, err := WebApp(fstest.MapFS{"assets/a.js": {Data: []byte("x")}}); err == nil {
		t.Error("want an error for a build with no index.html")
	}
}
