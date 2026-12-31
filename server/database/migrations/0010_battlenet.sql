CREATE TABLE "calltoarms"."wow_character" (
	"userId" uuid NOT NULL,
	"region" text NOT NULL,
	"characterId" bigint NOT NULL,
	"name" text NOT NULL,
	"realm" text NOT NULL,
	"realmSlug" text NOT NULL,
	"level" integer NOT NULL,
	"className" text,
	"race" text,
	"faction" text,
	"spec" text,
	"guild" text,
	"itemLevel" integer,
	"achievementPoints" integer,
	"mythicRating" real,
	"avatarUrl" text,
	"lastLoginAt" timestamp with time zone,
	"chosen" boolean DEFAULT false NOT NULL,
	"syncedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wow_character_userId_region_characterId_pk" PRIMARY KEY("userId","region","characterId")
);
--> statement-breakpoint
ALTER TABLE "calltoarms"."wow_character" ADD CONSTRAINT "wow_character_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;