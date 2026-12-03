"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudUpload,
  FolderArchive,
  Mic,
  MicOff,
  Monitor,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StopCircle,
  Upload,
} from "lucide-react";
import { MarkdownView } from "@/components/MarkdownView";
import {
  extractDroppedItems,
  packFileListToZip,
} from "@/lib/client/folder-zip";
import {
  formatBytes,
  formatDateTime,
  formatDurationSeconds,
} from "@/lib/client/format";
import {
  deletePendingChunk,
  listPendingChunksForSession,
  savePendingChunk,
} from "@/lib/client/idb-chunks";
import type { ChecklistItem, ProblemSnapshot } from "@/lib/types";

type Phase = "LOADING" | "ERROR" | "PRECHECK" | "CODING" | "FINISHING" | "FINISHED";

interface InviteInfo {
  candidateName: string;
  candidateRole: string;
  problemTitlePreview: string;
  durationMinutes: number;
  inviteExpiresAt: string;
  resumingAfterRotation?: boolean;
}

interface ActiveSessionInfo {
  id: string;
  candidateName: string;
  candidateRole: string;
  status: string;
  durationMinutes: number;
  startedAt: string;
  deadlineAt: string;
  hasMicrophone: boolean;
}

interface SubmissionSummary {
  id: string;
  filename: string;
  sizeBytes: number;
  fileCount: number;
  skippedCount?: number;
  candidateNotes?: string;
  createdAt: string;
}

function pickSupportedMimeType(hasAudio: boolean): string {
  const candidates = hasAudio
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ]
    : [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

export function CandidateInterviewClient({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>("LOADING");
  const [errorInfo, setErrorInfo] = useState<{ state: string; message: string } | null>(null);
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [session, setSession] = useState<ActiveSessionInfo | null>(null);
  const [problem, setProblem] = useState<ProblemSnapshot | null>(null);

  // Precheck states
  const [browserSupported, setBrowserSupported] = useState(true);
  const [consentChecked, setConsentChecked] = useState(false);
  const [screenReady, setScreenReady] = useState(false);
  const [screenSurfaceWarning, setScreenSurfaceWarning] = useState(false);
  const [micState, setMicState] = useState<"idle" | "granted" | "skipped" | "denied">("idle");
  const [micLevel, setMicLevel] = useState(0);
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Active coding states
  const [remainingSeconds, setRemainingSeconds] = useState(3600);
  const [inGracePeriod, setInGracePeriod] = useState(false);
  const [graceRemainingSeconds, setGraceRemainingSeconds] = useState(0);
  const [recordingActive, setRecordingActive] = useState(false);
  const [shareInterrupted, setShareInterrupted] = useState(false);
  const [needsResumeRecording, setNeedsResumeRecording] = useState(false);
  const [uploadedChunks, setUploadedChunks] = useState(0);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [uploadedSnapshots, setUploadedSnapshots] = useState(0);
  const [pendingChunksCount, setPendingChunksCount] = useState(0);
  const [recorderWarning, setRecorderWarning] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Checklist & upload states
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [demoMarked, setDemoMarked] = useState(false);
  const [submission, setSubmission] = useState<SubmissionSummary | null>(null);
  const [candidateNotes, setCandidateNotes] = useState("");
  const [uploadingCode, setUploadingCode] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);
  const [showFinishModal, setShowFinishModal] = useState(false);

  // Media refs
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const snapshotVideoRef = useRef<HTMLVideoElement | null>(null);
  const snapshotIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const firstChunkWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const segmentIdRef = useRef<string | null>(null);
  const chunkIndexRef = useRef<number>(0);
  const sessionIdRef = useRef<string | null>(null);
  const drainRunningRef = useRef(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const autoFinishTriggeredRef = useRef(false);

  const stopMicMeter = useCallback(() => {
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const stopSnapshotLoop = useCallback(() => {
    if (snapshotIntervalRef.current) {
      clearInterval(snapshotIntervalRef.current);
      snapshotIntervalRef.current = null;
    }
    if (firstChunkWatchdogRef.current) {
      clearTimeout(firstChunkWatchdogRef.current);
      firstChunkWatchdogRef.current = null;
    }
    if (snapshotVideoRef.current) {
      snapshotVideoRef.current.srcObject = null;
    }
  }, []);

  const stopAllHardwareStreams = useCallback(() => {
    stopMicMeter();
    stopSnapshotLoop();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    setRecordingActive(false);
  }, [stopMicMeter, stopSnapshotLoop]);

  const captureAndUploadSnapshot = useCallback(async () => {
    const video = snapshotVideoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }
    const maxWidth = 1280;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.72)
    );
    if (!blob || blob.size === 0) return;

    try {
      const res = await fetch("/api/interview/recordings/snapshots", {
        method: "POST",
        headers: {
          "Content-Type": "image/jpeg",
          "x-snapshot-width": String(w),
          "x-snapshot-height": String(h),
        },
        body: blob,
      });
      if (res.ok) {
        setUploadedSnapshots((n) => n + 1);
      }
    } catch {
      // non-fatal; next 30s tick will continue capturing
    }
  }, []);

  const sendEvent = useCallback(async (eventType: string, payload?: Record<string, unknown>) => {
    try {
      await fetch("/api/interview/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, payload }),
      });
    } catch {
      // non-fatal telemetry
    }
  }, []);

  const drainPendingChunks = useCallback(async (sid: string) => {
    if (drainRunningRef.current) return;
    drainRunningRef.current = true;
    try {
      const items = await listPendingChunksForSession(sid);
      setPendingChunksCount(items.length);
      for (const item of items) {
        const res = await fetch("/api/interview/recordings/chunks", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "x-segment-id": item.segmentId,
            "x-chunk-index": String(item.chunkIndex),
          },
          body: item.blob,
        });

        if (res.ok) {
          await deletePendingChunk(item.key);
          const data = (await res.json()) as { duplicate?: boolean; sizeBytes?: number };
          if (!data.duplicate) {
            setUploadedChunks((c) => c + 1);
            setUploadedBytes((b) => b + (data.sizeBytes || item.blob.size));
          }
          setLastSyncedAt(
            new Date().toLocaleTimeString("zh-CN", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              hour12: false,
            })
          );
          setPendingChunksCount((prev) => Math.max(0, prev - 1));
        } else if (res.status === 410 || res.status === 401) {
          // Window closed, drop retry loop
          break;
        } else {
          // Temporary server/network issue: stop this pass and retry on next interval
          break;
        }
      }
    } catch {
      // Offline; IndexedDB retains chunks for retry
    } finally {
      drainRunningRef.current = false;
    }
  }, []);

  const startRecorderSegment = useCallback(
    async (
      sid: string,
      screenStream: MediaStream,
      micStream: MediaStream | null,
      fallbackGenericCodec = false
    ) => {
      stopSnapshotLoop();
      setRecorderWarning(null);

      const audioTracks = micStream
        ? micStream.getAudioTracks().filter((t) => t.readyState === "live")
        : screenStream.getAudioTracks().filter((t) => t.readyState === "live");
      const hasAudio = audioTracks.length > 0;
      const mimeType = fallbackGenericCodec ? "" : pickSupportedMimeType(hasAudio);

      const segRes = await fetch("/api/interview/recordings/segments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mimeType: mimeType || "video/webm" }),
      });
      if (!segRes.ok) {
        throw new Error("无法创建录屏分段，请检查网络或面试状态");
      }
      const segData = (await segRes.json()) as { segmentId: string };
      segmentIdRef.current = segData.segmentId;
      chunkIndexRef.current = 0;

      const combinedTracks: MediaStreamTrack[] = [...screenStream.getVideoTracks(), ...audioTracks];
      const combinedStream = new MediaStream(combinedTracks);

      const recorderOptions: MediaRecorderOptions = { videoBitsPerSecond: 800_000 };
      if (mimeType) recorderOptions.mimeType = mimeType;
      if (hasAudio) recorderOptions.audioBitsPerSecond = 64_000;

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(combinedStream, recorderOptions);
      } catch {
        recorder = new MediaRecorder(combinedStream);
      }

      // Start dual-track low-frequency Canvas JPEG snapshot redundancy (every 30s)
      // Use an offscreen <video> element so snapshot capture works immediately regardless of phase transition
      if (!snapshotVideoRef.current) {
        const offscreen = document.createElement("video");
        offscreen.muted = true;
        offscreen.playsInline = true;
        snapshotVideoRef.current = offscreen;
      }
      snapshotVideoRef.current.srcObject = screenStream;
      void snapshotVideoRef.current.play().catch(() => {});
      setTimeout(() => void captureAndUploadSnapshot(), 3000);
      snapshotIntervalRef.current = setInterval(() => {
        void captureAndUploadSnapshot();
      }, 30_000);

      const currentSegmentId = segData.segmentId;
      let receivedAnyChunkInSegment = false;

      const uploadChunkDirectFallback = async (idx: number, blob: Blob) => {
        try {
          const res = await fetch("/api/interview/recordings/chunks", {
            method: "POST",
            headers: {
              "Content-Type": "application/octet-stream",
              "x-segment-id": currentSegmentId,
              "x-chunk-index": String(idx),
            },
            body: blob,
          });
          if (res.ok) {
            setUploadedChunks((c) => c + 1);
            setUploadedBytes((b) => b + blob.size);
            setLastSyncedAt(
              new Date().toLocaleTimeString("zh-CN", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
              })
            );
          }
        } catch {
          setRecorderWarning("录屏分片上传异常，已启用 30 秒关键帧截图兜底保护");
        }
      };

      recorder.ondataavailable = async (evt) => {
        if (!evt.data || evt.data.size === 0) return;
        receivedAnyChunkInSegment = true;
        setRecorderWarning(null);
        if (firstChunkWatchdogRef.current) {
          clearTimeout(firstChunkWatchdogRef.current);
          firstChunkWatchdogRef.current = null;
        }
        const idx = chunkIndexRef.current++;
        const key = `${sid}:${currentSegmentId}:${idx}`;
        try {
          await savePendingChunk({
            key,
            sessionId: sid,
            segmentId: currentSegmentId,
            chunkIndex: idx,
            blob: evt.data,
            createdAt: Date.now(),
          });
          setPendingChunksCount((c) => c + 1);
          void drainPendingChunks(sid);
        } catch {
          // If IndexedDB is unavailable (e.g. strict private mode), upload directly without dropping
          await uploadChunkDirectFallback(idx, evt.data);
        }
      };

      recorder.onerror = () => {
        setRecorderWarning("视频主轨编码异常，已自动尝试降级重连，并保持 30 秒关键帧截图冗余保护");
        if (!fallbackGenericCodec && screenStream.getVideoTracks()[0]?.readyState === "live") {
          void startRecorderSegment(sid, screenStream, micStream, true).catch(() => {});
        }
      };

      const videoTrack = screenStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          setRecordingActive(false);
          stopSnapshotLoop();
          if (recorderRef.current && recorderRef.current.state !== "inactive") {
            try {
              recorderRef.current.stop();
            } catch {
              // ignore
            }
          }
          setShareInterrupted(true);
          void sendEvent("screen_share_interrupted", { segmentId: currentSegmentId });
        };
      }

      recorderRef.current = recorder;
      recorder.start(10_000);
      setRecordingActive(true);
      setShareInterrupted(false);
      setNeedsResumeRecording(false);

      // 20-second first-chunk watchdog: never silently pretend recording is healthy if 0 chunks arrive
      firstChunkWatchdogRef.current = setTimeout(() => {
        if (!receivedAnyChunkInSegment && screenStream.getVideoTracks()[0]?.readyState === "live") {
          if (!fallbackGenericCodec) {
            setRecorderWarning("正在自动切换兼容录屏编码，同时已开启关键帧截图保护...");
            try {
              recorder.stop();
            } catch {
              // ignore
            }
            void startRecorderSegment(sid, screenStream, micStream, true).catch(() => {});
          } else {
            setRecorderWarning("当前浏览器视频编码器未产出分片，已由 30 秒关键帧截图双轨持续保护。");
          }
        }
      }, 20_000);
    },
    [captureAndUploadSnapshot, drainPendingChunks, sendEvent, stopSnapshotLoop]
  );

  const loadActiveSessionFromCookie = useCallback(async () => {
    const res = await fetch("/api/interview/session", { cache: "no-store" });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      session: ActiveSessionInfo;
      problem: ProblemSnapshot;
      timing: {
        remainingSeconds: number;
        graceRemainingSeconds: number;
        inGracePeriod: boolean;
      };
      recording: { chunkCount: number; totalBytes: number };
      latestSubmission: SubmissionSummary | null;
      demoMarked: boolean;
    };

    sessionIdRef.current = data.session.id;
    setSession(data.session);
    setProblem(data.problem);
    setRemainingSeconds(data.timing.remainingSeconds);
    setInGracePeriod(data.timing.inGracePeriod);
    setGraceRemainingSeconds(data.timing.graceRemainingSeconds);
    setUploadedChunks(data.recording.chunkCount);
    setUploadedBytes(data.recording.totalBytes);
    setSubmission(data.latestSubmission);
    if (data.latestSubmission?.candidateNotes) {
      setCandidateNotes(data.latestSubmission.candidateNotes);
    }
    setDemoMarked(data.demoMarked);
    setPhase("CODING");

    if (!recorderRef.current || recorderRef.current.state === "inactive") {
      setNeedsResumeRecording(true);
    }
    void drainPendingChunks(data.session.id);
    return true;
  }, [drainPendingChunks]);

  // Initial load & browser support check
  useEffect(() => {
    const supported =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getDisplayMedia) &&
      typeof MediaRecorder !== "undefined";
    setBrowserSupported(supported);

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/interview/invite/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as Record<string, unknown>;
        if (cancelled) return;

        if (data.state === "RESUME_ACTIVE") {
          const resumed = await loadActiveSessionFromCookie();
          if (resumed) return;
        }

        if (!res.ok || data.state !== "READY") {
          setErrorInfo({
            state: String(data.state || "ERROR"),
            message: String(data.error || "无法加载面试链接"),
          });
          setPhase("ERROR");
          return;
        }

        setInviteInfo({
          candidateName: String(data.candidateName || ""),
          candidateRole: String(data.candidateRole || ""),
          problemTitlePreview: String(data.problemTitlePreview || ""),
          durationMinutes: Number(data.durationMinutes || 60),
          inviteExpiresAt: String(data.inviteExpiresAt || ""),
          resumingAfterRotation: Boolean(data.resumingAfterRotation),
        });
        setPhase("PRECHECK");
      } catch {
        if (!cancelled) {
          setErrorInfo({ state: "NETWORK", message: "网络异常，请刷新页面重试" });
          setPhase("ERROR");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, loadActiveSessionFromCookie]);

  // Cleanup hardware on unmount
  useEffect(() => {
    return () => {
      stopAllHardwareStreams();
    };
  }, [stopAllHardwareStreams]);

  // Warn before accidentally closing tab during active interview
  useEffect(() => {
    if (phase !== "CODING") return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [phase]);

  // Periodic retry drain for IndexedDB buffered chunks
  useEffect(() => {
    if (phase !== "CODING" || !session?.id) return;
    const timer = setInterval(() => {
      void drainPendingChunks(session.id);
    }, 10_000);
    return () => clearInterval(timer);
  }, [phase, session?.id, drainPendingChunks]);

  const handleFinishInterview = useCallback(
    async (reason: string) => {
      if (phase === "FINISHING" || phase === "FINISHED") return;
      setShowFinishModal(false);
      setPhase("FINISHING");
      setActionError(null);

      // Capture one final high-value snapshot of the closing screen before stopping hardware streams
      await captureAndUploadSnapshot().catch(() => {});

      // Stop recorder gracefully so the final chunk flushes into IndexedDB
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        await new Promise<void>((resolve) => {
          const rec = recorderRef.current!;
          const fallbackTimer = setTimeout(resolve, 2500);
          rec.addEventListener(
            "stop",
            () => {
              clearTimeout(fallbackTimer);
              setTimeout(resolve, 400);
            },
            { once: true }
          );
          try {
            rec.stop();
          } catch {
            clearTimeout(fallbackTimer);
            resolve();
          }
        });
      }

      if (sessionIdRef.current) {
        const deadline = Date.now() + 12_000;
        while (Date.now() < deadline) {
          await drainPendingChunks(sessionIdRef.current);
          const remaining = await listPendingChunksForSession(sessionIdRef.current);
          if (remaining.length === 0) break;
          await new Promise((r) => setTimeout(r, 800));
        }
      }

      stopAllHardwareStreams();

      try {
        await fetch("/api/interview/finish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        });
      } catch {
        // Even if network hiccups at final step, server deadline auto-closes
      }
      setPhase("FINISHED");
    },
    [phase, captureAndUploadSnapshot, drainPendingChunks, stopAllHardwareStreams]
  );

  // Authoritative countdown tick synced against server deadlineAt
  useEffect(() => {
    if (phase !== "CODING" || !session?.deadlineAt) return;
    const deadlineMs = new Date(session.deadlineAt).getTime();
    const graceEndMs = deadlineMs + 180_000;

    const tick = () => {
      const now = Date.now();
      const rem = Math.max(0, Math.ceil((deadlineMs - now) / 1000));
      setRemainingSeconds(rem);
      if (now > deadlineMs) {
        setInGracePeriod(true);
        const graceRem = Math.max(0, Math.ceil((graceEndMs - now) / 1000));
        setGraceRemainingSeconds(graceRem);
        if (graceRem === 0 && !autoFinishTriggeredRef.current) {
          autoFinishTriggeredRef.current = true;
          void handleFinishInterview("deadline_elapsed");
        }
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [phase, session?.deadlineAt, handleFinishInterview]);

  // Attach screen stream preview in precheck
  useEffect(() => {
    if (phase === "PRECHECK" && screenReady && previewVideoRef.current && screenStreamRef.current) {
      previewVideoRef.current.srcObject = screenStreamRef.current;
    }
  }, [phase, screenReady]);

  const requestScreenShare = async (forResume = false) => {
    setActionError(null);
    try {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 8, max: 10 },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      const videoTrack = stream.getVideoTracks()[0];
      const settings = videoTrack?.getSettings?.() as { displaySurface?: string } | undefined;
      const isEntireMonitor = !settings?.displaySurface || settings.displaySurface === "monitor";
      setScreenSurfaceWarning(!isEntireMonitor);
      screenStreamRef.current = stream;
      setScreenReady(true);

      if (forResume && sessionIdRef.current) {
        await startRecorderSegment(sessionIdRef.current, stream, micStreamRef.current);
        await sendEvent("screen_share_resumed", { displaySurface: settings?.displaySurface || "unknown" });
      }
    } catch {
      setActionError("未获取到屏幕共享权限，请在弹窗中选择“整个屏幕”后重试。");
    }
  };

  const requestMicrophone = async () => {
    setActionError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = stream;
      setMicState("granted");

      stopMicMeter();
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        micRafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setMicState("denied");
    }
  };

  const handleStartInterview = async () => {
    if (!consentChecked || !screenReady || !screenStreamRef.current) return;
    setStarting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/interview/invite/${encodeURIComponent(token)}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consentAccepted: true,
          hasMicrophone: micState === "granted",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        session?: ActiveSessionInfo;
        problem?: ProblemSnapshot;
        timing?: { remainingSeconds: number };
      };
      if (!res.ok || !data.session || !data.problem) {
        setActionError(data.error || "启动面试失败");
        setStarting(false);
        return;
      }

      stopMicMeter();
      sessionIdRef.current = data.session.id;
      setSession(data.session);
      setProblem(data.problem);
      setRemainingSeconds(data.timing?.remainingSeconds ?? data.session.durationMinutes * 60);

      await startRecorderSegment(data.session.id, screenStreamRef.current, micStreamRef.current);
      setPhase("CODING");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "启动录制失败，请重试");
    } finally {
      setStarting(false);
    }
  };

  const uploadZipFile = async (zipFile: File, skippedCount?: number) => {
    setUploadingCode(true);
    setUploadStatusMsg("正在上传并校验代码压缩包...");
    setActionError(null);
    try {
      const formData = new FormData();
      formData.append("file", zipFile);
      formData.append("notes", candidateNotes);

      const res = await fetch("/api/interview/submissions", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        error?: string;
        submission?: SubmissionSummary;
      };
      if (!res.ok || !data.submission) {
        setActionError(data.error || "代码上传失败");
        setUploadStatusMsg(null);
        return;
      }

      const skippedTotal = (skippedCount || 0) + (data.submission.skippedCount || 0);
      setSubmission({ ...data.submission, skippedCount: skippedTotal });
      setUploadStatusMsg(
        `已成功上传 ${data.submission.fileCount} 个源码文件（${formatBytes(data.submission.sizeBytes)}${
          skippedTotal > 0 ? `，已自动跳过 ${skippedTotal} 个依赖/构建文件` : ""
        }）`
      );
    } catch {
      setActionError("网络异常，代码上传失败，请重试");
      setUploadStatusMsg(null);
    } finally {
      setUploadingCode(false);
    }
  };

  const handleFolderSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingCode(true);
    setUploadStatusMsg("正在自动过滤 node_modules/.git/dist 并打包源码...");
    setActionError(null);
    try {
      const list = Array.from(files).map((f) => ({
        relPath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
        file: f,
      }));
      const firstRoot = list[0]?.relPath.split("/")[0] || "project";
      const packed = await packFileListToZip(list, `${firstRoot}.zip`);
      await uploadZipFile(packed.zipFile, packed.skippedFiles);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "文件夹打包失败");
      setUploadStatusMsg(null);
      setUploadingCode(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    setUploadingCode(true);
    setUploadStatusMsg("正在扫描拖入文件并自动过滤依赖目录...");
    setActionError(null);
    try {
      const extracted = await extractDroppedItems(e.dataTransfer);
      if (extracted.singleZip) {
        await uploadZipFile(extracted.singleZip);
      } else if (extracted.folderFiles && extracted.folderFiles.length > 0) {
        const packed = await packFileListToZip(extracted.folderFiles, extracted.rootName);
        await uploadZipFile(packed.zipFile, packed.skippedFiles);
      } else {
        setActionError("未识别到可上传的文件或文件夹");
        setUploadStatusMsg(null);
        setUploadingCode(false);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "解析拖入内容失败");
      setUploadStatusMsg(null);
      setUploadingCode(false);
    }
  };

  const markDemoStarted = async () => {
    setDemoMarked(true);
    await sendEvent("demo_started", { checked: checkedIds });
  };

  // --- Render states ---

  if (phase === "LOADING") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-xs">
          <RefreshCw className="h-4 w-4 animate-spin text-indigo-600" />
          <span className="text-sm font-medium text-slate-700">正在校验一次性面试链接...</span>
        </div>
      </div>
    );
  }

  if (phase === "ERROR") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-slate-900">无法进入此面试</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {errorInfo?.message || "链接无效或已失效"}
          </p>
          <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            安全提示：每次面试链接均带有效期且仅限一次性开启，开启后绑定当前浏览器会话，防止转发复用。
          </p>
        </div>
      </div>
    );
  }

  if (phase === "FINISHING") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <RefreshCw className="mx-auto h-8 w-8 animate-spin text-indigo-600" />
          <h1 className="mt-4 text-lg font-semibold text-slate-900">正在安全收尾并同步最后分片...</h1>
          <p className="mt-2 text-sm text-slate-600">
            请勿立即关闭浏览器标签页，通常只需要 2~5 秒。
          </p>
        </div>
      </div>
    );
  }

  if (phase === "FINISHED") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-lg rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">面试已圆满结束</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            屏幕录制已安全停止并完成同步，后台正在自动整理录像时间轴与代码交付物。现在可以放心关闭本页面，招聘团队复核后会尽快与你联系。
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-left text-xs text-slate-600">
            <div>
              <div className="text-slate-400">已同步录屏数据</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {uploadedChunks} 分片（{formatBytes(uploadedBytes)}）· {uploadedSnapshots} 关键帧
              </div>
            </div>
            <div>
              <div className="text-slate-400">代码交付状态</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {submission ? `${submission.filename} (${submission.fileCount} 文件)` : "未上传压缩包"}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "PRECHECK" && inviteInfo) {
    const canStart = browserSupported && consentChecked && screenReady && !starting;
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-10">
        <div className="mx-auto max-w-3xl">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-6">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI 协作实战一面 · 开始前体检
                </span>
                <h1 className="mt-3 text-2xl font-bold text-slate-900">
                  {inviteInfo.candidateName}，欢迎参加技术一面
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  方向参考：{inviteInfo.problemTitlePreview}
                  {inviteInfo.candidateRole ? ` · ${inviteInfo.candidateRole}` : ""}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-right text-xs">
                <div className="text-slate-500">最长用时（可提前结束）</div>
                <div className="mt-0.5 text-base font-bold text-slate-900">
                  {inviteInfo.durationMinutes} 分钟
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  链接有效至 {formatDateTime(inviteInfo.inviteExpiresAt)}
                </div>
              </div>
            </div>

            {inviteInfo.resumingAfterRotation && (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                这是一条恢复链接：点击开始后将继续沿用你原本剩余的面试倒计时。
              </div>
            )}

            {/* Interview rules */}
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-700">
              <div className="font-semibold text-slate-900">面试规则与说明（点击“正式开始”前不计时）</div>
              <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-600">
                <li>1. <strong>完全自由使用 AI 与本机工具</strong>：不限制编程语言、框架、IDE 或 AI 工具（Cursor / Claude Code / Codex / ChatGPT 等均可）。</li>
                <li>2. <strong>本地跑通即可，无需部署</strong>：我们关注你拆解问题、与 AI 协作、验证边界并把程序在本地跑通的过程。</li>
                <li>3. <strong>结尾 3 分钟自证演示</strong>：结束前请在录屏内现场运行演示核心与边界场景，并用 2 分钟口述思路，然后打包上传代码点击结束。</li>
                <li>4. <strong>一次性链接安全说明</strong>：点击开始后本链接立即作废并绑定当前浏览器；如意外刷新页面可无缝恢复，切勿更换设备。</li>
              </ul>
            </div>

            {/* Step 1: Browser & Privacy Consent */}
            <div className="mt-6 space-y-4">
              {!browserSupported && (
                <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    当前浏览器不支持桌面全屏录制 API。请换用最新版桌面端 <strong>Chrome</strong> 或 <strong>Edge</strong> 浏览器打开此链接。
                  </div>
                </div>
              )}

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-slate-300">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div className="text-xs leading-relaxed text-slate-600">
                  <div className="text-sm font-semibold text-slate-900">
                    1. 隐私知情同意与桌面准备
                  </div>
                  <p className="mt-1">
                    我知悉本次面试将录制我的整个电脑屏幕（含定时过程关键帧与可选麦克风语音）用于招聘技术评估。我已开启系统<strong>勿扰模式</strong>并关闭微信/飞书/个人敏感页面；同时承诺仅使用公开工具与个人配置，<strong>严禁带入任何前雇主专有代码、商业机密或受限内部资产</strong>。
                  </p>
                </div>
              </label>

              {/* Step 2: Screen recording permission */}
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Monitor className={`h-5 w-5 ${screenReady ? "text-emerald-600" : "text-slate-500"}`} />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        2. 授权录制整个屏幕（必选）
                      </div>
                      <div className="text-xs text-slate-500">
                        请在浏览器弹窗中切换到“整个屏幕 / Entire Screen”并允许共享
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!browserSupported}
                    onClick={() => requestScreenShare(false)}
                    className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                      screenReady
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
                    }`}
                  >
                    {screenReady ? "已就绪 · 重新选择屏幕" : "授权屏幕共享"}
                  </button>
                </div>

                {screenSurfaceWarning && (
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    检测到你选择的可能不是“整个屏幕”（例如仅选了单个窗口或标签页），切到本机 IDE 时会录不到画面，强烈建议点击上方按钮重新选择“整个屏幕”。
                  </div>
                )}

                {screenReady && (
                  <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
                    <video
                      ref={previewVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="max-h-48 w-full object-contain"
                    />
                  </div>
                )}
              </div>

              {/* Step 3: Optional Microphone */}
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {micState === "granted" ? (
                      <Mic className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <MicOff className="h-5 w-5 text-slate-400" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        3. 麦克风测试（推荐，用于结尾 2 分钟口述演示）
                      </div>
                      <div className="text-xs text-slate-500">
                        如当前环境不方便说话，也可跳过仅录屏（不会阻断面试）
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={requestMicrophone}
                      className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                        micState === "granted"
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {micState === "granted" ? "麦克风已开启" : "开启麦克风"}
                    </button>
                    {micState !== "granted" && (
                      <button
                        type="button"
                        onClick={() => setMicState("skipped")}
                        className="rounded-lg px-3 py-2 text-xs text-slate-500 hover:bg-slate-100"
                      >
                        暂不开启
                      </button>
                    )}
                  </div>
                </div>

                {micState === "granted" && (
                  <div className="mt-3 flex items-center gap-3">
                    <span className="text-xs text-slate-500">实时音量</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-75"
                        style={{ width: `${Math.max(4, micLevel)}%` }}
                      />
                    </div>
                  </div>
                )}

                {micState === "denied" && (
                  <p className="mt-2 text-xs text-amber-700">
                    未获得麦克风权限，已降级为仅录屏模式（结束前可在右侧文字备注中简述思路）。
                  </p>
                )}
              </div>
            </div>

            {actionError && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {actionError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                点击开始后立即启动计时与自动分片保存
              </div>
              <button
                type="button"
                disabled={!canStart}
                onClick={handleStartInterview}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Play className="h-4 w-4" />
                {starting ? "正在启动面试..." : "正式开始面试并查看题目"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- Phase === CODING ---
  const checklist: ChecklistItem[] = problem?.checklist || [];
  const checkedCount = checklist.filter((c) => checkedIds[c.id]).length;
  const isWarningTime = !inGracePeriod && remainingSeconds <= 600 && remainingSeconds > 300;
  const isDangerTime = inGracePeriod || remainingSeconds <= 300;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      {/* Top Sticky Status Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  recordingActive ? "animate-pulse bg-rose-500" : "bg-amber-400"
                }`}
              />
              <span className="text-slate-800">
                {recordingActive ? "正在全屏录屏" : "录屏暂停中"}
              </span>
            </div>
            <div className="hidden items-center gap-1.5 text-xs text-slate-500 md:flex">
              <CloudUpload className="h-3.5 w-3.5 text-emerald-600" />
              <span>
                视频 {uploadedChunks} 片（{formatBytes(uploadedBytes)}）· 冗余快照 {uploadedSnapshots} 张
                {lastSyncedAt ? ` · ${lastSyncedAt}` : ""}
              </span>
              {pendingChunksCount > 0 && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                  缓存待续传 {pendingChunksCount} 片
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-1.5 font-mono text-sm font-bold ${
                isDangerTime
                  ? "border-rose-300 bg-rose-50 text-rose-700"
                  : isWarningTime
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-slate-50 text-slate-900"
              }`}
            >
              <Clock className="h-4 w-4" />
              {inGracePeriod ? (
                <span>宽限打包倒计时 {formatDurationSeconds(graceRemainingSeconds)}</span>
              ) : (
                <span>剩余 {formatDurationSeconds(remainingSeconds)}</span>
              )}
            </div>

            <button
              type="button"
              onClick={markDemoStarted}
              className={`hidden items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition sm:inline-flex ${
                demoMarked
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              {demoMarked ? "已标记演示起点" : "标记开始演示"}
            </button>

            <button
              type="button"
              onClick={() => setShowFinishModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <StopCircle className="h-3.5 w-3.5" />
              结束面试
            </button>
          </div>
        </div>
      </header>

      {recorderWarning && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
          <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" />
          {recorderWarning}
        </div>
      )}

      {/* Main Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left: Problem Statement */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
          <div className="border-b border-slate-100 pb-4">
            <div className="text-xs font-medium text-indigo-600">
              候选人：{session?.candidateName} · 自由使用任意语言与 AI 工具 · 本地跑通即可
            </div>
            <h1 className="mt-1.5 text-xl font-bold text-slate-900">{problem?.title}</h1>
            {problem?.summary && <p className="mt-1 text-sm text-slate-500">{problem.summary}</p>}
          </div>
          <div className="mt-4">
            <MarkdownView content={problem?.description_md || ""} />
          </div>
        </section>

        {/* Right: Checklist + Smart Code Delivery */}
        <aside className="space-y-5 lg:col-span-5">
          {/* Demo Self-Check List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">结束前验收演示清单</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {checkedCount} / {checklist.length}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              点击“结束面试”前，建议在保持录屏状态下现场跑通并逐项演示以下场景：
            </p>
            <div className="mt-3.5 space-y-2.5">
              {checklist.map((item) => (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                    checkedIds[item.id]
                      ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                      : "border-slate-200 bg-slate-50/40 text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedIds[item.id])}
                    onChange={(e) =>
                      setCheckedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                  <span className="leading-relaxed">
                    {item.label}
                    {item.required && (
                      <span className="ml-1.5 rounded bg-slate-200/70 px-1 py-0.5 text-[10px] text-slate-600">
                        必演
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Code Delivery Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FolderArchive className="h-4 w-4 text-indigo-600" />
                交付本地代码（支持多次覆盖上传）
              </h2>
              {submission && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  已上传
                </span>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`mt-3 rounded-xl border-2 border-dashed p-5 text-center transition ${
                dragOver
                  ? "border-indigo-500 bg-indigo-50/70"
                  : "border-slate-300 bg-slate-50/60 hover:border-slate-400"
              }`}
            >
              <Upload className="mx-auto h-6 w-6 text-slate-400" />
              <div className="mt-2 text-sm font-semibold text-slate-800">
                直接把整个项目文件夹拖到这里
              </div>
              <p className="mt-1 text-xs text-slate-500">
                浏览器会自动跳过 node_modules / .git / dist / target / .venv 等依赖目录并打包上传，也支持直接上传 .zip
              </p>

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={uploadingCode}
                  onClick={() => folderInputRef.current?.click()}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  选择项目文件夹
                </button>
                <button
                  type="button"
                  disabled={uploadingCode}
                  onClick={() => zipInputRef.current?.click()}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  选择 .zip 压缩包
                </button>
              </div>

              <input
                ref={folderInputRef}
                type="file"
                className="hidden"
                multiple
                webkitdirectory=""
                onChange={(e) => {
                  void handleFolderSelect(e.target.files);
                  e.target.value = "";
                }}
              />
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadZipFile(file);
                  e.target.value = "";
                }}
              />
            </div>

            <div className="mt-3">
              <label className="block text-xs font-medium text-slate-600">
                运行方式与关键取舍简述（选填，随代码包一并提交）
              </label>
              <textarea
                rows={3}
                value={candidateNotes}
                onChange={(e) => setCandidateNotes(e.target.value)}
                placeholder="例如：本地启动命令 `pnpm dev`，重点处理了跨天冲突边界，修正了 AI 最初忽略重做栈清空的问题..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {uploadStatusMsg && (
              <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {uploadStatusMsg}
              </div>
            )}

            {actionError && (
              <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {actionError}
              </div>
            )}

            {submission && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <div className="font-semibold text-slate-800">最近一次提交：{submission.filename}</div>
                <div className="mt-0.5 text-slate-500">
                  {submission.fileCount} 个源码文件 · {formatBytes(submission.sizeBytes)} · 上传于{" "}
                  {formatDateTime(submission.createdAt)}
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Screen Share Interrupted / Page Refresh Recovery Overlay */}
      {(shareInterrupted || needsResumeRecording) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-amber-600">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h2 className="text-base font-bold text-slate-900">
                {needsResumeRecording ? "已恢复面试会话，请继续屏幕录制" : "检测到屏幕共享已中断"}
              </h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              {needsResumeRecording
                ? "你的倒计时和已上传内容已自动恢复。点击下方按钮重新选择“整个屏幕”，即可续接新的录屏分段（之前的录像不会丢失）。"
                : "你刚才可能误点了浏览器的“停止共享”按钮。前面已录制的分片均已安全保存，点击下方按钮重新共享整个屏幕即可无缝续录。"}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => requestScreenShare(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Monitor className="h-4 w-4" />
                重新共享整个屏幕并续录
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Early Finish Confirmation Modal */}
      {showFinishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">确认结束本次面试？</h2>
            <p className="mt-2 text-sm text-slate-600">
              结束后将立即停止录屏并锁定本次面试提交，无法再次进入。
            </p>
            <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">代码压缩包</span>
                <span className={submission ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>
                  {submission ? `已上传 (${submission.fileCount} 文件)` : "尚未上传代码！"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">演示自查清单</span>
                <span className="font-semibold text-slate-800">
                  已勾选 {checkedCount} / {checklist.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">剩余可用时间</span>
                <span className="font-semibold text-slate-800">
                  {formatDurationSeconds(remainingSeconds)}
                </span>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowFinishModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                继续答题
              </button>
              <button
                type="button"
                onClick={() => handleFinishInterview("candidate_finished_early")}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                确认结束并交卷
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
