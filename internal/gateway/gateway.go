// Package gateway is the public HTTP edge: it authenticates, rate-limits,
// orchestrates checkout across the order and payment services, and fronts the user service.
package gateway

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"strconv"
	"time"

	"github.com/cloudwego/hertz/pkg/app"
	"github.com/cloudwego/hertz/pkg/route"
	"github.com/cloudwego/kitex/pkg/kerrors"

	orderapi "vault/kitex_gen/order"
	"vault/kitex_gen/order/orderservice"
	paymentapi "vault/kitex_gen/payment"
	"vault/kitex_gen/payment/paymentservice"
	userapi "vault/kitex_gen/user"
	"vault/kitex_gen/user/userservice"

	"vault/internal/platform"
)

const maxKeyLen = 128

type Gateway struct {
	orders   orderservice.Client
	payments paymentservice.Client
	users    userservice.Client
	retries  *platform.RetryBudget // shared by every downstream call: retries stay under ~10% of traffic
}

func New(orders orderservice.Client, payments paymentservice.Client, users userservice.Client) *Gateway {
	return &Gateway{orders: orders, payments: payments, users: users, retries: platform.NewRetryBudget(0.1, 10)}
}

// Register mounts the API. Health checks stay outside auth so load balancers can reach them.
// Requests slower than slow are logged.
func (g *Gateway) Register(r route.IRouter, secret []byte, limiter *RateLimiter, slow time.Duration) {
	r.Use(Metrics(slow), RequestID())
	r.GET("/healthz", func(ctx context.Context, c *app.RequestContext) { c.String(200, "ok") })

	v1 := r.Group("/v1", Auth(secret), limiter.Middleware())
	v1.POST("/checkout", g.Checkout)
	v1.GET("/orders", g.ListOrders)
	v1.GET("/orders/:id", g.GetOrder)
	v1.PUT("/me/profile", g.PutProfile)
	v1.GET("/me/profile", g.GetProfile)
	v1.DELETE("/me", g.DeleteMe)
	v1.GET("/support/users/:id/profile", RequireRole(RoleSupport), g.SupportGetProfile)
}

type checkoutRequest struct {
	AmountCents int64 `json:"amount_cents"`
}

type orderView struct {
	OrderID     string `json:"order_id"`
	Status      string `json:"status"`
	AmountCents int64  `json:"amount_cents"`
	CreatedAt   string `json:"created_at"`
}

// Checkout creates an order, charges it, and records the outcome.
//
// Every step is idempotent, so a step that times out is retried here, and a client that gets a 503
// can simply retry with the same Idempotency-Key: the order step returns the same order, the charge step returns the same
// payment (the key for the charge is the order ID, so an order is charged at most once),
// and the status update is a no-op if already applied.
func (g *Gateway) Checkout(ctx context.Context, c *app.RequestContext) {
	userID := c.GetString(ctxUserID)
	key := string(c.GetHeader("Idempotency-Key"))
	if key == "" || len(key) > maxKeyLen {
		abort(c, 400, errMissingKey.Error())
		return
	}
	var req checkoutRequest
	if err := c.BindJSON(&req); err != nil || req.AmountCents <= 0 {
		abort(c, 400, "body must be {\"amount_cents\": <positive integer>}")
		return
	}

	created, err := platform.Retry(ctx, g.retries, func() (*orderapi.CreateOrderResponse, error) {
		return g.orders.CreateOrder(ctx, &orderapi.CreateOrderRequest{
			UserId: userID, AmountCents: req.AmountCents, IdempotencyKey: key,
		})
	})
	if err != nil {
		g.checkoutFailed(ctx, c, "create order", err)
		return
	}
	o := created.Order
	if created.Replayed {
		c.Header("Idempotent-Replayed", "true")
	}
	if o.Status != "PENDING" {
		// A retry of a checkout that already finished: return the original outcome.
		code := 200
		if o.Status == "FAILED" {
			code = 402
		}
		checkoutOutcomes.WithLabelValues("replayed").Inc()
		g.writeOrder(c, code, o)
		return
	}

	charged, err := platform.Retry(ctx, g.retries, func() (*paymentapi.ChargeResponse, error) {
		return g.payments.Charge(ctx, &paymentapi.ChargeRequest{
			OrderId: o.OrderId, AmountCents: o.AmountCents, IdempotencyKey: o.OrderId,
		})
	})
	if err != nil {
		g.checkoutFailed(ctx, c, "charge", err)
		return
	}

	status := "PAID"
	if charged.Payment.Status != "SUCCEEDED" {
		status = "FAILED"
	}
	updated, err := platform.Retry(ctx, g.retries, func() (*orderapi.UpdateStatusResponse, error) {
		return g.orders.UpdateStatus(ctx, &orderapi.UpdateStatusRequest{OrderId: o.OrderId, Status: status})
	})
	if err != nil {
		g.checkoutFailed(ctx, c, "update order", err)
		return
	}

	code, outcome := 201, "paid"
	switch {
	case status == "FAILED":
		code, outcome = 402, "declined"
	case created.Replayed:
		code, outcome = 200, "replayed"
	}
	checkoutOutcomes.WithLabelValues(outcome).Inc()
	g.writeOrder(c, code, updated.Order)
}

// GetOrder returns 404 for other users' orders instead of 403, so callers can't
// probe which order IDs exist.
func (g *Gateway) GetOrder(ctx context.Context, c *app.RequestContext) {
	resp, err := platform.Retry(ctx, g.retries, func() (*orderapi.GetOrderResponse, error) {
		return g.orders.GetOrder(ctx, &orderapi.GetOrderRequest{OrderId: c.Param("id")})
	})
	if err != nil {
		g.writeUpstreamError(ctx, c, "get order", err)
		return
	}
	if resp.Order.UserId != c.GetString(ctxUserID) {
		abort(c, 404, "order not found")
		return
	}
	g.writeOrder(c, 200, resp.Order)
}

// defaultPageSize is used when ?limit is missing or not a number. The order service clamps the
// rest (1..50), so the gateway doesn't duplicate that rule.
const defaultPageSize = 20

type orderPage struct {
	Orders     []orderView `json:"orders"`
	NextCursor string      `json:"next_cursor,omitempty"`
}

// ListOrders returns the caller's orders, newest first, one page at a time. The user ID comes only
// from the token, so there is no way to ask for someone else's orders.
func (g *Gateway) ListOrders(ctx context.Context, c *app.RequestContext) {
	limit, err := strconv.Atoi(c.Query("limit"))
	if err != nil {
		limit = defaultPageSize
	}
	req := &orderapi.ListOrdersRequest{UserId: c.GetString(ctxUserID), Limit: int32(min(max(limit, 0), math.MaxInt32))}
	if cursor := c.Query("cursor"); cursor != "" {
		req.Cursor = &cursor
	}
	resp, err := platform.Retry(ctx, g.retries, func() (*orderapi.ListOrdersResponse, error) {
		return g.orders.ListOrders(ctx, req)
	})
	if err != nil {
		g.writeUpstreamError(ctx, c, "list orders", err)
		return
	}
	page := orderPage{Orders: make([]orderView, 0, len(resp.Orders)), NextCursor: resp.GetNextCursor()}
	for _, o := range resp.Orders {
		page.Orders = append(page.Orders, toOrderView(o))
	}
	c.JSON(200, page)
}

// checkoutFailed writes the error and counts the checkout as unavailable if it was a 5xx.
func (g *Gateway) checkoutFailed(ctx context.Context, c *app.RequestContext, op string, err error) {
	g.writeUpstreamError(ctx, c, op, err)
	if c.Response.StatusCode() >= 500 {
		checkoutOutcomes.WithLabelValues("unavailable").Inc()
	}
}

func (g *Gateway) writeOrder(c *app.RequestContext, code int, o *orderapi.Order) {
	c.JSON(code, toOrderView(o))
}

func toOrderView(o *orderapi.Order) orderView {
	return orderView{OrderID: o.OrderId, Status: o.Status, AmountCents: o.AmountCents, CreatedAt: o.CreatedAt}
}

// writeUpstreamError maps business errors from downstream services to their HTTP code.
// Anything else (timeout, connection refused, DB down) becomes 503: the client should
// retry with the same Idempotency-Key, which is always safe.
func (g *Gateway) writeUpstreamError(ctx context.Context, c *app.RequestContext, op string, err error) {
	var oe *orderapi.OrderError
	var pe *paymentapi.PaymentError
	var ue *userapi.UserError
	switch {
	case errors.As(err, &oe):
		abort(c, int(oe.Code), oe.Message)
	case errors.As(err, &ue):
		abort(c, int(ue.Code), ue.Message)
	case errors.As(err, &pe):
		if pe.Code == 409 {
			c.Header("Retry-After", "1")
		}
		abort(c, int(pe.Code), pe.Message)
	default:
		reason := "other"
		switch {
		case errors.Is(err, kerrors.ErrCircuitBreak):
			reason = "circuit_open"
		case kerrors.IsTimeoutError(err):
			reason = "timeout"
		}
		upstreamFailures.WithLabelValues(op, reason).Inc()
		slog.ErrorContext(ctx, "upstream call failed", "op", op, "reason", reason, "request_id", c.GetString(ctxRequestID), "err", err)
		c.Header("Retry-After", "1")
		abort(c, 503, "temporarily unavailable, retry with the same Idempotency-Key")
	}
}
