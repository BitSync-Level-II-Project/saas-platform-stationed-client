import { Station } from '../src/station/engine';
import {
  HttpError,
  TEMPLATE,
  type Detail,
  type Device,
  type Remote,
  type Payload,
  type Credentials,
  type Saved,
  type Receipt,
  plan,
  pinError,
} from '../src/station/contract';

const fakePin = '012345';
const epoch = Date.UTC(2026, 0, 1);
const actor: Credentials = {
  accessToken: 'mock-session',
  user: {
    id: 'receiving-01',
    organizationId: 'org',
    name: 'Dock A',
    role: 'STATIONED_PHONE',
  },
};
function example(id = 'a'): Detail {
  return {
    id,
    title: 'Task ' + id,
    status: 'ASSIGNED',
    code: 'TSK-' + id,
    site: 'Warehouse',
    location: 'Dock',
    templateVersionId: 'v1',
    form: {
      name: TEMPLATE,
      versionId: 'v1',
      fields: [1, 2, 3, 4, 5].flatMap(i => [
        { id: 'photo_' + i, type: 'photo', required: true },
        { id: 'captured_' + i, type: 'date-time', required: true },
      ]),
    },
  };
}
function setup(tasks = [example()]) {
  let time = 0,
    raw: string | null = null,
    attempt = 0,
    key = 0,
    online = true;
  const frames = new Map<string, number[]>(),
    log: string[] = [],
    received = new Map<string, Receipt>();
  function connect() {
    if (!online) throw new Error('No service');
  }
  const device: Device = {
    read: async () => raw,
    write: async json => {
      raw = json;
    },
    uuid: async () => 'job' + ++attempt,
    times: async id => [...(frames.get(id) || [])],
    take: async (id, slot) => {
      const times = frames.get(id) || [];
      if (times.length !== slot) throw new Error('Duplicate capture');
      times.push(epoch + time);
      frames.set(id, times);
      log.push('photo ' + id + ' ' + slot);
      return epoch + time;
    },
    put: async (id, slot) => {
      connect();
      if (frames.get(id)?.length !== 5) throw new Error('Premature upload');
      log.push('put ' + id + ' ' + slot);
    },
    purge: async id => {
      const job = (JSON.parse(raw!) as Saved).jobs.find(j => j.attempt === id);
      if (!job?.receipt) throw new Error('Unsafe purge');
      frames.delete(id);
    },
  };
  const api: Remote = {
    pair: async pin => {
      connect();
      if (pin !== fakePin) throw new HttpError(401);
      return actor;
    },
    list: async () => {
      connect();
      return {
        items: tasks.map(
          ({ form: _form, templateVersionId: _version, ...task }) => ({
            ...task,
          }),
        ),
      };
    },
    detail: async (_, id) => {
      connect();
      const d = tasks.find(t => t.id === id);
      if (!d) throw new HttpError(404);
      return d;
    },
    presign: async (_, id) => {
      connect();
      return {
        objectKey: 'orgs/org/tasks/' + id + '/' + ++key + '.jpg',
        uploadUrl: 'https://test.s3.amazonaws.com/' + key,
      };
    },
    submit: async (_, b) => {
      connect();
      const { taskId, clientAttemptId, templateVersionId } = b;
      if (!received.has(clientAttemptId))
        received.set(clientAttemptId, {
          taskId,
          clientAttemptId,
          templateVersionId,
          taskStatus: 'IN_REVIEW',
          submissionId: 'receipt-' + taskId,
        });
      return received.get(clientAttemptId)!;
    },
  };
  async function boot() {
    const station = new Station(
      device,
      api,
      () => {},
      () => time,
    );
    await station.start();
    station.foreground(true);
    station.camera = true;
    return station;
  }
  async function paired() {
    const s = await boot();
    await s.pair(fakePin);
    await s.tick();
    return s;
  }
  async function step(s: Station, ms = 0) {
    time += ms;
    await s.tick();
  }
  async function finish(s: Station) {
    await step(s);
    for (let i = 0; i < 4; i++) await step(s, 5000);
  }
  return {
    boot,
    paired,
    step,
    finish,
    api,
    device,
    frames,
    log,
    received,
    setOnline(value: boolean) {
      online = value;
    },
  };
}

it.each([
  '',
  '0',
  '12345',
  '0000000',
  '123 56',
  ' 123456',
  '123456\n',
  '１２３４５６',
  'abcdef',
  'a12345',
  '12.456',
])('rejects malformed code %j', v => {
  expect(pinError(v)).toBeTruthy();
});
it('validates before requests, preserves leading zeros and prevents double taps', async () => {
  const f = setup();
  const pair = jest.spyOn(f.api, 'pair');
  const s = await f.boot();
  await s.pair('ABC123');
  expect(pair).not.toHaveBeenCalled();
  await s.pair('111111');
  expect(s.error).toMatch(/Incorrect/);
  expect(s.session).toBeUndefined();
  await Promise.all([s.pair(fakePin), s.pair(fakePin)]);
  expect(pair).toHaveBeenCalledTimes(2);
  expect(s.session?.user.id).toBe('receiving-01');
});
it('distinguishes network failure from a wrong code and refuses worker credentials', async () => {
  const f = setup();
  const s = await f.boot();
  f.setOnline(false);
  await s.pair(fakePin);
  expect(s.error).toMatch(/connection/);
  f.api.pair = async () => ({
    ...actor,
    user: { ...actor.user, role: 'WORKER' },
  });
  await s.pair(fakePin);
  expect(s.session).toBeUndefined();
});
it('only accepts the exact published field contract', () => {
  const d = example();
  expect(plan(d)?.photos).toHaveLength(5);
  d.form.fields = d.form.fields.filter(v => v.type === 'photo');
  expect(plan(d)).toBeDefined();
  d.form.fields[2].id = d.form.fields[1].id;
  expect(plan(d)).toBeUndefined();
  d.form.fields.pop();
  expect(plan(d)).toBeUndefined();
  const b = example();
  b.form.fields[0].required = false;
  expect(plan(b)).toBeUndefined();
  const c = example();
  c.form.versionId = 'wrong';
  expect(plan(c)).toBeUndefined();
});
it('leaves unrelated and closed tasks untouched, even on repeated refresh', async () => {
  const d = example('other');
  d.form.name = 'Regular form';
  const f = setup([d, { ...example('done'), status: 'IN_REVIEW' }]);
  const s = await f.paired();
  await s.refresh();
  expect(s.others).toHaveLength(1);
  expect(s.pending).toHaveLength(0);
  expect(f.log).toEqual([]);
});
it('captures at 0/5/10/15/20 s, then submits all five keys with UTC times once', async () => {
  const f = setup();
  const send = jest.spyOn(f.api, 'submit');
  const s = await f.paired();
  await Promise.all([s.tick(), s.tick(), s.refresh()]);
  await f.step(s, 4999);
  expect(f.log).toHaveLength(1);
  await f.step(s, 1);
  await f.step(s, 5000);
  await f.step(s, 5000);
  expect(f.log).toHaveLength(4);
  await f.step(s, 5000);
  expect(f.frames.get('job1')).toEqual(
    [0, 5000, 10000, 15000, 20000].map(t => epoch + t),
  );
  expect(send).not.toHaveBeenCalled();
  await Promise.all([s.tick(), s.tick()]);
  await s.refresh();
  expect(send).toHaveBeenCalledTimes(1);
  const body = send.mock.calls[0][1];
  expect(body.answers).toHaveLength(10);
  expect(body.answers[4]).toEqual({
    fieldId: 'photo_5',
    value: 'orgs/org/tasks/a/5.jpg',
  });
  expect(body.answers[9]).toEqual({
    fieldId: 'captured_5',
    value: new Date(epoch + 20000).toISOString(),
  });
  expect(f.frames.size).toBe(0);
  expect(s.pending).toHaveLength(0);
  const restored = await f.boot();
  await restored.refresh();
  expect(restored.active).toBeUndefined();
});
it('finishes the first camera job before starting the next even offline', async () => {
  const f = setup([example(), example('b')]);
  const s = await f.paired();
  f.setOnline(false);
  await f.finish(s);
  await f.step(s, 5000);
  expect(f.log.slice(-2)).toEqual(['photo job1 4', 'photo job2 0']);
  expect(f.frames.size).toBe(2);
  expect(f.received.size).toBe(0);
  expect(s.canLeave).toBe(false);
  f.setOnline(true);
  await s.refresh();
  expect(f.received.size).toBe(1);
  for (let i = 0; i < 4; i++) await f.step(s, 5000);
  await s.tick();
  expect(f.received.size).toBe(2);
});
it('waits for camera permission and pauses in background without burst catch-up', async () => {
  const f = setup();
  const s = await f.paired();
  s.camera = false;
  await f.step(s, 20000);
  expect(f.log).toHaveLength(0);
  s.camera = true;
  await s.tick();
  s.foreground(false);
  await f.step(s, 60000);
  expect(f.log).toHaveLength(1);
  s.foreground(true);
  s.camera = true;
  await s.tick();
  await s.tick();
  expect(f.log).toHaveLength(2);
});
it('recovers a committed frame if Android stops before the JS snapshot', async () => {
  const f = setup();
  const s = await f.paired();
  await s.tick();
  await f.step(s, 5000);
  await f.device.take('job1', 2);
  f.setOnline(false);
  const next = await f.boot();
  await next.tick();
  expect(next.active?.times).toHaveLength(3);
  await f.step(next, 5000);
  expect(f.log[3]).toBe('photo job1 3');
  await f.step(next, 5000);
  await next.tick();
  expect(f.frames.get('job1')).toHaveLength(5);
  f.setOnline(true);
  await next.refresh();
  expect(f.received.size).toBe(1);
});
it('preserves a partial upload and retries only the remaining slots after restart', async () => {
  const f = setup();
  const s = await f.paired();
  await f.finish(s);
  const real = f.device.put;
  f.device.put = async (id, slot, url) => {
    if (slot === 2) throw new Error('upload expired');
    await real(id, slot, url);
  };
  await s.tick();
  expect(s.pending[0].keys).toHaveLength(2);
  expect(f.frames.size).toBe(1);
  f.device.put = real;
  const next = await f.boot();
  await next.tick();
  expect(f.log.filter(v => v.startsWith('put'))).toHaveLength(5);
  expect(f.received.size).toBe(1);
});
it('replays the identical POST on lost receipt, even when the next poll says in review', async () => {
  const task = example(),
    f = setup([task]),
    s = await f.paired();
  await f.finish(s);
  const original = f.api.submit;
  const bodies: Payload[] = [];
  f.api.submit = async (t, b) => {
    bodies.push(b);
    const r = await original(t, b);
    if (bodies.length === 1) {
      task.status = 'IN_REVIEW';
      throw new Error('Lost reply');
    }
    return r;
  };
  await s.tick();
  expect(f.frames.size).toBe(1);
  const next = await f.boot();
  await next.tick();
  expect(bodies).toHaveLength(2);
  expect(bodies[0]).toStrictEqual(bodies[1]);
  expect(f.frames.size).toBe(0);
  expect(f.received.size).toBe(1);
});
it('keeps evidence if the returned receipt is for a different task', async () => {
  const f = setup(),
    s = await f.paired();
  await f.finish(s);
  const original = f.api.submit;
  f.api.submit = async (t, b) => ({
    ...(await original(t, b)),
    taskId: 'different',
  });
  await s.tick();
  expect(f.frames.size).toBe(1);
  expect(s.pending[0].receipt).toBeUndefined();
});
it('never moves past a failed photo insert or silently discards a queue', async () => {
  const f = setup();
  const s = await f.paired();
  jest.spyOn(f.device, 'take').mockRejectedValueOnce({ code: 'STORE' });
  await s.tick();
  expect(s.fault).toMatch(/storage/);
  expect(s.active?.times).toHaveLength(0);
  await s.signOut();
  expect(s.session).toBeDefined();
  await s.start();
  s.camera = true;
  await s.tick();
  expect(f.log).toEqual(['photo job1 0']);
});
it('will not activate a task when the first attempt snapshot fails', async () => {
  const f = setup(),
    s = await f.boot();
  await s.pair(fakePin);
  jest.spyOn(f.device, 'write').mockRejectedValueOnce({ code: 'STORE' });
  await s.tick();
  await s.tick();
  expect(s.fault).toBeTruthy();
  expect(f.log).toEqual([]);
});
it('pauses on a removed assignment and prevents a version change from uploading photos', async () => {
  const tasks = [example()],
    f = setup(tasks),
    s = await f.paired();
  await f.finish(s);
  tasks[0].templateVersionId = 'v2';
  await s.tick();
  expect(s.pending[0].hold).toBeTruthy();
  expect(f.log).toHaveLength(5);
  expect(f.frames.size).toBe(1);
  const more = [example()],
    g = setup(more),
    c = await g.paired();
  more.pop();
  await c.refresh();
  await g.step(c, 5000);
  expect(c.active).toBeUndefined();
  expect(c.pending[0].hold).toMatch(/removed/);
});
it('renews an expired session automatically, never switches the saved owner', async () => {
  const f = setup();
  const s = await f.paired();
  const pair = jest.spyOn(f.api, 'pair');
  jest.spyOn(f.api, 'list').mockRejectedValueOnce(new HttpError(401));
  await s.refresh();
  expect(pair).toHaveBeenCalledTimes(1);
  expect(s.session).toBeDefined();
  pair.mockResolvedValue({
    ...actor,
    user: { ...actor.user, id: 'other-station' },
  });
  jest.spyOn(f.api, 'list').mockRejectedValueOnce(new HttpError(401));
  await f.step(s, 16000);
  expect(s.session).toBeUndefined();
  await s.pair(fakePin);
  expect(s.session).toBeUndefined();
  expect(s.pending).toHaveLength(1);
});
it('does not lose a job when a camera capture temporarily fails', async () => {
  const f = setup();
  const s = await f.paired();
  jest.spyOn(f.device, 'take').mockRejectedValueOnce({ code: 'CAMERA' });
  await s.tick();
  expect(s.capture).toMatch(/camera/);
  await f.step(s, 1500);
  expect(f.log).toEqual(['photo job1 0']);
});
it('safely signs out while idle', async () => {
  const f = setup([]);
  const s = await f.paired();
  await s.signOut();
  expect((await f.boot()).session).toBeUndefined();
});
