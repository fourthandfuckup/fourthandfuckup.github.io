-- Repair the existing live-edition foreign key independently of the Newsroom Briefs release.
-- No production rows are modified or deleted. Apply only after explicit release approval.
BEGIN;
LOCK TABLE public.tribune_live_published_editions IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS (
  SELECT 1 FROM public.tribune_live_published_editions p
  WHERE p.source_edition_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.tribune_prod_editions d WHERE d.id=p.source_edition_id)
 ) THEN
  RAISE EXCEPTION 'Existing archive contains legacy edition references; stop and review before changing the constraint.';
 END IF;
END $$;
ALTER TABLE public.tribune_live_published_editions
 DROP CONSTRAINT tribune_live_published_editions_source_edition_id_fkey,
 ADD CONSTRAINT tribune_live_published_editions_source_edition_id_fkey
  FOREIGN KEY (source_edition_id) REFERENCES public.tribune_prod_editions(id) ON DELETE SET NULL;
COMMIT;
