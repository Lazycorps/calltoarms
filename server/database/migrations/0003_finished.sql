CREATE TABLE "calltoarms"."finished_game" (
	"userId" uuid NOT NULL,
	"gameId" integer NOT NULL,
	"finishedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finished_game_userId_gameId_pk" PRIMARY KEY("userId","gameId")
);
--> statement-breakpoint
ALTER TABLE "calltoarms"."finished_game" ADD CONSTRAINT "finished_game_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."finished_game" ADD CONSTRAINT "finished_game_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "finished_game_game" ON "calltoarms"."finished_game" USING btree ("gameId");