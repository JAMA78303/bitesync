"use client";

import { useEffect } from "react";
import type { AppEventName, AppEventProps } from "@/lib/analytics/appEvents";
import { sendViewOncePerDay } from "@/lib/analytics/events";

type Props = {
  name: AppEventName;
  /** What was looked at, e.g. a plan's id. Stays on the device; only props are sent. */
  view: string;
  props?: AppEventProps;
};

/** Records that a screen was seen, once a day for each `view`. Shows nothing. */
export function TrackView({ name, view, props }: Props) {
  // A string, so a new but equal object from the server doesn't run it again.
  const sent = JSON.stringify(props ?? {});
  useEffect(() => {
    sendViewOncePerDay(name, view, JSON.parse(sent) as AppEventProps);
  }, [name, view, sent]);
  return null;
}
