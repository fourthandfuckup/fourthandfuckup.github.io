-- Editor-only in-place corrections for database-managed published articles.
-- No existing article, edition, draft, placement, publication date or asset is changed by installing this migration.
BEGIN;
CREATE VIEW public.tribune_published_article_occurrences WITH (security_invoker=true) AS
 SELECT x.a->>'id' AS article_id,'edition'::text AS kind,e.id AS record_id,x.slot,x.path,
 e.title||' · '||e.edition_date::text AS label,e.published_at,e.published_by,
 'preview-editions.html?edition='||e.id::text||'&article='||(x.a->>'id') AS href,
 x.a AS raw,
 jsonb_build_object('headline',coalesce(x.a->>'headline',''),'author',coalesce(x.a->>'author',''),'summary',coalesce(x.a->>'summary',''),'story',coalesce(x.a->>'story',''),'image_url',x.a->>'preview_image_url') AS editable
 FROM public.tribune_live_published_editions e
 CROSS JOIN LATERAL (
  SELECT s.key AS slot,ARRAY[s.key]::text[] AS path,s.value AS a
  FROM jsonb_each(e.content) s WHERE s.key IN ('main','secondary','left','right') AND jsonb_typeof(s.value)='object'
  UNION ALL
  SELECT 'department',ARRAY['department_articles',(d.ordinality-1)::text],d.value
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.content->'department_articles')='array' THEN e.content->'department_articles' ELSE '[]'::jsonb END) WITH ORDINALITY d(value,ordinality)
 ) x WHERE coalesce(x.a->>'id','')<>''
 UNION ALL
 SELECT s.source_draft_id::text,'standalone',s.id,s.placement,ARRAY[]::text[],
 'Standalone · '||s.published_at::date::text,s.published_at,s.published_by,
 'standalone-article.html?id='||s.id::text,to_jsonb(s),
 jsonb_build_object('headline',s.headline,'author',s.author,'summary',s.summary,'story',s.story,'image_url',s.image_url)
 FROM public.tribune_live_standalone_articles s;
REVOKE ALL ON public.tribune_published_article_occurrences FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tribune_published_article_occurrences TO authenticated;

CREATE TABLE public.tribune_article_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 article_id text NOT NULL,
 edited_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 changed_fields text[] NOT NULL,
 before_state jsonb NOT NULL,
 after_state jsonb NOT NULL,
 restored_from uuid REFERENCES public.tribune_article_revisions(id),
 draft_before jsonb,
 draft_after jsonb,
 draft_fields_preserved text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX tribune_article_revisions_by_article ON public.tribune_article_revisions(article_id,created_at DESC);
ALTER TABLE public.tribune_article_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tribune_article_revisions FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tribune_article_revisions TO authenticated;
CREATE POLICY article_revision_editor_read ON public.tribune_article_revisions FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(SELECT auth.uid())));

CREATE FUNCTION public.tribune_list_published_articles() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=auth.uid()) THEN RAISE EXCEPTION 'Authorized editor required'; END IF;
 WITH grouped AS (
  SELECT article_id,max(published_at) AS last_published,bool_and(published_by=auth.uid()) AS can_edit,count(*) AS appearances,
    jsonb_agg(DISTINCT label) AS labels
  FROM public.tribune_published_article_occurrences GROUP BY article_id
 ), latest AS (
  SELECT DISTINCT ON (article_id) article_id,editable FROM public.tribune_published_article_occurrences
  ORDER BY article_id,published_at DESC,kind,record_id,path
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('article_id',g.article_id,'headline',l.editable->>'headline','summary_missing',btrim(l.editable->>'summary')='','published_at',g.last_published,'can_edit',g.can_edit,'appearances',g.appearances,'labels',g.labels)
 ORDER BY g.last_published DESC,l.editable->>'headline'),'[]'::jsonb) INTO result FROM grouped g JOIN latest l USING(article_id);
 RETURN result;
END $$;

CREATE FUNCTION public.tribune_get_published_article(p_article_id text) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE copies jsonb; canonical jsonb; allowed boolean; variants integer;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=auth.uid()) THEN RAISE EXCEPTION 'Authorized editor required'; END IF;
 SELECT jsonb_agg(to_jsonb(o) ORDER BY o.kind,o.record_id,o.path),bool_and(o.published_by=auth.uid()),count(DISTINCT o.editable)
 INTO copies,allowed,variants FROM public.tribune_published_article_occurrences o WHERE o.article_id=p_article_id;
 IF copies IS NULL THEN RETURN NULL; END IF;
 SELECT editable INTO canonical FROM public.tribune_published_article_occurrences WHERE article_id=p_article_id
 ORDER BY published_at DESC,kind,record_id,path LIMIT 1;
 RETURN jsonb_build_object('article_id',p_article_id,'version',md5(copies::text),'article',canonical,'occurrences',copies,'can_edit',allowed,'has_variants',variants>1);
END $$;

-- Only this narrow, owner-checked RPC may write revision records. It also updates
-- the published copies and matching draft text fields in the same transaction.
CREATE FUNCTION public.tribune_save_published_article(p_article_id text,p_expected_version text,p_changes jsonb DEFAULT '{}'::jsonb,p_restore_revision uuid DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 uid uuid:=auth.uid(); before_state jsonb; after_state jsonb; historic jsonb;
 occurrence jsonb; historical_copy jsonb; raw_article jsonb; target jsonb; change record;
 attr text; field_name text; fields text[]:='{}'; changed_count integer:=0; affected integer; doc_path text[];
 revision_id uuid; draft_row public.tribune_prod_article_drafts%ROWTYPE; draft_before jsonb; draft_after jsonb; draft_skipped text[]:='{}';
 old_text text; new_text text; current_text text; draft_patch jsonb:='{}'::jsonb; asset text;
BEGIN
 IF uid IS NULL OR NOT EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=uid) THEN RAISE EXCEPTION 'Authorized editor required'; END IF;
 IF p_article_id IS NULL OR p_expected_version IS NULL THEN RAISE EXCEPTION 'Article identity and version required'; END IF;
 -- Serialize correction with any ongoing publication. Readers are not blocked.
 LOCK TABLE public.tribune_live_published_editions,public.tribune_live_standalone_articles IN SHARE ROW EXCLUSIVE MODE;
 before_state:=public.tribune_get_published_article(p_article_id);
 IF before_state IS NULL THEN RAISE EXCEPTION 'Published article not found'; END IF;
 IF NOT coalesce((before_state->>'can_edit')::boolean,false) THEN RAISE EXCEPTION 'One or more published copies belong to another editor; correction cancelled'; END IF;
 IF before_state->>'version' IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'Article changed since it was loaded. Reload before saving.'; END IF;
 IF p_restore_revision IS NOT NULL THEN
  IF p_changes IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'Restore and edit must be separate actions'; END IF;
  SELECT r.before_state INTO historic FROM public.tribune_article_revisions r WHERE r.id=p_restore_revision AND r.article_id=p_article_id;
  IF historic IS NULL THEN RAISE EXCEPTION 'Revision does not belong to this article'; END IF;
  -- Do not restore a mismatched set of published copies: all or nothing.
  IF jsonb_array_length(historic->'occurrences')<>jsonb_array_length(before_state->'occurrences') THEN RAISE EXCEPTION 'Published appearances have changed. Review the revision and submit a new correction instead.'; END IF;
 ELSE
  IF p_changes IS NULL OR jsonb_typeof(p_changes)<>'object' OR p_changes='{}'::jsonb THEN RAISE EXCEPTION 'No changes supplied'; END IF;
  FOR change IN SELECT key,value FROM jsonb_each(p_changes) LOOP
   IF change.key NOT IN ('headline','author','summary','story','image_url') THEN RAISE EXCEPTION 'Field cannot be changed: %',change.key; END IF;
   IF change.key='image_url' THEN
    IF change.value<>'null'::jsonb THEN
     IF jsonb_typeof(change.value)<>'string' THEN RAISE EXCEPTION 'Invalid artwork'; END IF;
     asset:=change.value#>>'{}';
     IF asset !~ '^https://nlckcelwfcoszbvqyeyr[.]supabase[.]co/storage/v1/object/public/tribune-published-images/corrections/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp)$'
      OR split_part(split_part(asset,'/tribune-published-images/',2),'/',2)<>p_article_id
      OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='tribune-published-images' AND o.name=split_part(asset,'/tribune-published-images/',2)) THEN RAISE EXCEPTION 'Artwork must be a newly uploaded correction image'; END IF;
    END IF;
   ELSE
    IF jsonb_typeof(change.value)<>'string' THEN RAISE EXCEPTION 'Text field must be a string'; END IF;
    new_text:=change.value#>>'{}';
    IF (change.key IN ('headline','author','story') AND btrim(new_text)='') OR length(new_text)>(CASE change.key WHEN 'headline' THEN 180 WHEN 'author' THEN 180 WHEN 'summary' THEN 5000 ELSE 200000 END)
     THEN RAISE EXCEPTION 'Invalid % length or empty required field',change.key; END IF;
   END IF;
   fields:=array_append(fields,change.key);
  END LOOP;
 END IF;

 FOR occurrence IN SELECT value FROM jsonb_array_elements(before_state->'occurrences') LOOP
  raw_article:=occurrence->'raw'; target:=raw_article;
  IF p_restore_revision IS NOT NULL THEN
   SELECT value INTO historical_copy FROM jsonb_array_elements(historic->'occurrences') WHERE value->>'kind'=occurrence->>'kind' AND value->>'record_id'=occurrence->>'record_id' AND value->'path'=occurrence->'path';
   IF historical_copy IS NULL THEN RAISE EXCEPTION 'Published appearances have changed. Restore cancelled.'; END IF;
   FOREACH attr IN ARRAY ARRAY['headline','author','summary','story','image_url'] LOOP
    field_name:=CASE WHEN attr='image_url' AND occurrence->>'kind'='edition' THEN 'preview_image_url' ELSE attr END;
    IF historical_copy->'raw' ? field_name THEN target:=jsonb_set(target,ARRAY[field_name],historical_copy->'raw'->field_name,true); ELSE target:=target-field_name; END IF;
    IF raw_article->field_name IS DISTINCT FROM target->field_name AND NOT attr=ANY(fields) THEN fields:=array_append(fields,attr); END IF;
   END LOOP;
  ELSE
   FOR change IN SELECT key,value FROM jsonb_each(p_changes) LOOP
    field_name:=CASE WHEN change.key='image_url' AND occurrence->>'kind'='edition' THEN 'preview_image_url' ELSE change.key END;
    target:=jsonb_set(target,ARRAY[field_name],change.value,true);
   END LOOP;
  END IF;
  IF target IS NOT DISTINCT FROM raw_article THEN CONTINUE; END IF;
  IF occurrence->>'kind'='edition' THEN
   SELECT array_agg(value ORDER BY ordinality) INTO doc_path FROM jsonb_array_elements_text(occurrence->'path') WITH ORDINALITY;
   UPDATE public.tribune_live_published_editions e SET content=jsonb_set(e.content,doc_path,target,false)
    WHERE e.id=(occurrence->>'record_id')::uuid AND e.published_by=uid AND e.content#>doc_path=raw_article;
  ELSE
   UPDATE public.tribune_live_standalone_articles s SET headline=target->>'headline',author=target->>'author',summary=target->>'summary',story=target->>'story',image_url=target->>'image_url'
    WHERE s.id=(occurrence->>'record_id')::uuid AND s.published_by=uid AND s.source_draft_id::text=p_article_id;
  END IF;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>1 THEN RAISE EXCEPTION 'Published identity changed or is not editable. Nothing saved.'; END IF;
  changed_count:=changed_count+1;
 END LOOP;
 IF changed_count=0 THEN RAISE EXCEPTION 'No published changes to save'; END IF;
 after_state:=public.tribune_get_published_article(p_article_id);

 -- Synchronize only text that still matches the prior live version in the owner's draft.
 -- Preserve independent draft work and its private artwork. The draft is never republished.
 IF p_article_id ~ '^[0-9a-fA-F-]{36}$' THEN
  SELECT * INTO draft_row FROM public.tribune_prod_article_drafts d WHERE d.id::text=p_article_id AND d.editor_id=uid FOR UPDATE;
  IF FOUND THEN
   draft_before:=to_jsonb(draft_row);
   FOREACH attr IN ARRAY ARRAY['headline','author','summary','story'] LOOP
    old_text:=coalesce(before_state->'article'->>attr,'');new_text:=coalesce(after_state->'article'->>attr,'');
    IF old_text IS DISTINCT FROM new_text THEN
     current_text:=draft_before->>attr;
     IF current_text IS NOT DISTINCT FROM old_text THEN draft_patch:=draft_patch||jsonb_build_object(attr,new_text);
     ELSIF current_text IS DISTINCT FROM new_text THEN draft_skipped:=array_append(draft_skipped,attr); END IF;
    END IF;
   END LOOP;
   IF draft_patch<>'{}'::jsonb THEN
    UPDATE public.tribune_prod_article_drafts d SET
     headline=coalesce(draft_patch->>'headline',d.headline),author=coalesce(draft_patch->>'author',d.author),
     summary=coalesce(draft_patch->>'summary',d.summary),story=coalesce(draft_patch->>'story',d.story),updated_at=now()
     WHERE d.id=draft_row.id AND d.editor_id=uid RETURNING to_jsonb(d) INTO draft_after;
   ELSE draft_after:=draft_before; END IF;
  END IF;
 END IF;
 IF 'image_url'=ANY(fields) AND draft_before IS NOT NULL THEN draft_skipped:=array_append(draft_skipped,'image_url'); END IF;
 INSERT INTO public.tribune_article_revisions(article_id,edited_by,changed_fields,before_state,after_state,restored_from,draft_before,draft_after,draft_fields_preserved)
 VALUES(p_article_id,uid,fields,before_state,after_state,p_restore_revision,(SELECT jsonb_object_agg(k,draft_before->k) FROM jsonb_object_keys(draft_patch) k),(CASE WHEN draft_patch='{}'::jsonb THEN NULL ELSE draft_patch END),draft_skipped) RETURNING id INTO revision_id;
 RETURN after_state||jsonb_build_object('revision_id',revision_id,'updated_appearances',changed_count,'draft_fields_preserved',to_jsonb(draft_skipped));
END $$;

REVOKE ALL ON FUNCTION public.tribune_list_published_articles() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.tribune_get_published_article(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.tribune_save_published_article(text,text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tribune_list_published_articles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tribune_get_published_article(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tribune_save_published_article(text,text,jsonb,uuid) TO authenticated;
COMMIT;
