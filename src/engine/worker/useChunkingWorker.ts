import { useState, useEffect, useRef, useCallback } from 'react';
import { ChunkingConfig, ChunkingResult } from '../types';
import { executeChunking } from '../chunkers';
import { ChunkWorkerRequest, ChunkWorkerResponse } from './chunking.worker';

export interface UseChunkingWorkerResult {
  result: ChunkingResult;
  isProcessing: boolean;
  error: string | null;
}

const WATCHDOG_TIMEOUT_MS = 30000;

/**
 * Custom React hook that offloads document chunking and BPE tokenization
 * to a dedicated background Web Worker with latest-wins queue scheduling,
 * ensuring the UI stays completely fluid at 60-120 FPS during slider dragging.
 */
export function useChunkingWorker(
  text: string,
  config: ChunkingConfig
): UseChunkingWorkerResult {
  // Synchronous initial result so first frame renders with valid state
  const [result, setResult] = useState<ChunkingResult>(() => {
    try {
      return executeChunking(text, config);
    } catch {
      return {
        strategy: config.strategy,
        chunks: [],
        totalChars: 0,
        totalTokens: 0,
        totalChunkTokens: 0,
        avgTokensPerChunk: 0,
        minTokensPerChunk: 0,
        maxTokensPerChunk: 0,
        estimatedCostUsd: 0,
        executionTimeMs: 0,
      };
    }
  });

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef<number>(0);
  const isWorkerBusyRef = useRef<boolean>(false);
  const pendingPayloadRef = useRef<{ text: string; config: ChunkingConfig } | null>(null);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearWatchdog = useCallback(() => {
    if (watchdogTimerRef.current !== null) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  }, []);

  const dispatchToWorker = useCallback((reqText: string, reqConfig: ChunkingConfig) => {
    if (!workerRef.current) return;

    if (isWorkerBusyRef.current) {
      // Worker is currently calculating; stage latest parameters without clogging worker event queue
      pendingPayloadRef.current = { text: reqText, config: reqConfig };
      return;
    }

    isWorkerBusyRef.current = true;
    const nextId = ++requestIdRef.current;
    setIsProcessing(true);
    setError(null);

    const request: ChunkWorkerRequest = {
      id: nextId,
      text: reqText,
      config: reqConfig,
    };

    clearWatchdog();
    watchdogTimerRef.current = setTimeout(() => {
      if (requestIdRef.current === nextId) {
        console.error(`Chunking worker timed out after ${WATCHDOG_TIMEOUT_MS / 1000}s. Terminating and recovering.`);
        isWorkerBusyRef.current = false;
        pendingPayloadRef.current = null;
        if (workerRef.current) {
          workerRef.current.terminate();
          workerRef.current = createWorkerInstance();
        }
        setIsProcessing(false);
        setError('Chunking worker timed out after 30 seconds; worker was restarted to protect responsiveness.');
      }
    }, WATCHDOG_TIMEOUT_MS);

    workerRef.current.postMessage(request);
  }, [clearWatchdog]);

  const createWorkerInstance = useCallback((): Worker | null => {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      return null;
    }

    try {
      const worker = new Worker(
        new URL('./chunking.worker.ts', import.meta.url),
        { type: 'module' }
      );

      worker.onmessage = (event: MessageEvent<ChunkWorkerResponse>) => {
        const { id, result: workerResult, error: workerError } = event.data;
        isWorkerBusyRef.current = false;

        // Apply result if this matches the latest dispatched ID
        if (id === requestIdRef.current) {
          clearWatchdog();
          setIsProcessing(false);

          if (workerError) {
            setError(workerError);
          } else if (workerResult) {
            setResult(workerResult);
            setError(null);
          }
        }

        // If new parameter changes arrived while worker was busy, immediately run latest state
        if (pendingPayloadRef.current) {
          const next = pendingPayloadRef.current;
          pendingPayloadRef.current = null;
          dispatchToWorker(next.text, next.config);
        }
      };

      worker.onerror = (err) => {
        console.error('Chunking Worker runtime error:', err);
        isWorkerBusyRef.current = false;
        pendingPayloadRef.current = null;
        clearWatchdog();
        setError(err.message || 'Worker thread encountered an unhandled error.');
        setIsProcessing(false);
      };

      return worker;
    } catch (e) {
      console.warn('Web Worker initialization failed; falling back to main-thread execution:', e);
      return null;
    }
  }, [clearWatchdog, dispatchToWorker]);

  // Initialize Web Worker instance on mount
  useEffect(() => {
    const worker = createWorkerInstance();
    workerRef.current = worker;

    return () => {
      clearWatchdog();
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, [createWorkerInstance, clearWatchdog]);

  // Dispatch chunking request whenever input text or parameters change
  useEffect(() => {
    if (workerRef.current) {
      dispatchToWorker(text, config);
    } else {
      // Synchronous fallback for test/unsupported environments
      try {
        const directResult = executeChunking(text, config);
        setResult(directResult);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsProcessing(false);
      }
    }
  }, [text, config, dispatchToWorker]);

  return { result, isProcessing, error };
}
