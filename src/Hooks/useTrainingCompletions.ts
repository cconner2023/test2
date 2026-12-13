
import { useCallback, useEffect, useId, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { TrainingCompletionUI } from '../lib/trainingService';
import { useTrainingStore, acquireTraining } from '../stores/useTrainingStore';
import { useInvalidation } from '../stores/useInvalidationStore';
import { usePageVisibility } from './usePageVisibility';
import { useCalendarWrite } from './useCalendarWrite';
import { getTaskData } from '../Data/TrainingData';
import type { subjectAreaArray } from '../Types/CatTypes';

export type { TrainingCompletionUI } from '../lib/trainingService';


export function useTrainingCompletions() {
  const holderId = useId();
  const {
    completions,
    viewedTasks,
    isSyncing,
    pendingCount,
    algorithmRunCounts,
    isOwner,
    refresh,
    markTaskCompleted,
    submitTestEvaluation,
    deleteCompletionInStore,
    assignTask,
    markTaskViewed,
  } = useTrainingStore(useShallow((s) => ({
    completions: s.completions,
    viewedTasks: s.viewedTasks,
    isSyncing: s.isSyncing,
    pendingCount: s.pendingCount,
    algorithmRunCounts: s.algorithmRunCounts,
    isOwner: s.holders[0] === holderId,
    refresh: s.refresh,
    markTaskCompleted: s.markTaskCompleted,
    submitTestEvaluation: s.submitTestEvaluation,
    deleteCompletionInStore: s.deleteCompletion,
    assignTask: s.assignTask,
    markTaskViewed: s.markTaskViewed,
  })));

  useEffect(() => acquireTraining(holderId), [holderId]);

  const isPageVisible = usePageVisibility();

  const { deleteEvent: deleteCalendarEvent } = useCalendarWrite();


  const prevVisibleRef = useRef(true);
  useEffect(() => {
    if (isOwner && isPageVisible && !prevVisibleRef.current) {
      void refresh();
    }
    prevVisibleRef.current = isPageVisible;
  }, [isOwner, isPageVisible, refresh]);


  const isTaskCompleted = useCallback(
    (taskId: string): boolean => {
      return completions.some(
        (c) => c.trainingItemId === taskId && c.completionType === 'read'
      );
    },
    [completions]
  );

  const getLastRead = useCallback(
    (taskId: string): TrainingCompletionUI | undefined => {
      let latest: TrainingCompletionUI | undefined;
      for (const c of completions) {
        if (c.trainingItemId !== taskId || c.completionType !== 'read') continue;
        const at = c.completedAt ?? c.updatedAt;
        if (!latest || at > (latest.completedAt ?? latest.updatedAt)) latest = c;
      }
      return latest;
    },
    [completions]
  );

  const getTestResult = useCallback(
    (taskId: string): TrainingCompletionUI | undefined => {
      return completions.find(
        (c) => c.trainingItemId === taskId && c.completionType === 'test'
      );
    },
    [completions]
  );

  const getSubjectAreaProgress = useCallback(
    (area: subjectAreaArray): { viewed: number; completed: number; total: number } => {
      const tasks = area.options;
      let viewed = 0;
      let completed = 0;
      let total = 0;

      for (const task of tasks) {
        const hasData = !!getTaskData(task.icon);
        if (!hasData) continue;
        total++;

        const hasReadCompletion = completions.some(
          (c) => c.trainingItemId === task.icon && c.completionType === 'read'
        );
        if (hasReadCompletion) {
          completed++;
          viewed++;
        } else if (viewedTasks.has(task.icon)) {
          viewed++;
        }
      }

      return { viewed, completed, total };
    },
    [completions, viewedTasks]
  );


  const getAssignments = useCallback(
    (): TrainingCompletionUI[] => {
      return completions.filter((c) => c.completionType === 'assignment');
    },
    [completions]
  );

  const getPendingAssignments = useCallback(
    (): TrainingCompletionUI[] => {
      return completions.filter(
        (c) => c.completionType === 'assignment' && !c.completedAt
      );
    },
    [completions]
  );

  const getOverdueAssignments = useCallback(
    (): TrainingCompletionUI[] => {
      const now = new Date();
      return completions.filter(
        (c) =>
          c.completionType === 'assignment' &&
          !c.completedAt &&
          c.dueDate &&
          new Date(c.dueDate) < now
      );
    },
    [completions]
  );

  const isTaskAssigned = useCallback(
    (taskId: string): boolean => {
      return completions.some(
        (c) => c.trainingItemId === taskId && c.completionType === 'assignment'
      );
    },
    [completions]
  );

  const getAssignment = useCallback(
    (taskId: string): TrainingCompletionUI | undefined => {
      return completions.find(
        (c) => c.trainingItemId === taskId && c.completionType === 'assignment'
      );
    },
    [completions]
  );


  const deleteCompletion = useCallback(
    (completionId: string): void => deleteCompletionInStore(completionId, deleteCalendarEvent),
    [deleteCompletionInStore, deleteCalendarEvent]
  );


  const isTaskViewed = useCallback(
    (taskId: string): boolean => {
      return viewedTasks.has(taskId);
    },
    [viewedTasks]
  );

  const trainingGen = useInvalidation('training');
  const firstGenRef = useRef(trainingGen);
  useEffect(() => {
    if (!isOwner || trainingGen === firstGenRef.current) return;
    firstGenRef.current = trainingGen;
    void refresh();
  }, [trainingGen, isOwner, refresh]);

  return {
    completions,
    algorithmRunCounts,
    isTaskCompleted,
    getLastRead,
    getTestResult,
    getSubjectAreaProgress,
    markTaskCompleted,
    submitTestEvaluation,
    deleteCompletion,
    isTaskViewed,
    markTaskViewed,
    getAssignments,
    getPendingAssignments,
    getOverdueAssignments,
    isTaskAssigned,
    getAssignment,
    assignTask,
    isSyncing,
    pendingCount,
  };
}
