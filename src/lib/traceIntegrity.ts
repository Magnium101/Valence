import type { Trace, TraceMessage } from '../types/assurance';

export type DuplicateMatchType =
  | 'exact_id'
  | 'identical_content'
  | 'structural_match'
  | 'intra_file_duplicate';

export interface DuplicateTraceMatch {
  candidate: Trace;
  matchedExisting: Trace | null;
  matchType: DuplicateMatchType;
  reason: string;
}

export interface TraceIntegrityReport {
  status: 'clean' | 'partial_duplicate' | 'full_duplicate';
  totalUploaded: number;
  uniqueTraces: Trace[];
  duplicates: DuplicateTraceMatch[];
  sameSourceFileDetected: boolean;
}

function normalizeText(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Fast, zero-dependency 64-bit dual FNV-1a hash (executes synchronously in <2ms on hundreds of traces).
 */
function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function canonicalizeMessages(messages: TraceMessage[]): string {
  const parts: string[] = [];
  for (const msg of messages) {
    const role = (msg.role || 'user').toLowerCase();
    const content = normalizeText(msg.content);
    let tools = '';
    if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
      tools = msg.toolCalls
        .map((tc) => {
          const argKeys = Object.keys(tc.arguments || {}).sort();
          const argsStr = argKeys
            .map((k) => `${k}=${normalizeText(String(tc.arguments[k]))}`)
            .join(',');
          return `${normalizeText(tc.name)}(${argsStr})=>${normalizeText(tc.result)}`;
        })
        .join('|');
    }
    parts.push(`${role}:${content}${tools ? `#${tools}` : ''}`);
  }
  return parts.join('\n');
}

function computeContentHash(trace: Trace): string {
  return fnv1a64Hex(canonicalizeMessages(trace.messages || []));
}

function computeStructuralSignature(trace: Trace): string {
  const msgs = trace.messages || [];
  const firstUser = msgs.find((m) => m.role === 'user')?.content ?? msgs[0]?.content ?? '';
  const lastAssistant =
    [...msgs].reverse().find((m) => m.role === 'assistant')?.content ??
    msgs[msgs.length - 1]?.content ??
    '';
  const toolSequence = msgs
    .flatMap((m) => (m.toolCalls || []).map((tc) => normalizeText(tc.name)))
    .join(',');

  const raw = [
    normalizeText(trace.domain),
    normalizeText(trace.title),
    String(msgs.length),
    normalizeText(firstUser).slice(0, 180),
    normalizeText(lastAssistant).slice(0, 180),
    toolSequence,
  ].join('||');

  return fnv1a64Hex(raw);
}

/**
 * On-demand single-pass duplicate integrity analyzer scoped strictly to the active project.
 * Detects exact ID collisions, identical conversation turns/tool calls (even if the JSON file
 * was renamed or trace IDs were regenerated), structural element matches, and intra-file duplicates.
 */
export function analyzeTraceUploadIntegrity(
  candidates: Trace[],
  existingProjectTraces: Trace[],
  uploadFileName: string
): TraceIntegrityReport {
  const byId = new Map<string, Trace>();
  const byContentHash = new Map<string, Trace>();
  const byStructuralSig = new Map<string, Trace>();

  for (const existing of existingProjectTraces) {
    if (existing.id) byId.set(existing.id, existing);
    const contentHash = computeContentHash(existing);
    if (!byContentHash.has(contentHash)) {
      byContentHash.set(contentHash, existing);
    }
    const structSig = computeStructuralSignature(existing);
    if (!byStructuralSig.has(structSig)) {
      byStructuralSig.set(structSig, existing);
    }
  }

  const normalizedUploadName = normalizeText(uploadFileName);
  const seenUploadIds = new Set<string>();
  const seenUploadHashes = new Set<string>();

  const uniqueTraces: Trace[] = [];
  const duplicates: DuplicateTraceMatch[] = [];
  let sameSourceFileDetected = false;

  for (const candidate of candidates) {
    const contentHash = computeContentHash(candidate);
    const structSig = computeStructuralSignature(candidate);

    // 1. Exact ID match in active project
    const idMatch = candidate.id ? byId.get(candidate.id) : undefined;
    if (idMatch) {
      if (normalizedUploadName && normalizeText(idMatch.sourceFile) === normalizedUploadName) {
        sameSourceFileDetected = true;
      }
      duplicates.push({
        candidate,
        matchedExisting: idMatch,
        matchType: 'exact_id',
        reason: `Duplicate Trace ID "${candidate.id}" already exists in this project as "${idMatch.title}".`,
      });
      continue;
    }

    // 2. Canonical conversation turns & tool calls match (catches renamed files or regenerated IDs)
    const contentMatch = byContentHash.get(contentHash);
    if (contentMatch) {
      const sameFile =
        Boolean(normalizedUploadName) &&
        normalizeText(contentMatch.sourceFile) === normalizedUploadName;
      if (sameFile) sameSourceFileDetected = true;
      duplicates.push({
        candidate,
        matchedExisting: contentMatch,
        matchType: 'identical_content',
        reason: sameFile
          ? `Identical conversation turns & tool calls already imported from "${contentMatch.sourceFile}" ("${contentMatch.title}").`
          : `Identical conversation turns & tool calls already exist in "${contentMatch.title}".`,
      });
      continue;
    }

    // 3. Structural element match (same domain, title, turn count, opening/closing turns & tool sequence)
    const structMatch = byStructuralSig.get(structSig);
    if (structMatch) {
      const sameFile =
        Boolean(normalizedUploadName) &&
        normalizeText(structMatch.sourceFile) === normalizedUploadName;
      if (sameFile) sameSourceFileDetected = true;
      duplicates.push({
        candidate,
        matchedExisting: structMatch,
        matchType: 'structural_match',
        reason: `Matches existing trace "${structMatch.title}" (same domain, title, and conversation elements).`,
      });
      continue;
    }

    // 4. Duplicate entry repeated inside the same uploaded JSON file
    if ((candidate.id && seenUploadIds.has(candidate.id)) || seenUploadHashes.has(contentHash)) {
      duplicates.push({
        candidate,
        matchedExisting: null,
        matchType: 'intra_file_duplicate',
        reason: `Repeated duplicate trace inside "${uploadFileName}".`,
      });
      continue;
    }

    if (candidate.id) seenUploadIds.add(candidate.id);
    seenUploadHashes.add(contentHash);
    uniqueTraces.push(candidate);
  }

  const status: TraceIntegrityReport['status'] =
    duplicates.length === 0
      ? 'clean'
      : uniqueTraces.length === 0
        ? 'full_duplicate'
        : 'partial_duplicate';

  return {
    status,
    totalUploaded: candidates.length,
    uniqueTraces,
    duplicates,
    sameSourceFileDetected,
  };
}
