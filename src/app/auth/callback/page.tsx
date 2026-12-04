"use client";

import React, { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { consumeAuthCallback } from "@/lib/auth";
import { useAuth } from "@/components/providers/app-providers";
import { CyrexonLoader } from "@/components/ui/cyrexon-loader";

export default function AuthCallbackPage() {
  const router = useRouter();
  const { syncSession } = useAuth();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    void consumeAuthCallback().then((outcome) => {
      if (!outcome) {
        router.replace("/login");
        return;
      }

      if ("ok" in outcome) {
        syncSession();
        router.replace("/");
        return;
      }

      if ("mfaTicket" in outcome) {
        const params = new URLSearchParams({
          mfa_ticket: outcome.mfaTicket,
        });
        if (outcome.setup) {
          params.set("mfa_setup", "1");
        }
        router.replace(`/login?${params.toString()}`);
        return;
      }

      if ("error" in outcome) {
        const params = new URLSearchParams({
          error: outcome.error,
        });
        router.replace(`/login?${params.toString()}`);
        return;
      }

      router.replace("/login");
    });
  }, [router, syncSession]);

  return (
    <CyrexonLoader
      fullScreen
      label="Completing sign-in"
      sublabel="Verifying your Cyroxen session & analyst profile"
    />
  );
}
