-- One place that knows which categories customers may see: switched off by the owner (or in that city), and everything inside such a category.
CREATE FUNCTION zb_categories_off(city uuid DEFAULT NULL) RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path = public AS $$
  WITH RECURSIVE t AS (
    SELECT ca.id FROM categories ca WHERE NOT ca.is_active OR ca.is_prohibited OR ca.deleted_at IS NOT NULL
        OR (city IS NOT NULL AND EXISTS (SELECT 1 FROM city_categories cc WHERE cc.city_id = city AND cc.category_id = ca.id AND NOT cc.enabled))
    UNION SELECT ch.id FROM categories ch JOIN t ON ch.parent_id = t.id)
  SELECT id FROM t $$;
