ALTER TABLE "message" ADD COLUMN "sent_by_user_id" text;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "sent_by_name" text;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_sent_by_user_id_user_id_fk" FOREIGN KEY ("sent_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;