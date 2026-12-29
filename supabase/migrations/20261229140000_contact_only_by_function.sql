-- Run this only after the new site is live: the old contact form writes into the table directly.
REVOKE ALL ON TABLE public.contact_messages FROM PUBLIC, anon, authenticated;
GRANT INSERT ON TABLE public.contact_messages TO service_role;
