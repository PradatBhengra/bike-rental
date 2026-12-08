-- migrate:up
-- The fleet is scooters and motorbikes: new categories, the maker of each model, and per-vehicle registration details.
-- Run on an empty fleet (fresh database or reset): existing bicycle types would fail the new category check.
ALTER TABLE bike_type DROP CONSTRAINT bike_type_category_check;
ALTER TABLE bike_type ADD CONSTRAINT bike_type_category_check
  CHECK (category IN ('scooter', 'electric', 'motorcycle', 'cruiser'));
ALTER TABLE bike_type ADD COLUMN make text NOT NULL DEFAULT '';

ALTER TABLE bike
  ADD COLUMN registration_no text UNIQUE,
  ADD COLUMN colour text,
  ADD COLUMN model_year int CHECK (model_year BETWEEN 2000 AND 2100);

-- migrate:down
ALTER TABLE bike DROP COLUMN model_year, DROP COLUMN colour, DROP COLUMN registration_no;
ALTER TABLE bike_type DROP COLUMN make;
ALTER TABLE bike_type DROP CONSTRAINT bike_type_category_check;
ALTER TABLE bike_type ADD CONSTRAINT bike_type_category_check CHECK (category IN ('city', 'hybrid', 'mountain', 'ebike'));
