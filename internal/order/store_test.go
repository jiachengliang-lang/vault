package order

import (
	"context"
	"errors"
	"sync"
	"testing"

	"github.com/google/uuid"

	"vault/internal/platform"
)

func countEvents(t *testing.T, s *Store, orderID uuid.UUID) int {
	t.Helper()
	var n int
	err := s.db.QueryRow(context.Background(),
		`SELECT count(*) FROM outbox WHERE payload->>'order_id' = $1`, orderID.String()).Scan(&n)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

// The core guarantee: N concurrent retries of one checkout create exactly one order and one event.
func TestCreateConcurrentRetriesCreateOneOrder(t *testing.T) {
	s := NewStore(platform.TestPool(t))
	ctx := context.Background()
	user := uuid.New()

	const n = 20
	var wg sync.WaitGroup
	ids := make([]uuid.UUID, n)
	replays := make([]bool, n)
	errs := make([]error, n)
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			var o Order
			o, replays[i], errs[i] = s.Create(ctx, user, 500, "checkout-1")
			ids[i] = o.ID
		}()
	}
	wg.Wait()

	fresh := 0
	for i := range n {
		if errs[i] != nil {
			t.Fatalf("call %d: %v", i, errs[i])
		}
		if ids[i] != ids[0] {
			t.Fatalf("call %d got order %s, want %s", i, ids[i], ids[0])
		}
		if !replays[i] {
			fresh++
		}
	}
	if fresh != 1 {
		t.Errorf("%d calls created an order, want exactly 1", fresh)
	}
	if got := countEvents(t, s, ids[0]); got != 1 {
		t.Errorf("outbox has %d events for the order, want 1", got)
	}
}

func TestCreateKeyReuseWithDifferentAmount(t *testing.T) {
	s := NewStore(platform.TestPool(t))
	ctx := context.Background()
	user := uuid.New()

	if _, _, err := s.Create(ctx, user, 500, "k"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.Create(ctx, user, 999, "k"); !errors.Is(err, ErrKeyReuse) {
		t.Fatalf("got %v, want ErrKeyReuse", err)
	}
}

func TestKeysAreScopedPerUser(t *testing.T) {
	s := NewStore(platform.TestPool(t))
	ctx := context.Background()

	a, _, err := s.Create(ctx, uuid.New(), 500, "same-key")
	if err != nil {
		t.Fatal(err)
	}
	b, replayed, err := s.Create(ctx, uuid.New(), 500, "same-key")
	if err != nil {
		t.Fatal(err)
	}
	if replayed || a.ID == b.ID {
		t.Fatal("two different users with the same key must get two different orders")
	}
}

func TestUpdateStatusTransitions(t *testing.T) {
	s := NewStore(platform.TestPool(t))
	ctx := context.Background()
	o, _, err := s.Create(ctx, uuid.New(), 500, "k")
	if err != nil {
		t.Fatal(err)
	}

	if o, err = s.UpdateStatus(ctx, o.ID, StatusPaid); err != nil || o.Status != StatusPaid {
		t.Fatalf("PENDING -> PAID: status %q, err %v", o.Status, err)
	}
	// Repeating the same update (a gateway retry) is a no-op and emits no second event.
	if _, err = s.UpdateStatus(ctx, o.ID, StatusPaid); err != nil {
		t.Fatalf("PAID -> PAID should be a no-op, got %v", err)
	}
	if got := countEvents(t, s, o.ID); got != 2 {
		t.Errorf("got %d events, want 2 (created + paid)", got)
	}
	if _, err = s.UpdateStatus(ctx, o.ID, StatusFailed); !errors.Is(err, ErrInvalidTransition) {
		t.Errorf("PAID -> FAILED: got %v, want ErrInvalidTransition", err)
	}
	if _, err = s.UpdateStatus(ctx, uuid.New(), StatusPaid); !errors.Is(err, ErrNotFound) {
		t.Errorf("unknown order: got %v, want ErrNotFound", err)
	}
}

// Paging through a user's history returns every one of their orders exactly once, newest first,
// and none of anyone else's, including when several orders share a timestamp.
func TestListByUserPagesNewestFirst(t *testing.T) {
	s := NewStore(platform.TestPool(t))
	ctx := context.Background()
	alice, bob := uuid.New(), uuid.New()

	var want []uuid.UUID // alice's orders, oldest first
	for i := range 5 {
		o, _, err := s.Create(ctx, alice, int64(100+i), uuid.NewString())
		if err != nil {
			t.Fatal(err)
		}
		want = append(want, o.ID)
	}
	for range 2 {
		if _, _, err := s.Create(ctx, bob, 100, uuid.NewString()); err != nil {
			t.Fatal(err)
		}
	}
	// Give alice's three newest orders one shared timestamp, so the order_id tie-break decides their order.
	if _, err := s.db.Exec(ctx,
		`UPDATE orders SET created_at = now() + interval '1 minute' WHERE order_id = ANY($1)`, want[2:]); err != nil {
		t.Fatal(err)
	}

	var got []Order
	var after *Cursor
	for pages := 0; ; pages++ {
		if pages > 5 {
			t.Fatal("pagination doesn't terminate")
		}
		page, next, err := s.ListByUser(ctx, alice, 2, after)
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, page...)
		if next == nil {
			break
		}
		// Round-trip through the API encoding, as the gateway does.
		c, err := DecodeCursor(next.Encode())
		if err != nil {
			t.Fatal(err)
		}
		after = &c
	}

	if len(got) != len(want) {
		t.Fatalf("got %d orders, want %d", len(got), len(want))
	}
	seen := map[uuid.UUID]bool{}
	for i, o := range got {
		if o.UserID != alice {
			t.Fatalf("order %s belongs to %s, not alice", o.ID, o.UserID)
		}
		if seen[o.ID] {
			t.Fatalf("order %s returned twice", o.ID)
		}
		seen[o.ID] = true
		if i > 0 {
			prev := got[i-1]
			newer := prev.CreatedAt.After(o.CreatedAt) ||
				(prev.CreatedAt.Equal(o.CreatedAt) && prev.ID.String() > o.ID.String())
			if !newer {
				t.Errorf("orders %d and %d are not newest first", i-1, i)
			}
		}
	}
}

func TestListByUserEmpty(t *testing.T) {
	s := NewStore(platform.TestPool(t))
	page, next, err := s.ListByUser(context.Background(), uuid.New(), 20, nil)
	if err != nil || len(page) != 0 || next != nil {
		t.Fatalf("got %v %v %v, want an empty last page", page, next, err)
	}
}

func TestDecodeCursorRejectsGarbage(t *testing.T) {
	for _, s := range []string{"not base64!", "aGVsbG8", "MjAyNi0wMS0wMXxub3QtYS11dWlk"} {
		if _, err := DecodeCursor(s); !errors.Is(err, ErrBadCursor) {
			t.Errorf("DecodeCursor(%q): got %v, want ErrBadCursor", s, err)
		}
	}
}
