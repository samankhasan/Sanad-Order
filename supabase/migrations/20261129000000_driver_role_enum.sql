-- Delivery drivers: a new member role and a new order step "ready for delivery" (between preparing and on the way).
-- Separate migration: new enum values cannot be used in the transaction that adds them.
alter type public.user_role add value if not exists 'driver';
alter type public.order_status add value if not exists 'ready' before 'on_the_way';
