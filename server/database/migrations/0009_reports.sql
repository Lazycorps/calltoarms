ALTER TABLE "calltoarms"."report" ALTER COLUMN "targetUserId" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD COLUMN "kind" text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD COLUMN "messageId" bigint;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD COLUMN "communityId" uuid;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD COLUMN "excerpt" text;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD CONSTRAINT "report_messageId_message_id_fk" FOREIGN KEY ("messageId") REFERENCES "calltoarms"."message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD CONSTRAINT "report_communityId_community_id_fk" FOREIGN KEY ("communityId") REFERENCES "calltoarms"."community"("id") ON DELETE set null ON UPDATE no action;