'use client';

import { useState } from 'react';
import Modal from '@/components/Modal';
import { FormError, FormSection } from '@/components/form/FormSection';
import { FormRow } from '@/components/form/FormRow';

interface Task {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: string;
}

interface Props {
  task: Task;
  taskListId: string;
  onClose: () => void;
  onSaved: (updated: Task) => void;
}

export default function EditTaskModal({ task, taskListId, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(task.title || '');
  const [notes, setNotes] = useState(task.notes || '');
  const [due, setDue] = useState(task.due ? task.due.split('T')[0] : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSave() {
    if (!title.trim()) { setError('Title is required'); return; }
    setSaving(true);
    setError('');
    try {
      const body: Record<string, string> = {
        listId: taskListId,
        taskId: task.id,
        title: title.trim(),
        notes: notes.trim(),
        due: due ? `${due}T00:00:00.000Z` : '',
      };
      const res = await fetch('/api/tasks/items', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save');
      }
      const updated = await res.json();
      navigator.vibrate?.(8);
      onSaved(updated);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Edit Task"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !title.trim()}
          className="w-full py-3 rounded-xl bg-[#f0a050] text-black text-base font-semibold disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      }
    >
      <div className="space-y-3">
        <FormSection>
          <FormRow label="Title" value={title} placeholder="Task title" onChange={setTitle} />
          <FormRow label="Due" type="date" value={due} onChange={setDue} />
          {due ? (
            <button type="button" onClick={() => setDue('')} className="w-full border-t border-white/10 px-4 py-2 text-left text-xs text-[#ef4444]">
              Clear due date
            </button>
          ) : null}
        </FormSection>
        <FormSection>
          <FormRow label="Notes" type="textarea" rows={3} value={notes} placeholder="Add notes…" onChange={setNotes} />
        </FormSection>
        <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}