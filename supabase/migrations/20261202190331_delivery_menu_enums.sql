-- Stage 13 · delivery menu (AD-022). A third kind of category holds the
-- products sold only for delivery, with their own prices and stock.
-- Enum values live in their own migration: a value added by ALTER TYPE can
-- only be used after the transaction that added it commits.

alter type public.category_kind add value 'delivery';
