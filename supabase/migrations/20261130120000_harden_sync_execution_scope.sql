-- Keep sync observability scope bounded and reject sensitive keys at the database boundary.
CREATE OR REPLACE FUNCTION public.sync_execution_scope_is_safe(p_scope jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  key text;
BEGIN
  IF jsonb_typeof(p_scope) <> 'object' THEN
    RETURN false;
  END IF;

  IF EXISTS (
    WITH RECURSIVE nodes(value) AS (
      SELECT p_scope
      UNION ALL
      SELECT child.value
      FROM nodes
      CROSS JOIN LATERAL (
        SELECT value
        FROM jsonb_each(
          CASE WHEN jsonb_typeof(nodes.value) = 'object' THEN nodes.value ELSE '{}'::jsonb END
        )
        UNION ALL
        SELECT value
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(nodes.value) = 'array' THEN nodes.value ELSE '[]'::jsonb END
        )
      ) AS child(value)
    )
    SELECT 1
    FROM nodes
    CROSS JOIN LATERAL jsonb_object_keys(
      CASE WHEN jsonb_typeof(nodes.value) = 'object' THEN nodes.value ELSE '{}'::jsonb END
    ) AS object_key(key)
    WHERE lower(trim(object_key.key)) IN (
      'authorization', 'cookie', 'set-cookie', 'access_token', 'refresh_token',
      'api_key', 'client_secret', 'code', 'state', 'signed_request', 'token'
    )
  ) THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

ALTER TABLE public.sync_execution_runs
  DROP CONSTRAINT IF EXISTS sync_execution_runs_scope_object_check;

ALTER TABLE public.sync_execution_runs
  ADD CONSTRAINT sync_execution_runs_scope_object_check
  CHECK (public.sync_execution_scope_is_safe(scope));

COMMENT ON COLUMN public.sync_execution_runs.scope IS
  'Bounded allowlisted execution scope only; credentials and provider payloads are never stored.';
