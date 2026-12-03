import { withAuth } from "@/lib/api";
import * as http from "@/server/http/conversation-tags";

export const dynamic = "force-dynamic";

export const PUT = withAuth(http.PUT);
