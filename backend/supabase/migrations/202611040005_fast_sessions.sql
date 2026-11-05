begin;
-- Keep legacy values valid for existing records; the API offers fast windows only.
alter table meeple_private.games drop constraint if exists games_speed_check;
alter table meeple_private.games add constraint games_speed_check check(speed in (1,2,5,60,120,300));
alter table meeple_private.games drop constraint if exists games_opening_window_minutes_check;
alter table meeple_private.games add constraint games_opening_window_minutes_check check(opening_window_minutes in (30,60,90,120));
comment on column meeple_private.games.replay_close_at is 'Wall-clock end of the selected historical session. Legacy games may end at market close.';
commit;
