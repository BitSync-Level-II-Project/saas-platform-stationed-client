export const DEFAULT_INTERVAL_MS = 5000;
export type Identity = {
  id: string;
  organizationId: string;
  name: string;
  role: string;
};
export type Credentials = { accessToken: string; user: Identity };
export type Session = Credentials & { pin: string };
export type Item = {
  id: string;
  code: string;
  status: string;
  title: string;
  location: string;
  site: string;
};
export type Field = {
  id: string;
  type: string;
  label?: string;
  required: boolean;
  intervalSeconds?: number | null;
};
export type Detail = Item & {
  templateVersionId: string;
  form: { name: string; versionId: string; fields: Field[] };
};
export type Job = {
  task: Item;
  version: string;
  photos: string[];
  intervalsMs: number[];
  dates: string[];
  attempt: string;
  times: number[];
  keys: string[];
  posting?: boolean;
  hold?: string;
  receipt?: string;
};
export type Saved = { session?: Session; locked?: boolean; jobs: Job[] };
export type Payload = {
  taskId: string;
  templateVersionId: string;
  clientAttemptId: string;
  answers: { fieldId: string; value: string }[];
};
export type Receipt = Omit<Payload, 'answers'> & {
  submissionId: string;
  taskStatus: string;
};
export interface Device {
  read(): Promise<string | null>;
  write(json: string): Promise<void>;
  uuid(): Promise<string>;
  times(attempt: string): Promise<number[]>;
  take(attempt: string, slot: number): Promise<number>;
  put(attempt: string, slot: number, url: string): Promise<void>;
  purge(attempt: string): Promise<void>;
}
export interface Remote {
  pair(pin: string): Promise<Credentials>;
  list(token: string): Promise<{ items: Item[] }>;
  detail(token: string, id: string): Promise<Detail>;
  presign(
    token: string,
    id: string,
  ): Promise<{ objectKey: string; uploadUrl: string }>;
  submit(token: string, body: Payload): Promise<Receipt>;
}
export class HttpError extends Error {
  constructor(public status: number) {
    super('HTTP ' + status);
  }
}
export function pinError(pin: string) {
  if (!pin.length) return 'Enter the pairing code.';
  if (/[^0-9]/.test(pin)) return 'Use digits 0–9 only, without spaces.';
  if (pin.length !== 6) return 'Enter exactly six digits.';
  return '';
}
export const assigned = (task: Item) =>
  task.status === 'ASSIGNED' || task.status === 'IN_PROGRESS';
export function plan(task: Detail) {
  const { form, templateVersionId: version } = task;
  if (
    !assigned(task) ||
    !version ||
    form?.versionId !== version ||
    !Array.isArray(form.fields)
  )
    return;
  const fields = form.fields;
  if (
    fields.some(
      f => typeof f?.id !== 'string' || !f.id.trim() || f.required !== true,
    ) ||
    new Set(fields.map(f => f.id)).size !== fields.length
  )
    return;
  const photoFields = fields.filter(f => f.type === 'photo');
  const photos = photoFields.map(f => f.id);
  const dates = fields.filter(f => f.type === 'date-time').map(f => f.id);
  if (
    !photoFields.some(f => f.intervalSeconds != null) ||
    (dates.length !== 0 && dates.length !== photos.length) ||
    fields.length !== photos.length + dates.length
  )
    return;
  const intervalsMs: number[] = [];
  for (const { intervalSeconds } of photoFields) {
    if (intervalSeconds == null) {
      intervalsMs.push(DEFAULT_INTERVAL_MS);
    } else {
      if (
        !Number.isFinite(intervalSeconds) ||
        intervalSeconds <= 0 ||
        intervalSeconds > Number.MAX_SAFE_INTEGER / 1000
      )
        return;
      intervalsMs.push(intervalSeconds * 1000);
    }
  }
  return { version, photos, dates, intervalsMs };
}
export function payload(j: Job): Payload {
  const count = j.photos.length;
  if (
    !count ||
    (j.dates.length !== 0 && j.dates.length !== count) ||
    j.times.length !== count ||
    j.keys.length !== count ||
    new Set(j.keys).size !== count
  )
    throw new Error('Incomplete evidence');
  return {
    taskId: j.task.id,
    templateVersionId: j.version,
    clientAttemptId: j.attempt,
    answers: [
      ...j.photos.map((fieldId, i) => ({ fieldId, value: j.keys[i] })),
      ...j.dates.map((fieldId, i) => ({
        fieldId,
        value: new Date(j.times[i]).toISOString(),
      })),
    ],
  };
}
