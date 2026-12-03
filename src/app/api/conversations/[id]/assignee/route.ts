import { withAuth } from "@/lib/api";
import * as http from "@/server/http/conversation-assignee";

export const dynamic = "force-dynamic";

export const PUT = withAuth(http.PUT);
