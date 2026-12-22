export const TEMPLATE = 'STATION_PHOTO_5X5';
export const SHOTS = 5;
export const INTERVAL = 5000;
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
export type Field = { id: string; type: string; required: boolean };
export type Detail = Item & {
  templateVersionId: string;
  form: { name: string; versionId: string; fields: Field[] };
};
export type Job = {
  task: Item;
  version: string;
  photos: string[];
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
    form.name !== TEMPLATE ||
    !Array.isArray(form.fields)
  )
    return;
  const fields = form.fields;
  if (
    fields.some(f => !f || !f.id?.trim() || f.required !== true) ||
    new Set(fields.map(f => f.id)).size !== fields.length
  )
    return;
  const ids = (type: string) =>
    fields.filter(f => f.type === type).map(f => f.id);
  const photos = ids('photo'),
    dates = ids('date-time');
  if (
    photos.length !== SHOTS ||
    ![0, SHOTS].includes(dates.length) ||
    fields.length !== photos.length + dates.length
  )
    return;
  return { version, photos, dates };
}
export function payload(j: Job): Payload {
  if (
    j.times.length !== SHOTS ||
    j.keys.length !== SHOTS ||
    new Set(j.keys).size !== SHOTS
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
