begin;

create table public.saludok_sellers (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    link_id uuid not null unique default gen_random_uuid(),
    enabled boolean not null default false,
    whatsapp text check (whatsapp ~ '^[1-9][0-9]{7,14}$')
);

create table public.saludok_inquiries (
    id uuid primary key default gen_random_uuid(),
    seller_id uuid not null references public.saludok_sellers(user_id) on delete cascade,
    name text not null check (char_length(btrim(name)) between 2 and 120),
    phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'),
    created_at timestamptz not null default now(),
    source text not null check (source in ('public_link', 'whatsapp')),
    status text not null default 'new' check (status in (
        'new', 'contacted', 'quoted', 'needs_validation', 'not_closed'
    )),
    duplicate_pending boolean not null default false,
    check (not duplicate_pending or status = 'needs_validation')
);

create index saludok_inquiries_seller_date on public.saludok_inquiries (seller_id, created_at desc, id);
create index saludok_inquiries_review_date on public.saludok_inquiries (duplicate_pending desc, created_at desc, id);
create index saludok_inquiries_open_phone on public.saludok_inquiries (phone, seller_id)
    where status <> 'not_closed' and not duplicate_pending;

alter table public.saludok_sellers enable row level security;
alter table public.saludok_inquiries enable row level security;
revoke all on public.saludok_sellers, public.saludok_inquiries from public, anon, authenticated;
grant select, insert, update on public.saludok_sellers to service_role;
grant select, insert, update on public.saludok_inquiries to service_role;

-- Both intake channels serialize by normalized phone so concurrent requests
-- cannot claim the same prospect for different sellers.
create function public.saludok_create_inquiry(
    p_seller uuid, p_link uuid, p_name text, p_phone text
) returns uuid language plpgsql set search_path = '' as $$
declare
    owner_id uuid;
    needs_review boolean;
    inquiry_id uuid;
begin
    if (p_seller is null) = (p_link is null) then
        raise exception using errcode = '22023', message = 'Invalid seller selector';
    end if;

    select s.user_id into owner_id
    from public.saludok_sellers s
    join public.profiles p on p.id = s.user_id
    where s.enabled and (s.user_id = p_seller or s.link_id = p_link)
      and (not coalesce(p.is_banned, false) or p.ban_expires_at <= now())
    for share of s;
    if not found then return null; end if;

    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_phone, 0));
    select exists (
        select 1 from public.saludok_inquiries i
        where i.phone = p_phone and i.seller_id <> owner_id
          and i.status <> 'not_closed' and not i.duplicate_pending
    ) into needs_review;

    insert into public.saludok_inquiries (seller_id, name, phone, source, status, duplicate_pending)
    values (owner_id, p_name, p_phone,
        case when p_link is null then 'whatsapp' else 'public_link' end,
        case when needs_review then 'needs_validation' else 'new' end, needs_review)
    returning id into inquiry_id;
    return inquiry_id;
end;
$$;

create function public.saludok_update_inquiry_status(p_id uuid, p_seller uuid, p_status text)
returns text language plpgsql set search_path = '' as $$
declare
    inquiry public.saludok_inquiries%rowtype;
    needs_review boolean;
begin
    select * into inquiry from public.saludok_inquiries where id = p_id and seller_id = p_seller;
    if not found then return 'missing'; end if;

    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(inquiry.phone, 0));
    select * into inquiry from public.saludok_inquiries where id = p_id and seller_id = p_seller;
    if not found then return 'missing'; end if;
    if inquiry.duplicate_pending then return 'pending'; end if;

    select p_status <> 'not_closed' and exists (
        select 1 from public.saludok_inquiries i
        where i.phone = inquiry.phone and i.seller_id <> p_seller
          and i.status <> 'not_closed' and not i.duplicate_pending
    ) into needs_review;

    update public.saludok_inquiries
    set status = case when needs_review then 'needs_validation' else p_status end,
        duplicate_pending = needs_review
    where id = p_id;
    return 'updated';
end;
$$;

create function public.saludok_resolve_duplicate(p_id uuid, p_accept boolean)
returns boolean language plpgsql set search_path = '' as $$
declare
    inquiry public.saludok_inquiries%rowtype;
begin
    select * into inquiry from public.saludok_inquiries where id = p_id;
    if not found then return false; end if;

    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(inquiry.phone, 0));
    select * into inquiry from public.saludok_inquiries where id = p_id and duplicate_pending;
    if not found then return false; end if;

    if p_accept then
        update public.saludok_inquiries
        set status = 'not_closed'
        where phone = inquiry.phone and seller_id <> inquiry.seller_id
          and status <> 'not_closed' and not duplicate_pending;
    end if;

    update public.saludok_inquiries
    set status = case when p_accept then 'new' else 'not_closed' end,
        duplicate_pending = false
    where id = p_id;
    return true;
end;
$$;

revoke execute on function public.saludok_create_inquiry(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.saludok_update_inquiry_status(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.saludok_resolve_duplicate(uuid, boolean) from public, anon, authenticated;
grant execute on function public.saludok_create_inquiry(uuid, uuid, text, text) to service_role;
grant execute on function public.saludok_update_inquiry_status(uuid, uuid, text) to service_role;
grant execute on function public.saludok_resolve_duplicate(uuid, boolean) to service_role;

commit;
