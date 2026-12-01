package order

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	orderapi "vault/kitex_gen/order"
)

// Bad input is rejected before the store is touched, so these run without a database.
func TestListOrdersRejectsBadInput(t *testing.T) {
	h := NewHandler(nil)
	garbage := "not-a-cursor"
	for name, req := range map[string]*orderapi.ListOrdersRequest{
		"bad user":   {UserId: "nope", Limit: 10},
		"bad cursor": {UserId: uuid.NewString(), Limit: 10, Cursor: &garbage},
	} {
		_, err := h.ListOrders(context.Background(), req)
		var oe *orderapi.OrderError
		if !errors.As(err, &oe) || oe.Code != 400 {
			t.Errorf("%s: got %v, want a 400 OrderError", name, err)
		}
	}
}
