import { createContext, useContext } from 'react';
import type { Finding } from '../core/findings';

export interface ValidatorSent {
  projectId: string;
  versionId: string;
}

export interface ValidatorState {
  status: 'idle' | 'checking' | 'done';
  findings: Finding[];
  sent: ValidatorSent | null;
}

export const VALIDATOR_IDLE: ValidatorState = { status: 'idle', findings: [], sent: null };

export interface ValidatorApi {
  state: ValidatorState;
  set(state: ValidatorState): void;
  open(): void;
}

export const ValidatorContext = createContext<ValidatorApi | null>(null);

export function useValidator(): ValidatorApi {
  const api = useContext(ValidatorContext);
  if (!api) throw new Error('The Validator is not provided.');
  return api;
}
