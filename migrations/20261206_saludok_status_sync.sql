begin;

alter table public.saludok_inquiries add column status_updated_at timestamptz;
update public.saludok_inquiries set status_updated_at = created_at;
alter table public.saludok_inquiries
    alter column status_updated_at set default now(),
    alter column status_updated_at set not null;

create function public.saludok_stamp_status_update() returns trigger
language plpgsql set search_path = '' as $$
begin
    if new.status is distinct from old.status
        or new.duplicate_pending is distinct from old.duplicate_pending then
        new.status_updated_at := greatest(old.status_updated_at, clock_timestamp());
    end if;
    return new;
end;
$$;

create trigger saludok_stamp_status_update
before update of status, duplicate_pending on public.saludok_inquiries
for each row execute function public.saludok_stamp_status_update();

create function public.saludok_sync_inquiry_status(p_id uuid, p_status text, p_changed_at timestamptz)
returns text language plpgsql set search_path = '' as $$
declare
    inquiry public.saludok_inquiries%rowtype;
    result text;
begin
    select * into inquiry from public.saludok_inquiries where id = p_id;
    if not found then return 'missing'; end if;

    -- Use the same lock as seller updates, intake and duplicate resolution.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(inquiry.phone, 0));
    select * into inquiry from public.saludok_inquiries where id = p_id for update;
    if not found then return 'missing'; end if;
    if p_changed_at <= inquiry.status_updated_at then return 'ignored'; end if;

    result := public.saludok_update_inquiry_status(p_id, inquiry.seller_id, p_status);
    if result <> 'updated' then return result; end if;

    update public.saludok_inquiries
    set status_updated_at = p_changed_at
    where id = p_id;
    return 'updated';
end;
$$;

revoke execute on function public.saludok_stamp_status_update() from public, anon, authenticated;
revoke execute on function public.saludok_sync_inquiry_status(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.saludok_sync_inquiry_status(uuid, text, timestamptz) to service_role;

notify pgrst, 'reload schema';
commit;
