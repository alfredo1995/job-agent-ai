import { NextResponse } from "next/server";

export async function GET() {
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );

  return NextResponse.json({
    status: "ok",
    integrations: {
      supabase: supabaseConfigured ? "configured" : "pending",
      inngest: process.env.INNGEST_SIGNING_KEY ? "configured" : "pending",
    },
  });
}
