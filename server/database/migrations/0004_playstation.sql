CREATE TABLE "calltoarms"."psn_link" (
	"userId" uuid PRIMARY KEY NOT NULL,
	"externalId" text NOT NULL,
	"displayName" text NOT NULL,
	"avatarUrl" text,
	"code" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calltoarms"."service_account" (
	"platform" text PRIMARY KEY NOT NULL,
	"displayName" text,
	"credentials" text,
	"expiresAt" timestamp with time zone NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"warnedAt" timestamp with time zone,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calltoarms"."psn_link" ADD CONSTRAINT "psn_link_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "calltoarms"."user"("id") ON DELETE cascade ON UPDATE no action;