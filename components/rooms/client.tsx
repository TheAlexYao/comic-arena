"use client";

import dynamic from "next/dynamic";

// Room screens read this device's room token and nickname from localStorage, so they render only in the browser.
export const ModeLobby = dynamic(() => import("./ModeLobby"), { ssr: false });
export const JoinForm = dynamic(() => import("./JoinForm"), { ssr: false });
export const PlayerRoom = dynamic(() => import("./PlayerRoom"), { ssr: false });
export const HostStage = dynamic(() => import("./HostStage"), { ssr: false });
