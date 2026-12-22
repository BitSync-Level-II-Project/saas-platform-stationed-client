import { HttpError, type Remote } from './contract';
export const BASE = 'https://saas-platform-api-jet.vercel.app/api/v1';
async function request<T>(
  path: string,
  token?: string,
  body?: object,
): Promise<T> {
  const cancel = new AbortController();
  const timeout = setTimeout(() => cancel.abort(), 15000);
  try {
    const response = await fetch(BASE + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: cancel.signal,
    });
    if (!response.ok) throw new HttpError(response.status);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}
export const api: Remote = {
  pair: pin => request('/auth/stationed/pair', undefined, { pin }),
  list: token => request('/stationed/tasks', token),
  detail: (token, id) =>
    request('/stationed/tasks/' + encodeURIComponent(id), token),
  presign: (token, taskId) =>
    request('/media/presign', token, { taskId, contentType: 'image/jpeg' }),
  submit: (token, body) => request('/submissions', token, body),
};
