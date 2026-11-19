'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import {
  activitiesApi,
  ApiError,
  commentsApi,
  labelsApi,
  subtasksApi,
  tasksApi,
  uploadFileToPresignedUrl,
} from '@/lib/api';
import {
  formatDueDate,
  formatRelativeTime,
  formatTimestampDate,
  isTaskOverdue,
  plainDateToUtcIso,
  utcIsoToPlainDateString,
} from '@/lib/date';
import {
  attachDialogLightDismissFallback,
  closeTopLayerDialog,
  supportsTopLayerExit,
} from '@/lib/dialog';
import { TASK_PRIORITY_META, TASK_STATUS_COLUMNS } from '@/lib/permissions';
import type {
  CommentAttachmentInput,
  Label,
  MemberGroup,
  ProjectMember,
  ProjectRole,
  Task,
  TaskActivity,
  TaskComment,
  TaskPriority,
  TaskStatus,
} from '@/lib/types';
import {
  getAvatarToneClass,
  getContrastTextForHex,
  getInitials,
  getLabelChipStyle,
  LABEL_COLOR_PRESETS,
  resolveTaskAssignees,
} from '@/lib/ui-helpers';
import { AssigneePicker } from './assignee-picker';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

const MAX_COMMENT_ATTACHMENTS = 5;
const MAX_COMMENT_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const COMMENT_FILE_ACCEPT =
  'image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,application/json,application/zip,.docx,.xlsx,.pptx';
const ALLOWED_COMMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

interface PendingCommentFile {
  id: string;
  file: File;
  previewUrl: string | null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

interface TaskDetailDrawerProps {
  open: boolean;
  projectId: string;
  task: Task | null;
  members: ProjectMember[];
  groups?: MemberGroup[];
  labels: Label[];
  currentUserId?: string;
  currentRole?: ProjectRole;
  canUpdateTask: boolean;
  canDeleteTask: boolean;
  canComment: boolean;
  refreshTick?: number;
  onClose: () => void;
  onDeleteTask: (task: Task) => void;
  onTaskUpdated: (task: Task) => void;
  onLabelsChanged: (labels: Label[]) => void;
}

function TaskDetailContent({
  open,
  projectId,
  task,
  members,
  groups = [],
  labels,
  currentUserId,
  currentRole,
  canUpdateTask,
  canDeleteTask,
  canComment,
  refreshTick = 0,
  titleId,
  onClose,
  onDeleteTask,
  onTaskUpdated,
  onLabelsChanged,
}: Omit<TaskDetailDrawerProps, 'task'> & {
  task: Task;
  titleId: string;
}) {
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [isUpdatingField, setIsUpdatingField] = useState(false);

  const [draftTitle, setDraftTitle] = useState(task.title);
  const [draftDescription, setDraftDescription] = useState(
    task.description ?? '',
  );
  const [isSavingDetails, setIsSavingDetails] = useState(false);

  const [togglingLabelId, setTogglingLabelId] = useState<string | null>(null);
  const [deletingLabelId, setDeletingLabelId] = useState<string | null>(null);

  const [isAddLabelOpen, setIsAddLabelOpen] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState<string>(
    LABEL_COLOR_PRESETS[0].hex,
  );
  const [isCreatingLabel, setIsCreatingLabel] = useState(false);

  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [isCreatingSubtask, setIsCreatingSubtask] = useState(false);
  const [busySubtaskId, setBusySubtaskId] = useState<string | null>(null);

  const [comments, setComments] = useState<TaskComment[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [pendingFiles, setPendingFiles] = useState<PendingCommentFile[]>([]);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [commentSubmitStage, setCommentSubmitStage] = useState<
    'idle' | 'uploading' | 'posting'
  >('idle');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentContent, setEditingCommentContent] = useState('');
  const [busyCommentId, setBusyCommentId] = useState<string | null>(null);

  const commentFileInputRef = useRef<HTMLInputElement>(null);
  const pendingFilesRef = useRef<PendingCommentFile[]>([]);

  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);

  useEffect(() => {
    return () => {
      for (const item of pendingFilesRef.current) {
        if (item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
    };
  }, []);

  const [activities, setActivities] = useState<TaskActivity[]>([]);
  const [isLoadingActivities, setIsLoadingActivities] = useState(true);
  const [hasMoreActivities, setHasMoreActivities] = useState(false);
  const [isLoadingMoreActivities, setIsLoadingMoreActivities] = useState(false);

  const statusSelectId = useId();
  const prioritySelectId = useId();
  const dueDateInputId = useId();
  const descriptionInputId = useId();
  const newLabelInputId = useId();
  const newSubtaskInputId = useId();
  const newCommentInputId = useId();

  const refreshActivities = useCallback(async () => {
    try {
      const rows = await activitiesApi.list(projectId, task.id, {
        skip: 0,
        take: 11,
      });
      setActivities(rows.slice(0, 10));
      setHasMoreActivities(rows.length > 10);
    } catch {
      // Non-blocking activity refresh
    }
  }, [projectId, task.id]);

  const handleLoadMoreActivities = async () => {
    if (isLoadingMoreActivities) {
      return;
    }
    setIsLoadingMoreActivities(true);
    try {
      const rows = await activitiesApi.list(projectId, task.id, {
        skip: activities.length,
        take: 11,
      });
      const nextChunk = rows.slice(0, 10);
      setActivities((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        return [...prev, ...nextChunk.filter((a) => !seen.has(a.id))];
      });
      setHasMoreActivities(rows.length > 10);
    } catch (err) {
      setDrawerError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load more activity.',
      );
    } finally {
      setIsLoadingMoreActivities(false);
    }
  };

  useEffect(() => {
    if (!open) {
      return;
    }

    const controller = new AbortController();

    async function loadDetails() {
      try {
        const [commentsData, activitiesData] = await Promise.all([
          commentsApi.list(projectId, task.id, controller.signal),
          activitiesApi.list(projectId, task.id, {
            skip: 0,
            take: 11,
            signal: controller.signal,
          }),
        ]);
        if (!controller.signal.aborted) {
          setComments(commentsData);
          setActivities(activitiesData.slice(0, 10));
          setHasMoreActivities(activitiesData.length > 10);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!controller.signal.aborted) {
          setDrawerError(
            err instanceof ApiError
              ? err.message
              : 'Failed to load task activity and comments.',
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingComments(false);
          setIsLoadingActivities(false);
        }
      }
    }

    void loadDetails();

    return () => {
      controller.abort();
    };
  }, [open, projectId, task.id, refreshTick]);

  const handleFieldUpdate = async (
    patch: Partial<{
      status: TaskStatus;
      priority: TaskPriority;
      dueDate: string | null;
      assigneeIds: string[];
      labelIds: string[];
    }>,
  ) => {
    setDrawerError(null);
    setIsUpdatingField(true);
    try {
      const updated = await tasksApi.update(projectId, task.id, patch);
      onTaskUpdated(updated);
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to update task.',
      );
    } finally {
      setIsUpdatingField(false);
    }
  };

  const isDetailsDirty =
    draftTitle !== task.title || draftDescription !== (task.description ?? '');

  const handleSaveDetails = async () => {
    if (!canUpdateTask || isSavingDetails) {
      return;
    }
    const trimmedTitle = draftTitle.trim();
    if (!trimmedTitle) {
      setDrawerError('Task title cannot be empty.');
      return;
    }
    if (trimmedTitle.length > 200) {
      setDrawerError('Task title must be 200 characters or fewer.');
      return;
    }

    setDrawerError(null);
    setIsSavingDetails(true);
    try {
      const updated = await tasksApi.update(projectId, task.id, {
        title: trimmedTitle,
        description: draftDescription.trim() || null,
      });
      setDraftTitle(updated.title);
      setDraftDescription(updated.description ?? '');
      onTaskUpdated(updated);
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to save task details.',
      );
    } finally {
      setIsSavingDetails(false);
    }
  };

  const handleCancelDetails = () => {
    setDraftTitle(task.title);
    setDraftDescription(task.description ?? '');
    setDrawerError(null);
  };

  const handleDueDateChange = async (nextDate: string) => {
    if (!canUpdateTask || isUpdatingField) {
      return;
    }
    if (!nextDate) {
      await handleFieldUpdate({ dueDate: null });
      return;
    }
    const iso = await plainDateToUtcIso(nextDate);
    await handleFieldUpdate({ dueDate: iso });
  };

  const handleToggleLabel = async (labelId: string) => {
    if (!canUpdateTask || togglingLabelId) {
      return;
    }
    const currentIds = task.labels.map((l) => l.id);
    const exists = currentIds.includes(labelId);
    const nextIds = exists
      ? currentIds.filter((id) => id !== labelId)
      : [...currentIds, labelId];

    setDrawerError(null);
    setTogglingLabelId(labelId);
    try {
      const updated = await tasksApi.update(projectId, task.id, {
        labelIds: nextIds,
      });
      onTaskUpdated(updated);
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to update labels.',
      );
    } finally {
      setTogglingLabelId(null);
    }
  };

  const handleCreateLabel = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newLabelName.trim();
    if (!trimmed || isCreatingLabel) {
      return;
    }

    setDrawerError(null);
    setIsCreatingLabel(true);
    try {
      const created = await labelsApi.create(projectId, {
        name: trimmed,
        color: newLabelColor,
      });
      const nextLabels = [...labels, created].sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      onLabelsChanged(nextLabels);
      setNewLabelName('');
      setIsAddLabelOpen(false);
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to create label.',
      );
    } finally {
      setIsCreatingLabel(false);
    }
  };

  const handleDeleteLabel = async (label: Label) => {
    if (!canUpdateTask || deletingLabelId) {
      return;
    }
    setDrawerError(null);
    setDeletingLabelId(label.id);
    try {
      await labelsApi.remove(projectId, label.id);
      onLabelsChanged(labels.filter((l) => l.id !== label.id));
      if (task.labels.some((l) => l.id === label.id)) {
        onTaskUpdated({
          ...task,
          labels: task.labels.filter((l) => l.id !== label.id),
        });
      }
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to delete label.',
      );
    } finally {
      setDeletingLabelId(null);
    }
  };

  const handleCreateSubtask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed || isCreatingSubtask) {
      return;
    }

    setDrawerError(null);
    setIsCreatingSubtask(true);
    try {
      const created = await subtasksApi.create(projectId, task.id, {
        title: trimmed,
      });
      onTaskUpdated({
        ...task,
        subtasks: [...(task.subtasks ?? []), created],
      });
      setNewSubtaskTitle('');
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to add subtask.',
      );
    } finally {
      setIsCreatingSubtask(false);
    }
  };

  const handleToggleSubtask = async (
    subtaskId: string,
    nextCompleted: boolean,
  ) => {
    if (!canUpdateTask || busySubtaskId) {
      return;
    }
    setDrawerError(null);
    setBusySubtaskId(subtaskId);
    try {
      const updated = await subtasksApi.update(projectId, task.id, subtaskId, {
        completed: nextCompleted,
      });
      onTaskUpdated({
        ...task,
        subtasks: task.subtasks.map((st) =>
          st.id === updated.id ? updated : st,
        ),
      });
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to update subtask.',
      );
    } finally {
      setBusySubtaskId(null);
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    if (!canUpdateTask || busySubtaskId) {
      return;
    }
    setDrawerError(null);
    setBusySubtaskId(subtaskId);
    try {
      await subtasksApi.remove(projectId, task.id, subtaskId);
      onTaskUpdated({
        ...task,
        subtasks: task.subtasks.filter((st) => st.id !== subtaskId),
      });
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to remove subtask.',
      );
    } finally {
      setBusySubtaskId(null);
    }
  };

  const addPendingFiles = (incomingFiles: File[]) => {
    const remainingSlots = MAX_COMMENT_ATTACHMENTS - pendingFiles.length;
    if (remainingSlots <= 0) {
      setDrawerError(
        `You can attach up to ${MAX_COMMENT_ATTACHMENTS} files per comment.`,
      );
      return;
    }

    const validFiles: File[] = [];
    let validationError: string | null = null;

    for (const file of incomingFiles) {
      if (file.size <= 0) {
        validationError ??= `"${file.name}" is empty and cannot be attached.`;
        continue;
      }
      if (file.size > MAX_COMMENT_ATTACHMENT_BYTES) {
        validationError ??= `"${file.name}" exceeds the 10 MB file size limit.`;
        continue;
      }
      if (!ALLOWED_COMMENT_MIME_TYPES.has(file.type)) {
        validationError ??= `"${file.name}" has an unsupported file type.`;
        continue;
      }
      validFiles.push(file);
    }

    const filesToAdd = validFiles.slice(0, remainingSlots);
    if (validFiles.length > remainingSlots) {
      validationError ??= `You can attach up to ${MAX_COMMENT_ATTACHMENTS} files per comment.`;
    }

    if (validationError) {
      setDrawerError(validationError);
    } else if (filesToAdd.length > 0) {
      setDrawerError(null);
    }

    if (filesToAdd.length === 0) {
      return;
    }

    const nextItems: PendingCommentFile[] = filesToAdd.map((file) => ({
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
      file,
      previewUrl: file.type.startsWith('image/')
        ? URL.createObjectURL(file)
        : null,
    }));

    setPendingFiles((prev) => [...prev, ...nextItems]);
  };

  const handleCommentFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      addPendingFiles(files);
    }
    event.target.value = '';
  };

  const handleCommentPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(event.clipboardData?.items ?? []);
    const pastedImages: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          pastedImages.push(file);
        }
      }
    }
    if (pastedImages.length > 0) {
      event.preventDefault();
      addPendingFiles(pastedImages);
    }
  };

  const handleRemovePendingFile = (id: string) => {
    setPendingFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleCreateComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newComment.trim();
    if ((!trimmed && pendingFiles.length === 0) || isPostingComment) {
      return;
    }

    setDrawerError(null);
    setIsPostingComment(true);
    try {
      const uploadedAttachments: CommentAttachmentInput[] = [];
      if (pendingFiles.length > 0) {
        setCommentSubmitStage('uploading');
        for (const item of pendingFiles) {
          const { uploadUrl, storageKey } =
            await commentsApi.presignAttachment(projectId, task.id, {
              fileName: item.file.name,
              mimeType: item.file.type,
              size: item.file.size,
            });
          await uploadFileToPresignedUrl(uploadUrl, item.file);
          uploadedAttachments.push({
            fileName: item.file.name,
            mimeType: item.file.type,
            size: item.file.size,
            storageKey,
          });
        }
      }

      setCommentSubmitStage('posting');
      const created = await commentsApi.create(projectId, task.id, {
        ...(trimmed ? { content: trimmed } : {}),
        ...(uploadedAttachments.length > 0
          ? { attachments: uploadedAttachments }
          : {}),
      });
      setComments((prev) => [...prev, created]);
      setNewComment('');
      for (const item of pendingFiles) {
        if (item.previewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      setPendingFiles([]);
      if (commentFileInputRef.current) {
        commentFileInputRef.current.value = '';
      }
      onTaskUpdated({
        ...task,
        commentCount: task.commentCount + 1,
      });
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Failed to post comment.',
      );
    } finally {
      setIsPostingComment(false);
      setCommentSubmitStage('idle');
    }
  };

  const handleSaveCommentEdit = async (commentId: string) => {
    const trimmed = editingCommentContent.trim();
    if (!trimmed || busyCommentId) {
      return;
    }

    setDrawerError(null);
    setBusyCommentId(commentId);
    try {
      const updated = await commentsApi.update(projectId, task.id, commentId, {
        content: trimmed,
      });
      setComments((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c)),
      );
      setEditingCommentId(null);
      setEditingCommentContent('');
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to update comment.',
      );
    } finally {
      setBusyCommentId(null);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (busyCommentId) {
      return;
    }
    setDrawerError(null);
    setBusyCommentId(commentId);
    try {
      await commentsApi.remove(projectId, task.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onTaskUpdated({
        ...task,
        commentCount: Math.max(0, task.commentCount - 1),
      });
      void refreshActivities();
    } catch (err) {
      setDrawerError(
        err instanceof ApiError ? err.message : 'Failed to delete comment.',
      );
    } finally {
      setBusyCommentId(null);
    }
  };

  const sortedSubtasks = [...(task.subtasks ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const completedSubtasksCount = sortedSubtasks.filter((s) => s.completed).length;
  const subtaskPct =
    sortedSubtasks.length > 0
      ? Math.round((completedSubtasksCount / sortedSubtasks.length) * 100)
      : 0;
  const overdue = isTaskOverdue(task.dueDate, task.status);
  const priorityMeta = TASK_PRIORITY_META[task.priority];
  const canModerateComments =
    currentRole === 'OWNER' || currentRole === 'ADMIN';

  return (
    <div className="flex min-h-full flex-col">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${priorityMeta.badgeClass}`}
              >
                {priorityMeta.label}
              </span>
              {overdue ? (
                <span className="inline-flex items-center rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300">
                  Overdue
                </span>
              ) : null}
              {isUpdatingField ? (
                <span className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400">
                  <SpinnerIcon className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </span>
              ) : null}
            </div>
            {canUpdateTask ? (
              <>
                <h2 id={titleId} className="sr-only">
                  {task.title}
                </h2>
                <input
                  type="text"
                  aria-label="Task title"
                  maxLength={200}
                  value={draftTitle}
                  disabled={isSavingDetails}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) {
                        return;
                      }
                      e.preventDefault();
                      if (isDetailsDirty) {
                        void handleSaveDetails();
                      }
                    } else if (e.key === 'Escape' && isDetailsDirty) {
                      e.stopPropagation();
                      handleCancelDetails();
                    }
                  }}
                  className="-mx-2 w-[calc(100%+1rem)] rounded-lg border border-transparent bg-transparent px-2 py-1 text-lg font-semibold leading-snug text-slate-900 transition-colors hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 sm:text-xl dark:text-zinc-50 dark:hover:border-zinc-700 dark:focus:border-indigo-400 dark:focus:bg-zinc-950"
                />
              </>
            ) : (
              <h2
                id={titleId}
                className="text-lg font-semibold leading-snug text-slate-900 sm:text-xl dark:text-zinc-50"
              >
                {task.title}
              </h2>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canDeleteTask ? (
              <button
                type="button"
                onClick={() => onDeleteTask(task)}
                className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-900/60 dark:bg-zinc-900 dark:text-red-400 dark:hover:bg-red-950/60"
              >
                Delete
              </button>
            ) : null}

            <button
              type="button"
              aria-label="Close task details"
              onClick={onClose}
              className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-indigo-400"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-5 w-5"
              >
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-7 p-6">
        {drawerError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
          >
            <ErrorIcon />
            <span>{drawerError}</span>
          </div>
        ) : null}

        {/* Description */}
        <section aria-label="Task description" className="space-y-2">
          <label
            htmlFor={descriptionInputId}
            className="block text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-zinc-400"
          >
            Description
          </label>
          {canUpdateTask ? (
            <div className="space-y-2">
              <textarea
                id={descriptionInputId}
                rows={3}
                maxLength={2000}
                placeholder="Add acceptance criteria, notes, or links..."
                value={draftDescription}
                disabled={isSavingDetails}
                onChange={(e) => setDraftDescription(e.target.value)}
                className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-zinc-700 dark:focus:border-indigo-400"
              />
              {isDetailsDirty ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingDetails}
                    onClick={() => void handleSaveDetails()}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
                  >
                    {isSavingDetails ? <SpinnerIcon /> : null}
                    <span>{isSavingDetails ? 'Saving...' : 'Save details'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSavingDetails}
                    onClick={handleCancelDetails}
                    className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
            </div>
          ) : task.description ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-zinc-300">
              {task.description}
            </p>
          ) : (
            <p className="text-sm text-slate-400 italic dark:text-zinc-500">
              No description added yet.
            </p>
          )}
        </section>

        {/* Interactive Fields */}
        <section
          aria-label="Task properties"
          className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-950/60"
        >
          <div>
            <label
              htmlFor={statusSelectId}
              className="mb-1 block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
            >
              Status
            </label>
            <select
              id={statusSelectId}
              value={task.status}
              disabled={!canUpdateTask || isUpdatingField}
              onChange={(e) =>
                void handleFieldUpdate({ status: e.target.value as TaskStatus })
              }
              className="min-h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-65 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
            >
              {TASK_STATUS_COLUMNS.map((col) => (
                <option key={col.value} value={col.value}>
                  {col.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={prioritySelectId}
              className="mb-1 block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
            >
              Priority
            </label>
            <select
              id={prioritySelectId}
              value={task.priority}
              disabled={!canUpdateTask || isUpdatingField}
              onChange={(e) =>
                void handleFieldUpdate({
                  priority: e.target.value as TaskPriority,
                })
              }
              className="min-h-10 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-65 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
            >
              {(Object.keys(TASK_PRIORITY_META) as TaskPriority[]).map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor={dueDateInputId}
              className="mb-1 block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
            >
              Due Date
            </label>
            {canUpdateTask ? (
              <div className="flex items-center gap-2">
                <input
                  id={dueDateInputId}
                  type="date"
                  value={task.dueDate ? utcIsoToPlainDateString(task.dueDate) : ''}
                  disabled={isUpdatingField}
                  onChange={(e) => void handleDueDateChange(e.target.value)}
                  className={`min-h-10 flex-1 rounded-xl border px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-65 ${
                    overdue
                      ? 'border-red-300 bg-red-50 font-medium text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300'
                      : 'border-slate-300 bg-white text-slate-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50'
                  }`}
                />
                {task.dueDate ? (
                  <button
                    type="button"
                    disabled={isUpdatingField}
                    onClick={() => void handleDueDateChange('')}
                    className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            ) : (
              <p
                className={`min-h-10 flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm ${
                  overdue
                    ? 'border-red-300 bg-red-50 font-medium text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
                }`}
              >
                <span>
                  {task.dueDate ? formatDueDate(task.dueDate) : 'No due date'}
                </span>
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <AssigneePicker
              members={members}
              groups={groups}
              selectedIds={resolveTaskAssignees(task, members).map((u) => u.id)}
              disabled={!canUpdateTask || isUpdatingField}
              onChange={(nextIds) =>
                void handleFieldUpdate({ assigneeIds: nextIds })
              }
            />
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/80 pt-2.5 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
            <span>Created by {task.creator.name}</span>
            <span aria-hidden="true">•</span>
            <span title={formatTimestampDate(task.updatedAt)}>
              Updated {formatRelativeTime(task.updatedAt)}
            </span>
          </div>
        </section>

        {/* Labels */}
        <section aria-label="Labels" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-zinc-400">
              Labels
            </h3>
            {canUpdateTask ? (
              <button
                type="button"
                onClick={() => setIsAddLabelOpen((prev) => !prev)}
                className="inline-flex min-h-8 cursor-pointer items-center rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
              >
                {isAddLabelOpen ? 'Cancel' : '+ Add label'}
              </button>
            ) : null}
          </div>

          {labels.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              No project labels yet.
              {canUpdateTask ? ' Create one to categorize tasks.' : ''}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {labels.map((label) => {
                const isAssigned = task.labels.some((l) => l.id === label.id);
                const isBusy =
                  togglingLabelId === label.id || deletingLabelId === label.id;

                return (
                  <div
                    key={label.id}
                    style={getLabelChipStyle(label.color)}
                    className={`inline-flex items-center rounded-full border text-xs font-medium transition-all ${
                      isAssigned
                        ? 'ring-2 ring-indigo-500/70 ring-offset-1 dark:ring-indigo-400/70 dark:ring-offset-zinc-900'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    {canUpdateTask ? (
                      <button
                        type="button"
                        aria-pressed={isAssigned}
                        disabled={isBusy}
                        onClick={() => void handleToggleLabel(label.id)}
                        className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-l-full px-2.5 py-0.5 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed dark:text-zinc-100"
                      >
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: label.color }}
                        />
                        <span>{label.name}</span>
                        {isAssigned ? (
                          <span
                            aria-hidden="true"
                            className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300"
                          >
                            ✓
                          </span>
                        ) : null}
                      </button>
                    ) : (
                      <span
                        className={`inline-flex min-h-7 items-center gap-1.5 px-2.5 py-0.5 text-slate-900 dark:text-zinc-100 ${
                          !isAssigned ? 'hidden' : ''
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: label.color }}
                        />
                        <span>{label.name}</span>
                      </span>
                    )}

                    {canUpdateTask ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`Delete label ${label.name}`}
                        title={`Delete label ${label.name}`}
                        onClick={() => void handleDeleteLabel(label)}
                        className="inline-flex h-7 w-6 cursor-pointer items-center justify-center rounded-r-full pr-1 text-slate-500 transition-colors hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed dark:text-zinc-400 dark:hover:text-red-400"
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {canUpdateTask && isAddLabelOpen ? (
            <form
              onSubmit={handleCreateLabel}
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/70"
            >
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={newLabelInputId} className="visually-hidden">
                  Label name
                </label>
                <input
                  id={newLabelInputId}
                  type="text"
                  maxLength={40}
                  required
                  placeholder="Label name (e.g. Frontend)"
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  className="min-h-9 min-w-44 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
                />
                <button
                  type="submit"
                  disabled={isCreatingLabel || !newLabelName.trim()}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {isCreatingLabel ? <SpinnerIcon className="h-3.5 w-3.5" /> : null}
                  <span>Create</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-600 dark:text-zinc-400">
                  Color:
                </span>
                {LABEL_COLOR_PRESETS.map((preset) => {
                  const selected = newLabelColor === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      aria-label={`Select ${preset.name} color`}
                      aria-pressed={selected}
                      onClick={() => setNewLabelColor(preset.hex)}
                      style={{
                        backgroundColor: preset.hex,
                        color: getContrastTextForHex(preset.hex),
                      }}
                      className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[11px] font-bold transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
                        selected ? 'scale-110 ring-2 ring-slate-900 ring-offset-1 dark:ring-white dark:ring-offset-zinc-900' : ''
                      }`}
                    >
                      {selected ? '✓' : null}
                    </button>
                  );
                })}
              </div>
            </form>
          ) : null}
        </section>

        {/* Subtasks Checklist */}
        <section aria-label="Subtasks" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-zinc-400">
              Subtasks
            </h3>
            {sortedSubtasks.length > 0 ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                {completedSubtasksCount}/{sortedSubtasks.length}
              </span>
            ) : null}
          </div>

          {sortedSubtasks.length > 0 ? (
            <div
              aria-hidden="true"
              className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800"
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width] duration-200"
                style={{ width: `${subtaskPct}%` }}
              />
            </div>
          ) : null}

          {sortedSubtasks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              No subtasks yet.
            </p>
          ) : (
            <ul role="list" className="space-y-1.5">
              {sortedSubtasks.map((subtask) => {
                const isBusy = busySubtaskId === subtask.id;
                return (
                  <li
                    key={subtask.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950/60"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={subtask.completed}
                        disabled={!canUpdateTask || isBusy}
                        onChange={() =>
                          void handleToggleSubtask(
                            subtask.id,
                            !subtask.completed,
                          )
                        }
                        className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-400 text-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed"
                      />
                      <span
                        className={`truncate text-sm ${
                          subtask.completed
                            ? 'text-slate-400 line-through dark:text-zinc-500'
                            : 'text-slate-800 dark:text-zinc-200'
                        }`}
                      >
                        {subtask.title}
                      </span>
                    </label>

                    {canUpdateTask ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`Remove subtask ${subtask.title}`}
                        onClick={() => void handleDeleteSubtask(subtask.id)}
                        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed dark:text-zinc-500 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        ×
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {canUpdateTask ? (
            <form onSubmit={handleCreateSubtask} className="flex gap-2">
              <label htmlFor={newSubtaskInputId} className="visually-hidden">
                Add a subtask
              </label>
              <input
                id={newSubtaskInputId}
                type="text"
                maxLength={200}
                placeholder="Add a subtask..."
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                className="min-h-9 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
              />
              <button
                type="submit"
                disabled={isCreatingSubtask || !newSubtaskTitle.trim()}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                {isCreatingSubtask ? (
                  <SpinnerIcon className="h-3.5 w-3.5" />
                ) : null}
                <span>Add</span>
              </button>
            </form>
          ) : null}
        </section>

        {/* Comments */}
        <section aria-label="Comments" className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-zinc-400">
              Comments ({comments.length || task.commentCount})
            </h3>
          </div>

          {isLoadingComments ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
              <SpinnerIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Loading comments...</span>
            </div>
          ) : comments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              No comments yet. Start the discussion below.
            </p>
          ) : (
            <ul role="list" className="space-y-3">
              {comments.map((comment) => {
                const isAuthor = comment.authorId === currentUserId;
                const canDelete = isAuthor || canModerateComments;
                const isEditing = editingCommentId === comment.id;
                const isBusy = busyCommentId === comment.id;

                return (
                  <li
                    key={comment.id}
                    className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${getAvatarToneClass(
                            comment.authorId,
                          )}`}
                        >
                          {getInitials(
                            comment.author.name,
                            comment.author.email,
                          )}
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                            {comment.author.name}
                          </p>
                          <p
                            title={formatTimestampDate(comment.createdAt)}
                            className="text-[11px] text-slate-500 dark:text-zinc-400"
                          >
                            {formatRelativeTime(comment.createdAt)}
                            {comment.updatedAt !== comment.createdAt
                              ? ' • edited'
                              : ''}
                          </p>
                        </div>
                      </div>

                      {!isEditing && (isAuthor || canDelete) ? (
                        <div className="flex items-center gap-1">
                          {isAuthor ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingCommentId(comment.id);
                                setEditingCommentContent(comment.content);
                              }}
                              className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                            >
                              Edit
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleDeleteComment(comment.id)
                              }
                              className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400 dark:hover:bg-red-950/60"
                            >
                              Delete
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    {isEditing ? (
                      <div className="mt-2.5 space-y-2">
                        <textarea
                          rows={2}
                          maxLength={2000}
                          value={editingCommentContent}
                          onChange={(e) =>
                            setEditingCommentContent(e.target.value)
                          }
                          aria-label="Edit comment"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCommentId(null);
                              setEditingCommentContent('');
                            }}
                            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || !editingCommentContent.trim()}
                            onClick={() =>
                              void handleSaveCommentEdit(comment.id)
                            }
                            className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 space-y-2.5">
                        {comment.content ? (
                          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-zinc-300">
                            {comment.content}
                          </p>
                        ) : null}

                        {comment.attachments &&
                        comment.attachments.length > 0 ? (
                          <div className="flex flex-wrap gap-2.5">
                            {comment.attachments.map((att) =>
                              att.mimeType.startsWith('image/') && att.url ? (
                                <a
                                  key={att.id}
                                  href={att.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block w-fit overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={att.url}
                                    alt={att.fileName}
                                    className="max-h-56 w-auto rounded-xl border border-slate-200 bg-white object-contain dark:border-zinc-700 dark:bg-zinc-900"
                                  />
                                </a>
                              ) : (
                                <a
                                  key={att.id}
                                  href={att.url ?? '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download={att.fileName}
                                  className="inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
                                >
                                  <svg
                                    aria-hidden="true"
                                    viewBox="0 0 20 20"
                                    fill="currentColor"
                                    className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-400"
                                  >
                                    <path
                                      fillRule="evenodd"
                                      d="M4.5 2A1.5 1.5 0 0 0 3 3.5v13A1.5 1.5 0 0 0 4.5 18h11a1.5 1.5 0 0 0 1.5-1.5V7.621a1.5 1.5 0 0 0-.44-1.06l-4.12-4.122A1.5 1.5 0 0 0 11.378 2H4.5Zm4.75 6.75a.75.75 0 0 1 1.5 0v3.19l.72-.72a.75.75 0 1 1 1.06 1.06l-2 2a.75.75 0 0 1-1.06 0l-2-2a.75.75 0 1 1 1.06-1.06l.72.72V8.75Z"
                                      clipRule="evenodd"
                                    />
                                  </svg>
                                  <span className="truncate font-medium">
                                    {att.fileName}
                                  </span>
                                  <span className="shrink-0 text-[11px] text-slate-400 dark:text-zinc-500">
                                    {formatFileSize(att.size)}
                                  </span>
                                </a>
                              ),
                            )}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {canComment ? (
            <form onSubmit={handleCreateComment} className="space-y-2.5">
              <label htmlFor={newCommentInputId} className="visually-hidden">
                Add a comment
              </label>
              <textarea
                id={newCommentInputId}
                rows={2}
                maxLength={2000}
                placeholder="Write a comment or paste an image..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                onPaste={handleCommentPaste}
                className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
              />

              {pendingFiles.length > 0 ? (
                <ul
                  aria-label="Pending attachments"
                  className="flex flex-wrap gap-2"
                >
                  {pendingFiles.map((item) => (
                    <li
                      key={item.id}
                      className="flex max-w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      {item.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-8 w-8 shrink-0 rounded-md border border-slate-200 object-cover dark:border-zinc-700"
                        />
                      ) : (
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-400"
                        >
                          <path
                            fillRule="evenodd"
                            d="M15.621 4.379a3 3 0 0 0-4.242 0l-7 7a3 3 0 0 0 4.241 4.243h.001l.497-.5a.75.75 0 0 1 1.064 1.057l-.498.501-.002.002a4.5 4.5 0 0 1-6.364-6.364l7-7a4.5 4.5 0 0 1 6.368 6.36l-3.455 3.553A2.625 2.625 0 1 1 9.52 9.52l3.45-3.451a.75.75 0 1 1 1.061 1.06l-3.45 3.451a1.125 1.125 0 0 0 1.587 1.595l3.454-3.553a3 3 0 0 0 0-4.242Z"
                            clipRule="evenodd"
                          />
                        </svg>
                      )}
                      <div className="min-w-0">
                        <p className="max-w-36 truncate font-medium">
                          {item.file.name}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                          {formatFileSize(item.file.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isPostingComment}
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => handleRemovePendingFile(item.id)}
                        className="ml-0.5 inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                          className="h-3.5 w-3.5"
                        >
                          <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                        </svg>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              <input
                ref={commentFileInputRef}
                type="file"
                multiple
                accept={COMMENT_FILE_ACCEPT}
                onChange={handleCommentFileChange}
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={
                    isPostingComment ||
                    pendingFiles.length >= MAX_COMMENT_ATTACHMENTS
                  }
                  onClick={() => commentFileInputRef.current?.click()}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className="h-3.5 w-3.5"
                  >
                    <path
                      fillRule="evenodd"
                      d="M15.621 4.379a3 3 0 0 0-4.242 0l-7 7a3 3 0 0 0 4.241 4.243h.001l.497-.5a.75.75 0 0 1 1.064 1.057l-.498.501-.002.002a4.5 4.5 0 0 1-6.364-6.364l7-7a4.5 4.5 0 0 1 6.368 6.36l-3.455 3.553A2.625 2.625 0 1 1 9.52 9.52l3.45-3.451a.75.75 0 1 1 1.061 1.06l-3.45 3.451a1.125 1.125 0 0 0 1.587 1.595l3.454-3.553a3 3 0 0 0 0-4.242Z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span>Attach files</span>
                </button>

                <button
                  type="submit"
                  disabled={
                    isPostingComment ||
                    (!newComment.trim() && pendingFiles.length === 0)
                  }
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPostingComment ? (
                    <SpinnerIcon className="h-3.5 w-3.5" />
                  ) : null}
                  <span>
                    {commentSubmitStage === 'uploading'
                      ? 'Uploading...'
                      : commentSubmitStage === 'posting'
                        ? 'Posting...'
                        : 'Post comment'}
                  </span>
                </button>
              </div>
            </form>
          ) : null}
        </section>

        {/* Activity Timeline */}
        <section aria-label="Activity timeline" className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-zinc-400">
            Activity
          </h3>

          {isLoadingActivities ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
              <SpinnerIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Loading activity...</span>
            </div>
          ) : activities.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              No activity recorded yet.
            </p>
          ) : (
            <div className="space-y-3">
              <ol role="list" className="space-y-2.5">
                {activities.map((activity) => (
                  <li
                    key={activity.id}
                    className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-zinc-400"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${getAvatarToneClass(
                        activity.actorId,
                      )}`}
                    >
                      {getInitials(activity.actor.name, activity.actor.email)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug text-slate-700 dark:text-zinc-300">
                        <span className="font-semibold text-slate-900 dark:text-zinc-100">
                          {activity.actor.name}
                        </span>{' '}
                        {activity.details}
                      </p>
                      <p
                        title={formatTimestampDate(activity.createdAt)}
                        className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500"
                      >
                        {formatRelativeTime(activity.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              {hasMoreActivities ? (
                <button
                  type="button"
                  disabled={isLoadingMoreActivities}
                  onClick={() => void handleLoadMoreActivities()}
                  className="btn-interactive inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {isLoadingMoreActivities ? (
                    <SpinnerIcon className="h-3.5 w-3.5" />
                  ) : null}
                  <span>
                    {isLoadingMoreActivities ? 'Loading...' : 'Load more'}
                  </span>
                </button>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function TaskDetailDrawer({
  open,
  projectId,
  task,
  members,
  groups = [],
  labels,
  currentUserId,
  currentRole,
  canUpdateTask,
  canDeleteTask,
  canComment,
  refreshTick,
  onClose,
  onDeleteTask,
  onTaskUpdated,
  onLabelsChanged,
}: TaskDetailDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && task && !dialog.open) {
      dialog.removeAttribute('data-closing');
      dialog.showModal();
    } else if ((!open || !task) && dialog.open) {
      void closeTopLayerDialog(dialog);
    }
  }, [open, task]);

  // Route Esc / light-dismiss through animated fallback in Firefox and Safari
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const handleCancel = (event: Event) => {
      if (!supportsTopLayerExit()) {
        event.preventDefault();
        onClose();
      }
    };

    dialog.addEventListener('cancel', handleCancel);
    const detachFallback = attachDialogLightDismissFallback(dialog, onClose);

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      detachFallback();
    };
  }, [onClose]);

  const handleNativeClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.removeAttribute('data-closing');
      dialog.returnValue = '';
    }
    if (open) {
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleNativeClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="task-drawer ml-auto my-0 mr-0 h-dvh max-h-none max-w-none w-[min(100%,38rem)] overflow-y-auto border-l border-slate-200 bg-white p-0 text-slate-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
    >
      {task ? (
        <TaskDetailContent
          key={task.id}
          open={open}
          projectId={projectId}
          task={task}
          members={members}
          groups={groups}
          labels={labels}
          currentUserId={currentUserId}
          currentRole={currentRole}
          canUpdateTask={canUpdateTask}
          canDeleteTask={canDeleteTask}
          canComment={canComment}
          refreshTick={refreshTick}
          titleId={titleId}
          onClose={onClose}
          onDeleteTask={onDeleteTask}
          onTaskUpdated={onTaskUpdated}
          onLabelsChanged={onLabelsChanged}
        />
      ) : null}
    </dialog>
  );
}

