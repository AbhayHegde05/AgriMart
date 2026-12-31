-- Escrow dispute window support.
--
-- Neither buyer nor farmer is trusted to solely control escrow release:
-- the farmer marks dispatch, the buyer gets a dispute window to confirm
-- receipt or raise a dispute, and the backend auto-releases captured
-- escrow once the order completes or the window elapses. Admins can
-- still release/refund at any time via /admin/escrow.
--
-- orders.dispatched_at anchors the dispute window. A trigger keeps it
-- accurate no matter which client writes the status (backend routers,
-- transport tracking, or direct Supabase updates from the frontend).

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;

-- Backfill: for orders already in flight, the best available anchor is
-- the last status change (updated_at), falling back to creation time.
UPDATE public.orders
SET dispatched_at = COALESCE(updated_at, created_at)
WHERE dispatched_at IS NULL
  AND status IN ('Dispatched', 'Completed');

CREATE OR REPLACE FUNCTION public.set_order_dispatched_at()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status = 'Dispatched'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Dispatched')
       AND NEW.dispatched_at IS NULL THEN
        NEW.dispatched_at = NOW();
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS orders_set_dispatched_at ON public.orders;
CREATE TRIGGER orders_set_dispatched_at
BEFORE INSERT OR UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.set_order_dispatched_at();
