# Checking guide

The checker looks at a dataset export and reports, in plain language:

- columns that are missing, renamed or entirely empty;
- values whose type does not match the column (text in a number column, and so on);
- duplicate keys in the column you name as the primary key.

It prints one line per problem with the row number, then a summary line
with the total count. Exit code is 0 when no problems are found, 1 otherwise.
