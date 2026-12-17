-- Persist the unserved balance across deregistration and require two acknowledgements.
alter table public.suspensions add column paused_at timestamptz,
  add column resume_from timestamptz,
  add column served_before_pause integer not null default 0 check (served_before_pause >= 0);

create table public.ban_registration_roles (
  user_id uuid primary key references public.admin_profiles(id),
  responsibility text not null check (responsibility in ('registration','discipline'))
);
alter table public.ban_registration_roles enable row level security;
create policy self_read on public.ban_registration_roles for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.ban_registration_roles to authenticated;
insert into public.ban_registration_roles(user_id,responsibility)
select id, case when display_name='Craig Mitchell' then 'registration' else 'discipline' end
from public.admin_profiles where display_name in ('Craig Mitchell','Liam Burns');

create table public.ban_registration_reviews (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id),
  team_id uuid not null references public.teams(id),
  registered_at timestamptz not null default now(),
  ban_ids uuid[] not null,
  ban_details jsonb not null,
  registration_approved_at timestamptz,
  registration_approved_by uuid references public.admin_profiles(id),
  discipline_approved_at timestamptz,
  discipline_approved_by uuid references public.admin_profiles(id),
  cancelled_at timestamptz
);
create index ban_registration_pending on public.ban_registration_reviews(player_id)
  where discipline_approved_at is null and cancelled_at is null;
alter table public.ban_registration_reviews enable row level security;
create policy admin_read on public.ban_registration_reviews for select to authenticated
  using (exists(select 1 from public.admin_profiles where id=(select auth.uid())));
grant select on public.ban_registration_reviews to authenticated;

create function private.ban_games_served(s public.suspensions, through_time timestamptz)
returns integer language sql stable set search_path='' as $$
  select case when s.paused_at is not null then s.served_before_pause
    when s.resume_from is not null then s.served_before_pause + (
      select count(*)::integer from public.fixtures f where f.status='played'
        and (f.home_team_id=s.team_id or f.away_team_id=s.team_id)
        and f.fixture_date > s.resume_from and f.fixture_date <= through_time)
    when s.team_id is null then coalesce(s.games_served,0)
    else (select count(*)::integer from public.fixtures f where f.status='played'
      and (f.home_team_id=s.team_id or f.away_team_id=s.team_id)
      and (f.fixture_date at time zone 'Europe/London')::date > coalesce(s.start_date,(s.created_at at time zone 'Europe/London')::date)
      and f.fixture_date <= through_time) end;
$$;
revoke all on function private.ban_games_served(public.suspensions,timestamptz) from public;

create function private.capture_ban_registration() returns trigger
language plpgsql security definer set search_path='' as $$
declare s public.suspensions; credit integer; ids uuid[] := '{}'; details jsonb := '[]';
begin
  if new.team_id is not distinct from old.team_id then return new; end if;
  -- A new departure or club change invalidates any uncompleted review.
  update public.ban_registration_reviews set cancelled_at=now()
    where player_id=new.id and discipline_approved_at is null and cancelled_at is null;
  for s in select * from public.suspensions where player_id=new.id and status='active' for update loop
    credit := private.ban_games_served(s,now());
    if s.is_lifetime or s.available_from >= (now() at time zone 'Europe/London')::date
      or (s.available_from is null and s.games_banned > credit) then
      if s.games_banned is not null and not coalesce(s.is_lifetime,false) and s.available_from is null then
        update public.suspensions set paused_at=coalesce(paused_at,now()), served_before_pause=credit
          where id=s.id;
      end if;
      ids := array_append(ids,s.id);
      details := details || jsonb_build_array(jsonb_build_object('reason',s.reason,
        'remaining',greatest(0,s.games_banned-credit),'is_lifetime',s.is_lifetime,'available_from',s.available_from));
    end if;
  end loop;
  if new.team_id is not null and cardinality(ids)>0 then
    insert into public.ban_registration_reviews(player_id,team_id,ban_ids,ban_details)
      values(new.id,new.team_id,ids,details);
  end if;
  return new;
end $$;
revoke all on function private.capture_ban_registration() from public;
create trigger capture_ban_registration after update of team_id on public.players
  for each row execute function private.capture_ban_registration();

-- A ban recorded after deregistration must also start paused.
create function private.pause_unregistered_ban() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status='active' and new.games_banned is not null and not coalesce(new.is_lifetime,false)
    and new.available_from is null and not exists(select 1 from public.players where id=new.player_id and team_id is not null) then
    new.paused_at := coalesce(new.paused_at,now());
    new.served_before_pause := coalesce(new.games_served,0);
  end if;
  return new;
end $$;
revoke all on function private.pause_unregistered_ban() from public;
create trigger pause_unregistered_ban before insert on public.suspensions
  for each row execute function private.pause_unregistered_ban();

-- Backfill only unattached bans with no team fixture basis; do not alter folded-team end dates.
update public.suspensions s set paused_at=now(),served_before_pause=coalesce(s.games_served,0)
where s.status='active' and s.games_banned>coalesce(s.games_served,0)
  and not coalesce(s.is_lifetime,false) and s.available_from is null and s.team_id is null
  and exists(select 1 from public.players p where p.id=s.player_id and p.team_id is null);

create function private.approve_ban_registration(p_review_id uuid,p_step text) returns void
language plpgsql security definer set search_path='' as $$
declare r public.ban_registration_reviews; current_team uuid;
begin
  if auth.uid() is null or not exists(select 1 from public.admin_profiles where id=auth.uid()) then
    raise exception 'Administrator access required';
  end if;
  select * into r from public.ban_registration_reviews where id=p_review_id;
  if not found then raise exception 'Registration review not found'; end if;
  -- Lock player first, matching the squad-change trigger lock order.
  select team_id into current_team from public.players where id=r.player_id for update;
  select * into r from public.ban_registration_reviews where id=p_review_id for update;
  if r.cancelled_at is not null or current_team is distinct from r.team_id then
    raise exception 'Registration has changed. Refresh the alerts.';
  end if;
  if p_step='registration' then
    if r.registration_approved_at is null then
      update public.ban_registration_reviews set registration_approved_at=now(),registration_approved_by=auth.uid() where id=r.id;
    end if;
  elsif p_step='discipline' then
    if not exists(select 1 from public.ban_registration_roles where user_id=auth.uid() and responsibility='discipline') then
      raise exception 'Disciplinary approval is required from Liam';
    end if;
    if r.registration_approved_at is null then raise exception 'Registration acknowledgement is required first'; end if;
    if r.discipline_approved_at is not null then return; end if;
    update public.suspensions set team_id=r.team_id, resume_from=r.registered_at, paused_at=null
      where id=any(r.ban_ids) and status='active' and paused_at is not null
      and games_banned is not null and not coalesce(is_lifetime,false) and available_from is null;
    update public.ban_registration_reviews set discipline_approved_at=now(),discipline_approved_by=auth.uid() where id=r.id;
  else raise exception 'Unknown approval step'; end if;
end $$;
revoke all on function private.approve_ban_registration(uuid,text) from public;
grant usage on schema private to authenticated;
grant execute on function private.approve_ban_registration(uuid,text) to authenticated;
create function public.approve_ban_registration(p_review_id uuid,p_step text) returns void
language sql security invoker set search_path='' as $$
  select private.approve_ban_registration(p_review_id,p_step);
$$;
revoke all on function public.approve_ban_registration(uuid,text) from public;
grant execute on function public.approve_ban_registration(uuid,text) to authenticated;
