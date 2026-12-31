create schema t;
create schema cases;
create table t.given (name text primary key, body jsonb not null);
