-- Trigram matching for fuzzy dish and restaurant search ("chicken biryani" finds
-- "Hyderabadi Chicken Biryani"). Must exist before the GIN indexes in 0001.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
