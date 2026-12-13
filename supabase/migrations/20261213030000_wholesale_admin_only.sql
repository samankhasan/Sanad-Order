-- Shop (wholesale) prices are given by an admin only (Members → "Shop prices").
-- Members can no longer send a "I'm a shop owner" request from the app.
drop policy if exists "wholesale requests: add own" on public.wholesale_requests;
revoke insert on public.wholesale_requests from authenticated;
