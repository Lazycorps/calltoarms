CREATE SCHEMA IF NOT EXISTS "calltoarms";
--> statement-breakpoint
CREATE TABLE "calltoarms"."api_budget" (
	"provider" text NOT NULL,
	"day" date NOT NULL,
	"calls" integer NOT NULL,
	CONSTRAINT "api_budget_provider_day_pk" PRIMARY KEY("provider","day")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actorId" uuid,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."block" (
	"blockerId" uuid NOT NULL,
	"blockedId" uuid NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "block_blockerId_blockedId_pk" PRIMARY KEY("blockerId","blockedId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."call" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hostId" uuid NOT NULL,
	"gameId" integer NOT NULL,
	"message" text,
	"slots" integer,
	"status" text DEFAULT 'open' NOT NULL,
	"shareToken" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_shareToken_unique" UNIQUE("shareToken")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."call_recipient" (
	"callId" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"response" text DEFAULT 'pending' NOT NULL,
	"respondedAt" timestamp with time zone,
	CONSTRAINT "call_recipient_callId_userId_pk" PRIMARY KEY("callId","userId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."friendship" (
	"userAId" uuid NOT NULL,
	"userBId" uuid NOT NULL,
	"requesterId" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"acceptedAt" timestamp with time zone,
	CONSTRAINT "friendship_userAId_userBId_pk" PRIMARY KEY("userAId","userBId"),
	CONSTRAINT "friendship_ordered" CHECK ("calltoarms"."friendship"."userAId" < "calltoarms"."friendship"."userBId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."game" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "calltoarms"."game_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"igdbId" integer,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"summary" text,
	"coverUrl" text,
	"releaseDate" date,
	"genres" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"platforms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"maxPlayers" integer,
	"multiplayer" boolean,
	"popularity" real DEFAULT 0 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_igdbId_unique" UNIQUE("igdbId"),
	CONSTRAINT "game_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."game_external_id" (
	"platform" text NOT NULL,
	"externalId" text NOT NULL,
	"gameId" integer NOT NULL,
	CONSTRAINT "game_external_id_platform_externalId_pk" PRIMARY KEY("platform","externalId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."game_trend" (
	"gameId" integer PRIMARY KEY NOT NULL,
	"rank" integer NOT NULL,
	"score" real NOT NULL,
	"computedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."mute" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"mutedUserId" uuid,
	"gameId" integer,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mute_one_target" CHECK (num_nonnulls("calltoarms"."mute"."mutedUserId", "calltoarms"."mute"."gameId") = 1)
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"type" text NOT NULL,
	"actorId" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"readAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."notification_pref" (
	"userId" uuid PRIMARY KEY NOT NULL,
	"disabledPush" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quietStart" integer,
	"quietEnd" integer
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."platform_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"platform" text NOT NULL,
	"externalId" text NOT NULL,
	"displayName" text,
	"avatarUrl" text,
	"profileUrl" text,
	"isPrivate" boolean DEFAULT false NOT NULL,
	"syncStatus" text DEFAULT 'pending' NOT NULL,
	"lastSyncAt" timestamp with time zone,
	"nextPresenceAt" timestamp with time zone DEFAULT now() NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."play_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"gameId" integer NOT NULL,
	"startedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"endedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."presence" (
	"userId" uuid NOT NULL,
	"source" text NOT NULL,
	"state" text NOT NULL,
	"gameId" integer,
	"note" text,
	"startedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	CONSTRAINT "presence_userId_source_pk" PRIMARY KEY("userId","source")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."push_subscription" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscription_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporterId" uuid,
	"targetUserId" uuid NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"status" text DEFAULT 'open' NOT NULL,
	"handledBy" uuid,
	"handledAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hostId" uuid NOT NULL,
	"gameId" integer NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"durationMinutes" integer DEFAULT 120 NOT NULL,
	"maxPlayers" integer,
	"status" text DEFAULT 'polling' NOT NULL,
	"startsAt" timestamp with time zone,
	"reminderSentAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."session_participant" (
	"sessionId" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"status" text DEFAULT 'invited' NOT NULL,
	CONSTRAINT "session_participant_sessionId_userId_pk" PRIMARY KEY("sessionId","userId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."session_slot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sessionId" uuid NOT NULL,
	"startsAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."session_vote" (
	"slotId" uuid NOT NULL,
	"userId" uuid NOT NULL,
	"vote" text NOT NULL,
	CONSTRAINT "session_vote_slotId_userId_pk" PRIMARY KEY("slotId","userId")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"authSubject" text NOT NULL,
	"username" text,
	"displayName" text,
	"avatarUrl" text,
	"bio" text,
	"timezone" text DEFAULT 'Europe/Luxembourg' NOT NULL,
	"presenceVisibility" text DEFAULT 'friends' NOT NULL,
	"libraryVisibility" text DEFAULT 'friends' NOT NULL,
	"discoverable" boolean DEFAULT true NOT NULL,
	"friendCode" text NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"sessionEpoch" integer DEFAULT 0 NOT NULL,
	"suspendedAt" timestamp with time zone,
	"termsAcceptedAt" timestamp with time zone,
	"ageConfirmedAt" timestamp with time zone,
	"lastSeenAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_authSubject_unique" UNIQUE("authSubject"),
	CONSTRAINT "user_friendCode_unique" UNIQUE("friendCode")
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."user_game" (
	"userId" uuid NOT NULL,
	"gameId" integer NOT NULL,
	"platform" text NOT NULL,
	"playtimeMinutes" integer DEFAULT 0 NOT NULL,
	"recentMinutes" integer DEFAULT 0 NOT NULL,
	"lastPlayedAt" timestamp with time zone,
	CONSTRAINT "user_game_userId_gameId_platform_pk" PRIMARY KEY("userId","gameId","platform")
);
--> statement-breakpoint
ALTER TABLE "calltoarms"."audit_log" ADD CONSTRAINT "audit_log_actorId_user_id_fk" FOREIGN KEY ("actorId") REFERENCES "calltoarms"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."block" ADD CONSTRAINT "block_blockerId_user_id_fk" FOREIGN KEY ("blockerId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."block" ADD CONSTRAINT "block_blockedId_user_id_fk" FOREIGN KEY ("blockedId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."call" ADD CONSTRAINT "call_hostId_user_id_fk" FOREIGN KEY ("hostId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."call" ADD CONSTRAINT "call_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."call_recipient" ADD CONSTRAINT "call_recipient_callId_call_id_fk" FOREIGN KEY ("callId") REFERENCES "calltoarms"."call"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."call_recipient" ADD CONSTRAINT "call_recipient_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."friendship" ADD CONSTRAINT "friendship_userAId_user_id_fk" FOREIGN KEY ("userAId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."friendship" ADD CONSTRAINT "friendship_userBId_user_id_fk" FOREIGN KEY ("userBId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."friendship" ADD CONSTRAINT "friendship_requesterId_user_id_fk" FOREIGN KEY ("requesterId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."game_external_id" ADD CONSTRAINT "game_external_id_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."game_trend" ADD CONSTRAINT "game_trend_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."mute" ADD CONSTRAINT "mute_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."mute" ADD CONSTRAINT "mute_mutedUserId_user_id_fk" FOREIGN KEY ("mutedUserId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."mute" ADD CONSTRAINT "mute_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."notification" ADD CONSTRAINT "notification_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."notification" ADD CONSTRAINT "notification_actorId_user_id_fk" FOREIGN KEY ("actorId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."notification_pref" ADD CONSTRAINT "notification_pref_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."platform_account" ADD CONSTRAINT "platform_account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."play_activity" ADD CONSTRAINT "play_activity_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."play_activity" ADD CONSTRAINT "play_activity_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."presence" ADD CONSTRAINT "presence_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."presence" ADD CONSTRAINT "presence_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."push_subscription" ADD CONSTRAINT "push_subscription_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD CONSTRAINT "report_reporterId_user_id_fk" FOREIGN KEY ("reporterId") REFERENCES "calltoarms"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD CONSTRAINT "report_targetUserId_user_id_fk" FOREIGN KEY ("targetUserId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."report" ADD CONSTRAINT "report_handledBy_user_id_fk" FOREIGN KEY ("handledBy") REFERENCES "calltoarms"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session" ADD CONSTRAINT "session_hostId_user_id_fk" FOREIGN KEY ("hostId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session" ADD CONSTRAINT "session_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session_participant" ADD CONSTRAINT "session_participant_sessionId_session_id_fk" FOREIGN KEY ("sessionId") REFERENCES "calltoarms"."session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session_participant" ADD CONSTRAINT "session_participant_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session_slot" ADD CONSTRAINT "session_slot_sessionId_session_id_fk" FOREIGN KEY ("sessionId") REFERENCES "calltoarms"."session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session_vote" ADD CONSTRAINT "session_vote_slotId_session_slot_id_fk" FOREIGN KEY ("slotId") REFERENCES "calltoarms"."session_slot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."session_vote" ADD CONSTRAINT "session_vote_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_game" ADD CONSTRAINT "user_game_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calltoarms"."user_game" ADD CONSTRAINT "user_game_gameId_game_id_fk" FOREIGN KEY ("gameId") REFERENCES "calltoarms"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "block_blocked" ON "calltoarms"."block" USING btree ("blockedId");--> statement-breakpoint
CREATE INDEX "call_host" ON "calltoarms"."call" USING btree ("hostId");--> statement-breakpoint
CREATE INDEX "call_open" ON "calltoarms"."call" USING btree ("status","expiresAt");--> statement-breakpoint
CREATE INDEX "call_recipient_user" ON "calltoarms"."call_recipient" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "friendship_b" ON "calltoarms"."friendship" USING btree ("userBId");--> statement-breakpoint
CREATE INDEX "game_name_lower" ON "calltoarms"."game" USING btree (lower("name") text_pattern_ops);--> statement-breakpoint
CREATE INDEX "game_external_game" ON "calltoarms"."game_external_id" USING btree ("gameId");--> statement-breakpoint
CREATE UNIQUE INDEX "mute_user" ON "calltoarms"."mute" USING btree ("userId","mutedUserId");--> statement-breakpoint
CREATE UNIQUE INDEX "mute_game" ON "calltoarms"."mute" USING btree ("userId","gameId");--> statement-breakpoint
CREATE INDEX "notification_user" ON "calltoarms"."notification" USING btree ("userId","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_account_external" ON "calltoarms"."platform_account" USING btree ("platform","externalId");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_account_user" ON "calltoarms"."platform_account" USING btree ("userId","platform");--> statement-breakpoint
CREATE INDEX "platform_account_presence" ON "calltoarms"."platform_account" USING btree ("platform","nextPresenceAt");--> statement-breakpoint
CREATE INDEX "play_activity_user" ON "calltoarms"."play_activity" USING btree ("userId","startedAt");--> statement-breakpoint
CREATE INDEX "play_activity_game" ON "calltoarms"."play_activity" USING btree ("gameId","startedAt");--> statement-breakpoint
CREATE INDEX "push_subscription_user" ON "calltoarms"."push_subscription" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "report_status" ON "calltoarms"."report" USING btree ("status","createdAt");--> statement-breakpoint
CREATE INDEX "session_host" ON "calltoarms"."session" USING btree ("hostId");--> statement-breakpoint
CREATE INDEX "session_starts" ON "calltoarms"."session" USING btree ("status","startsAt");--> statement-breakpoint
CREATE INDEX "session_participant_user" ON "calltoarms"."session_participant" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "session_slot_unique" ON "calltoarms"."session_slot" USING btree ("sessionId","startsAt");--> statement-breakpoint
CREATE UNIQUE INDEX "user_username_lower" ON "calltoarms"."user" USING btree (lower("username"));--> statement-breakpoint
CREATE INDEX "user_game_game" ON "calltoarms"."user_game" USING btree ("gameId");