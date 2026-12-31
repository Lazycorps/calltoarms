ALTER TABLE "calltoarms"."wow_character" ADD COLUMN "game" text DEFAULT 'retail' NOT NULL;--> statement-breakpoint
ALTER TABLE "calltoarms"."wow_character" DROP CONSTRAINT "wow_character_userId_region_characterId_pk";--> statement-breakpoint
ALTER TABLE "calltoarms"."wow_character" ADD CONSTRAINT "wow_character_userId_game_region_characterId_pk" PRIMARY KEY("userId","game","region","characterId");
