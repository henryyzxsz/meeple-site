-- Register a reviewed artifact; owner approval activates it separately after deployment.
begin;
do $$ begin
  if exists(select 1 from meeple_private.strategy_versions where id='meeple-game-responsive-v3' and code_digest <> 'f6e97d39bb3edd38ce00ac25a55d3bdc80810fee0988f5e0e34f65508acd417c') then raise exception 'Strategy version already has a different artifact'; end if;
end $$;
insert into meeple_private.strategy_versions(id,code_digest,active,configuration)
values('meeple-game-responsive-v3','f6e97d39bb3edd38ce00ac25a55d3bdc80810fee0988f5e0e34f65508acd417c',false,'{"profile":"responsive-game","decisionCandleMinutes":1,"entryBudgetFraction":0.1,"conflictingNewsMultiplier":0.5,"stopLossPercent":25,"takeProfitPercent":30,"maximumHoldMinutes":15,"maximumSessionLoss":1000,"maximumEntries":20}'::jsonb)
on conflict(id) do nothing;
commit;
