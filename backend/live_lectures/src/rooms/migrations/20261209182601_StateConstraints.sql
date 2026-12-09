ALTER TABLE "RoomMembers" ADD CONSTRAINT "CK_RoomMembers_Role" CHECK ("Role" IN ('host','listener'));

ALTER TABLE "RoomMembers" ADD CONSTRAINT "CK_RoomMembers_State" CHECK ("State" IN ('present','left','removing','removed'));

ALTER TABLE "LiveRooms" ADD CONSTRAINT "CK_LiveRooms_EndedAt" CHECK (("State" = 'ended') = ("EndedAt" IS NOT NULL));

ALTER TABLE "LiveRooms" ADD CONSTRAINT "CK_LiveRooms_State" CHECK ("State" IN ('live','ending','ended'));

ALTER TABLE "AccessChanges" ADD CONSTRAINT "CK_AccessChanges_Kind" CHECK ("Kind" IN ('remove','leave','expire','end'));

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261209182601_StateConstraints', '10.0.15');
