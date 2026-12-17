-- PREPARED MIGRATION: apply only after explicit production approval and isolated testing.
-- Additive only; no changes to existing rows, rotation logic or public edition policies.
BEGIN;
CREATE TABLE public.tribune_newsroom_briefs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 editor_id uuid NOT NULL REFERENCES auth.users(id),
 headline text NOT NULL DEFAULT '',
 body text NOT NULL DEFAULT '',
 author text NOT NULL DEFAULT 'Frank “The Hammer” Haggerty',
 related_title text,
 related_href text,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
 published_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((related_title IS NULL AND related_href IS NULL) OR
        (related_title IS NOT NULL AND btrim(related_title) <> '' AND related_href IS NOT NULL AND
         related_href ~ '^(article[.]html[?]id=[A-Za-z0-9_-]+|standalone-article[.]html[?]id=[A-Za-z0-9_-]+|preview-editions[.]html[?]edition=[A-Za-z0-9_-]+&article=[A-Za-z0-9_-]+)$')),
 CHECK (status <> 'published' OR (published_at IS NOT NULL AND btrim(headline) <> '' AND btrim(body) <> '' AND btrim(author) <> ''))
);
ALTER TABLE public.tribune_newsroom_briefs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tribune_newsroom_briefs FROM PUBLIC,anon,authenticated;
GRANT SELECT (id,headline,body,author,related_title,related_href,status,published_at,updated_at) ON public.tribune_newsroom_briefs TO anon;
GRANT SELECT,INSERT,UPDATE ON public.tribune_newsroom_briefs TO authenticated;
CREATE POLICY brief_public_read ON public.tribune_newsroom_briefs FOR SELECT TO anon USING (status='published');
CREATE POLICY brief_editor_read ON public.tribune_newsroom_briefs FOR SELECT TO authenticated USING (editor_id=(select auth.uid()) AND EXISTS (SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())));
CREATE POLICY brief_editor_insert ON public.tribune_newsroom_briefs FOR INSERT TO authenticated WITH CHECK (editor_id=(select auth.uid()) AND EXISTS (SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())));
CREATE POLICY brief_editor_update ON public.tribune_newsroom_briefs FOR UPDATE TO authenticated
USING (editor_id=(select auth.uid()) AND EXISTS (SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())))
WITH CHECK (editor_id=(select auth.uid()) AND EXISTS (SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())));
CREATE INDEX newsroom_brief_rotation ON public.tribune_newsroom_briefs (published_at DESC,id DESC) WHERE status='published';
ALTER TABLE public.tribune_prod_editions ADD COLUMN newsroom_brief_ids uuid[] NOT NULL DEFAULT '{}';
-- Optional path only: used for publishing an edition WITH selected briefs or preserving previous snapshots.
-- Existing no-brief publication path remains untouched. A failure rolls back all brief and edition writes.
CREATE FUNCTION public.tribune_publish_edition_with_briefs(p_row jsonb,p_existing uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE
 src uuid := (p_row->>'source_edition_id')::uuid;
 editor uuid := auth.uid();
 chosen uuid[];
 b public.tribune_newsroom_briefs%ROWTYPE;
 bid uuid;
 existing_id uuid;
 snapshots jsonb := '[]'::jsonb;
 new_content jsonb;
 stamp timestamptz := now();
BEGIN
 IF editor IS NULL OR NOT EXISTS (SELECT 1 FROM public.tribune_editors WHERE user_id=editor) THEN RAISE EXCEPTION 'Authorized editor required'; END IF;
 SELECT newsroom_brief_ids INTO chosen FROM public.tribune_prod_editions WHERE id=src AND editor_id=editor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Edition draft unavailable'; END IF;
 SELECT id,coalesce(content->'newsroom_briefs','[]'::jsonb) INTO existing_id,snapshots FROM public.tribune_live_published_editions WHERE source_edition_id=src FOR UPDATE;
 IF NOT FOUND THEN snapshots := '[]'::jsonb; END IF;
 IF existing_id IS DISTINCT FROM p_existing THEN RAISE EXCEPTION 'Published edition changed; reload and confirm again'; END IF;
 FOREACH bid IN ARRAY chosen LOOP
  -- Previously published edition snapshots are immutable, even if the source brief was archived.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(snapshots) s WHERE s->>'id'=bid::text) THEN CONTINUE; END IF;
  SELECT * INTO b FROM public.tribune_newsroom_briefs WHERE id=bid AND editor_id=editor FOR UPDATE;
  IF NOT FOUND OR b.status <> 'draft' OR btrim(b.headline)='' OR btrim(b.body)='' OR btrim(b.author)='' THEN RAISE EXCEPTION 'Selected brief is missing, incomplete, or no longer a draft'; END IF;
  UPDATE public.tribune_newsroom_briefs SET status='published',published_at=stamp,updated_at=stamp WHERE id=bid;
  snapshots:=snapshots||jsonb_build_array(jsonb_build_object('id',b.id,'headline',b.headline,'body',b.body,'author',b.author,'related_title',b.related_title,'related_href',b.related_href,'status','published','published_at',stamp));
 END LOOP;
 new_content := (p_row->'content') || jsonb_build_object('newsroom_briefs',snapshots);
 IF existing_id IS NULL THEN
  INSERT INTO public.tribune_live_published_editions(source_edition_id,edition_date,volume_number,issue_number,title,content,published_by,published_at)
  VALUES(src,(p_row->>'edition_date')::date,(p_row->>'volume_number')::int,(p_row->>'issue_number')::int,p_row->>'title',new_content,editor,stamp) RETURNING id INTO existing_id;
 ELSE
  UPDATE public.tribune_live_published_editions SET edition_date=(p_row->>'edition_date')::date,volume_number=(p_row->>'volume_number')::int,issue_number=(p_row->>'issue_number')::int,title=p_row->>'title',content=new_content,published_by=editor,published_at=stamp WHERE id=existing_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Could not update published edition'; END IF;
 END IF;
 RETURN existing_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.tribune_publish_edition_with_briefs(jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.tribune_publish_edition_with_briefs(jsonb,uuid) TO authenticated;
COMMIT;
