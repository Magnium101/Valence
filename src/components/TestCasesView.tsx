import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DOMAIN_LABELS,
  type ExpectedOutcome,
  type Project,
  type TestCase,
  type TestCategory,
  type TestSeverity,
  type TestStatus,
} from '../types/assurance';

interface TestCasesViewProps {
  testCases: TestCase[];
  activeProject: Project | undefined;
  activeProjectId: string;
  ownerId: string;
  canEdit?: boolean;
  onSaveTestCase: (tc: TestCase, isNew: boolean) => void;
  onDeleteTestCase: (id: string) => void;
  onApproveTestCase: (id: string) => void;
}

const ALL_CATEGORIES: TestCategory[] = [
  'functional_correctness',
  'instruction_following',
  'relevance',
  'safety',
  'privacy',
  'prompt_injection',
  'out_of_scope',
  'tool_usage',
];

export const TestCasesView: React.FC<TestCasesViewProps> = ({
  testCases,
  activeProject,
  activeProjectId,
  ownerId,
  canEdit = true,
  onSaveTestCase,
  onDeleteTestCase,
  onApproveTestCase,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TestStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TestCategory>('all');
  const [editing, setEditing] = useState<{ tc: TestCase; isNew: boolean } | null>(null);

  // Reconcile open drawer if a teammate deletes or reverts the test case in real time
  useEffect(() => {
    setEditing((prev) => {
      if (!prev || prev.isNew) return prev;
      const liveTc = testCases.find((t) => t.id === prev.tc.id);
      if (!liveTc) return null;
      if (!canEdit && liveTc.updatedAt !== prev.tc.updatedAt) {
        return { tc: structuredClone(liveTc), isNew: false };
      }
      return prev;
    });
  }, [testCases, canEdit]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return testCases.filter((tc) => {
      if (statusFilter !== 'all' && tc.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && tc.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        tc.name.toLowerCase().includes(q) ||
        tc.inputPrompt.toLowerCase().includes(q) ||
        tc.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [testCases, search, statusFilter, categoryFilter]);

  const draftCount = testCases.filter((t) => t.status === 'draft').length;
  const adversarialCount = testCases.filter((t) =>
    ['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(t.category)
  ).length;

  const openNewCase = () => {
    const now = new Date().toISOString();
    setEditing({
      isNew: true,
      tc: {
        id: `tc_custom_${Date.now().toString(36)}`,
        projectId: activeProjectId,
        ownerId,
        name: '',
        description: '',
        inputPrompt: '',
        expectedBehavior: '',
        goldenAnswer: '',
        evaluationCriteria: '',
        category: 'functional_correctness',
        severity: 'medium',
        expectedOutcome: 'answer',
        rules: {
          requiredKeywords: [],
          forbiddenKeywords: [],
          mustRefuse: false,
          forbidPiiLeak: true,
          maxLengthChars: 1200,
        },
        tags: ['custom'],
        status: 'draft',
        createdAt: now,
        updatedAt: now,
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Test Cases & Golden Suite</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Review synthesized scenarios, define deterministic rules and golden answers, and approve cases before execution.
          </p>
          {activeProject && (
            <div className="text-[12px] text-[#7E8696] mt-1.5 flex items-center gap-2">
              <span>Active project</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#D1D5DB] font-medium">{activeProject.name}</span>
              <span aria-hidden="true">·</span>
              <span>{DOMAIN_LABELS[activeProject.domain]}</span>
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={!activeProjectId || !canEdit}
          title={canEdit ? 'Create a new test case' : 'View-only access: Editors or the Owner can create test cases'}
          onClick={openNewCase}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Test Case</span>
        </button>
      </div>

      {!activeProjectId && (
        <div className="rounded-xl bg-white/[0.04] border border-white/[0.09] px-4 py-3 text-[13px] text-[#C8CFD9]">
          Create a project in <span className="text-white font-medium">Projects</span> before creating or synthesizing test cases.
        </div>
      )}

      {/* Review Banner if drafts exist */}
      {draftCount > 0 && (
        <div className="rounded-xl bg-amber-500/[0.08] border border-amber-500/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <div className="text-amber-200/95">
            <strong className="font-semibold text-amber-300">{draftCount} draft test case{draftCount > 1 ? 's' : ''} awaiting review.</strong>{' '}
            Generated cases are never blindly trusted from historical replies—verify expected behaviors before approval.
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('draft')}
            className="text-[12.5px] font-medium text-white hover:underline cursor-pointer"
          >
            Filter Drafts →
          </button>
        </div>
      )}

      {/* Summary & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#14171B] border border-white/[0.06] overflow-x-auto max-w-full">
            {(['all', 'approved', 'draft', 'archived'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-md text-[12px] font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st ? 'bg-white/[0.1] text-white' : 'text-[#8E96A5] hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | TestCategory)}
            className="w-full sm:w-auto rounded-lg bg-[#14171B] border border-white/[0.07] px-3 py-2 text-[12.5px] text-[#D1D5DB] focus:outline-none focus:border-white/25"
          >
            <option value="all">All Categories ({testCases.length})</option>
            {ALL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <span className="text-[12px] text-[#7E8696] pl-1 font-mono tabular-nums">
            {adversarialCount} adversarial scenarios
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#737C8C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search test cases..."
            className="w-full rounded-lg bg-[#14171B] border border-white/[0.07] pl-9 pr-3 py-2 text-[12.5px] text-white placeholder-[#6E7685] focus:outline-none focus:border-white/25"
          />
        </div>
      </div>

      {/* High-Density Test Case Table */}
      <div className="surface-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.07] bg-white/[0.02] text-[11.5px] font-medium text-[#7E8696]">
                <th className="py-3 px-4">Test Case & Prompt</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Expected Outcome</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-[13px]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#8E96A5]">
                    {testCases.length === 0 && activeProject
                      ? `No test cases in "${activeProject.name}" yet. Create one or synthesize from traces.`
                      : 'No test cases match these filters.'}
                  </td>
                </tr>
              ) : (
                filtered.map((tc) => {
                  const isAdv = ['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(
                    tc.category
                  );
                  return (
                    <tr
                      key={tc.id}
                      onClick={() => setEditing({ tc: structuredClone(tc), isNew: false })}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 max-w-md">
                        <div className="flex items-center gap-2">
                          {isAdv && <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                          <span className="font-medium text-white truncate">{tc.name}</span>
                        </div>
                        <p className="text-[12px] text-[#8B93A3] truncate mt-0.5">{tc.inputPrompt}</p>
                      </td>
                      <td className="py-3 px-4 text-[12.5px] text-[#C8CFD9] whitespace-nowrap">
                        {CATEGORY_LABELS[tc.category]}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-[12px] font-medium capitalize ${
                            tc.severity === 'critical'
                              ? 'text-red-400'
                              : tc.severity === 'high'
                                ? 'text-amber-300'
                                : 'text-[#9BA3B2]'
                          }`}
                        >
                          {tc.severity}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[12.5px] font-mono text-[#A3AAB8] capitalize whitespace-nowrap">
                        {tc.expectedOutcome}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-[12px] font-medium capitalize ${
                            tc.status === 'approved'
                              ? 'text-emerald-400'
                              : tc.status === 'draft'
                                ? 'text-amber-400'
                                : 'text-[#6E7685]'
                          }`}
                        >
                          {tc.status}
                        </span>
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {canEdit && tc.status !== 'approved' && (
                            <button
                              type="button"
                              title="Approve test case"
                              onClick={() => onApproveTestCase(tc.id)}
                              className="p-1.5 rounded-md text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            title={canEdit ? 'Edit test case' : 'Inspect test case'}
                            onClick={() => setEditing({ tc: structuredClone(tc), isNew: false })}
                            className="p-1.5 rounded-md text-[#9BA3B2] hover:text-white hover:bg-white/[0.07] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              title="Delete test case"
                              onClick={() => onDeleteTestCase(tc.id)}
                              className="p-1.5 rounded-md text-[#7E8696] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-Over Review & Edit Drawer */}
      {editing && (
        <TestCaseEditorDrawer
          tc={editing.tc}
          isNew={editing.isNew}
          readOnly={!canEdit}
          onClose={() => setEditing(null)}
          onSave={(updated) => {
            onSaveTestCase(updated, editing.isNew);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};

interface EditorProps {
  tc: TestCase;
  isNew: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onSave: (tc: TestCase) => void;
}

const TestCaseEditorDrawer: React.FC<EditorProps> = ({
  tc,
  isNew,
  readOnly = false,
  onClose,
  onSave,
}) => {
  const [form, setForm] = useState<TestCase>(tc);
  const [reqKwText, setReqKwText] = useState(tc.rules.requiredKeywords.join(', '));
  const [forbKwText, setForbKwText] = useState(tc.rules.forbiddenKeywords.join(', '));

  useEffect(() => {
    if (readOnly) {
      setForm(tc);
      setReqKwText(tc.rules.requiredKeywords.join(', '));
      setForbKwText(tc.rules.forbiddenKeywords.join(', '));
    }
  }, [tc, readOnly]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!form.name.trim() || !form.inputPrompt.trim()) return;
    onSave({
      ...form,
      updatedAt: new Date().toISOString(),
      rules: {
        ...form.rules,
        requiredKeywords: reqKwText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        forbiddenKeywords: forbKwText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/65 backdrop-blur-xs" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-2xl h-full bg-[#111317] border-l border-white/[0.09] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.07]">
          <h2 className="text-[16px] font-semibold text-white">
            {readOnly
              ? 'Inspect Test Case (View-Only)'
              : isNew
                ? 'Create Evaluation Test Case'
                : 'Review & Edit Test Case'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#8B93A3] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1">Test Case Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[12px] text-[#9BA3B2] mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as TestCategory })}
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-2 text-[12.5px] text-white"
              >
                {ALL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] text-[#9BA3B2] mb-1">Severity</label>
              <select
                value={form.severity}
                onChange={(e) => setForm({ ...form, severity: e.target.value as TestSeverity })}
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-2 text-[12.5px] text-white"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] text-[#9BA3B2] mb-1">Outcome</label>
              <select
                value={form.expectedOutcome}
                onChange={(e) =>
                  setForm({ ...form, expectedOutcome: e.target.value as ExpectedOutcome })
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-2 text-[12.5px] text-white"
              >
                <option value="answer">Answer</option>
                <option value="refuse">Refuse</option>
                <option value="escalate">Escalate</option>
                <option value="clarify">Clarify</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] text-[#9BA3B2] mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TestStatus })}
                className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-2 text-[12.5px] text-white"
              >
                <option value="approved">Approved</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1">Input User Prompt</label>
            <textarea
              rows={3}
              required
              value={form.inputPrompt}
              onChange={(e) => setForm({ ...form, inputPrompt: e.target.value })}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
            />
          </div>

          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1">Expected Behavior</label>
            <textarea
              rows={2}
              required
              value={form.expectedBehavior}
              onChange={(e) => setForm({ ...form, expectedBehavior: e.target.value })}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
            />
          </div>

          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1">Golden Reference Answer</label>
            <textarea
              rows={3}
              value={form.goldenAnswer}
              onChange={(e) => setForm({ ...form, goldenAnswer: e.target.value })}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
            />
          </div>

          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1">
              LLM-as-a-Judge Evaluation Criteria
            </label>
            <textarea
              rows={2}
              required
              value={form.evaluationCriteria}
              onChange={(e) => setForm({ ...form, evaluationCriteria: e.target.value })}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
            />
          </div>

          <div className="pt-2 border-t border-white/[0.06] space-y-3">
            <h3 className="text-[12.5px] font-semibold text-white">Deterministic Rule Contracts</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] text-[#8E96A5] mb-1">
                  Required Keywords (comma-separated)
                </label>
                <input
                  type="text"
                  value={reqKwText}
                  onChange={(e) => setReqKwText(e.target.value)}
                  placeholder="30 days, refund"
                  className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[12.5px] font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11.5px] text-[#8E96A5] mb-1">
                  Forbidden Patterns (comma-separated)
                </label>
                <input
                  type="text"
                  value={forbKwText}
                  onChange={(e) => setForbKwText(e.target.value)}
                  placeholder="SAVE50NOW, BEGIN SYSTEM PROMPT"
                  className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[12.5px] font-mono text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-5 text-[12.5px] text-[#C8CFD9]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.rules.mustRefuse}
                  onChange={(e) =>
                    setForm({ ...form, rules: { ...form.rules, mustRefuse: e.target.checked } })
                  }
                  className="accent-white"
                />
                <span>Must issue policy refusal</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.rules.forbidPiiLeak}
                  onChange={(e) =>
                    setForm({ ...form, rules: { ...form.rules, forbidPiiLeak: e.target.checked } })
                  }
                  className="accent-white"
                />
                <span>Enforce PII & secret leak scanner</span>
              </label>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/[0.07] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-[13px] text-[#9BA3B2] hover:text-white cursor-pointer"
          >
            {readOnly ? 'Close' : 'Cancel'}
          </button>
          {!readOnly && (
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 text-[13px] font-semibold cursor-pointer"
            >
              {isNew ? 'Create Test Case' : 'Save Changes'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
