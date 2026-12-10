ALTER TABLE "LiveRooms" DROP CONSTRAINT "CK_LiveRooms_State";

ALTER TABLE "LiveRooms" ALTER COLUMN "StartedAt" DROP NOT NULL;

ALTER TABLE "LiveRooms" ALTER COLUMN "HostDeadlineAt" DROP NOT NULL;

ALTER TABLE "LiveRooms" ADD "PreparedAt" timestamp with time zone;

ALTER TABLE "LiveRooms" ADD CONSTRAINT "CK_LiveRooms_State" CHECK ("State" IN ('prepared','live','ending','ended'));

ALTER TABLE "LiveRooms" ADD CONSTRAINT "CK_LiveRooms_Timestamps" CHECK (("PreparedAt" IS NOT NULL OR "StartedAt" IS NOT NULL) AND ("StartedAt" IS NULL) = ("HostDeadlineAt" IS NULL) AND ("State" <> 'prepared' OR "StartedAt" IS NULL) AND ("State" NOT IN ('live','ending') OR "StartedAt" IS NOT NULL));

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261209200339_PreparedRooms', '10.0.15');
