begin;

create table public.saludok_webhook_outbox (
    lead_id uuid primary key references public.saludok_inquiries(id) on delete cascade,
    payload jsonb,
    attempts integer not null default 0,
    next_attempt_at timestamptz not null default now(),
    lease_id uuid,
    delivered_at timestamptz
);

create index saludok_webhook_outbox_pending
    on public.saludok_webhook_outbox (next_attempt_at, lead_id)
    where delivered_at is null;

alter table public.saludok_webhook_outbox enable row level security;
revoke all on public.saludok_webhook_outbox from public, anon, authenticated;

-- An inquiry and its delivery event commit together, regardless of intake channel.
create function public.saludok_enqueue_lead() returns trigger
language plpgsql set search_path = '' as $$
begin
    insert into public.saludok_webhook_outbox (lead_id, payload)
    values (new.id, jsonb_build_object(
        'event', 'lead.created',
        'lead_id', new.id,
        'seller_id', new.seller_id,
        'created_at', new.created_at,
        'source', new.source,
        'contact', jsonb_build_object('name', new.name, 'phone', '+' || new.phone),
        'possible_duplicate', new.duplicate_pending
    ));
    return new;
end;
$$;

create trigger saludok_enqueue_lead
after insert on public.saludok_inquiries
for each row execute function public.saludok_enqueue_lead();

create function public.saludok_claim_webhooks()
returns table (lead_id uuid, lease_id uuid, payload jsonb)
language sql set search_path = '' as $$
    with ready as (
        select o.lead_id
        from public.saludok_webhook_outbox o
        where o.delivered_at is null and o.next_attempt_at <= now()
        order by o.next_attempt_at, o.lead_id
        limit 8
        for update skip locked
    )
    update public.saludok_webhook_outbox o
    set lease_id = gen_random_uuid(),
        attempts = o.attempts + 1,
        next_attempt_at = now() + interval '1 minute'
    from ready
    where o.lead_id = ready.lead_id
    returning o.lead_id, o.lease_id, o.payload;
$$;

create function public.saludok_finish_webhook(p_lead_id uuid, p_lease_id uuid, p_delivered boolean)
returns void language sql set search_path = '' as $$
    update public.saludok_webhook_outbox o
    set lease_id = null,
        delivered_at = case when p_delivered then now() end,
        payload = case when p_delivered then null else o.payload end,
        next_attempt_at = case when p_delivered then o.next_attempt_at
            else now() + make_interval(secs => least(3600, 5 * (1 << least(o.attempts - 1, 10)))) end
    where o.lead_id = p_lead_id and o.lease_id = p_lease_id and o.delivered_at is null;
$$;

revoke execute on function public.saludok_enqueue_lead() from public, anon, authenticated;
revoke execute on function public.saludok_claim_webhooks() from public, anon, authenticated;
revoke execute on function public.saludok_finish_webhook(uuid, uuid, boolean) from public, anon, authenticated;
grant insert on public.saludok_webhook_outbox to service_role;
grant select, update on public.saludok_webhook_outbox to service_role;
grant execute on function public.saludok_claim_webhooks() to service_role;
grant execute on function public.saludok_finish_webhook(uuid, uuid, boolean) to service_role;

notify pgrst, 'reload schema';
commit;
