import { INVESTIGATION_WORKSPACES } from '../investigation-state.mjs';

// Consumer UI state in the current history entry. Never a second notebook,
// URL parameter, saved note, observation, source record or release decision.
export const NOTEBOOK_DESK_STATE_KEY = 'kfmNotebookDesk';
const workspaces = new Set(['all', ...INVESTIGATION_WORKSPACES.map(item => item.id)]);
const empty = () => ({ query: '', workspace: 'all' });
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value);

export function readNotebookDeskState(historyState) {
  const view = object(historyState) ? historyState[NOTEBOOK_DESK_STATE_KEY] : null;
  if (!object(view) || view.version !== 1 || typeof view.query !== 'string' || view.query.length > 200
    || !workspaces.has(view.workspace)) return empty();
  return { query: view.query, workspace: view.workspace, ...(identifier(view.returnId) ? { returnId: view.returnId } : {}) };
}

export function notebookDeskHistory(historyState, view) {
  if (!object(view) || typeof view.query !== 'string' || view.query.length > 200 || !workspaces.has(view.workspace)
    || view.returnId !== undefined && !identifier(view.returnId)) throw new Error('Invalid notebook desk state.');
  return { ...(object(historyState) ? historyState : {}), [NOTEBOOK_DESK_STATE_KEY]: {
    version: 1, query: view.query, workspace: view.workspace, ...(view.returnId ? { returnId: view.returnId } : {}),
  } };
}
