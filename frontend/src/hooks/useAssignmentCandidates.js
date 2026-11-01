import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
const EMPTY_CANDIDATES = [];

export default function useAssignmentCandidates(workspaceId, enabled = true) {
  const [result, setResult] = useState({ workspaceId: null, candidates: [], error: '' });

  useEffect(() => {
    if (!enabled || !workspaceId) return;
    let active = true;
    setResult({ workspaceId: null, candidates: [], error: '' });
    api.get(`/workspaces/${encodeURIComponent(workspaceId)}/assignment-candidates`)
      .then(candidates => {
        if (active) setResult({ workspaceId, candidates: Array.isArray(candidates) ? candidates : [], error: '' });
      })
      .catch(error => {
        if (active) setResult({ workspaceId, candidates: [], error: error.message });
      });
    return () => { active = false; };
  }, [workspaceId, enabled]);

  const candidates = enabled && result.workspaceId === workspaceId ? result.candidates : EMPTY_CANDIDATES;
  const byId = useMemo(() => new Map(candidates.map(person => [person.id, person])), [candidates]);
  return { candidates, byId, error: result.workspaceId === workspaceId ? result.error : '', loaded: result.workspaceId === workspaceId && !result.error };
}
