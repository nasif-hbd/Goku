-- Each person's coloured days as one list, for the open page. Anyone can open that as
-- often as they like, and Cloudflare's free plan counts every row that is read.
ALTER TABLE accounts ADD COLUMN coloured TEXT NOT NULL DEFAULT '[]';

UPDATE accounts SET coloured =
  (SELECT json_group_array(day) FROM days WHERE days.who = accounts.who AND done = 1);
