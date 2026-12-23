import { Station } from '../src/station/engine';
import {
  HttpError,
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
      name: 'Receiving inspection',
      versionId: 'v1',
      fields: [1, 2, 3, 4, 5].flatMap(i => [
        { id: 'photo_' + i, type: 'photo', required: true, intervalSeconds: 5 },
        { id: 'captured_' + i, type: 'date-time', required: true },
      ]),
    },
  };
}
function custom(
  intervals: (number | undefined)[],
  withDates = false,
  id = 'custom',
) {
  const d = example(id);
  d.form.name = 'Dock inspection';
  d.form.fields = intervals.flatMap((intervalSeconds, i) => {
    const photo = {
      id: 'p' + i,
      type: 'photo',
      required: true,
      intervalSeconds,
    };
    const date = { id: 't' + i, type: 'date-time', required: true };
    return withDates ? [photo, date] : [photo];
  });
  return d;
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
      const job = (JSON.parse(raw!) as Saved).jobs.find(j => j.attempt === id);
      if (!job || frames.get(id)?.length !== job.photos.length)
        throw new Error('Premature upload');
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
    const job = s.active!;
    await step(s);
    for (const ms of job.intervalsMs.slice(1)) await step(s, ms);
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
it('rejects another station on first pairing and locks its saved queue without losing it', async () => {
  const f = setup();
  const s = await f.boot();
  const other = { ...actor, user: { ...actor.user, id: 'another-station' } };
  jest.spyOn(f.api, 'pair').mockResolvedValueOnce(other);
  await s.pair(fakePin);
  expect(s.error).toMatch(/Receiving 01/);
  expect(s.session).toBeUndefined();
  expect(await f.device.read()).toBeNull();
  await s.pair(fakePin);
  await s.tick();
  await f.device.write(
    JSON.stringify({ ...s.state, session: { ...other, pin: fakePin } }),
  );
  const restored = await f.boot();
  await restored.tick();
  expect(restored.session).toBeUndefined();
  expect(restored.pending).toHaveLength(1);
  expect(f.log).toEqual([]);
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
it('requires timing on a photo regardless of the template name', () => {
  expect(plan(custom([]))).toBeUndefined();
  expect(plan(custom([undefined, undefined]))).toBeUndefined();
  expect(plan(custom([undefined, 10]))?.intervalsMs).toEqual([5000, 10000]);
  const d = custom([10, 3], true);
  d.form.fields.pop();
  expect(plan(d)).toBeUndefined();
  d.form.fields[1].type = 'text';
  expect(plan(d)).toBeUndefined();
  const optional = custom([10], true);
  optional.form.fields[1].required = false;
  expect(plan(optional)).toBeUndefined();
  const untimed = custom([undefined], true);
  untimed.form.fields[1].intervalSeconds = 5;
  expect(plan(untimed)).toBeUndefined();
  const five = custom(Array(5).fill(undefined), true);
  five.form.name = 'STATION_PHOTO_5X5';
  expect(plan(five)).toBeUndefined();
  five.form.fields[2].intervalSeconds = 8;
  const timed = plan(five);
  expect(timed?.intervalsMs).toEqual([5000, 8000, 5000, 5000, 5000]);
  five.form.name = 'Renamed inspection';
  expect(plan(five)).toEqual(timed);
});
it.each([0, -3, 1.5, 3601, NaN, Infinity])(
  'rejects invalid photo interval %s',
  seconds => {
    expect(plan(custom([1, seconds]))).toBeUndefined();
  },
);
it('captures one photo immediately and submits only its photo field', async () => {
  const f = setup([custom([10])]);
  const submit = jest.spyOn(f.api, 'submit');
  const s = await f.paired();
  await s.tick();
  expect(f.frames.get('job1')).toEqual([epoch]);
  await s.tick();
  expect(submit.mock.calls[0][1].answers).toEqual([
    { fieldId: 'p0', value: 'orgs/org/tasks/custom/1.jpg' },
  ]);
  expect(s.canLeave).toBe(true);
});
it('uses the next slot interval, resumes offline past slot five and uploads seven matching pairs', async () => {
  const f = setup([custom([10, 2, undefined, 3, 1, 4, 9], true)]);
  const submit = jest.spyOn(f.api, 'submit');
  const s = await f.paired();
  f.setOnline(false);
  await s.tick();
  for (const ms of [2000, 5000, 3000, 1000, 4000]) {
    const before = f.log.length;
    await f.step(s, ms - 1);
    expect(f.log).toHaveLength(before);
    await f.step(s, 1);
    expect(f.log).toHaveLength(before + 1);
  }
  const next = await f.boot();
  await f.step(next, 8999);
  expect(next.active?.times).toHaveLength(6);
  await f.step(next, 1);
  const times = [0, 2000, 7000, 10000, 11000, 15000, 24000].map(t => epoch + t);
  expect(f.frames.get('job1')).toEqual(times);
  f.setOnline(true);
  await next.refresh();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0][1].answers).toEqual([
    ...times.map((_, i) => ({
      fieldId: 'p' + i,
      value: `orgs/org/tasks/custom/${i + 1}.jpg`,
    })),
    ...times.map((time, i) => ({
      fieldId: 't' + i,
      value: new Date(time).toISOString(),
    })),
  ]);
  expect(next.pending).toHaveLength(0);
});
it('restores legacy snapshots without timing metadata at five-second intervals', async () => {
  const f = setup();
  const s = await f.paired();
  await s.tick();
  const saved = JSON.parse((await f.device.read())!);
  delete saved.jobs[0].intervalsMs;
  await f.device.write(JSON.stringify(saved));
  const next = await f.boot();
  await f.step(next, 4999);
  expect(f.log).toHaveLength(1);
  await f.step(next, 1);
  expect(f.frames.get('job1')).toEqual([epoch, epoch + 5000]);
});
it('starts the next job without inheriting a removed task’s long delay', async () => {
  const tasks = [custom([1, 120]), custom([2], false, 'b')];
  const f = setup(tasks);
  const s = await f.paired();
  await s.tick();
  tasks.shift();
  await s.refresh();
  await s.tick();
  expect(f.log).toEqual(['photo job1 0', 'photo job2 0']);
});
it('retains the photos if the published timing changes before upload', async () => {
  const task = custom([1, 2]);
  const f = setup([task]);
  const s = await f.paired();
  await f.finish(s);
  task.form.fields[1].intervalSeconds = 4;
  await s.tick();
  expect(s.pending[0].hold).toBeTruthy();
  expect(f.frames.get('job1')).toHaveLength(2);
  expect(f.received.size).toBe(0);
});
it('leaves unrelated and closed tasks untouched, even on repeated refresh', async () => {
  const d = custom([undefined], false, 'other');
  d.form.name = 'Regular form';
  const f = setup([d, { ...example('done'), status: 'IN_REVIEW' }]);
  const s = await f.paired();
  await s.refresh();
  expect(s.others).toHaveLength(1);
  expect(s.pending).toHaveLength(0);
  expect(f.log).toEqual([]);
});
it.each(['refresh', 'poll'])(
  'rechecks a previously skipped assignment on %s without duplicating it',
  async mode => {
    const task = custom([undefined, undefined]);
    const f = setup([task]);
    const s = await f.paired();
    expect(s.others).toHaveLength(1);
    expect(s.active).toBeUndefined();
    task.templateVersionId = 'v2';
    task.form.versionId = 'v2';
    task.form.fields[1].intervalSeconds = 8;
    if (mode === 'refresh') await s.refresh();
    else await f.step(s, 15000);
    expect(s.others).toHaveLength(0);
    expect(s.active?.intervalsMs).toEqual([5000, 8000]);
    await s.refresh();
    expect(s.pending).toHaveLength(1);
    expect(f.log).toEqual(['photo job1 0']);
  },
);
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
