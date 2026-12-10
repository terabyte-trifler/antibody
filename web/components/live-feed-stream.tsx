"use client";

// FR-F-05: subscribe to the watcher's SSE stream (FR-W-35); fall back to
// the server-rendered chain feed when the watcher is unreachable. Trip,
// publish and reset events refresh the server data so realm cards flip.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getNetwork } from "@/lib/network";
import { FeedEvent } from "@/lib/types";
import { LiveFeed } from "./live-feed";

const REFRESH_ON = new Set(["trip", "publish", "lab-reset", "autopsy-attached"]);
const key = (e: FeedEvent) => `${e.type}|${e.txHash}|${e.height}|${e.antibodyID ?? ""}`;

export function LiveFeedStream({ initial, watcherUrl, polledOffline }: { initial: FeedEvent[]; watcherUrl: string; polledOffline: boolean }) {
  const router = useRouter();
  const [events, setEvents] = useState<FeedEvent[]>(initial);
  const [state, setState] = useState<"idle" | "connecting" | "live" | "offline">(watcherUrl ? "connecting" : "idle");
  const refresh = useRef<ReturnType<typeof setTimeout> | null>(null);
  const txUrl = getNetwork().explorerTx;

  useEffect(() => {
    if (!watcherUrl) return;
    const es = new EventSource(`${watcherUrl.replace(/\/$/, "")}/events`);
    const seen = new Set<string>();
    let first = true;
    const onEvent = (msg: MessageEvent<string>) => {
      let parsed;
      try {
        parsed = FeedEvent.safeParse(JSON.parse(msg.data));
      } catch {
        return;
      }
      if (!parsed.success) return;
      const e = parsed.data;
      if (seen.has(key(e))) return;
      seen.add(key(e));
      setEvents((prev) => {
        const base = first ? [] : prev; // the replay replaces the polled feed
        first = false;
        return [e, ...base].slice(0, 20);
      });
      if (REFRESH_ON.has(e.type)) {
        if (refresh.current) clearTimeout(refresh.current);
        refresh.current = setTimeout(() => router.refresh(), 400);
      }
    };
    for (const t of ["signal", "trip", "logtrip", "publish", "autopsy-queued", "autopsy-attached", "lab-reset"]) {
      es.addEventListener(t, onEvent as EventListener);
    }
    es.onopen = () => setState("live");
    es.onerror = () => setState(es.readyState === EventSource.CLOSED ? "offline" : "connecting");
    return () => {
      es.close();
      if (refresh.current) clearTimeout(refresh.current);
    };
  }, [watcherUrl, router]);

  return <LiveFeed events={events} txUrl={txUrl} live={state === "live"} offline={state === "offline" || (state !== "live" && polledOffline)} />;
}
