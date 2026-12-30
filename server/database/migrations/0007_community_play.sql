ALTER TABLE "calltoarms"."call" ADD COLUMN "communityId" uuid;--> statement-breakpoint
ALTER TABLE "calltoarms"."session" ADD COLUMN "communityId" uuid;--> statement-breakpoint
ALTER TABLE "calltoarms"."call" ADD CONSTRAINT "call_communityId_community_id_fk" FOREIGN KEY ("communityId") REFERENCES "calltoarms"."community"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session" ADD CONSTRAINT "session_communityId_community_id_fk" FOREIGN KEY ("communityId") REFERENCES "calltoarms"."community"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "call_community" ON "calltoarms"."call" USING btree ("communityId");--> statement-breakpoint
CREATE INDEX "session_community" ON "calltoarms"."session" USING btree ("communityId");