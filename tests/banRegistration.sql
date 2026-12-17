-- Production-safe regression checks: all simulated players and approvals roll back.
begin;
do $$
declare p uuid; s uuid; t uuid; other_t uuid; r uuid; craig uuid; liam uuid; n integer;
begin
  select user_id into strict craig from public.ban_registration_roles where responsibility='registration';
  select user_id into strict liam from public.ban_registration_roles where responsibility='discipline';
  select id into t from public.teams order by id limit 1;
  select id into other_t from public.teams where id<>t order by id limit 1;
  perform set_config('request.jwt.claim.sub',craig::text,true);
  insert into public.players(first_name,last_name) values ('Regression','Ban Registration') returning id into p;
  insert into public.suspensions(player_id,reason,games_banned,games_served,status,is_lifetime)
    values(p,'Regression five games',5,2,'active',false) returning id into s;
  if not exists(select 1 from public.suspensions where id=s and paused_at is not null and served_before_pause=2) then
    raise exception 'Unregistered ban must be paused with existing credit'; end if;
  update public.players set team_id=t where id=p;
  select id into strict r from public.ban_registration_reviews where player_id=p and cancelled_at is null;
  if not exists(select 1 from public.suspensions where id=s and paused_at is not null) then raise exception 'Must wait for Liam'; end if;
  begin
    perform public.approve_ban_registration(r,'discipline');
    raise exception 'Wrong role was allowed';
  exception when raise_exception then
    if sqlerrm='Wrong role was allowed' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',liam::text,true);
  begin
    perform public.approve_ban_registration(r,'discipline');
    raise exception 'Out of order approval was allowed';
  exception when raise_exception then
    if sqlerrm='Out of order approval was allowed' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',craig::text,true);
  perform public.approve_ban_registration(r,'registration');
  perform public.approve_ban_registration(r,'registration');
  perform set_config('request.jwt.claim.sub',liam::text,true);
  perform public.approve_ban_registration(r,'discipline');
  perform public.approve_ban_registration(r,'discipline');
  if not exists(select 1 from public.suspensions b join public.ban_registration_reviews v on v.id=r
    where b.id=s and b.paused_at is null and b.resume_from=v.registered_at and b.team_id=t and b.served_before_pause=2) then
    raise exception 'Approval failed to resume from registration with earlier credit'; end if;
  update public.players set team_id=null where id=p;
  if not exists(select 1 from public.suspensions where id=s and paused_at is not null and served_before_pause=2) then
    raise exception 'Second departure lost served credit'; end if;
  update public.players set team_id=other_t where id=p;
  select id into strict r from public.ban_registration_reviews where player_id=p and cancelled_at is null and discipline_approved_at is null;
  update public.players set team_id=null where id=p;
  if not exists(select 1 from public.ban_registration_reviews where id=r and cancelled_at is not null) then
    raise exception 'Departure did not cancel stale review'; end if;
  begin
    perform public.approve_ban_registration(r,'registration');
    raise exception 'Stale approval was allowed';
  exception when raise_exception then if sqlerrm='Stale approval was allowed' then raise; end if; end;
  perform set_config('request.jwt.claim.sub','',true);
  begin
    perform public.approve_ban_registration(r,'registration');
    raise exception 'Anonymous approval was allowed';
  exception when raise_exception then if sqlerrm='Anonymous approval was allowed' then raise; end if; end;
end $$;
rollback;
