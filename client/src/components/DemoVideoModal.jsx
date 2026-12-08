import { useCallback, useEffect, useRef, useState } from "react";
import {
  FaArrowRight,
  FaCompress,
  FaExpand,
  FaFilm,
  FaPause,
  FaPlay,
  FaRedo,
  FaSpinner,
  FaTimes,
  FaVolumeDown,
  FaVolumeMute,
  FaVolumeUp,
} from "react-icons/fa";
import { PrimaryBtn, SecondaryBtn } from "../configs/UseBtn";

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const AUTO_HIDE_DELAY_MS = 2500;
const PRIMARY_VIDEO_SRC = "/workpilot%20demo.mp4";
const FALLBACK_VIDEO_SRC = "/workpilot-demo.mp4";

const formatPlaybackTime = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
};

const DemoVideoPlayerDialog = ({ onClose, onGetStarted }) => {
  const modalCardRef = useRef(null);
  const playerContainerRef = useRef(null);
  const videoRef = useRef(null);
  const timelineRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const lastVolumeRef = useRef(0.85);
  const closeTimeoutRef = useRef(null);
  const isClosingRef = useRef(false);
  const justScrubbedRef = useRef(false);
  const playerStateRef = useRef({
    isPlaying: false,
    isEnded: false,
    isScrubbing: false,
    isSpeedMenuOpen: false,
  });

  const [isVisible, setIsVisible] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [isEnded, setIsEnded] = useState(false);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);
  const [needsManualPlay, setNeedsManualPlay] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [hoverTime, setHoverTime] = useState(null);
  const [hoverPct, setHoverPct] = useState(0);

  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isSpeedMenuOpen, setIsSpeedMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [videoSessionKey, setVideoSessionKey] = useState(0);

  const clearHideTimer = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  }, []);

  const scheduleHideControls = useCallback(
    (playingOverride) => {
      clearHideTimer();
      const state = playerStateRef.current;
      const activePlaying =
        typeof playingOverride === "boolean"
          ? playingOverride
          : state.isPlaying;
      if (
        !activePlaying ||
        state.isEnded ||
        state.isScrubbing ||
        state.isSpeedMenuOpen
      ) {
        return;
      }
      hideControlsTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, AUTO_HIDE_DELAY_MS);
    },
    [clearHideTimer]
  );

  const revealControls = useCallback(
    (playingOverride) => {
      setShowControls(true);
      scheduleHideControls(playingOverride);
    },
    [scheduleHideControls]
  );

  const stopAndResetVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.pause();
      video.currentTime = 0;
    } catch {
      // Ignore if media element already detached
    }
  }, []);

  const handleCloseModal = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    clearHideTimer();
    stopAndResetVideo();
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    setIsVisible(false);
    setIsSpeedMenuOpen(false);
    playerStateRef.current.isSpeedMenuOpen = false;
    if (closeTimeoutRef.current) {
      window.clearTimeout(closeTimeoutRef.current);
    }
    closeTimeoutRef.current = window.setTimeout(() => {
      closeTimeoutRef.current = null;
      onClose?.();
    }, 160);
  }, [clearHideTimer, onClose, stopAndResetVideo]);

  // Body scroll lock, focus management, enter transition & unmount cleanup
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousActiveElement = document.activeElement;
    document.body.style.overflow = "hidden";

    const frameId = window.requestAnimationFrame(() => {
      setIsVisible(true);
      modalCardRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.cancelAnimationFrame(frameId);
      if (closeTimeoutRef.current) {
        window.clearTimeout(closeTimeoutRef.current);
        closeTimeoutRef.current = null;
      }
      clearHideTimer();
      stopAndResetVideo();
      document.body.style.overflow = previousOverflow;
      if (
        previousActiveElement &&
        typeof previousActiveElement.focus === "function"
      ) {
        previousActiveElement.focus({ preventScroll: true });
      }
    };
  }, [clearHideTimer, stopAndResetVideo]);

  // Auto-play once on mount / retry with graceful muted/manual fallback
  useEffect(() => {
    const video = videoRef.current;
    if (!video || isClosingRef.current) return undefined;

    let cancelled = false;
    video.playbackRate = 1;
    video.volume = lastVolumeRef.current;
    video.muted = false;

    const attemptAutoplay = async () => {
      try {
        await video.play();
        if (!cancelled && !isClosingRef.current) {
          playerStateRef.current.isPlaying = true;
          setVolume(lastVolumeRef.current);
          setIsMuted(false);
          setIsPlaying(true);
          setNeedsManualPlay(false);
          scheduleHideControls(true);
        }
      } catch (err) {
        if (cancelled || isClosingRef.current || err?.name === "AbortError") {
          return;
        }
        try {
          video.muted = true;
          await video.play();
          if (!cancelled && !isClosingRef.current) {
            playerStateRef.current.isPlaying = true;
            setVolume(lastVolumeRef.current);
            setIsMuted(true);
            setIsPlaying(true);
            setAutoplayMutedNotice(true);
            setNeedsManualPlay(false);
            scheduleHideControls(true);
          }
        } catch (mutedErr) {
          if (
            !cancelled &&
            !isClosingRef.current &&
            mutedErr?.name !== "AbortError"
          ) {
            playerStateRef.current.isPlaying = false;
            setIsPlaying(false);
            setIsBuffering(false);
            setNeedsManualPlay(true);
            setShowControls(true);
          }
        }
      }
    };

    void attemptAutoplay();

    return () => {
      cancelled = true;
    };
  }, [scheduleHideControls, videoSessionKey]);

  // Sync fullscreen status from browser Fullscreen API
  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = Boolean(
        document.fullscreenElement &&
          playerContainerRef.current &&
          document.fullscreenElement === playerContainerRef.current
      );
      setIsFullscreen(active);
      setShowControls(true);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  const togglePlayPause = useCallback(async () => {
    const video = videoRef.current;
    if (!video || hasLoadError || isClosingRef.current) return;

    if (video.ended || playerStateRef.current.isEnded) {
      video.currentTime = 0;
      playerStateRef.current.isEnded = false;
      setIsEnded(false);
    }

    if (video.paused || video.ended) {
      try {
        video.playbackRate = playbackRate;
        await video.play();
        if (!isClosingRef.current) {
          playerStateRef.current.isPlaying = true;
          setIsPlaying(true);
          setNeedsManualPlay(false);
          revealControls(true);
        }
      } catch (err) {
        if (err?.name !== "AbortError") {
          playerStateRef.current.isPlaying = false;
          setNeedsManualPlay(true);
          setIsPlaying(false);
          setShowControls(true);
        }
      }
    } else {
      video.pause();
      playerStateRef.current.isPlaying = false;
      setIsPlaying(false);
      clearHideTimer();
      setShowControls(true);
    }
  }, [clearHideTimer, hasLoadError, playbackRate, revealControls]);

  const handleReplay = useCallback(async () => {
    const video = videoRef.current;
    if (!video || hasLoadError || isClosingRef.current) return;
    video.currentTime = 0;
    video.playbackRate = playbackRate;
    setCurrentTime(0);
    playerStateRef.current.isEnded = false;
    setIsEnded(false);
    try {
      await video.play();
      if (!isClosingRef.current) {
        playerStateRef.current.isPlaying = true;
        setIsPlaying(true);
        setNeedsManualPlay(false);
        revealControls(true);
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        playerStateRef.current.isPlaying = false;
        setIsPlaying(false);
        setNeedsManualPlay(true);
      }
    }
  }, [hasLoadError, playbackRate, revealControls]);

  const seekBySeconds = useCallback(
    (delta) => {
      const video = videoRef.current;
      if (!video) return;
      const maxTime = Number.isFinite(video.duration) ? video.duration : duration;
      const nextTime = Math.min(Math.max(0, video.currentTime + delta), maxTime || 0);
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      if (playerStateRef.current.isEnded && nextTime < (maxTime || 0)) {
        playerStateRef.current.isEnded = false;
        setIsEnded(false);
      }
      revealControls();
    },
    [duration, revealControls]
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      const restored = lastVolumeRef.current > 0 ? lastVolumeRef.current : 0.85;
      video.muted = false;
      video.volume = restored;
      setIsMuted(false);
      setVolume(restored);
      setAutoplayMutedNotice(false);
    } else {
      lastVolumeRef.current = video.volume || lastVolumeRef.current;
      video.muted = true;
      setIsMuted(true);
    }
    revealControls();
  }, [revealControls]);

  const handleVolumeChange = useCallback(
    (e) => {
      const nextVol = Number(e.target.value);
      const video = videoRef.current;
      if (!video || !Number.isFinite(nextVol)) return;
      video.volume = nextVol;
      video.muted = nextVol === 0;
      if (nextVol > 0) {
        lastVolumeRef.current = nextVol;
        setAutoplayMutedNotice(false);
      }
      setVolume(nextVol);
      setIsMuted(nextVol === 0);
      revealControls();
    },
    [revealControls]
  );

  const handleSpeedSelect = useCallback(
    (rate) => {
      const video = videoRef.current;
      if (video) {
        video.playbackRate = rate;
      }
      setPlaybackRate(rate);
      playerStateRef.current.isSpeedMenuOpen = false;
      setIsSpeedMenuOpen(false);
      revealControls();
    },
    [revealControls]
  );

  const toggleFullscreen = useCallback(async () => {
    const target = playerContainerRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else if (target.webkitRequestFullscreen) {
        target.webkitRequestFullscreen();
      }
    } catch {
      // Ignore browser fullscreen denial
    }
    revealControls();
  }, [revealControls]);

  // Global keyboard shortcuts while modal is open
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (isClosingRef.current) return;
      const tag = e.target?.tagName;
      const isRangeOrInput =
        tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if (e.key === "Escape") {
        if (playerStateRef.current.isSpeedMenuOpen) {
          e.preventDefault();
          playerStateRef.current.isSpeedMenuOpen = false;
          setIsSpeedMenuOpen(false);
          revealControls();
          return;
        }
        if (document.fullscreenElement) {
          return;
        }
        e.preventDefault();
        handleCloseModal();
        return;
      }

      if (isRangeOrInput) return;

      if (e.code === "Space" || e.key === " ") {
        if (tag === "BUTTON" && e.target?.dataset?.allowNativeSpace === "true") {
          return;
        }
        e.preventDefault();
        void togglePlayPause();
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekBySeconds(-5);
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        seekBySeconds(5);
        return;
      }

      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleMute();
        return;
      }

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        void toggleFullscreen();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    handleCloseModal,
    revealControls,
    seekBySeconds,
    toggleFullscreen,
    toggleMute,
    togglePlayPause,
  ]);

  // Pointer scrubbing on timeline
  const seekFromClientX = useCallback(
    (clientX) => {
      const bar = timelineRef.current;
      const video = videoRef.current;
      const maxDuration = duration || video?.duration || 0;
      if (!bar || !video || !Number.isFinite(maxDuration) || maxDuration <= 0) {
        return;
      }
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
      const nextTime = ratio * maxDuration;
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      if (playerStateRef.current.isEnded && ratio < 1) {
        playerStateRef.current.isEnded = false;
        setIsEnded(false);
      }
    },
    [duration]
  );

  useEffect(() => {
    if (!isScrubbing) return undefined;

    const handlePointerMove = (e) => {
      seekFromClientX(e.clientX);
    };

    const handlePointerUp = () => {
      playerStateRef.current.isScrubbing = false;
      justScrubbedRef.current = true;
      window.setTimeout(() => {
        justScrubbedRef.current = false;
      }, 0);
      setIsScrubbing(false);
      scheduleHideControls();
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isScrubbing, scheduleHideControls, seekFromClientX]);

  const handleTimelinePointerDown = (e) => {
    e.stopPropagation();
    clearHideTimer();
    setShowControls(true);
    playerStateRef.current.isScrubbing = true;
    setIsScrubbing(true);
    seekFromClientX(e.clientX);
  };

  const handleTimelinePointerMove = (e) => {
    const bar = timelineRef.current;
    const maxDuration = duration || videoRef.current?.duration || 0;
    if (!bar || !Number.isFinite(maxDuration) || maxDuration <= 0) return;
    const rect = bar.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    setHoverPct(ratio * 100);
    setHoverTime(ratio * maxDuration);
  };

  const updateBufferedRange = () => {
    const video = videoRef.current;
    if (!video || !video.buffered || video.buffered.length === 0) return;
    const cur = video.currentTime || 0;
    for (let i = 0; i < video.buffered.length; i += 1) {
      if (video.buffered.start(i) <= cur && video.buffered.end(i) >= cur) {
        setBufferedEnd(video.buffered.end(i));
        return;
      }
    }
    setBufferedEnd(video.buffered.end(video.buffered.length - 1));
  };

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const bufferedPct =
    duration > 0 ? Math.min(100, Math.max(0, (bufferedEnd / duration) * 100)) : 0;

  const controlsVisible = showControls || !isPlaying || isEnded || isScrubbing;

  const VolumeIcon =
    isMuted || volume === 0
      ? FaVolumeMute
      : volume < 0.5
        ? FaVolumeDown
        : FaVolumeUp;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-video-modal-title"
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 dark:bg-black/85 backdrop-blur-md transition-opacity duration-200 ${
        isVisible ? "opacity-100" : "opacity-0"
      }`}
    >
      <div
        ref={modalCardRef}
        tabIndex={-1}
        className={`w-full max-w-[1000px] max-h-[92dvh] flex flex-col rounded-2xl bg-panel dark:bg-surface-container border border-outline-variant/60 shadow-level-3 overflow-hidden transition-all duration-200 focus:outline-none ${
          isVisible ? "scale-100 translate-y-0" : "scale-95 translate-y-2"
        }`}
      >
        {/* Modal Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-outline-variant/40 bg-panel dark:bg-surface-container-low flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-brand-orange/15 border border-brand-orange/35 text-brand-orange flex items-center justify-center shrink-0">
              <FaFilm className="text-sm" />
            </div>
            <div className="min-w-0">
              <h2
                id="demo-video-modal-title"
                className="text-title-md font-bold text-text-main truncate font-display"
              >
                WorkPilot Product Demo
              </h2>
              <p className="text-body-sm text-text-muted truncate hidden sm:block">
                Space: Play/Pause · Arrow keys: ±5s · M: Mute · F: Fullscreen
              </p>
            </div>
          </div>

          <button
            type="button"
            data-allow-native-space="true"
            onClick={handleCloseModal}
            aria-label="Close demo video"
            title="Close (Esc)"
            className="btn-ghost p-2 rounded-lg text-text-muted hover:text-text-main shrink-0"
          >
            <FaTimes className="text-base" />
          </button>
        </div>

        {/* 16:9 Custom Playback Player */}
        <div
          ref={playerContainerRef}
          onMouseMove={() => revealControls()}
          onMouseLeave={() => {
            if (isPlaying && !isScrubbing && !isSpeedMenuOpen) {
              clearHideTimer();
              hideControlsTimerRef.current = window.setTimeout(() => {
                setShowControls(false);
              }, 800);
            }
          }}
          onClick={() => {
            if (justScrubbedRef.current) {
              justScrubbedRef.current = false;
              return;
            }
            if (isSpeedMenuOpen) {
              playerStateRef.current.isSpeedMenuOpen = false;
              setIsSpeedMenuOpen(false);
              revealControls();
              return;
            }
            if (!isEnded && !hasLoadError) {
              void togglePlayPause();
            }
          }}
          className={`relative w-full aspect-video max-h-[calc(92dvh-4.25rem)] bg-[#060e20] overflow-hidden select-none group ${
            controlsVisible ? "cursor-pointer" : "cursor-none"
          }`}
        >
          <video
            key={videoSessionKey}
            ref={videoRef}
            playsInline
            preload="auto"
            className="w-full h-full object-contain bg-black"
            onLoadStart={() => setIsBuffering(true)}
            onWaiting={() => setIsBuffering(true)}
            onLoadedMetadata={(e) => {
              const vid = e.currentTarget;
              vid.playbackRate = playbackRate;
              setDuration(Number.isFinite(vid.duration) ? vid.duration : 0);
              updateBufferedRange();
            }}
            onCanPlay={() => setIsBuffering(false)}
            onSeeked={() => setIsBuffering(false)}
            onPlay={() => {
              playerStateRef.current.isPlaying = true;
              playerStateRef.current.isEnded = false;
              setIsPlaying(true);
              setIsEnded(false);
              setNeedsManualPlay(false);
              scheduleHideControls(true);
            }}
            onPlaying={() => {
              playerStateRef.current.isPlaying = true;
              playerStateRef.current.isEnded = false;
              setIsBuffering(false);
              setIsPlaying(true);
              setIsEnded(false);
              setNeedsManualPlay(false);
              scheduleHideControls(true);
            }}
            onPause={(e) => {
              playerStateRef.current.isPlaying = false;
              if (!e.currentTarget.seeking) {
                setIsBuffering(false);
              }
              setIsPlaying(false);
              clearHideTimer();
              setShowControls(true);
            }}
            onTimeUpdate={(e) => {
              if (!isScrubbing) {
                setCurrentTime(e.currentTarget.currentTime || 0);
              }
              updateBufferedRange();
            }}
            onProgress={updateBufferedRange}
            onEnded={() => {
              playerStateRef.current.isPlaying = false;
              playerStateRef.current.isEnded = true;
              setIsPlaying(false);
              setIsBuffering(false);
              setIsEnded(true);
              clearHideTimer();
              setShowControls(true);
            }}
          >
            <source src={PRIMARY_VIDEO_SRC} type="video/mp4" />
            <source
              src={FALLBACK_VIDEO_SRC}
              type="video/mp4"
              onError={() => {
                setIsBuffering(false);
                setIsPlaying(false);
                setHasLoadError(true);
                setShowControls(true);
              }}
            />
          </video>

          {/* Muted Autoplay Unmute Pill */}
          {autoplayMutedNotice && isMuted && !isEnded && !hasLoadError && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                toggleMute();
              }}
              aria-label="Unmute demo video"
              className="absolute top-3 left-3 sm:top-4 sm:left-4 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/75 hover:bg-brand-orange text-white border border-white/20 text-xs font-medium backdrop-blur-sm transition-colors cursor-pointer"
            >
              <FaVolumeMute className="text-xs" />
              <span>Sound muted · Click to unmute</span>
            </button>
          )}

          {/* Buffering Spinner */}
          {isBuffering && !hasLoadError && !isEnded && !needsManualPlay && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/25 pointer-events-none">
              <div className="w-12 h-12 rounded-full bg-black/70 border border-white/15 flex items-center justify-center shadow-lg">
                <FaSpinner className="animate-spin text-brand-orange text-xl" />
              </div>
            </div>
          )}

          {/* Centered Play Button when paused manually or autoplay blocked */}
          {!isPlaying && !isBuffering && !isEnded && !hasLoadError && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/25 pointer-events-none">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  void togglePlayPause();
                }}
                aria-label="Play demo video"
                className="pointer-events-auto w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-b from-brand-orange-light to-brand-orange-dark text-white shadow-orange-glow flex items-center justify-center transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer ring-4 ring-white/20"
              >
                <FaPlay className="text-xl sm:text-2xl ml-1" />
              </button>
            </div>
          )}

          {/* Ended State Overlay */}
          {isEnded && !hasLoadError && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 z-20 flex flex-col items-center justify-center p-4 sm:p-6 text-center bg-black/75 backdrop-blur-xs gap-3 sm:gap-4 overflow-y-auto"
            >
              <div className="space-y-1.5 max-w-md">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-brand-orange/20 border border-brand-orange/40 text-brand-orange text-[11px] font-mono font-semibold uppercase tracking-wider">
                  Walkthrough Complete
                </span>
                <h3 className="text-headline-sm sm:text-headline-md font-bold text-white font-display">
                  Ready to build faster with WorkPilot?
                </h3>
                <p className="text-body-sm text-white/75">
                  Launch your workspace and collaborate with your team in real time.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  data-allow-native-space="true"
                  onClick={handleReplay}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-sm transition-all cursor-pointer active:scale-95"
                >
                  <FaRedo className="text-xs" />
                  <span>Replay</span>
                </button>
                {onGetStarted && (
                  <PrimaryBtn
                    type="button"
                    data-allow-native-space="true"
                    onClick={onGetStarted}
                    text="Get Started"
                    icon={<FaArrowRight className="text-xs" />}
                    position="right"
                    className="px-5 py-2.5 rounded-xl"
                  />
                )}
              </div>
            </div>
          )}

          {/* Load Error Fallback */}
          {hasLoadError && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-black/85 gap-3"
            >
              <p className="text-title-md font-semibold text-white">
                Unable to load the demo video.
              </p>
              <p className="text-body-sm text-white/70 max-w-md">
                Check that the demo video asset is available and try again.
              </p>
              <SecondaryBtn
                type="button"
                data-allow-native-space="true"
                onClick={() => {
                  playerStateRef.current.isPlaying = false;
                  playerStateRef.current.isEnded = false;
                  setHasLoadError(false);
                  setIsBuffering(true);
                  setVideoSessionKey((prev) => prev + 1);
                }}
                text="Retry"
                icon={<FaRedo className="text-xs" />}
                className="px-4 py-2 rounded-xl bg-white/10 text-white border-white/25 hover:bg-white/20"
              />
            </div>
          )}

          {/* Bottom Controls Bar */}
          {!hasLoadError && (
            <div
              onClick={(e) => e.stopPropagation()}
              className={`absolute inset-x-0 bottom-0 z-30 pt-10 pb-2.5 px-3 sm:px-4 bg-gradient-to-t from-black/90 via-black/60 to-transparent transition-opacity duration-200 ${
                controlsVisible
                  ? "opacity-100 pointer-events-auto"
                  : "opacity-0 pointer-events-none"
              }`}
            >
              {/* Seek / Progress Timeline */}
              <div
                ref={timelineRef}
                role="slider"
                tabIndex={0}
                aria-label="Seek video timeline"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration || 0)}
                aria-valuenow={Math.round(currentTime || 0)}
                aria-valuetext={formatPlaybackTime(currentTime)}
                onPointerDown={handleTimelinePointerDown}
                onPointerMove={handleTimelinePointerMove}
                onPointerLeave={() => setHoverTime(null)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    e.stopPropagation();
                    seekBySeconds(-5);
                  } else if (e.key === "ArrowRight") {
                    e.preventDefault();
                    e.stopPropagation();
                    seekBySeconds(5);
                  }
                }}
                className="relative w-full py-2 mb-1 cursor-pointer touch-none group/bar focus:outline-none"
              >
                {hoverTime !== null && duration > 0 && (
                  <div
                    style={{ left: `${hoverPct}%` }}
                    className="absolute -top-6 -translate-x-1/2 px-2 py-0.5 rounded bg-black/90 border border-white/15 text-[10px] font-mono text-white pointer-events-none whitespace-nowrap shadow"
                  >
                    {formatPlaybackTime(hoverTime)}
                  </div>
                )}

                <div className="relative w-full h-1.5 group-hover/bar:h-2 transition-all rounded-full bg-white/20 overflow-visible">
                  {/* Buffered Range */}
                  <div
                    style={{ width: `${bufferedPct}%` }}
                    className="absolute inset-y-0 left-0 rounded-full bg-white/35 transition-[width] duration-150"
                  />
                  {/* Played Progress */}
                  <div
                    style={{ width: `${progressPct}%` }}
                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-brand-orange to-amber-400"
                  />
                  {/* Scrub Thumb */}
                  <div
                    style={{ left: `${progressPct}%` }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-brand-orange border-2 border-white shadow transition-transform ${
                      isScrubbing
                        ? "scale-125"
                        : "scale-90 opacity-0 group-hover/bar:opacity-100 group-hover/bar:scale-100"
                    }`}
                  />
                </div>
              </div>

              {/* Action Controls Row */}
              <div className="flex items-center justify-between gap-2 text-white">
                <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void togglePlayPause()}
                    aria-label={isPlaying ? "Pause video" : "Play video"}
                    title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                    className="p-2 rounded-lg hover:bg-white/15 transition-colors cursor-pointer shrink-0"
                  >
                    {isPlaying ? (
                      <FaPause className="text-xs sm:text-sm" />
                    ) : (
                      <FaPlay className="text-xs sm:text-sm" />
                    )}
                  </button>

                  {/* Volume Control */}
                  <div className="flex items-center gap-1.5 group/vol">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={toggleMute}
                      aria-label={isMuted ? "Unmute video" : "Mute video"}
                      title={isMuted ? "Unmute (M)" : "Mute (M)"}
                      className="p-2 rounded-lg hover:bg-white/15 transition-colors cursor-pointer shrink-0"
                    >
                      <VolumeIcon className="text-sm" />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={isMuted ? 0 : volume}
                      onChange={handleVolumeChange}
                      aria-label="Volume"
                      className="w-16 sm:w-20 h-1 accent-brand-orange cursor-pointer hidden sm:block"
                    />
                  </div>

                  {/* Time Display */}
                  <span className="text-[11px] sm:text-xs font-mono tabular-nums text-white/90 whitespace-nowrap pl-1">
                    {formatPlaybackTime(currentTime)}
                    <span className="text-white/50 mx-1">/</span>
                    <span className="text-white/75">
                      {formatPlaybackTime(duration)}
                    </span>
                  </span>
                </div>

                {/* Right Controls: Speed + Fullscreen */}
                <div className="flex items-center gap-1.5 sm:gap-2 relative">
                  <div className="relative">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const next = !isSpeedMenuOpen;
                        playerStateRef.current.isSpeedMenuOpen = next;
                        setIsSpeedMenuOpen(next);
                        if (next) {
                          clearHideTimer();
                          setShowControls(true);
                        } else {
                          revealControls();
                        }
                      }}
                      aria-label="Playback speed"
                      aria-expanded={isSpeedMenuOpen}
                      aria-haspopup="menu"
                      title="Playback speed"
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono font-semibold text-white transition-colors cursor-pointer"
                    >
                      {playbackRate}x
                    </button>

                    {isSpeedMenuOpen && (
                      <div
                        role="menu"
                        aria-label="Playback speed options"
                        className="absolute bottom-full right-0 mb-2 w-24 py-1 rounded-xl bg-panel/95 dark:bg-surface-container/95 backdrop-blur-md border border-outline-variant/60 shadow-level-3 z-40"
                      >
                        {PLAYBACK_SPEEDS.map((rate) => {
                          const active = playbackRate === rate;
                          return (
                            <button
                              key={rate}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              data-allow-native-space="true"
                              onClick={() => handleSpeedSelect(rate)}
                              className={`w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between transition-colors cursor-pointer ${
                                active
                                  ? "text-brand-orange font-bold bg-brand-orange/12"
                                  : "text-text-main hover:bg-card dark:hover:bg-surface-container-high"
                              }`}
                            >
                              <span>{rate}x</span>
                              {active && (
                                <span className="w-1.5 h-1.5 rounded-full bg-brand-orange" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void toggleFullscreen()}
                    aria-label={
                      isFullscreen ? "Exit fullscreen" : "Enter fullscreen"
                    }
                    title={isFullscreen ? "Exit fullscreen (F)" : "Fullscreen (F)"}
                    className="p-2 rounded-lg hover:bg-white/15 transition-colors cursor-pointer shrink-0"
                  >
                    {isFullscreen ? (
                      <FaCompress className="text-xs sm:text-sm" />
                    ) : (
                      <FaExpand className="text-xs sm:text-sm" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const DemoVideoModal = ({ isOpen, onClose, onGetStarted }) => {
  if (!isOpen) return null;
  return <DemoVideoPlayerDialog onClose={onClose} onGetStarted={onGetStarted} />;
};

export default DemoVideoModal;