-- Bind each one-time Meta OAuth state to the workspace selected at OAuth start.
ALTER TABLE IF EXISTS public.meta_oauth_states
  ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS meta_oauth_states_workspace_id_idx
  ON public.meta_oauth_states (workspace_id);
