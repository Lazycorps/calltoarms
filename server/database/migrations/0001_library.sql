CREATE TABLE "calltoarms"."achievement" (
	"setId" integer NOT NULL,
	"key" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"iconUrl" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"rarity" real,
	"points" integer,
	CONSTRAINT "achievement_setId_key_pk" PRIMARY KEY("setId","key")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."achievement_set" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "calltoarms"."achievement_set_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"platform" text NOT NULL,
	"externalId" text NOT NULL,
	"gameId" integer NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"refreshedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."user_achievement" (
	"userId" uuid NOT NULL,
	"setId" integer NOT NULL,
	"key" text NOT NULL,
	"unlockedAt" timestamp with time zone,
	CONSTRAINT "user_achievement_userId_setId_key_pk" PRIMARY KEY("userId","setId","key")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."user_achievement_set" (
	"userId" uuid NOT NULL,
	"setId" integer NOT NULL,
	"unlocked" integer DEFAULT 0 NOT NULL,
	"lastPlayedAt" timestamp with time zone,
	"mark" text NOT NULL,
	"syncedMark" text,
	CONSTRAINT "user_achievement_set_userId_setId_pk" PRIMARY KEY("userId","setId")
);
--> statement-breakpoint
DROP INDEX "calltoarms"."platform_account_external";--> statement-breakpoint
ALTER TABLE "calltoarms"."platform_account" ADD COLUMN "credentials" text;--> statement-breakpoint
ALTER TABLE "calltoarms"."play_activity" ADD COLUMN "source" text DEFAULT 'steam' NOT NULL;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_game" ADD COLUMN "manual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_game" ADD COLUMN "missingSince" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "calltoarms"."achievement" ADD CONSTRAINT "achievement_setId_achievement_set_id_fk" FOREIGN KEY ("setId") REFERENCES "calltoarms"."achievement_set"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."achievement_set" ADD CONSTRAINT "achievement_set_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_achievement" ADD CONSTRAINT "user_achievement_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_achievement" ADD CONSTRAINT "user_achievement_setId_key_achievement_setId_key_fk" FOREIGN KEY ("setId","key") REFERENCES "calltoarms"."achievement"("setId","key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_achievement_set" ADD CONSTRAINT "user_achievement_set_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_achievement_set" ADD CONSTRAINT "user_achievement_set_setId_achievement_set_id_fk" FOREIGN KEY ("setId") REFERENCES "calltoarms"."achievement_set"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "achievement_set_external" ON "calltoarms"."achievement_set" USING btree ("platform","externalId");--> statement-breakpoint
CREATE INDEX "achievement_set_game" ON "calltoarms"."achievement_set" USING btree ("gameId");--> statement-breakpoint
CREATE INDEX "user_achievement_recent" ON "calltoarms"."user_achievement" USING btree ("userId","unlockedAt");--> statement-breakpoint
CREATE INDEX "user_achievement_set_set" ON "calltoarms"."user_achievement_set" USING btree ("setId");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_account_external" ON "calltoarms"."platform_account" USING btree ("platform","externalId") WHERE "calltoarms"."platform_account"."syncStatus" <> 'unlinked';