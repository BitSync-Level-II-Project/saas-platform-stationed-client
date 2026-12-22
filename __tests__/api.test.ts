import { api, BASE } from '../src/station/api';

test('sends the Vercel API contract with the station token only after pairing', async () => {
  const request = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue({ ok: true, json: async () => ({}) } as Response);
  const body = {
    taskId: 'abc',
    templateVersionId: 'pinned',
    clientAttemptId: 'attempt',
    answers: [],
  };
  try {
    await api.pair('012345');
    await api.list('session');
    await api.detail('session', 'abc');
    await api.presign('session', 'abc');
    await api.submit('session', body);
    expect(
      request.mock.calls.map(c => String(c[0]).slice(BASE.length)),
    ).toEqual([
      '/auth/stationed/pair',
      '/stationed/tasks',
      '/stationed/tasks/abc',
      '/media/presign',
      '/submissions',
    ]);
    expect(request.mock.calls[0][1]?.headers).not.toHaveProperty(
      'Authorization',
    );
    expect(request.mock.calls[0][1]?.body).toBe(
      JSON.stringify({ pin: '012345' }),
    );
    for (const [, options] of request.mock.calls.slice(1))
      expect(options?.headers).toHaveProperty(
        'Authorization',
        'Bearer session',
      );
    expect(request.mock.calls[3][1]?.body).toBe(
      JSON.stringify({ taskId: 'abc', contentType: 'image/jpeg' }),
    );
    expect(request.mock.calls[4][1]?.body).toBe(JSON.stringify(body));
  } finally {
    request.mockRestore();
  }
});
