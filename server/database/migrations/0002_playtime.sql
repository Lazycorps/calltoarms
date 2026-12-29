CREATE TABLE "calltoarms"."playtime_day" (
	"userId" uuid NOT NULL,
	"day" date NOT NULL,
	"gameId" integer NOT NULL,
	"platform" text NOT NULL,
	"minutes" integer NOT NULL,
	CONSTRAINT "playtime_day_userId_day_gameId_platform_pk" PRIMARY KEY("userId","day","gameId","platform")
);
--> statement-breakpoint
ALTER TABLE "calltoarms"."playtime_day" ADD CONSTRAINT "playtime_day_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."playtime_day" ADD CONSTRAINT "playtime_day_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "playtime_day_game" ON "calltoarms"."playtime_day" USING btree ("gameId");