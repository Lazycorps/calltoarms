CREATE TABLE "calltoarms"."channel" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"communityId" uuid NOT NULL,
	"name" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."channel_read" (
	"userId" uuid NOT NULL,
	"channelId" uuid NOT NULL,
	"messageId" bigint NOT NULL,
	CONSTRAINT "channel_read_userId_channelId_pk" PRIMARY KEY("userId","channelId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."message" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "calltoarms"."message_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"channelId" uuid NOT NULL,
	"authorId" uuid NOT NULL,
	"clientId" uuid NOT NULL,
	"content" text NOT NULL,
	"replyToId" bigint,
	"mentions" uuid[] DEFAULT '{}' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"editedAt" timestamp with time zone,
	"deletedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."message_reaction" (
	"messageId" bigint NOT NULL,
	"userId" uuid NOT NULL,
	"emoji" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_reaction_messageId_userId_emoji_pk" PRIMARY KEY("messageId","userId","emoji")
);
--> statement-breakpoint
ALTER TABLE "calltoarms"."channel" ADD CONSTRAINT "channel_communityId_community_id_fk" FOREIGN KEY ("communityId") REFERENCES "calltoarms"."community"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."channel_read" ADD CONSTRAINT "channel_read_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."channel_read" ADD CONSTRAINT "channel_read_channelId_channel_id_fk" FOREIGN KEY ("channelId") REFERENCES "calltoarms"."channel"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."message" ADD CONSTRAINT "message_channelId_channel_id_fk" FOREIGN KEY ("channelId") REFERENCES "calltoarms"."channel"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."message" ADD CONSTRAINT "message_authorId_user_id_fk" FOREIGN KEY ("authorId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."message" ADD CONSTRAINT "message_replyToId_message_id_fk" FOREIGN KEY ("replyToId") REFERENCES "calltoarms"."message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."message_reaction" ADD CONSTRAINT "message_reaction_messageId_message_id_fk" FOREIGN KEY ("messageId") REFERENCES "calltoarms"."message"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."message_reaction" ADD CONSTRAINT "message_reaction_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "channel_community" ON "calltoarms"."channel" USING btree ("communityId","createdAt");--> statement-breakpoint
CREATE INDEX "message_channel" ON "calltoarms"."message" USING btree ("channelId","id");--> statement-breakpoint
CREATE UNIQUE INDEX "message_client" ON "calltoarms"."message" USING btree ("authorId","clientId");--> statement-breakpoint
CREATE INDEX "message_reply" ON "calltoarms"."message" USING btree ("replyToId");--> statement-breakpoint
INSERT INTO "calltoarms"."channel" ("communityId", "name") SELECT "id", 'général' FROM "calltoarms"."community";
