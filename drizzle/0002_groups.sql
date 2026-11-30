CREATE TABLE groups (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id),
  user_id TEXT NOT NULL REFERENCES "user"(id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user ON group_members(user_id);

CREATE TABLE group_invites (
  token_hash TEXT PRIMARY KEY NOT NULL,
  group_id TEXT NOT NULL REFERENCES groups(id),
  expires_at INTEGER NOT NULL,
  used_by TEXT REFERENCES "user"(id)
);

ALTER TABLE names ADD COLUMN group_id TEXT REFERENCES groups(id);
CREATE INDEX names_group ON names(group_id);

CREATE TABLE group_votes (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name_id TEXT NOT NULL REFERENCES names(id),
  vote TEXT NOT NULL CHECK (vote IN ('like', 'dislike', 'maybe')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id, name_id),
  FOREIGN KEY (group_id, user_id) REFERENCES group_members(group_id, user_id)
);
CREATE INDEX group_votes_match ON group_votes(group_id, name_id, vote);
