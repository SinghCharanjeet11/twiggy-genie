"use client";

import { useEffect, useRef, useState } from "react";

/** Minimal typing for the Web Speech API, which TypeScript's DOM library leaves out. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
}
type RecognitionClass = new () => Recognition;

const MAX_RECORDING_MS = 28_000;

function browserRecognition(): RecognitionClass | undefined {
  const w = window as unknown as Record<string, RecognitionClass | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** Spoken text without markup, and with ₹ read as rupees. */
export function speakable(text: string): string {
  return text
    .replace(/\*\*|^\s*[-•]\s+/gm, "")
    .replace(/₹\s?([\d,]+)/g, "$1 rupees")
    .slice(0, 800);
}

const NOT_CAUGHT = "I didn't catch that. Tap the mic and try again.";

/** What to tell the user, from a speech recognition error or a getUserMedia error name. */
export function micProblem(code: string): string {
  switch (code) {
    case "not-allowed":
    case "NotAllowedError":
      return "Microphone access is blocked. Allow it in your browser's site settings.";
    case "audio-capture":
    case "NotFoundError":
    case "NotReadableError":
      return "No working microphone found. Check your sound settings, or close other apps using it.";
    case "no-speech":
      return "I couldn't hear anything. Check which microphone your computer is using, then try again.";
    case "network":
    case "service-not-allowed":
      return "This browser's speech service isn't available. Try Chrome or Edge, or type instead.";
    case "aborted":
      return "";
    default:
      return NOT_CAUGHT;
  }
}

/**
 * Speech in and out. Sarvam handles Indian accents and Hinglish best; if it isn't
 * configured, runs out of credit or fails, the browser's own engine takes over.
 */
export function useVoice(cloudAvailable: boolean, onText: (text: string) => void) {
  const [cloud, setCloud] = useState(cloudAvailable);
  const [status, setStatus] = useState<"idle" | "listening" | "transcribing">("idle");
  const [problem, setProblem] = useState("");
  const stopRef = useRef<(() => void) | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(
    () => () => {
      stopRef.current?.();
      audioRef.current?.pause();
      window.speechSynthesis?.cancel();
    },
    [],
  );

  function listenInBrowser() {
    const Recogniser = browserRecognition();
    if (!Recogniser) {
      setProblem("This browser can't listen. Try Chrome or Edge, or type instead.");
      return;
    }
    const r = new Recogniser();
    r.lang = "en-IN";
    r.interimResults = false;
    let settled = false;
    r.onresult = (e) => {
      settled = true;
      onText(e.results[0]?.[0]?.transcript ?? "");
    };
    r.onerror = (e) => {
      settled = true;
      setProblem(micProblem(e.error));
    };
    r.onend = () => {
      if (!settled) setProblem(NOT_CAUGHT);
      setStatus("idle");
    };
    stopRef.current = () => r.stop();
    r.start();
    setStatus("listening");
  }

  async function listenInCloud() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setProblem(micProblem(err instanceof Error ? err.name : ""));
      return;
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const timer = setTimeout(() => recorder.stop(), MAX_RECORDING_MS);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      clearTimeout(timer);
      stream.getTracks().forEach((t) => t.stop());
      setStatus("transcribing");
      const form = new FormData();
      form.append("audio", new Blob(chunks, { type: recorder.mimeType }));
      const res = await fetch("/api/voice/stt", { method: "POST", body: form }).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (res?.ok && data?.text) onText(data.text);
      else if (res?.ok) setProblem(NOT_CAUGHT);
      else {
        setCloud(false);
        setProblem("Switched to your browser's voice. Tap the mic again.");
      }
      setStatus("idle");
    };
    stopRef.current = () => {
      if (recorder.state !== "inactive") recorder.stop();
    };
    recorder.start();
    setStatus("listening");
  }

  function toggle() {
    setProblem("");
    if (status === "listening") stopRef.current?.();
    else if (cloud) void listenInCloud();
    else listenInBrowser();
  }

  function speakInBrowser(text: string) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
    window.speechSynthesis?.speak(u);
  }

  async function speak(reply: string) {
    const text = speakable(reply);
    if (!text) return;
    if (!cloud) return speakInBrowser(text);
    const res = await fetch("/api/voice/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    }).catch(() => null);
    if (!res?.ok) {
      setCloud(false);
      return speakInBrowser(text);
    }
    const url = URL.createObjectURL(await res.blob());
    audioRef.current = new Audio(url);
    audioRef.current.onended = () => URL.revokeObjectURL(url);
    await audioRef.current.play().catch(() => speakInBrowser(text));
  }

  function hush() {
    audioRef.current?.pause();
    window.speechSynthesis?.cancel();
  }

  return { status, problem, toggle, speak, hush };
}
