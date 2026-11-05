begin;
do $$ begin
  if exists(select 1 from meeple_private.strategy_versions where id='meeple-game-active-v2' and code_digest <> 'df7ee156e6600a2bef9908364d8bc1b54aee5df51e5ad2005690c186cff1ab5e') then raise exception 'Strategy version already has a different artifact'; end if;
end $$;
update meeple_private.strategy_versions set active=false where active and id <> 'meeple-game-active-v2';
insert into meeple_private.strategy_versions(id,code_digest,active,configuration)
values('meeple-game-active-v2','df7ee156e6600a2bef9908364d8bc1b54aee5df51e5ad2005690c186cff1ab5e',true,'{"profile":"active-game","closedCandleMinutes":5,"entryBudgetFraction":0.05,"minimumPremium":0.5}'::jsonb)
on conflict(id) do update set active=true;
commit;
