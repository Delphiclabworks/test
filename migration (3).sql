-- Seed the first tracked project: The Complex.
INSERT INTO "projects" ("slug", "name", "codename", "description", "status", "phase", "progress", "sort_order")
VALUES ('the-complex', 'The Complex', 'PROJECT-001', 'Primary operation. Progress reports are transmitted here directly from Claude Code.', 'active', 'Initialization', 0, 1)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "project_logs" ("project_id", "message", "progress", "status", "phase", "source")
SELECT "id", 'File opened. Awaiting first transmission from Claude Code.', 0, 'active', 'Initialization', 'console'
FROM "projects" WHERE "slug" = 'the-complex';
