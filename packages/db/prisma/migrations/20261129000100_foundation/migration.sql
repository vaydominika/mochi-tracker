-- Establish the Prisma-managed PostgreSQL baseline without introducing
-- unapproved account/task tables or modifying existing application data.
CREATE SCHEMA IF NOT EXISTS "public";
