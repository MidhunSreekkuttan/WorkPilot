import { memo, useEffect } from "react";
import { FaCheckCircle, FaLock, FaSpinner, FaTimes } from "react-icons/fa";
import { GhostBtn, PrimaryBtn } from "../../../configs/UseBtn";
import { TASK_COMPLETE_CONFIRM_MESSAGE } from "../../../configs/taskHelpers";

const TaskStatusConfirmModal = memo(
  ({
    isOpen,
    taskTitle = "",
    taskShortCode = "",
    isPending = false,
    onCancel,
    onConfirm,
  }) => {
    useEffect(() => {
      if (!isOpen) return undefined;

      const handleKeyDown = (e) => {
        if (e.key === "Escape" && !isPending) {
          onCancel?.();
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
      };
    }, [isOpen, isPending, onCancel]);

    if (!isOpen) return null;

    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isPending) onCancel?.();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-complete-confirm-title"
        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-background/80 backdrop-blur-md"
      >
        <div className="relative w-full max-w-[40vw] bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden">
          <div className="px-6 pt-6 pb-4 flex items-center justify-between gap-3 border-b border-outline-variant/30">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand-emerald/15 border border-brand-emerald/30 text-brand-emerald flex items-center justify-center shrink-0">
                <FaCheckCircle className="text-base" />
              </div>
              <div className="min-w-0">
                <h3
                  id="task-complete-confirm-title"
                  className="text-headline-sm font-bold text-text-main"
                >
                  Submit Task for Review
                </h3>
                {taskShortCode && (
                  <p className="text-xs font-mono text-brand-orange">
                    #{taskShortCode}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close confirmation dialog"
              disabled={isPending}
              onClick={onCancel}
              className="text-text-muted hover:text-text-main p-1.5 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <FaTimes />
            </button>
          </div>

          <div className="p-6 flex flex-col gap-4">
            {taskTitle && (
              <p className="text-body-md font-semibold text-text-main bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/30">
                {taskTitle}
              </p>
            )}

            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-brand-orange/10 border border-brand-orange/25 text-body-sm text-text-main">
              <FaLock className="text-brand-orange text-xs mt-1 shrink-0" />
              <p>{TASK_COMPLETE_CONFIRM_MESSAGE}</p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-outline-variant/30">
              <GhostBtn
                type="button"
                disabled={isPending}
                onClick={onCancel}
                text="Cancel"
                className="px-4 py-2 rounded-lg"
              />
              <PrimaryBtn
                type="button"
                disabled={isPending}
                onClick={onConfirm}
                text={isPending ? "Submitting..." : "Submit for Review"}
                icon={
                  isPending ? (
                    <FaSpinner className="text-xs animate-spin" />
                  ) : (
                    <FaCheckCircle className="text-xs" />
                  )
                }
                position="left"
                className="px-4 py-2 rounded-lg text-xs disabled:opacity-60"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }
);

TaskStatusConfirmModal.displayName = "TaskStatusConfirmModal";

export default TaskStatusConfirmModal;