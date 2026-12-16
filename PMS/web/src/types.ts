export type Task = {
  id: string;
  title: string;
  urgent: boolean;
  important: boolean;
  quadrant: 1 | 2 | 3 | 4;
  status: 'todo' | 'doing' | 'done' | 'dropped';
  due_at: string | null;
};

export const QUADRANTS: Record<number, { name: string; hint: string }> = {
  1: { name: 'Do now', hint: 'Urgent + important' },
  2: { name: 'Schedule', hint: 'Important, not urgent' },
  3: { name: 'Delegate', hint: 'Urgent, not important' },
  4: { name: 'Eliminate', hint: 'Neither' },
};
