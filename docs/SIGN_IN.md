# Sign-in for you and your friends

The database lets in only accounts on its `members` list. Until you finish these steps it also still allows anonymous access, so the app works as before and shows no sign-in screen.

## Turn it on

1. Supabase dashboard, project `table-tennis-tracker`: Authentication, then Users, then Add user, then Create new user. Do this for yourself and each friend, with "Auto Confirm User" ticked. Friends get their password from you.
2. Authentication, then Sign In / Providers: turn off "Allow new users to sign up".
3. SQL Editor: add those accounts to the list.

   ```sql
   insert into public.members (user_id)
   select id from auth.users where email in ('you@example.com', 'friend@example.com')
   on conflict do nothing;
   ```

4. SQL Editor: run [close_anonymous_access.sql](../supabase/lockdown/close_anonymous_access.sql). The app now asks everyone to sign in.

Do step 4 only after step 3, or nobody can get in.

## Later

- **Add a friend:** steps 1 and 3.
- **Remove a friend:** `delete from public.members where user_id = (select id from auth.users where email = 'friend@example.com');`
- **Forgotten password:** delete the user in the dashboard, then repeat steps 1 and 3. The app has no reset screen.

## What members can do

Every member sees all matches and can add them, change matches and games (including each other's), rename players, teams and tournaments, change team rosters, and remove a result from history. Nobody can delete rows or add themselves to the list.
