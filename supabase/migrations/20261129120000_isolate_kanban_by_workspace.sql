-- Isolate Kanban boards, lists, and cards by workspace membership.
--
-- Master users retain platform-level access, matching the existing RLS pattern
-- used by platform-owned tables. Regular authenticated users are restricted to
-- workspaces for which public.is_workspace_member(...) returns true.

-- Remove the original tenant-blind policies and make this migration safe to
-- re-run during development or recovery.
DROP POLICY IF EXISTS "Users can manage kanban boards" ON public.kanban_boards;
DROP POLICY IF EXISTS "Users can manage kanban lists" ON public.kanban_lists;
DROP POLICY IF EXISTS "Users can manage kanban cards" ON public.kanban_cards;

DROP POLICY IF EXISTS "Kanban boards are visible to workspace members" ON public.kanban_boards;
DROP POLICY IF EXISTS "Workspace members can create kanban boards" ON public.kanban_boards;
DROP POLICY IF EXISTS "Workspace members can update kanban boards" ON public.kanban_boards;
DROP POLICY IF EXISTS "Workspace members can delete kanban boards" ON public.kanban_boards;
DROP POLICY IF EXISTS "Kanban lists are visible to workspace members" ON public.kanban_lists;
DROP POLICY IF EXISTS "Workspace members can create kanban lists" ON public.kanban_lists;
DROP POLICY IF EXISTS "Workspace members can update kanban lists" ON public.kanban_lists;
DROP POLICY IF EXISTS "Workspace members can delete kanban lists" ON public.kanban_lists;
DROP POLICY IF EXISTS "Kanban cards are visible to workspace members" ON public.kanban_cards;
DROP POLICY IF EXISTS "Workspace members can create kanban cards" ON public.kanban_cards;
DROP POLICY IF EXISTS "Workspace members can update kanban cards" ON public.kanban_cards;
DROP POLICY IF EXISTS "Workspace members can delete kanban cards" ON public.kanban_cards;

ALTER TABLE IF EXISTS public.kanban_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.kanban_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.kanban_cards ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Kanban boards are visible to workspace members"
  ON public.kanban_boards FOR SELECT TO authenticated
  USING (
    public.is_master(auth.uid())
    OR public.is_workspace_member(NULLIF(workspace_id, '')::uuid)
  );

CREATE POLICY "Workspace members can create kanban boards"
  ON public.kanban_boards FOR INSERT TO authenticated
  WITH CHECK (
    public.is_master(auth.uid())
    OR public.is_workspace_member(NULLIF(workspace_id, '')::uuid)
  );

CREATE POLICY "Workspace members can update kanban boards"
  ON public.kanban_boards FOR UPDATE TO authenticated
  USING (
    public.is_master(auth.uid())
    OR public.is_workspace_member(NULLIF(workspace_id, '')::uuid)
  )
  WITH CHECK (
    public.is_master(auth.uid())
    OR public.is_workspace_member(NULLIF(workspace_id, '')::uuid)
  );

CREATE POLICY "Workspace members can delete kanban boards"
  ON public.kanban_boards FOR DELETE TO authenticated
  USING (
    public.is_master(auth.uid())
    OR public.is_workspace_member(NULLIF(workspace_id, '')::uuid)
  );

CREATE POLICY "Kanban lists are visible to workspace members"
  ON public.kanban_lists FOR SELECT TO authenticated
  USING (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_boards AS board
      WHERE board.id = kanban_lists.board_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );

CREATE POLICY "Workspace members can create kanban lists"
  ON public.kanban_lists FOR INSERT TO authenticated
  WITH CHECK (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_boards AS board
      WHERE board.id = kanban_lists.board_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );

CREATE POLICY "Workspace members can update kanban lists"
  ON public.kanban_lists FOR UPDATE TO authenticated
  USING (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_boards AS board
      WHERE board.id = kanban_lists.board_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  )
  WITH CHECK (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_boards AS board
      WHERE board.id = kanban_lists.board_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );

CREATE POLICY "Workspace members can delete kanban lists"
  ON public.kanban_lists FOR DELETE TO authenticated
  USING (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_boards AS board
      WHERE board.id = kanban_lists.board_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );

CREATE POLICY "Kanban cards are visible to workspace members"
  ON public.kanban_cards FOR SELECT TO authenticated
  USING (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_lists AS list
      JOIN public.kanban_boards AS board ON board.id = list.board_id
      WHERE list.id = kanban_cards.list_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );

CREATE POLICY "Workspace members can create kanban cards"
  ON public.kanban_cards FOR INSERT TO authenticated
  WITH CHECK (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_lists AS list
      JOIN public.kanban_boards AS board ON board.id = list.board_id
      WHERE list.id = kanban_cards.list_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );

CREATE POLICY "Workspace members can update kanban cards"
  ON public.kanban_cards FOR UPDATE TO authenticated
  USING (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_lists AS list
      JOIN public.kanban_boards AS board ON board.id = list.board_id
      WHERE list.id = kanban_cards.list_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  )
  WITH CHECK (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_lists AS list
      JOIN public.kanban_boards AS board ON board.id = list.board_id
      WHERE list.id = kanban_cards.list_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );

CREATE POLICY "Workspace members can delete kanban cards"
  ON public.kanban_cards FOR DELETE TO authenticated
  USING (
    public.is_master(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.kanban_lists AS list
      JOIN public.kanban_boards AS board ON board.id = list.board_id
      WHERE list.id = kanban_cards.list_id
        AND public.is_workspace_member(NULLIF(board.workspace_id, '')::uuid)
    )
  );
