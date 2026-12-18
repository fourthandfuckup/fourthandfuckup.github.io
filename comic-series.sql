-- Permanent comic series and independently numbered published volumes.
-- The original four Volume 1 strips remain in comic-data.js; no existing rows are modified.
BEGIN;
LOCK TABLE public.tribune_live_published_editions IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.tribune_live_published_editions WHERE jsonb_typeof(content->'comics')='array' AND jsonb_array_length(content->'comics')>0) THEN
  RAISE EXCEPTION 'Live comic history appeared since preflight; review numbering before migrating';
 END IF;
END $$;
CREATE TABLE public.tribune_comic_series (
 id text PRIMARY KEY CHECK (length(id) between 1 and 100 AND id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 title text NOT NULL CHECK (length(btrim(title)) between 1 and 100),
 first_live_volume integer NOT NULL DEFAULT 1 CHECK (first_live_volume>=1),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tribune_comic_series_title_key ON public.tribune_comic_series(lower(btrim(title)));
INSERT INTO public.tribune_comic_series(id,title,first_live_volume) VALUES
 ('fourth-down-and-out','Fourth Down & Out',2),
 ('dead-cap','Dead Cap',2),
 ('gridiron-degenerates','Gridiron Degenerates',2),
 ('sunday-at-the-madhouse','Sunday at the Madhouse',2),
 ('fantasy-football-anonymous','Fantasy Football Anonymous',1);
ALTER TABLE public.tribune_comic_series ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tribune_comic_series FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tribune_comic_series TO authenticated;
GRANT INSERT(id,title) ON public.tribune_comic_series TO authenticated;
CREATE POLICY comic_series_editor_read ON public.tribune_comic_series FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())));
CREATE POLICY comic_series_editor_add ON public.tribune_comic_series FOR INSERT TO authenticated WITH CHECK (first_live_volume=1 AND EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())));
CREATE TABLE public.tribune_comic_volumes (
 comic_id text PRIMARY KEY CHECK (length(comic_id) between 1 and 100),
 series_id text NOT NULL REFERENCES public.tribune_comic_series(id),
 volume integer NOT NULL CHECK (volume>=1),
 UNIQUE(series_id,volume)
);
ALTER TABLE public.tribune_comic_volumes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tribune_comic_volumes FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.tribune_comic_volumes TO authenticated;
CREATE POLICY comic_volumes_editor_read ON public.tribune_comic_volumes FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())));
CREATE POLICY comic_volumes_editor_add ON public.tribune_comic_volumes FOR INSERT TO authenticated WITH CHECK (EXISTS(SELECT 1 FROM public.tribune_editors e WHERE e.user_id=(select auth.uid())));
-- Only the comics array is normalized. Numbers are allocated at publication, not at upload.
-- Reused comics (even in a republished edition) keep their original number.
CREATE FUNCTION public.tribune_number_edition_comics() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE entry jsonb; output jsonb:='[]'::jsonb; cid text; sid text; series_name text; start_no integer; assigned integer; prior_series text; seen text[]:='{}';
BEGIN
 IF NEW.content->'comics' IS NULL OR NEW.content->'comics'='null'::jsonb THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF NEW.content->'comics' IS NOT DISTINCT FROM OLD.content->'comics' THEN RETURN NEW; END IF; END IF;
 IF jsonb_typeof(NEW.content->'comics')<>'array' THEN RAISE EXCEPTION 'Invalid comic selection'; END IF;
 IF jsonb_array_length(NEW.content->'comics')>4 THEN RAISE EXCEPTION 'An edition has at most four comic slots'; END IF;
 IF jsonb_array_length(NEW.content->'comics')=0 THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(481513,20261217);
 FOR entry IN SELECT value FROM jsonb_array_elements(NEW.content->'comics') LOOP
  cid:=entry->>'id'; sid:=entry->>'series';
  IF cid IS NULL OR btrim(cid)='' OR cid=ANY(seen) THEN RAISE EXCEPTION 'Missing or duplicate comic ID'; END IF;
  seen:=array_append(seen,cid);
  IF sid='gnn-gridiron-national-network' THEN sid:='fourth-down-and-out'; END IF;
  SELECT title,first_live_volume INTO series_name,start_no FROM public.tribune_comic_series WHERE id=sid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comic series not registered: %',sid; END IF;
  SELECT series_id,volume INTO prior_series,assigned FROM public.tribune_comic_volumes WHERE comic_id=cid;
  IF FOUND THEN
   IF prior_series<>sid THEN RAISE EXCEPTION 'A published comic cannot change series'; END IF;
  ELSE
   SELECT GREATEST(start_no,COALESCE(max(volume)+1,start_no)) INTO assigned FROM public.tribune_comic_volumes WHERE series_id=sid;
   INSERT INTO public.tribune_comic_volumes(comic_id,series_id,volume) VALUES(cid,sid,assigned);
  END IF;
  output:=output||jsonb_build_array(entry||jsonb_build_object('series',sid,'series_title',series_name,'volume',assigned));
 END LOOP;
 NEW.content:=jsonb_set(NEW.content,'{comics}',output,false);
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tribune_number_edition_comics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.tribune_number_edition_comics() TO authenticated;
CREATE TRIGGER tribune_number_edition_comics_before_write BEFORE INSERT OR UPDATE OF content ON public.tribune_live_published_editions FOR EACH ROW EXECUTE FUNCTION public.tribune_number_edition_comics();
COMMIT;
