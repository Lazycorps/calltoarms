CREATE TABLE "calltoarms"."community" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"visibility" text NOT NULL,
	"gameId" integer,
	"inviteToken" text NOT NULL,
	"suspendedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_slug_unique" UNIQUE("slug"),
	CONSTRAINT "community_inviteToken_unique" UNIQUE("inviteToken")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."community_ban" (
	"communityId" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"bannedBy" uuid,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_ban_communityId_userId_pk" PRIMARY KEY("communityId","userId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."community_member" (
	"communityId" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"showPresence" boolean DEFAULT false NOT NULL,
	"notify" text DEFAULT 'calls' NOT NULL,
	"joinedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_member_communityId_userId_pk" PRIMARY KEY("communityId","userId")
);
--> statement-breakpoint
ALTER TABLE "calltoarms"."community" ADD CONSTRAINT "community_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."community_ban" ADD CONSTRAINT "community_ban_communityId_community_id_fk" FOREIGN KEY ("communityId") REFERENCES "calltoarms"."community"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."community_ban" ADD CONSTRAINT "community_ban_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."community_ban" ADD CONSTRAINT "community_ban_bannedBy_user_id_fk" FOREIGN KEY ("bannedBy") REFERENCES "calltoarms"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."community_member" ADD CONSTRAINT "community_member_communityId_community_id_fk" FOREIGN KEY ("communityId") REFERENCES "calltoarms"."community"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."community_member" ADD CONSTRAINT "community_member_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_public" ON "calltoarms"."community" USING btree ("visibility","gameId");--> statement-breakpoint
CREATE INDEX "community_member_user" ON "calltoarms"."community_member" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "community_one_owner" ON "calltoarms"."community_member" USING btree ("communityId") WHERE "calltoarms"."community_member"."role" = 'owner';